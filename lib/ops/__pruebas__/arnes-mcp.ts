// Arnés de las pruebas de integración que escriben por MCP. Levanta el manejador MCP real (adaptadores/mcp) en un
// servidor HTTP local, con el mismo puente que usa producción, y da dos operaciones: `llamar` (una llamada a
// `ejecutar` con tiempo límite) y `escribir` (propone, confirma y devuelve la salida ya ejecutada).
// El token cambia cada 40 llamadas: el límite es de 60 por minuto y por token.
// Requisito: DATABASE_URL apuntando a la base efímera ANTES de llamar a abrirArnesMcp (la app la lee al cargarse),
// y la base ya sembrada (lib/db/__pruebas__/m2-datos.ts). Cada prueba cierra su arnés en el finally.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { SEMBRADO } from '../../db/__pruebas__/m2-datos'

export type Resultado = { ok: boolean; texto: string; json: unknown }
export type Escritura = { ok: boolean; texto: string; salida: Record<string, unknown> }

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }

const LLAMADAS_POR_TOKEN = 40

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

async function conectar(url: URL, token: string, nombre: string): Promise<Client> {
  const cliente = new Client({ name: nombre, version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

export async function abrirArnesMcp(nombre: string) {
  // Imports tardíos: la app lee DATABASE_URL al cargarse, así que la base efímera debe estar fijada antes.
  const { manejarMcpOps } = await import('../adaptadores/mcp')
  const { depsMcpOpsProduccion } = await import('../composicion')
  const { crearTokenMcp } = await import('../../mcp/tokens')
  const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
  const { OPERACIONES } = await import('../registro')
  const { OPERACIONES_FICHA } = await import('../entidades/ficha')
  const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

  const operaciones = [...new Map([...OPERACIONES, ...OPERACIONES_FICHA].map((o) => [o.nombre, o])).values()]
  const deps = { ...depsMcpOpsProduccion, nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones } }
  const servidor = createServer()
  servidor.on('request', (req, res) => {
    puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
      res.statusCode = 500
      res.end(String(e))
    })
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

  let cliente: Client | null = null
  let sesiones = 0
  let usadas = 0
  async function clienteActual(): Promise<Client> {
    if (!cliente || usadas >= LLAMADAS_POR_TOKEN) {
      if (cliente) await cliente.close().catch(() => {})
      sesiones += 1
      const { token } = await crearTokenMcp(SEMBRADO.usuario, `prueba ${nombre} ${sesiones}`, depsTokens)
      cliente = await conectar(url, token, `prueba-${nombre}`)
      usadas = 0
    }
    usadas += 1
    return cliente
  }

  /** Una llamada a `ejecutar` con tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación. */
  async function llamar(dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Resultado> {
    const c = await clienteActual()
    let temporizador: NodeJS.Timeout | undefined
    const tope = new Promise<never>((_, rechazar) => {
      temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
    })
    try {
      const r = (await Promise.race([c.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }), tope])) as Texto
      return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : (JSON.parse(r.content[0].text) as unknown) }
    } finally {
      clearTimeout(temporizador)
    }
  }

  /**
   * Propone y confirma una escritura: devuelve la salida de la operación, o el motivo del rechazo. Por defecto es de la
   * ficha; las de otro dominio (p. ej. 'catalogo' para productos) pasan el dominio como tercer argumento.
   */
  async function escribir(operacion: string, argumentos: Record<string, unknown>, dominio = 'ficha'): Promise<Escritura> {
    const propuesta = await llamar(dominio, operacion, argumentos)
    if (!propuesta.ok) return { ok: false, texto: propuesta.texto, salida: {} }
    const propuestaId = (propuesta.json as { propuestaId: string }).propuestaId
    const confirmacion = await llamar('propuestas', 'confirmar', { id: propuestaId })
    if (!confirmacion.ok) return { ok: false, texto: confirmacion.texto, salida: {} }
    const cuerpo = confirmacion.json as { estado: string; resultado: Record<string, unknown> | null }
    if (cuerpo.estado !== 'ejecutada' || cuerpo.resultado === null) {
      return { ok: false, texto: `la propuesta no quedó ejecutada (estado ${cuerpo.estado})`, salida: {} }
    }
    return { ok: true, texto: confirmacion.texto, salida: cuerpo.resultado }
  }

  async function cerrar() {
    if (cliente) await cliente.close().catch(() => {})
    // Cerrar conexiones keep-alive antes de cerrar el servidor: si no, server.close() espera para siempre.
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
  }

  return { llamar, escribir, cerrar, sesiones: () => sesiones }
}

/** postgres.js puede devolver jsonb ya parseado o como texto: se normaliza a objeto. */
export const aJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v)
