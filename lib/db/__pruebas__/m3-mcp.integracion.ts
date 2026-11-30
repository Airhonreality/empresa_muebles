// Flujo completo por el servidor MCP REAL (plan M3, pruebas obligatorias): HTTP de verdad (servidor Node local),
// cliente oficial del SDK de MCP, token personal válido, base efímera con las migraciones reales.
// Recorrido: clientes.buscar -> catalogo.productos_buscar -> cotizacion.crear_completa (propuesta) ->
// propuestas.confirmar -> filas por id en base. Además: segunda confirmación no escribe; token revocado -> 401;
// token con alcance de dominios no ejecuta fuera de su dominio.
// La app (lib/ops/composicion.ts) lee DATABASE_URL al cargarse, así que la base efímera se fija ANTES de importarla.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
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

/** Puente HTTP -> Request de Web para el manejador real. Así se prueba el mismo código que corre en la ruta. */
async function puente(manejador: (r: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse) {
  const cuerpo = req.method === 'GET' || req.method === 'DELETE' ? undefined : await leerCuerpo(req)
  const cabeceras = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v)
  const r = await manejador(new Request(`http://127.0.0.1${req.url ?? '/'}`, { method: req.method, headers: cabeceras, body: cuerpo ? new Uint8Array(cuerpo) : undefined }))
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function main() {
  const base = await crearBaseEfimera('m3mcp')
  // Fijar la base ANTES de importar la aplicación: lib/db/client.ts la toma de DATABASE_URL al cargarse.
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../../ops/adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../../ops/composicion')
    const { crearTokenMcp, revocarTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, depsMcpOpsProduccion), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba m3', depsTokens)
    const cliente = await conectar(url, token)

    const llamar = async (nombre: string, argumentos: Record<string, unknown>) => {
      const r = (await cliente.callTool({ name: nombre, arguments: argumentos })) as Texto
      return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) }
    }

    // 0) Las herramientas fijas y el registro: tres herramientas, dominios del token.
    const herramientas = await cliente.listTools()
    assert.deepEqual(herramientas.tools.map((t) => t.name).sort(), ['dominios', 'ejecutar', 'operaciones'])
    const dom = await llamar('dominios', {})
    assert.ok(dom.ok && (dom.json as Array<{ dominio: string }>).some((d) => d.dominio === 'cotizacion'), 'el token ve el dominio cotizacion')
    console.log('ok   tres herramientas fijas por el SDK real y dominios del token')

    // 1) Buscar cliente existente.
    const buscar = await llamar('ejecutar', { dominio: 'clientes', operacion: 'buscar', argumentos: { texto: 'garcia' } })
    assert.ok(buscar.ok, buscar.texto)
    const clienteId = (buscar.json as { resultados: Array<{ id: string }> }).resultados.find((c) => c.id === SEMBRADO.clienteGarcia)?.id
    assert.equal(clienteId, SEMBRADO.clienteGarcia, 'buscar cliente devuelve el cliente sembrado')
    console.log('ok   clientes.buscar por MCP devuelve el cliente')

    // 2) Productos del catálogo (procedencia por producto).
    const productos = await llamar('ejecutar', { dominio: 'catalogo', operacion: 'productos_buscar', argumentos: { texto: 'tablero' } })
    assert.ok(productos.ok, productos.texto)
    assert.ok((productos.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === SEMBRADO.productoTablero))

    // 3) Proponer la cotización: el precio que manda el modelo se ignora; el servidor lo toma del catálogo.
    const espacios = [
      { tipoEspacio: 'cocina', nombre: 'Cocina MCP', items: [{ productoId: SEMBRADO.productoTablero, cantidad: '2', precioUnitario: '1' }] },
    ]
    const propuesta = await llamar('ejecutar', { dominio: 'cotizacion', operacion: 'crear_completa', argumentos: { clienteId, nombreProyecto: 'Cocina MCP', espacios } })
    assert.ok(propuesta.ok, propuesta.texto)
    const propuestaJson = propuesta.json as { estado: string; propuestaId: string }
    assert.equal(propuestaJson.estado, 'pendiente')
    const enBaseAntes = await raw`SELECT count(*)::int AS n FROM proyectos WHERE nombre_proyecto = 'Cocina MCP'`
    assert.equal(enBaseAntes[0].n, 0, 'proponer no escribe la cotización')
    console.log('ok   proponer cotización por MCP: propuesta pendiente y ninguna fila escrita')

    // 4) Confirmar: filas por id.
    const confirmar = await llamar('ejecutar', { dominio: 'propuestas', operacion: 'confirmar', argumentos: { id: propuestaJson.propuestaId } })
    assert.ok(confirmar.ok, confirmar.texto)
    const confirmado = confirmar.json as { estado: string; sinCambios: boolean; resultado: { proyectoId: string; espacioIds: string[]; totalItems: number } }
    assert.equal(confirmado.estado, 'ejecutada')
    assert.equal(confirmado.sinCambios, false)
    const [proyecto] = await raw`SELECT id, cliente_id, nombre_proyecto FROM proyectos WHERE id = ${confirmado.resultado.proyectoId}`
    assert.ok(proyecto, 'el proyecto existe por id')
    assert.equal(proyecto.cliente_id, SEMBRADO.clienteGarcia)
    const [item] = await raw`SELECT precio_unitario, total_linea FROM items_variante WHERE variante_id = ${confirmado.resultado.espacioIds[0]} AND catalogo_id = ${SEMBRADO.productoTablero}`
    assert.ok(item, 'el ítem existe por id')
    assert.equal(Number(item.precio_unitario), 45000, 'precio del catálogo, no el del modelo')
    console.log('ok   confirmar por MCP: proyecto, espacio e ítem por id con precio del catálogo')

    // 5) Confirmar de nuevo: no escribe.
    const otra = await llamar('ejecutar', { dominio: 'propuestas', operacion: 'confirmar', argumentos: { id: propuestaJson.propuestaId } })
    assert.equal((otra.json as { sinCambios: boolean }).sinCambios, true)
    const cuentaProyectos = await raw`SELECT count(*)::int AS n FROM proyectos WHERE nombre_proyecto = 'Cocina MCP'`
    assert.equal(cuentaProyectos[0].n, 1, 'confirmar dos veces deja una sola cotización')
    console.log('ok   confirmar dos veces: no-op')

    // 6) Alcance por dominio: un token limitado a clientes no ejecuta cotización.
    const limitado = await crearTokenMcp(SEMBRADO.usuario, 'solo clientes', depsTokens)
    await raw`UPDATE tokens_mcp SET dominios = ${['clientes']} WHERE id = (SELECT id FROM tokens_mcp WHERE etiqueta = 'solo clientes')`
    const cliente2 = await conectar(url, limitado.token)
    const fuera = (await cliente2.callTool({ name: 'ejecutar', arguments: { dominio: 'finanzas', operacion: 'cuentas', argumentos: {} } })) as Texto
    assert.equal(fuera.isError, true, 'ejecutar fuera del alcance del token se rechaza')
    await cliente2.close()
    console.log('ok   token con alcance de dominios: ejecutar fuera de alcance se rechaza')

    // 7) Token revocado: 401 en la siguiente llamada.
    const fila = await raw`SELECT id, usuario_id FROM tokens_mcp WHERE etiqueta = 'prueba m3'`
    assert.equal(await revocarTokenMcp(fila[0].usuario_id, fila[0].id, depsTokens), true)
    await assert.rejects(conectar(url, token))
    const respuesta = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    assert.equal(respuesta.status, 401)
    console.log('ok   token revocado: 401')

    await cliente.close().catch(() => {})
    console.log('m3-mcp: completo')
  } finally {
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

async function conectar(url: URL, token: string): Promise<Client> {
  const cliente = new Client({ name: 'prueba-m3', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
