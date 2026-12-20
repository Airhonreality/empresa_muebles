// lib/ops/composicion.ts
// Cableado real del núcleo lib/ops para las rutas de app/api/** (solo producción). Une el registro con la base
// (Drizzle), las transacciones, el repositorio de tokens MCP y el contador de límite. Los tests usan los
// repositorios en memoria o la base efímera, nunca este archivo.
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { DepsOps } from './ejecutar'
import { OPERACIONES } from './registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from './repositorio'
import type { DepsAdaptadorMcp } from './adaptadores/mcp'
import { cargarUsuarioEmpleado, repositorioLimiteMcp, repositorioTokensMcp } from '../mcp/repositorio-tokens'
import { almacenR2 } from '../r2/persistir'

const ahora = () => new Date()

export const depsOpsProduccion: DepsOps = {
  ex: db,
  transaccion: (fn) => db.transaction(fn),
  ahora,
  propuestas: repositorioPropuestasDrizzle,
  procedencia: repositorioProcedenciaDrizzle,
  operaciones: OPERACIONES,
  archivos: almacenR2,
}

/** Conversación nueva para las propuestas de una petición MCP. El título va como primer mensaje del usuario. */
async function crearConversacionMcp(usuarioId: string, titulo: string): Promise<string> {
  const [fila] = await db.insert(s.conversacionesAsistente).values({ usuarioId }).returning({ id: s.conversacionesAsistente.id })
  await db.insert(s.mensajesAsistente).values({ conversacionId: fila.id, rol: 'usuario', contenido: titulo })
  return fila.id
}

export const depsMcpOpsProduccion: DepsAdaptadorMcp = {
  tokens: { repo: repositorioTokensMcp, ahora, cargarUsuario: cargarUsuarioEmpleado },
  limite: repositorioLimiteMcp,
  nucleo: depsOpsProduccion,
  crearConversacion: crearConversacionMcp,
  ahora,
}
