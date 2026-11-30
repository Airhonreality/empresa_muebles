// Gate de ruta para /erp/** (D-08b, F10 2026-08-15). Antes de esto no existía
// ningún middleware.ts: cualquiera con la URL del preview tenía acceso de
// facto al ERP. Corre en Edge runtime — no toca la base de datos, solo
// desella la cookie de sesión (unsealData de iron-session, misma password
// que erpSessionOptions en lib/auth/session.ts) para confirmar que hay un
// usuarioId válido.
import { NextResponse, type NextRequest } from 'next/server'
import { unsealData } from 'iron-session'

const SESSION_SECRET = process.env.SESSION_SECRET
const ERP_COOKIE_NAME = 'veta_erp_session'

interface ErpSessionShape {
  usuarioId: string | null
}

// Rutas /api cubiertas por el matcher (hoy solo el long-poll de reactividad). Para estas, un
// rechazo es 401 JSON y no redirección a /erp/login: un fetch() de cliente no sigue una
// redirección HTML de forma útil.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const esApi = pathname.startsWith('/api/')
  const rechazar = () =>
    esApi
      ? NextResponse.json({ error: 'No autorizado' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
      : NextResponse.redirect(new URL('/erp/login', request.url))

  if (pathname === '/erp/login' || pathname.startsWith('/erp/login/')) {
    return NextResponse.next()
  }

  if (!SESSION_SECRET) {
    // Mismo patrón "sin fallback" que lib/auth/session.ts: si falta el secreto,
    // no se abre la puerta por accidente — se bloquea todo lo cubierto por el matcher.
    return rechazar()
  }

  const cookie = request.cookies.get(ERP_COOKIE_NAME)?.value
  if (!cookie) {
    return rechazar()
  }

  try {
    const session = await unsealData<ErpSessionShape>(cookie, { password: SESSION_SECRET })
    if (!session.usuarioId) {
      return rechazar()
    }
  } catch {
    return rechazar()
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/erp/:path*', '/api/reactividad/:path*'],
}
