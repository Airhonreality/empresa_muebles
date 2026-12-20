// Paridad de totales del MCP con el cotizador (lib/cotizador/totales-servidor.ts).
// El MCP devuelve el TOTAL de la cotización igual que la pantalla: materiales, mano de obra por rol (jornadas ×
// tarifa), costos operativos, imprevistos, descuento, ajuste e IVA. Los números esperados se calculan aquí a mano,
// sin llamar a las funciones de producción, para que la prueba no sea circular.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) consultar y buscar devuelven el mismo total con mano de obra, costos, descuento, ajuste e IVA.
//   2) una variante oculta en la propuesta y una variante inactiva con el mismo nombre NO suman.
//   3) sin IVA: el total baja al subtotal y el IVA queda en cero.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: npm run test:integracion.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }

function leerCuerpo(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const trozos: Buffer[] = []
    req.on('data', (t: Buffer) => trozos.push(t))
    req.on('end', () => resolver(Buffer.concat(trozos)))
    req.on('error', rechazar)
  })
}

/** Puente HTTP -> Request de Web para el manejador real. */
async function puente(manejador: (r: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse) {
  const cuerpo = req.method === 'GET' || req.method === 'DELETE' ? undefined : await leerCuerpo(req)
  const cabeceras = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v)
  const r = await manejador(new Request(`http://127.0.0.1${req.url ?? '/'}`, { method: req.method, headers: cabeceras, body: cuerpo ? new Uint8Array(cuerpo) : undefined }))
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function conectar(url: URL, token: string): Promise<Client> {
  const cliente = new Client({ name: 'prueba-totales', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

const VARIANTE_OCULTA = 'eeeeeeee-0000-4000-8000-0000000000b1'
const VARIANTE_INACTIVA = 'eeeeeeee-0000-4000-8000-0000000000b2'

async function main() {
  const base = await crearBaseEfimera('totales')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')

    // Fixture explícito: tarifas por hora, costos del proyecto y jornadas del espacio sembrado.
    await raw`INSERT INTO parametros (clave, tipo, valor_numeric) VALUES
      ('valor_hora_desarrollador', 'numerico', 100000),
      ('valor_hora_carpintero', 'numerico', 80000),
      ('valor_hora_auxiliar', 'numerico', 60000)
      ON CONFLICT (clave) DO UPDATE SET valor_numeric = EXCLUDED.valor_numeric, valor_texto = NULL, valor_booleano = NULL, tipo = 'numerico'`
    await raw`UPDATE proyectos SET costos_operativos = 50000, imprevistos_instalacion = 20000, descuento_comercial = 10000,
      ajuste_arbitrario = -5000, aplica_iva = true, porcentaje_iva = 19 WHERE id = ${SEMBRADO.proyecto}`
    await raw`UPDATE espacio_variantes SET jornadas_desarrollo_tecnico = 2, jornadas_ensamblaje_taller = 3,
      jornadas_instalacion_obra = 1 WHERE id = ${SEMBRADO.espacio}`
    // Ruido que NO debe sumar: una variante oculta en la propuesta, y una variante inactiva con el mismo nombre.
    await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, tipo_espacio, activa, orden, visible_en_propuesta_publica,
      jornadas_desarrollo_tecnico, jornadas_ensamblaje_taller, jornadas_instalacion_obra) VALUES
      (${VARIANTE_OCULTA}, ${SEMBRADO.proyecto}, 'Closet oculto', 'closet', true, 2, false, 9, 9, 9),
      (${VARIANTE_INACTIVA}, ${SEMBRADO.proyecto}, 'Cocina principal', 'cocina', false, 3, true, 9, 9, 9)`
    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea) VALUES
      (${VARIANTE_OCULTA}, ${SEMBRADO.productoTablero}, 1, 45000, 45000),
      (${VARIANTE_INACTIVA}, ${SEMBRADO.productoTablero}, 1, 45000, 45000)`

    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba totales', { repo: repositorioTokensMcp, ahora: () => new Date() })
    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, depsMcpOpsProduccion), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)
    const cliente = await conectar(url, token)

    const llamar = async (operacion: string, argumentos: Record<string, unknown>) => {
      const r = (await cliente.callTool({ name: 'ejecutar', arguments: { dominio: 'cotizacion', operacion, argumentos } })) as Texto
      if (r.isError) throw new Error(`${operacion}: ${r.content[0].text}`)
      return JSON.parse(r.content[0].text) as Record<string, unknown>
    }

    // Esperado, calculado a mano:
    // materiales 90000 + 14000 = 104000 · mano de obra 2×100000 + 3×80000 + 1×60000 = 500000
    // subtotal 104000 + 500000 + 50000 + 20000 − 10000 − 5000 = 659000 · IVA 19 % = 125210 · total 784210
    const esperado = {
      materiales: '104000',
      manoObraTotal: '500000',
      manoObraDev: '200000',
      manoObraEns: '240000',
      manoObraInst: '60000',
      costosOperativos: '50000',
      imprevistos: '20000',
      descuento: '10000',
      ajuste: '-5000',
      subtotal: '659000',
      iva: '125210',
      total: '784210',
    }

    // ── 1) consultar: total completo ────────────────────────────────────────────
    const consulta = await llamar('consultar', { id: SEMBRADO.proyecto })
    const t = consulta.totales as Record<string, unknown>
    const mo = t.manoObra as Record<string, string>
    assert.equal(t.materiales, esperado.materiales, 'materiales')
    assert.equal(mo.total, esperado.manoObraTotal, 'mano de obra total')
    assert.equal(mo.desarrollo, esperado.manoObraDev, 'mano de obra desarrollo')
    assert.equal(mo.ensamblaje, esperado.manoObraEns, 'mano de obra ensamblaje')
    assert.equal(mo.instalacion, esperado.manoObraInst, 'mano de obra instalación')
    assert.equal(t.costosOperativos, esperado.costosOperativos, 'costos operativos')
    assert.equal(t.imprevistos, esperado.imprevistos, 'imprevistos')
    assert.equal(t.descuento, esperado.descuento, 'descuento')
    assert.equal(t.ajuste, esperado.ajuste, 'ajuste')
    assert.equal(t.subtotal, esperado.subtotal, 'subtotal')
    assert.equal(t.iva, esperado.iva, 'IVA')
    assert.equal(t.total, esperado.total, 'total con mano de obra e IVA')
    assert.equal(consulta[Object.keys(consulta).find((k) => k.startsWith('Subtotal materiales')) ?? ''], esperado.materiales, 'etiqueta de materiales')
    console.log('ok   consultar: total con mano de obra, costos, descuento, ajuste e IVA = 784210')

    // Desglose por espacio: solo la variante contractual (104000 de materiales + 500000 de mano de obra).
    const porEspacio = consulta.totalesPorEspacio as Array<Record<string, string>>
    assert.equal(porEspacio.length, 1, 'solo una variante contractual por espacio')
    assert.equal(porEspacio[0].espacioId, SEMBRADO.espacio)
    assert.equal(porEspacio[0].total, '604000', 'total del espacio = materiales + mano de obra')
    console.log('ok   consultar: desglose por espacio solo con la variante contractual')

    // ── 2) buscar: mismo total que consultar ───────────────────────────────────
    const busqueda = await llamar('buscar', { texto: 'COT-2026-11-01-01' })
    const fila = (busqueda.resultados as Array<Record<string, unknown>>).find((r) => r.id === SEMBRADO.proyecto)
    assert.ok(fila, 'buscar encuentra la cotización sembrada')
    const tb = fila.totales as Record<string, unknown>
    assert.equal(tb.total, esperado.total, 'buscar: mismo total que consultar')
    assert.equal((tb.manoObra as Record<string, string>).total, mo.total, 'buscar: misma mano de obra')
    console.log('ok   buscar: mismo total que consultar')

    // ── 3) sin IVA: el total baja al subtotal y el IVA queda en cero ───────────
    await raw`UPDATE proyectos SET aplica_iva = false WHERE id = ${SEMBRADO.proyecto}`
    const sinIva = await llamar('consultar', { id: SEMBRADO.proyecto })
    const ts = sinIva.totales as Record<string, string>
    assert.equal(ts.iva, '0', 'sin IVA: el IVA es cero')
    assert.equal(ts.total, esperado.subtotal, 'sin IVA: el total es el subtotal')
    console.log('ok   sin IVA: total = subtotal = 659000 e IVA = 0')

    // ── 4) tarifas de mano de obra ────────────────────────────────────────────
    // (a) Un valor guardado que no se puede leer: la tarifa queda en 0 y el aviso viaja en totales.tarifasErrores.
    // Un número negativo sí cabe en la base (la restricción de tabla solo exige una columna de valor por tipo).
    await raw`UPDATE parametros SET valor_numeric = -100 WHERE clave = 'valor_hora_carpintero'`
    const conAviso = (await llamar('consultar', { id: SEMBRADO.proyecto })).totales as Record<string, unknown>
    const erroresAviso = conAviso.tarifasErrores as string[]
    assert.ok(
      erroresAviso.includes('Tarifa Carpintero: no se aceptan montos negativos'),
      `tarifa inválida: aviso en tarifasErrores (${JSON.stringify(erroresAviso)})`,
    )
    assert.equal((conAviso.manoObra as Record<string, string>).ensamblaje, '0', 'tarifa inválida: mano de obra de ensamblaje en 0')
    console.log('ok   tarifa guardada inválida: aviso en tarifasErrores y ensamblaje en 0')

    // (b) Sin fila de tarifa: hoy cae al valor por defecto del código ('0') y NO hay aviso. Se fija a propósito:
    // si el Supervisor decide que una tarifa faltante sea error, esta prueba debe cambiar con esa decisión.
    await raw`DELETE FROM parametros WHERE clave = 'valor_hora_carpintero'`
    const sinFila = (await llamar('consultar', { id: SEMBRADO.proyecto })).totales as Record<string, unknown>
    assert.deepEqual(sinFila.tarifasErrores, [], 'sin fila: no hay aviso (comportamiento actual)')
    assert.equal((sinFila.manoObra as Record<string, string>).ensamblaje, '0', 'sin fila: la tarifa por defecto es 0')
    console.log('ok   sin fila de tarifa: ensamblaje en 0 y sin aviso (comportamiento actual, decisión pendiente)')

    // ── 5) crear_completa con jornadas: la mano de obra entra en la creación y en consultar ──
    // Restaura la tarifa del carpintero (la sección 4b la borró) con su valor del fixture.
    await raw`INSERT INTO parametros (clave, tipo, valor_numeric) VALUES ('valor_hora_carpintero', 'numerico', 80000)
      ON CONFLICT (clave) DO UPDATE SET valor_numeric = 80000, valor_texto = NULL, valor_booleano = NULL, tipo = 'numerico'`

    // Como un asistente de verdad: busca primero (la procedencia lo exige), propone y confirma.
    type Respuesta = { ok: boolean; texto: string; json: Record<string, unknown> | null }
    const intentar = async (dominio: string, operacion: string, argumentos: Record<string, unknown>): Promise<Respuesta> => {
      const r = (await cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } })) as Texto
      const texto = r.content[0].text
      return { ok: !r.isError, texto, json: r.isError ? null : (JSON.parse(texto) as Record<string, unknown>) }
    }
    const busquedaCliente = await intentar('clientes', 'buscar', { texto: 'Garcia Prueba' })
    assert.ok(busquedaCliente.ok, `clientes.buscar: ${busquedaCliente.texto}`)
    const busquedaProducto = await intentar('catalogo', 'productos_buscar', { texto: 'bisagra' })
    assert.ok(busquedaProducto.ok, `catalogo.productos_buscar: ${busquedaProducto.texto}`)

    const propuesta = await intentar('cotizacion', 'crear_completa', {
      clienteId: SEMBRADO.clienteGarcia,
      nombreProyecto: 'QA mano de obra por MCP',
      espacios: [
        {
          tipoEspacio: 'cocina',
          nombre: 'Cocina con jornadas',
          items: [{ productoId: SEMBRADO.productoBisagra, cantidad: '2' }],
          jornadas: { jornadasDesarrolloTecnico: '2', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0' },
        },
      ],
    })
    assert.ok(propuesta.ok, `crear_completa propone: ${propuesta.texto}`)
    const propuestaId = (propuesta.json as { propuestaId: string }).propuestaId
    const confirmada = await intentar('propuestas', 'confirmar', { id: propuestaId })
    assert.ok(confirmada.ok, `propuestas.confirmar: ${confirmada.texto}`)
    const cuerpo = confirmada.json as { estado: string; resultado: { proyectoId: string; totales: { subtotal: number; total: number } } | null }
    assert.equal(cuerpo.estado, 'ejecutada', 'la propuesta de crear_completa quedó ejecutada')
    const creada = cuerpo.resultado
    assert.ok(creada, 'la confirmación trae el resultado de la creación')

    const consultaNueva = (await llamar('consultar', { id: creada.proyectoId })).totales as Record<string, unknown>
    assert.equal((consultaNueva.manoObra as Record<string, string>).total, '200000', 'mano de obra: 2 jornadas de desarrollo × 100000')
    assert.equal(Number(consultaNueva.subtotal), creada.totales.subtotal, 'la creación y consultar dan el mismo subtotal')
    assert.equal(Number(consultaNueva.total), creada.totales.total, 'la creación y consultar dan el mismo total')
    console.log('ok   crear_completa con jornadas: mano de obra 200000 y el total de la creación = consultar')

    // Tarifa guardada no válida: la cotización NO se crea. Así no queda una mano de obra mal calculada.
    await raw`UPDATE parametros SET valor_numeric = -100 WHERE clave = 'valor_hora_carpintero'`
    const rechazada = await intentar('cotizacion', 'crear_completa', {
      clienteId: SEMBRADO.clienteGarcia,
      nombreProyecto: 'QA tarifa invalida',
      espacios: [
        {
          tipoEspacio: 'cocina',
          nombre: 'Cocina tarifa mala',
          items: [{ productoId: SEMBRADO.productoBisagra, cantidad: '1' }],
          jornadas: { jornadasDesarrolloTecnico: '0', jornadasEnsamblajeTaller: '1', jornadasInstalacionObra: '0' },
        },
      ],
    })
    assert.equal(rechazada.ok, false, 'tarifa inválida: crear_completa se rechaza')
    assert.match(rechazada.texto, /No se puede calcular la mano de obra/, 'tarifa inválida: mensaje claro')
    const [{ n: sinCotizacion }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos WHERE nombre_proyecto = 'QA tarifa invalida'`
    assert.equal(sinCotizacion, 0, 'tarifa inválida: no queda ninguna cotización escrita')
    console.log('ok   crear_completa con tarifa inválida: se rechaza con mensaje y no escribe nada')

    await cliente.close().catch(() => {})
    console.log('cotizacion-totales: completo')
  } finally {
    // Cerrar conexiones keep-alive antes de cerrar el servidor: si no, server.close() espera para siempre.
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
