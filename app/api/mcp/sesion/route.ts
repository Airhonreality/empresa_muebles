import { NextResponse } from 'next/server'
import { getErpSession, type SesionEmpleado } from '@/lib/auth/session'
import { tokenDeCabecera } from '@/lib/ops/adaptadores/mcp'
import { iniciarSesionConToken } from '@/lib/mcp/sesion-web'
import { depsSesionWebProduccion } from '@/lib/mcp/composicion'

// Puerta trasera de inicio de sesión en el navegador con el token MCP (lib/mcp/sesion-web.ts).
// POST con `Authorization: Bearer <token>`. Escribe la misma cookie de sesión del ERP que el login con contraseña.
// Sin token válido: 401 y no se escribe ninguna cookie.
export const dynamic = 'force-dynamic'

const SIN_CACHE = { 'Cache-Control': 'no-store' }

async function guardarSesionErp(sesion: SesionEmpleado): Promise<void> {
  const session = await getErpSession()
  session.usuarioId = sesion.usuarioId
  session.personaId = sesion.personaId
  session.nombre = sesion.nombre
  session.email = sesion.email
  session.rol = sesion.rol
  await session.save()
}

export async function POST(request: Request) {
  const r = await iniciarSesionConToken(tokenDeCabecera(request), depsSesionWebProduccion(guardarSesionErp))
  if (!r.ok && r.status === 429) {
    return NextResponse.json(
      { error: 'Demasiadas peticiones para este token. Espera un minuto.' },
      { status: 429, headers: { ...SIN_CACHE, 'Retry-After': String(r.segundosReintento) } },
    )
  }
  if (!r.ok) {
    return NextResponse.json({ error: 'Token MCP inválido, revocado o ausente.' }, { status: 401, headers: { ...SIN_CACHE, 'WWW-Authenticate': 'Bearer' } })
  }
  return NextResponse.json({ ok: true, usuario: r.usuario }, { status: 200, headers: SIN_CACHE })
}
