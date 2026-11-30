// Long-poll de reactividad del ERP (t-132). Va por GET y no por server action: Next encola las server
// actions en serie, y un ciclo de espera bloqueaba las escrituras del mismo navegador. Ver
// lib/data/longpoll.ts. Duración propia: MAX_WAIT_MS (20 s) más margen.
import { NextResponse, type NextRequest } from 'next/server'
import { longPollVersionAction } from '@/lib/data/longpoll'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 25

export async function GET(request: NextRequest) {
  const version = request.nextUrl.searchParams.get('version') ?? ''
  try {
    const result = await longPollVersionAction(version)
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('Long-poll de reactividad falló en el servidor', err)
    return NextResponse.json({ error: 'long-poll no disponible' }, { status: 500 })
  }
}
