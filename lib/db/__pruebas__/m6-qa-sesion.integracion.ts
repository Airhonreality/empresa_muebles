// Puerta trasera token → sesión web y datos de QA por el MCP real (orden del Supervisor, 2026-12-19).
// HTTP de verdad (servidor Node local), cliente oficial del SDK, base efímera con las migraciones reales.
// Recorrido:
//   A) canje token → sesión: válido → sesión del dueño; sin token → 401; token con fecha pasada → sigue válido
//      (sin vencimiento); revocado → 401; el canje no crea tokens.
//   B) cotización de QA: crear (propuesta) → confirmar → qa.listar la encuentra → qa.cotizacion_borrar → confirmar →
//      filas borradas por id. Una cotización SIN marca no se puede borrar (la propuesta se rechaza, nada se borra).
//   C) cliente de QA: crear → cotización de QA para él → qa.cliente_borrar rechazado (tiene proyectos) → borrar la
//      cotización → qa.cliente_borrar → confirmar → cliente borrado. Un cliente real (sembrado) no se puede borrar.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: npm run test:integracion.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'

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
  const cliente = new Client({ name: 'prueba-m6', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

async function main() {
  const base = await crearBaseEfimera('m6qa')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../../ops/adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../../ops/composicion')
    const { crearTokenMcp, revocarTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const { depsSesionWebProduccion } = await import('../../mcp/composicion')
    const { iniciarSesionConToken } = await import('../../mcp/sesion-web')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, depsMcpOpsProduccion), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    // ── A) Canje token → sesión web (base real) ─────────────────────────────────
    const guardadas: Array<{ usuarioId: string; rol: string }> = []
    const depsSesion = depsSesionWebProduccion(async (s) => {
      guardadas.push({ usuarioId: s.usuarioId, rol: s.rol })
    })
    const { token: tokenSesion } = await crearTokenMcp(SEMBRADO.usuario, 'prueba m6 sesion', depsTokens)
    const tokensAntes = (await raw`SELECT count(*)::int AS n FROM tokens_mcp`)[0].n

    const sinToken = await iniciarSesionConToken(null, depsSesion)
    assert.deepEqual(sinToken, { ok: false, status: 401 })

    const canje = await iniciarSesionConToken(tokenSesion, depsSesion)
    assert.equal(canje.ok, true, 'token válido: canje correcto')
    assert.deepEqual(guardadas.at(-1), { usuarioId: SEMBRADO.usuario, rol: 'admin' }, 'la sesión es la del dueño, con su rol real')
    console.log('ok   canje: token válido → sesión del dueño (rol admin)')

    await raw`UPDATE tokens_mcp SET expira_en = now() - interval '400 days' WHERE etiqueta = 'prueba m6 sesion'`
    const canjeVencido = await iniciarSesionConToken(tokenSesion, depsSesion)
    assert.equal(canjeVencido.ok, true, 'fecha de vencimiento en el pasado: el token sigue válido (sin vencimiento)')
    console.log('ok   sin vencimiento: token con expira_en pasada sigue canjeando sesión')

    const tokensDespues = (await raw`SELECT count(*)::int AS n FROM tokens_mcp`)[0].n
    assert.equal(tokensDespues, tokensAntes, 'el canje no crea tokens')
    console.log('ok   el canje no crea tokens')

    const fila = await raw`SELECT id, usuario_id FROM tokens_mcp WHERE etiqueta = 'prueba m6 sesion'`
    assert.equal(await revocarTokenMcp(fila[0].usuario_id, fila[0].id, depsTokens), true)
    const revocado = await iniciarSesionConToken(tokenSesion, depsSesion)
    assert.deepEqual(revocado, { ok: false, status: 401 }, 'token revocado: 401')
    console.log('ok   token revocado: canje 401 sin cookie')

    // ── B) y C) Datos de QA por el MCP real ────────────────────────────────────
    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba m6 qa', depsTokens)
    const cliente = await conectar(url, token)
    // Cada llamada tiene tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación.
    const llamar = async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}) => {
      const pendiente = cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }) as Promise<Texto>
      const tope = new Promise<never>((_, rechazar) => setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000))
      const r = await Promise.race([pendiente, tope])
      return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) }
    }
    const confirmar = async (id: string) => llamar('propuestas', 'confirmar', { id })

    // C) primero el cliente de QA, porque la cotización lo necesita.
    const propCliente = await llamar('clientes', 'crear', { nombre: 'QA-IA-m6 Cliente de prueba', documento: 'QA-M6-900001' })
    assert.ok(propCliente.ok, propCliente.texto)
    const confCliente = await confirmar((propCliente.json as { propuestaId: string }).propuestaId)
    assert.ok(confCliente.ok, confCliente.texto)
    const clienteQa = (confCliente.json as { resultado: { clienteId: string } }).resultado.clienteId
    console.log('ok   cliente de QA creado por propuesta y confirmación')

    // Procedencia: el id del cliente debe venir de una búsqueda reciente del mismo usuario (clientes.buscar).
    const busqueda = await llamar('clientes', 'buscar', { texto: 'QA-IA-m6 Cliente' })
    assert.ok(busqueda.ok && (busqueda.json as { resultados: Array<{ id: string }> }).resultados.some((c) => c.id === clienteQa), 'clientes.buscar encuentra el cliente de QA')
    // Procedencia: los productos también vienen de catalogo.productos_buscar.
    const productos = await llamar('catalogo', 'productos_buscar', { texto: 'tablero' })
    assert.ok(productos.ok && (productos.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === SEMBRADO.productoTablero), 'catalogo.productos_buscar encuentra el tablero')
    const espacios = [{ tipoEspacio: 'cocina', nombre: 'Cocina QA-IA-m6', items: [{ productoId: SEMBRADO.productoTablero, cantidad: '2', precioUnitario: '1' }] }]
    const propCot = await llamar('cotizacion', 'crear_completa', { clienteId: clienteQa, nombreProyecto: 'QA-IA-m6 Cocina de prueba', espacios })
    assert.ok(propCot.ok, propCot.texto)
    const confCot = await confirmar((propCot.json as { propuestaId: string }).propuestaId)
    assert.ok(confCot.ok, confCot.texto)
    const proyectoQa = (confCot.json as { resultado: { proyectoId: string; espacioIds: string[] } }).resultado
    console.log('ok   cotización de QA creada y confirmada')

    // Inventario: qa.listar encuentra cliente y cotización (y sus ids vienen de una búsqueda: procedencia).
    const inventario = await llamar('qa', 'listar', {})
    assert.ok(inventario.ok, inventario.texto)
    const inv = inventario.json as { proyectos: Array<{ id: string }>; clientes: Array<{ id: string }> }
    assert.ok(inv.proyectos.some((p) => p.id === proyectoQa.proyectoId), 'qa.listar encuentra la cotización de QA')
    assert.ok(inv.clientes.some((c) => c.id === clienteQa), 'qa.listar encuentra el cliente de QA')
    console.log('ok   qa.listar encuentra cliente y cotización de QA')

    // C) cliente con proyecto: no se borra.
    const propClienteBorrarPronto = await llamar('qa', 'cliente_borrar', { clienteId: clienteQa })
    assert.equal(propClienteBorrarPronto.ok, false, 'cliente con cotización: la propuesta se rechaza')
    assert.match(propClienteBorrarPronto.texto, /proyecto/i)
    console.log('ok   cliente de QA con cotización: no se puede borrar (se rechaza la propuesta)')

    // B) borrar la cotización de QA (id de qa.listar) → propuesta → confirmar → filas borradas.
    const propBorrarCot = await llamar('qa', 'cotizacion_borrar', { cotizacionId: proyectoQa.proyectoId })
    assert.ok(propBorrarCot.ok, propBorrarCot.texto)
    const confBorrarCot = await confirmar((propBorrarCot.json as { propuestaId: string }).propuestaId)
    assert.ok(confBorrarCot.ok, confBorrarCot.texto)
    const cuentaProyecto = (await raw`SELECT count(*)::int AS n FROM proyectos WHERE id = ${proyectoQa.proyectoId}`)[0].n
    const cuentaEspacios = (await raw`SELECT count(*)::int AS n FROM espacio_variantes WHERE proyecto_id = ${proyectoQa.proyectoId}`)[0].n
    const cuentaItems = (await raw`SELECT count(*)::int AS n FROM items_variante WHERE variante_id = ${proyectoQa.espacioIds[0]}`)[0].n
    assert.equal(cuentaProyecto, 0, 'la cotización de QA ya no existe')
    assert.equal(cuentaEspacios, 0, 'sus espacios ya no existen')
    assert.equal(cuentaItems, 0, 'sus ítems ya no existen')
    console.log('ok   qa.cotizacion_borrar: cotización, espacios e ítems borrados por id')

    // B) una cotización sin marca NO se borra.
    const reales = await llamar('qa', 'cotizacion_borrar', { cotizacionId: '00000000-0000-4000-8000-000000000999' })
    assert.equal(reales.ok, false, 'un id inexistente se rechaza en proponer')
    const sembrada = await raw`SELECT id, nombre_proyecto FROM proyectos LIMIT 1`
    if (sembrada.length) {
      const intento = await llamar('qa', 'cotizacion_borrar', { cotizacionId: sembrada[0].id })
      assert.equal(intento.ok, false, `una cotización sin marca (${sembrada[0].nombre_proyecto}) no se propone para borrar`)
      const sigue = (await raw`SELECT count(*)::int AS n FROM proyectos WHERE id = ${sembrada[0].id}`)[0].n
      assert.equal(sigue, 1, 'la cotización sin marca sigue en la base')
      console.log('ok   cotización sin marca: no se puede borrar y sigue en la base')
    }

    // C) borrar el cliente de QA ahora que no tiene proyectos.
    const propClienteBorrar = await llamar('qa', 'cliente_borrar', { clienteId: clienteQa })
    assert.ok(propClienteBorrar.ok, propClienteBorrar.texto)
    const confClienteBorrar = await confirmar((propClienteBorrar.json as { propuestaId: string }).propuestaId)
    assert.ok(confClienteBorrar.ok, confClienteBorrar.texto)
    const cuentaCliente = (await raw`SELECT count(*)::int AS n FROM clientes WHERE id = ${clienteQa}`)[0].n
    assert.equal(cuentaCliente, 0, 'el cliente de QA ya no existe')
    console.log('ok   qa.cliente_borrar: cliente de QA borrado tras quedar sin proyectos')

    // C) un cliente real sembrado no se puede borrar.
    const realBorrar = await llamar('qa', 'cliente_borrar', { clienteId: SEMBRADO.clienteGarcia })
    assert.equal(realBorrar.ok, false, 'un cliente real no se propone para borrar')
    const sigueReal = (await raw`SELECT count(*)::int AS n FROM clientes WHERE id = ${SEMBRADO.clienteGarcia}`)[0].n
    assert.equal(sigueReal, 1, 'el cliente real sigue en la base')
    console.log('ok   cliente real: no se puede borrar y sigue en la base')

    await cliente.close().catch(() => {})
    console.log('m6-qa-sesion: completo')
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
