// lib/mcp/composicion.ts
// Cableado de la gestión de tokens MCP (alta, lista y revocación desde app/api/asistente/tokens-mcp). El servidor
// MCP en sí está en lib/ops/adaptadores/mcp.ts y su cableado en lib/ops/composicion.ts.
import type { DepsTokensMcp } from './tokens'
import { repositorioTokensMcp } from './repositorio-tokens'

const ahora = () => new Date()

export const depsTokensMcp: DepsTokensMcp = { repo: repositorioTokensMcp, ahora }
