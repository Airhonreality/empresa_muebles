// lib/ops/adaptadores/mcp.ts
// Adaptador MCP sobre el registro lib/ops (plan MCP axiomático §3.3, M3). Expone TRES herramientas fijas, con el
// SDK oficial de MCP (McpServer.registerTool, API verificada en node_modules/@modelcontextprotocol/sdk 1.32.2):
//   dominios()                               -> dominios que el token puede usar
//   operaciones(dominio)                     -> operaciones del dominio, con el JSON Schema de sus argumentos
//   ejecutar(dominio, operacion, argumentos) -> lectura: datos; escritura: PROPUESTA (no se aplica hasta confirmar)
// Este archivo NO conoce operaciones concretas: todo sale de lib/ops (lo compartido está en comun.ts).
//
// Orden en cada petición HTTP (sin estado: un servidor MCP nuevo por petición):
//   1. Bearer token: sin token, inválido, revocado, vencido o de usuario inactivo -> 401 (no se ejecuta nada).
//   2. Límite de 60 peticiones por token y minuto -> 429 con Retry-After.
//   3. El alcance de dominios del token (D-G) filtra lo que se lista y lo que se ejecuta.
import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { SesionEmpleado } from '../../auth/session'
import { verificarTokenMcp, type DepsVerificacionMcp } from '../../mcp/tokens'
import { LIMITE_PETICIONES_POR_MINUTO, segundosHastaSiguienteVentana, ventanaDeMinuto, type RepositorioLimiteMcp } from '../../mcp/limites'
import type { DepsOps } from '../ejecutar'
import { ok, ejecutarOperacion, dominiosVisibles, operacionesVisibles, type Resultado } from './comun'

export interface DepsAdaptadorMcp {
  /** Verificación del token (repositorio de tokens, reloj y carga de usuario). */
  tokens: DepsVerificacionMcp
  /** Contador de peticiones por token y minuto. */
  limite: RepositorioLimiteMcp
  /** Núcleo: base, transacciones, propuestas, procedencia y registro. */
  nucleo: DepsOps
  /** Crea la conversación donde se guardan las propuestas de una petición MCP. Solo se llama al proponer. */
  crearConversacion: (usuarioId: string, titulo: string) => Promise<string>
  ahora: () => Date
}

/** Título fijo de las conversaciones creadas por MCP: "Solicitud MCP — AAAA-MM-DD" (fecha de Bogotá). */
export function tituloSolicitudMcp(ahora: Date): string {
  const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora)
  return `Solicitud MCP — ${fecha}`
}

const MENSAJE_NO_AUTORIZADO = 'Token MCP inválido, revocado o ausente.'
const DOMINIO = z.string().trim().min(1).max(60)

/** Construye el servidor MCP de una petición con sus tres herramientas, acotadas a la sesión y al token. */
function construirServidor(sesion: SesionEmpleado, dominios: readonly string[] | null, deps: DepsAdaptadorMcp): McpServer {
  const servidor = new McpServer({ name: 'veta-erp', version: '2.0.0' })
  const conversacion: { id: Promise<string> | null } = { id: null }
  const texto = (r: Resultado) => ({ isError: r.esError, content: [{ type: 'text' as const, text: r.texto }] })
  const conversacionDeLaPeticion = () => {
    conversacion.id ??= deps.crearConversacion(sesion.usuarioId, tituloSolicitudMcp(deps.ahora()))
    return conversacion.id
  }

  servidor.registerTool(
    'dominios',
    { description: 'Lista los dominios del ERP a los que tienes acceso. Empieza por aquí.' },
    async () => texto(ok(JSON.stringify(dominiosVisibles(sesion, 'mcp', { dominios })))),
  )
  servidor.registerTool(
    'operaciones',
    {
      description: 'Lista las operaciones de un dominio, con su tipo y el JSON Schema de sus argumentos.',
      inputSchema: { dominio: DOMINIO.describe('Nombre del dominio devuelto por dominios.') },
    },
    async ({ dominio }) => texto(ok(JSON.stringify(operacionesVisibles(dominio, sesion, 'mcp', { dominios })))),
  )
  servidor.registerTool(
    'ejecutar',
    {
      description:
        'Ejecuta una operación. Las lecturas devuelven datos. Las escrituras devuelven una PROPUESTA: no se aplican hasta que se confirman con ejecutar("propuestas", "confirmar", { id }).',
      inputSchema: {
        dominio: DOMINIO,
        operacion: z.string().trim().min(1).max(60),
        argumentos: z.record(z.string(), z.unknown()).optional().describe('Argumentos de la operación según operaciones(dominio).'),
      },
    },
    async ({ dominio, operacion, argumentos }) =>
      texto(
        await ejecutarOperacion({
          nombre: `${dominio}.${operacion}`,
          argumentos,
          sesion,
          superficie: 'mcp',
          alcance: { dominios },
          nucleo: deps.nucleo,
          conversacion: conversacionDeLaPeticion,
        }),
      ),
  )
  return servidor
}

/** Respuesta 401 sin detalle del motivo (token ausente, inválido, revocado, vencido o usuario inactivo). */
function respuesta401(): Response {
  return new Response(JSON.stringify({ error: MENSAJE_NO_AUTORIZADO }), {
    status: 401,
    headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer', 'Cache-Control': 'no-store' },
  })
}

function respuesta429(segundos: number): Response {
  return new Response(JSON.stringify({ error: 'Demasiadas peticiones para este token. Espera un minuto.' }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(segundos), 'Cache-Control': 'no-store' },
  })
}

/** Extrae el token del encabezado Authorization: Bearer <token>. null si no viene o está mal formado. */
export function tokenDeCabecera(request: Request): string | null {
  const cabecera = request.headers.get('authorization')
  if (!cabecera) return null
  const m = /^Bearer\s+(\S+)$/i.exec(cabecera.trim())
  return m ? m[1] : null
}

/** Atiende una petición MCP. Ver el orden de seguridad al inicio del archivo. */
export async function manejarMcpOps(request: Request, deps: DepsAdaptadorMcp): Promise<Response> {
  const token = tokenDeCabecera(request)
  if (!token) return respuesta401()
  const alcance = await verificarTokenMcp(token, deps.tokens)
  if (!alcance) return respuesta401()

  const peticiones = await deps.limite.incrementar(alcance.tokenId, ventanaDeMinuto(deps.ahora()))
  if (peticiones > LIMITE_PETICIONES_POR_MINUTO) return respuesta429(segundosHastaSiguienteVentana(deps.ahora()))

  const servidor = construirServidor(alcance.sesion, alcance.dominios, deps)
  const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await servidor.connect(transporte)
  return transporte.handleRequest(request)
}
