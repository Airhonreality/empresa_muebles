import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireSesionEmpleado } from '@/lib/auth/session'
import { resolverPropuestaUi } from '@/lib/ops/adaptadores/ui'
import { depsOpsProduccion } from '@/lib/ops/composicion'
import { ErrorOperacion } from '@/lib/ops/errores'

export const dynamic = 'force-dynamic'

const MENSAJE_SIN_SESION = 'Inicia sesión en el ERP para usar el asistente.'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await requireSesionEmpleado()
  if (!sesion) return NextResponse.json({ error: MENSAJE_SIN_SESION }, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'propuestaId inválido' }, { status: 400 })
  const cuerpo = (await request.json().catch(() => null)) as { accion?: unknown } | null
  const accion = cuerpo?.accion
  if (accion !== 'confirmar' && accion !== 'cancelar') return NextResponse.json({ error: 'Acción inválida' }, { status: 400 })
  try {
    const r = await resolverPropuestaUi(accion, id, sesion, depsOpsProduccion)
    return NextResponse.json(r, { status: 200 })
  } catch (error) {
    if (error instanceof ErrorOperacion) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[asistente] error al resolver una propuesta', error instanceof Error ? error.name : 'desconocido')
    return NextResponse.json({ error: 'No se pudo resolver la propuesta.' }, { status: 500 })
  }
}
