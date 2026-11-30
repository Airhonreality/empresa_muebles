import { manejarMcpOps } from '@/lib/ops/adaptadores/mcp'
import { depsMcpOpsProduccion } from '@/lib/ops/composicion'

// Servidor MCP (Streamable HTTP, sin estado) sobre el registro lib/ops. La autenticación es el Bearer token personal
// del usuario; no usa la cookie de sesión del ERP. Sin token válido responde 401 sin ejecutar nada.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export const POST = (request: Request) => manejarMcpOps(request, depsMcpOpsProduccion)
export const GET = (request: Request) => manejarMcpOps(request, depsMcpOpsProduccion)
export const DELETE = (request: Request) => manejarMcpOps(request, depsMcpOpsProduccion)
