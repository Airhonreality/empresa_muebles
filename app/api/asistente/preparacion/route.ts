import { NextResponse } from 'next/server'
import { requireSesionEmpleado } from '@/lib/auth/session'
import { preparacionHttp } from '@/lib/asistente/preparacion'
import { depsConfiguracion } from '@/lib/asistente/composicion'

export const dynamic = 'force-dynamic'

export async function GET() {
  const sesion = await requireSesionEmpleado()
  const r = await preparacionHttp(sesion, depsConfiguracion.leer)
  return NextResponse.json(r.body, { status: r.status })
}
