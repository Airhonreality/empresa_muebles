// Long-poll de reactividad del ERP (t-132). Va por GET y no por server action: Next encola las server
// actions en serie, y un ciclo de espera de hasta 20 s bloqueaba las escrituras del mismo navegador.
// La autorización no se repite aquí: longPollVersionAction está envuelta con protegerAccion
// (permiso erp:acceso), así que sin sesión o sin permiso lanza y esta ruta responde 401 o 403.
import { NextResponse, type NextRequest } from 'next/server'
import { longPollVersionAction } from '@/lib/data/actions/longpoll'
import { NoAutenticadoError, NoAutorizadoError } from '@/lib/auth/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// MAX_WAIT_MS (20 s) más margen. Ver lib/data/actions/longpoll.ts.
export const maxDuration = 25

const SIN_CACHE = { 'Cache-Control': 'no-store' }

export async function GET(request: NextRequest) {
  const version = request.nextUrl.searchParams.get('version') ?? ''
  try {
    const result = await longPollVersionAction(version, request.signal)
    return NextResponse.json(result, { headers: SIN_CACHE })
  } catch (err) {
    if (err instanceof NoAutenticadoError) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401, headers: SIN_CACHE })
    }
    if (err instanceof NoAutorizadoError) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403, headers: SIN_CACHE })
    }
    console.error('Long-poll de reactividad falló en el servidor', err)
    return NextResponse.json({ error: 'long-poll no disponible' }, { status: 500, headers: SIN_CACHE })
  }
}
