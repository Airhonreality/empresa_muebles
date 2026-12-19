// Conexión compartida al MCP del ERP para las herramientas de QA (tests/qa). Usa el SDK oficial de MCP, el token de
// `.env.local` (VDO_MCP_TOKEN) y VDO_MCP_URL (por defecto, producción). El token nunca se imprime.
import { config } from 'dotenv'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

config({ path: '.env.local', quiet: true })

export const URL_MCP_POR_DEFECTO = 'https://www.vetadorada.co/api/mcp'

export interface ResultadoMcp {
  ok: boolean
  texto: string
  json: unknown
}

export interface ConexionMcp {
  /** Llama a `ejecutar(dominio, operacion, argumentos)`. Devuelve el texto y el JSON si no es error. */
  ejecutar(dominio: string, operacion: string, argumentos?: Record<string, unknown>): Promise<ResultadoMcp>
  /** Llama a una herramienta fija: `dominios` u `operaciones`. */
  herramienta(nombre: 'dominios' | 'operaciones', argumentos?: Record<string, unknown>): Promise<ResultadoMcp>
  cerrar(): Promise<void>
  url: string
}

type Respuesta = { isError?: boolean; content: Array<{ type: string; text?: string }> }

function traducir(r: unknown): ResultadoMcp {
  const { isError, content } = r as Respuesta
  const texto = content.map((c) => c.text ?? '').join('\n')
  let json: unknown = null
  if (!isError) {
    try {
      json = JSON.parse(texto)
    } catch {
      json = texto
    }
  }
  return { ok: !isError, texto, json }
}

export async function conectarMcp(): Promise<ConexionMcp> {
  const url = new URL(process.env.VDO_MCP_URL ?? URL_MCP_POR_DEFECTO)
  const token = process.env.VDO_MCP_TOKEN
  if (!token) throw new Error('Falta VDO_MCP_TOKEN en .env.local.')
  const cliente = new Client({ name: 'veta-qa', version: '1.0.0' })
  await cliente.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
  return {
    url: url.origin,
    async ejecutar(dominio, operacion, argumentos = {}) {
      return traducir(await cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }))
    },
    async herramienta(nombre, argumentos = {}) {
      return traducir(await cliente.callTool({ name: nombre, arguments: argumentos }))
    },
    async cerrar() {
      await cliente.close().catch(() => {})
    },
  }
}
