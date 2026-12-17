import { NextResponse } from 'next/server'
import { requireSesionEmpleado } from '@/lib/auth/session'
import { probarClaveHttp } from '@/lib/asistente/ruta'
import { depsPruebaClave } from '@/lib/asistente/composicion'

export const dynamic = 'force-dynamic'

/** POST: comprueba una clave con el proveedor sin guardarla. */
export async function POST(request: Request) {
  const sesion = await requireSesionEmpleado()
  const cuerpo = await request.json().catch(() => null)
  const r = await probarClaveHttp(sesion, cuerpo, depsPruebaClave)
  return NextResponse.json(r.body, { status: r.status })
}
