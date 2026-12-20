// Lecturas de pantalla por MCP (área LECTURAS): el mismo snapshot que lee cada pantalla del ERP, por el núcleo real
// (ejecutar) con base efímera y migraciones reales. Comprueba: datos sobre la semilla, id inexistente, entrada estricta,
// permiso de cada operación, que un id producido por una lectura se acepta después (procedencia de punta a punta) y que
// ninguna lectura cambia datos de negocio.
// Correr: /tmp/run_totales.sh lib/ops/__pruebas__/lecturas-ia.integracion.ts (base efímera propia).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import type { DepsOps } from '../ejecutar'
import { EntradaInvalida, NoAutorizado, NoEncontrado, ProcedenciaInvalida } from '../errores'

const ID_NO_EXISTE = '11111111-1111-4111-8111-111111111111'
const admin: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba lecturas', email: 'lecturas@prueba.test', rol: 'admin' }
// Roles reales de lib/auth/permisos.ts: taller tiene produccion:leer (no proyectos ni cotizador); compras no tiene ninguno de los tres.
const taller: SesionEmpleado = { ...admin, rol: 'taller' }
const compras: SesionEmpleado = { ...admin, rol: 'compras' }

const ok = (mensaje: string) => console.log(`ok   ${mensaje}`)

async function main() {
  const base = await crearBaseEfimera('lecturasia')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  try {
    await sembrar(raw)

    // Importaciones que leen la base: después de fijar DATABASE_URL (mismo orden que operacion-ia).
    const { db } = await import('../../db/client')
    const { ejecutar } = await import('../ejecutar')
    const { crearRegistro, OPERACIONES } = await import('../registro')
    const { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } = await import('../repositorio')
    const { OPERACIONES_LECTURAS_IA } = await import('../entidades/lecturas-ia')

    // Las lecturas ya están en el registro de producción (registro.ts): se comprueba, no se vuelven a añadir.
    for (const op of OPERACIONES_LECTURAS_IA) {
      if (!OPERACIONES.includes(op)) throw new Error(`lectura no registrada: ${op.nombre}`)
    }
    const registro = crearRegistro(OPERACIONES)
    const deps: DepsOps = {
      ex: db,
      transaccion: (fn) => db.transaction(fn),
      ahora: () => new Date(),
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: registro,
    }

    // La salida de una lectura la fija su función compartida; la prueba inspecciona campos concretos de ella.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async function leer<T = any>(nombre: string, entrada: unknown, sesion: SesionEmpleado): Promise<T> {
      const r = await ejecutar(nombre, entrada, { sesion, superficie: 'mcp', conversacionId: SEMBRADO.conversacion }, deps)
      if (r.tipo !== 'lectura') throw new Error(`${nombre}: se esperaba una lectura y llegó ${r.tipo}`)
      return r.salida as T
    }

    const contarNegocio = async () => {
      const [{ n: espacios }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM espacio_variantes`
      const [{ n: items }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM items_variante`
      const [{ n: proyectos }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos`
      return { espacios, items, proyectos }
    }
    const antes = await contarNegocio()

    // ── Proyecto (pantalla de proyecto) ──
    const proyecto = await leer('lecturas.proyecto', { proyectoId: SEMBRADO.proyecto }, admin)
    assert.equal(proyecto.proyecto.id, SEMBRADO.proyecto, 'el proyecto es el sembrado')
    assert.equal(proyecto.cliente.id, SEMBRADO.clienteGarcia, 'el cliente es el del proyecto')
    assert.deepEqual(proyecto.espacios.map((e: { id: string }) => e.id), [SEMBRADO.espacio], 'un espacio sembrado')
    assert.equal(proyecto.items.filter((i: { catalogoId: string }) => i.catalogoId === SEMBRADO.productoTablero).length, 1, 'ítem del tablero')
    assert.ok(proyecto.catalogo.some((p: { id: string }) => p.id === SEMBRADO.productoTablero), 'catálogo global de productos')
    ok('lecturas.proyecto: proyecto, cliente, espacio, ítems y catálogo coinciden con la semilla')

    await assert.rejects(leer('lecturas.proyecto', { proyectoId: ID_NO_EXISTE }, admin), NoEncontrado)
    ok('lecturas.proyecto: un proyecto que no existe es NO_ENCONTRADO (la pantalla lo muestra vacío)')

    await assert.rejects(leer('lecturas.proyecto', { proyectoId: 'no-es-un-id' }, admin), EntradaInvalida)
    await assert.rejects(leer('lecturas.proyecto', { proyectoId: SEMBRADO.proyecto, extra: true }, admin), EntradaInvalida)
    ok('entrada estricta: id no válido y clave desconocida se rechazan')

    // ── Procedencia de punta a punta: un id que devolvió una lectura se acepta en una ESCRITURA que lo consume ──
    // (las lecturas no consumen procedencia; la regla se aplica al proponer). clientes.editar consume clientes.
    const sesionAdmin = { sesion: admin, superficie: 'mcp' as const, conversacionId: SEMBRADO.conversacion }
    const propuesta = await ejecutar('clientes.editar', { clienteId: SEMBRADO.clienteGarcia, nombre: 'Garcia Prueba Editada' }, sesionAdmin, deps)
    assert.equal(propuesta.tipo, 'escritura', 'el cliente que leyó la IA se acepta: se propone el cambio')
    await assert.rejects(
      ejecutar('clientes.editar', { clienteId: ID_NO_EXISTE, nombre: 'No leido' }, sesionAdmin, deps),
      ProcedenciaInvalida,
    )
    ok('procedencia: el cliente leído se acepta en una escritura; un id que nadie leyó se rechaza')

    // ── Cotizador ──
    const cot = await leer('lecturas.cotizador', { cotizacionId: SEMBRADO.proyecto }, admin)
    assert.equal(cot.proyecto.id, SEMBRADO.proyecto, 'la cotización es el proyecto (mismo id que la ficha)')
    assert.equal(cot.espacios.length, 1, 'un espacio')
    assert.equal(cot.items.length, 2, 'dos ítems sembrados')
    assert.ok(cot.clientes.some((c: { id: string }) => c.id === SEMBRADO.clienteGarcia), 'cliente en el catálogo del cotizador')
    assert.ok(cot.catalogo.some((p: { id: string }) => p.id === SEMBRADO.productoTablero), 'producto en el catálogo del cotizador')
    await assert.rejects(leer('lecturas.cotizador', { cotizacionId: ID_NO_EXISTE }, admin), NoEncontrado)
    ok('lecturas.cotizador: espacio, ítems, clientes y catálogo; id inexistente NO_ENCONTRADO')

    // ── Calidad y desarrollo ──
    const cal = await leer('lecturas.calidad', { proyectoId: SEMBRADO.proyecto }, admin)
    assert.equal(cal.proyecto.id, SEMBRADO.proyecto)
    for (const k of ['citaciones', 'modulos', 'verificaciones', 'reprocesos']) assert.ok(Array.isArray(cal[k]), `calidad.${k} es lista`)
    const des = await leer('lecturas.desarrollo', { proyectoId: SEMBRADO.proyecto }, admin)
    assert.equal(des.proyecto.id, SEMBRADO.proyecto)
    for (const k of ['schemas', 'verificaciones', 'bom']) assert.ok(Array.isArray(des[k]), `desarrollo.${k} es lista`)
    await assert.rejects(leer('lecturas.calidad', { proyectoId: ID_NO_EXISTE }, admin), NoEncontrado)
    await assert.rejects(leer('lecturas.desarrollo', { proyectoId: ID_NO_EXISTE }, admin), NoEncontrado)
    ok('lecturas.calidad y lecturas.desarrollo: proyecto y listas; id inexistente NO_ENCONTRADO')

    // ── Permisos: cada lectura exige el permiso de su pantalla ──
    await assert.rejects(leer('lecturas.proyecto', { proyectoId: SEMBRADO.proyecto }, compras), NoAutorizado)
    await assert.rejects(leer('lecturas.cotizador', { cotizacionId: SEMBRADO.proyecto }, taller), NoAutorizado)
    await assert.rejects(leer('lecturas.calidad', { proyectoId: SEMBRADO.proyecto }, compras), NoAutorizado)
    const calidadTaller = await leer('lecturas.calidad', { proyectoId: SEMBRADO.proyecto }, taller)
    assert.equal(calidadTaller.proyecto.id, SEMBRADO.proyecto, 'taller lee calidad (produccion:leer)')
    ok('permisos: proyectos, cotizador y producción se exigen por operación; taller lee calidad')

    // ── Usuario actual ──
    assert.deepEqual(await leer('lecturas.usuario_actual', {}, admin), { id: SEMBRADO.usuario, email: admin.email, nombre: admin.nombre, rol: 'admin' })
    assert.deepEqual(await leer('lecturas.usuario_actual', {}, compras), { id: SEMBRADO.usuario, email: compras.email, nombre: compras.nombre, rol: 'compras' })
    ok('lecturas.usuario_actual: identidad y rol de la sesión, con erp:acceso (también compras)')

    // ── Solo lectura: ningún dato de negocio cambia ──
    assert.deepEqual(await contarNegocio(), antes, 'las lecturas no cambian datos de negocio')
    ok('las lecturas no cambian datos de negocio (espacios, ítems y proyectos iguales)')

    console.log('lecturas-ia: completo')
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
