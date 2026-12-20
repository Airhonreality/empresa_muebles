// Paridad UI vs MCP para clientes y productos (QA de paridad, docs/mision_fase2.md D2 y D3).
// Compara las Server Actions reales de la UI (lib/data/actions/core.ts) con las operaciones declarativas del MCP
// (lib/ops/entidades/clientes.ts y productos.ts, ejecutadas con ejecutar() de lib/ops/ejecutar.ts) sobre la MISMA
// base efímera de Postgres. Las reglas compartidas viven en lib/validacion/clientes-reglas.ts y productos-reglas.ts.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o con PRUEBA_INT_DATABASE_URL apuntando
// a un Postgres 18 desechable: npx tsx lib/ops/__pruebas__/paridad-clientes-productos.integracion.ts
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from '../../db/schema'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { AHORA, SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones, type AccionesPrueba } from '../../db/__pruebas__/acciones-prueba'
import type { SesionEmpleado } from '../../auth/session'
import type { DepsOps } from '../ejecutar'
import { generarSkuUnico } from '../../data/skus'
import { validarPreciosProducto } from '../../validacion/productos-reglas'

/** Guarda de seguridad: la URL debe apuntar a localhost o 127.0.0.1. Falla cerrado con un error claro. */
function exigirLocal(url: string | undefined, etiqueta: string): string {
  if (!url) throw new Error(`ABORTADO: ${etiqueta} no está definida.`)
  const host = new URL(url).hostname
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`ABORTADO: ${etiqueta} apunta al host "${host}". Esta prueba solo corre contra localhost o 127.0.0.1.`)
  }
  return url
}

/** Guarda sobre el cliente REAL que usan las acciones (lib/db/client.ts). Si dotenv cargó .env.local (Neon) antes de
 *  que la base efímera fuera el destino, el cliente quedaría apuntando ahí: se detecta antes de cualquier consulta. */
function exigirClienteLocal(cliente: unknown, etiqueta: string): void {
  const hosts = (cliente as { options: { host: string[] } }).options.host
  for (const host of hosts) {
    if (host !== 'localhost' && host !== '127.0.0.1') {
      throw new Error(`ABORTADO: ${etiqueta} conecta a "${host}" en vez de localhost. Revisar la carga de .env.local.`)
    }
  }
}

const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba paridad', email: 'm2-admin@prueba.test', rol: 'admin' }

/** Fecha fija para el SKU: UI y MCP generan el SKU con `new Date()`, así que el reloj se congela (sin riesgo de medianoche UTC). */
const FECHA_SKU = new Date('2026-06-15T12:00:00Z')

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  exigirLocal(process.env.PRUEBA_INT_DATABASE_URL, 'PRUEBA_INT_DATABASE_URL')
  const base = await crearBaseEfimera('paridadclientesproductos')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    exigirLocal(process.env.DATABASE_URL, 'DATABASE_URL reasignada')
    exigirClienteLocal((await import('../../db/client')).client, 'el cliente de lib/db/client.ts')
    // Importaciones que tocan el registro: DESPUÉS de fijar la base efímera (mismo patrón que operacion-ia). Un import
    // estático cargaría lib/db/client.ts con la URL de .env.local antes de la guarda y abortaría la prueba.
    const { ejecutar } = await import('../ejecutar')
    const { OPERACIONES } = await import('../registro')
    const { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } = await import('../repositorio')
    const { verificarDocumentoUnico, mensajeDocumentoDuplicado } = await import('../../validacion/clientes-reglas')
    const mcp = async (
      deps: DepsOps,
      nombre: string,
      entrada: unknown,
    ): Promise<{ ok: true; resultado: Awaited<ReturnType<typeof ejecutar>> } | { ok: false; mensaje: string }> => {
      try {
        return { ok: true, resultado: await ejecutar(nombre, entrada, { sesion: SESION, superficie: 'mcp', conversacionId: SEMBRADO.conversacion }, deps) }
      } catch (e) {
        return { ok: false, mensaje: e instanceof Error ? e.message : String(e) }
      }
    }
    const { core } = acciones

    const ex = drizzle(raw, { schema })
    const deps: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    }

    // Precondición: el documento '1001' ya existe en la semilla (Garcia Prueba). Si no, los casos de documento no prueban nada.
    const [sembrado] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE documento = '1001'`
    assert.equal(sembrado.n, 1, 'precondición: el documento 1001 está sembrado una sola vez')
    const idSembrado = (await raw<{ id: string }[]>`SELECT id FROM clientes WHERE documento = '1001'`)[0].id

    // ── Clientes: documento repetido (D3) ──
    await caso('DOCUMENTO REPETIDO - UI rechaza el segundo alta con el mismo mensaje que el MCP', async () => {
      await assert.rejects(
        core.crearClienteAction({ nombre: 'Garcia Duplicada UI', documento: '1001' }),
        (e: Error) => e.message === mensajeDocumentoDuplicado(idSembrado),
      )
      const [n] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE documento = '1001'`
      assert.equal(n.n, 1, 'la UI no deja un segundo cliente con el documento 1001')
    })

    await caso('DOCUMENTO REPETIDO - MCP rechaza el segundo alta con el mismo mensaje', async () => {
      const r = await mcp(deps, 'clientes.crear', { nombre: 'Garcia Duplicada MCP', documento: '1001' })
      assert.equal(r.ok, false, 'el MCP no debe crear el duplicado')
      if (!r.ok) assert.equal(r.mensaje, mensajeDocumentoDuplicado(idSembrado))
    })

    await caso('DOCUMENTO REPETIDO - UI rechaza al actualizar un cliente hacia un documento ajeno', async () => {
      const otro = await core.crearClienteAction({ nombre: 'Cliente cambio doc', documento: 'CD-1' })
      await assert.rejects(
        core.actualizarClienteAction(otro.id, { documento: '1001' }),
        (e: Error) => e.message === mensajeDocumentoDuplicado(idSembrado),
      )
      const [fila] = await raw<{ documento: string }[]>`SELECT documento FROM clientes WHERE id = ${otro.id}`
      assert.equal(fila.documento, 'CD-1', 'el documento no cambia si se rechaza')
    })

    await caso('DOCUMENTO PROPIO - actualizar un cliente conservando su documento no se cuenta como duplicado', async () => {
      const [fila] = await raw<{ id: string }[]>`SELECT id FROM clientes WHERE documento = 'CD-1'`
      const actualizado = await core.actualizarClienteAction(fila.id, { documento: 'CD-1', telefono: '3000000000' })
      assert.ok(actualizado, 'la UI actualiza el cliente')
      assert.equal(actualizado.telefono, '3000000000')
    })

    await caso('DOCUMENTO - verificarDocumentoUnico devuelve el id existente, o null excluyendo al propio cliente', async () => {
      assert.equal(await verificarDocumentoUnico(ex, '1001'), idSembrado)
      assert.equal(await verificarDocumentoUnico(ex, '1001', idSembrado), null)
      assert.equal(await verificarDocumentoUnico(ex, 'NO-EXISTE-999'), null)
      assert.equal(await verificarDocumentoUnico(ex, '   '), null, 'documento vacío no es identidad')
    })

    // ── Productos: precio 0 (D2) ──
    await caso('PRECIO 0 - UI rechaza un producto con precio público 0 (devuelve null)', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Producto precio cero UI', unidadMedida: 'ud', precioPublico: '0' })
      assert.equal(p, null)
    })

    await caso('PRECIO 0 - MCP rechaza precio público 0 (regla validar)', async () => {
      const r = await mcp(deps, 'catalogo.producto_crear', { descripcion: 'Producto precio cero MCP', precioPublico: '0' })
      assert.equal(r.ok, false, 'el MCP rechaza el precio 0')
      if (!r.ok) assert.match(r.mensaje, /precio público debe ser mayor que cero/)
    })

    // ── Productos: precio directo mayor que el público (D2) ──
    await caso('PRECIO DIRECTO > PÚBLICO - UI rechaza (devuelve null)', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Directo mayor UI', unidadMedida: 'ud', precioDirecto: '120', precioPublico: '100' })
      assert.equal(p, null)
    })

    await caso('PRECIO DIRECTO > PÚBLICO - MCP rechaza con mensaje', async () => {
      const r = await mcp(deps, 'catalogo.producto_crear', { descripcion: 'Directo mayor MCP', precioPublico: '100', precioDirecto: '120' })
      assert.equal(r.ok, false)
      if (!r.ok) assert.match(r.mensaje, /precio directo no puede ser mayor que el precio público/)
    })

    // ── Productos: precio directo negativo (D2) ──
    await caso('PRECIO DIRECTO NEGATIVO - UI rechaza (devuelve null)', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Directo negativo UI', unidadMedida: 'ud', precioDirecto: '-5', precioPublico: '100' })
      assert.equal(p, null)
    })

    await caso('PRECIO DIRECTO NEGATIVO - MCP rechaza (el esquema no admite signo menos)', async () => {
      const r = await mcp(deps, 'catalogo.producto_crear', { descripcion: 'Directo negativo MCP', precioPublico: '100', precioDirecto: '-5' })
      assert.equal(r.ok, false, 'el MCP no crea un producto con precio directo negativo')
    })

    await caso('PRECIO DIRECTO NEGATIVO - actualizar el precio directo a negativo también se rechaza en la UI', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Directo actualizar UI', unidadMedida: 'ud', precioPublico: '100', precioDirecto: '50' })
      assert.ok(p)
      const r = await core.actualizarProductoCatalogoAction(p.id, { precioDirecto: '-1' })
      assert.equal(r, null)
      const [fila] = await raw<{ precio_directo: string }[]>`SELECT precio_directo FROM productos_catalogo WHERE id = ${p.id}`
      assert.equal(Number(fila.precio_directo), 50, 'el precio directo no cambia si se rechaza')
    })

    // ── Productos: SKU generado (fecha congelada) ──
    await caso('SKU - UI y MCP generan el mismo SKU base y el MCP lo desambigua con el mismo generador', async () => {
      mock.timers.enable({ apis: ['Date'], now: FECHA_SKU })
      try {
        const desc = 'Tablero Roble 18mm'
        const uiProducto = await core.crearProductoCatalogoAction({ descripcion: desc, unidadMedida: 'ud', precioPublico: '50' })
        assert.ok(uiProducto)
        const esperadoBase = generarSkuUnico(desc, FECHA_SKU, [])
        assert.equal(uiProducto.sku, esperadoBase, 'la UI usa generarSkuUnico sin colisiones')

        const propuesta = await mcp(deps, 'catalogo.producto_crear', { descripcion: desc, precioPublico: '50' })
        assert.equal(propuesta.ok, true, 'el MCP propone el producto')
        if (!propuesta.ok || propuesta.resultado.tipo !== 'escritura') assert.fail('se esperaba propuesta de escritura')
        const confirmado = await ejecutar('propuestas.confirmar', { id: propuesta.resultado.propuestaId }, { sesion: SESION, superficie: 'mcp', conversacionId: SEMBRADO.conversacion }, deps)
        assert.ok(confirmado)

        const [mcpFila] = await raw<{ sku: string }[]>`SELECT sku FROM productos_catalogo WHERE descripcion = ${desc} AND sku <> ${uiProducto.sku}`
        assert.ok(mcpFila, 'el MCP insertó el producto')
        assert.equal(mcpFila.sku, generarSkuUnico(desc, FECHA_SKU, [uiProducto.sku]), 'mismo generador: colisión -> sufijo -2')
        assert.equal(mcpFila.sku, `${esperadoBase}-2`)
      } finally {
        mock.timers.reset()
      }
    })

    // ── Productos: stock (D2, solo UI: el esquema del MCP no expone stock) ──
    await caso('STOCK NEGATIVO - UI rechaza (devuelve null)', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Stock negativo UI', unidadMedida: 'ud', precioPublico: '10', stockActual: -1 })
      assert.equal(p, null)
    })

    await caso('STOCK NEGATIVO - actualizar el stock a negativo se rechaza en la UI', async () => {
      const p = await core.crearProductoCatalogoAction({ descripcion: 'Stock actualizar UI', unidadMedida: 'ud', precioPublico: '10', stockActual: 3 })
      assert.ok(p)
      assert.equal(await core.actualizarProductoCatalogoAction(p.id, { stockActual: -2 }), null)
    })

    // ── Regla compartida (módulo puro, mismo que usan la UI y el MCP) ──
    await caso('REGLAS COMPARTIDAS - validarPreciosProducto cubre precio, precio directo y stock', async () => {
      assert.equal(validarPreciosProducto({ precioPublico: '100', precioDirecto: '0', stock: 0 }), null, 'directo 0 y stock 0 son válidos')
      assert.equal(validarPreciosProducto({ precioPublico: '100', precioDirecto: '100' }), null, 'directo igual al público es válido')
      assert.match(validarPreciosProducto({ precioPublico: '0' }) ?? '', /mayor que cero/)
      assert.match(validarPreciosProducto({ precioPublico: '-1' }) ?? '', /mayor que cero/)
      assert.match(validarPreciosProducto({ precioPublico: '100', precioDirecto: '-0.01' }) ?? '', /no puede ser negativo/)
      assert.match(validarPreciosProducto({ precioPublico: '100', precioDirecto: '100.01' }) ?? '', /no puede ser mayor/)
      assert.match(validarPreciosProducto({ precioPublico: '100', stock: -1 }) ?? '', /stock no puede ser negativo/)
      assert.equal(validarPreciosProducto({}), null, 'nada informado no se valida')
      assert.match(validarPreciosProducto({ precioPublico: 'abc' }) ?? '', /debe ser un número/)
    })

    console.log(`\nparidad clientes/productos: ${pasadas} casos ok (0 divergencias conocidas)`)
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL paridad-clientes-productos\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
