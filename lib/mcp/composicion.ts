// lib/mcp/composicion.ts
// Cableado de la gestión de tokens MCP (alta, lista y revocación desde app/api/asistente/tokens-mcp) y del canje
// token → sesión web (app/api/mcp/sesion). El servidor MCP en sí está en lib/ops/adaptadores/mcp.ts y su cableado
// en lib/ops/composicion.ts.
import type { DepsTokensMcp, DepsVerificacionMcp } from './tokens'
import { verificarTokenMcp } from './tokens'
import { cargarUsuarioEmpleado, repositorioLimiteMcp, repositorioTokensMcp } from './repositorio-tokens'
import type { DepsSesionWeb } from './sesion-web'

const ahora = () => new Date()

export const depsTokensMcp: DepsTokensMcp = { repo: repositorioTokensMcp, ahora }

const depsVerificacionMcp: DepsVerificacionMcp = { repo: repositorioTokensMcp, ahora, cargarUsuario: cargarUsuarioEmpleado }

/** Dependencias del canje token → sesión web. `guardarSesion` lo pone la ruta (escribe la cookie del ERP). */
export function depsSesionWebProduccion(guardarSesion: DepsSesionWeb['guardarSesion']): DepsSesionWeb {
  return {
    verificar: (token) => verificarTokenMcp(token, depsVerificacionMcp),
    guardarSesion,
    limite: repositorioLimiteMcp,
    ahora,
  }
}
