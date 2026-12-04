import type { Metadata } from 'next'
import {
  leerVersionPublica,
} from '@/lib/data/actions/public'
import { componerPropuestaPublica } from '@/lib/propuesta/componer-propuesta-publica'
import { hidratarClientePropuestaPorId } from '@/lib/propuesta/hidratacion-cliente'
import { PropuestaPublicaClient } from './PropuestaPublicaClient'

// Server Component (auditoría 2026-08-15, A4): antes 'use client' con store de datos (retirado) (leía el
// snapshot completo del ERP — de cualquier proyecto, no solo el de este link — y filtraba
// client-side). Ahora trae solo los datos de ESTE proyecto, ya proyectados a campos públicos
// (R2 disenio_F08_propuesta_publica.md: sin id interno/costo/margen/proveedorId del catálogo),
// vía obtenerPropuestaPublicaAction (lib/data/actions/public.ts).
export const dynamic = 'force-dynamic'

// F-08 es "público con link" (Roles: público con link, disenio_F08_propuesta_publica.md línea 3)
// — un enlace puntual compartido con un cliente, con UUID no adivinable (proyectos.id =
// uuid().defaultRandom()), no contenido para buscar en Google. noindex es defensa en
// profundidad, consistente con cómo ya se trata /cuenta y /erp.
export const metadata: Metadata = {
  title: 'Propuesta comercial — Veta Dorada',
  robots: { index: false, follow: false },
}

interface PageProps {
  params: Promise<{ proyectoId: string }>
  searchParams: Promise<{ preview?: string; version?: string }>
}

export default async function PropuestaPublicaPage({ params, searchParams }: PageProps) {
  const { proyectoId } = await params
  const sp = await searchParams

  // Control de versiones amigable (2026-09-11): el empleado necesita ver "cómo quedaría" sin
  // ensuciar el histórico (preview, nunca se guarda) o revisar una versión pasada puntual
  // (version=N) antes de decidir si la elimina — sin esto, la única vista posible era siempre
  // "la última publicada", que no alcanza para el flujo de control de calidad pedido.
  // La vista previa sin publicar NO vive aquí: el parámetro ?preview ya no se atiende en la ruta pública
  // (cambio de comportamiento, 2026-11-25). Ahora es /erp/vista-previa-propuesta/[proyectoId], con sesión.
  // H-4 (opción 1 del director): primero se lee la versión (solo lectura), después se hidrata por id
  // y se compone. El cliente nunca sale del snapshot: se lee del proyecto en base (t-167 / G2).
  let snapshot: Awaited<ReturnType<typeof leerVersionPublica>>

  if (sp.version) {
    const version = Number(sp.version)
    snapshot = Number.isFinite(version) ? await leerVersionPublica(proyectoId, version) : null
  } else {
    snapshot = await leerVersionPublica(proyectoId)
  }

  const data = snapshot
    ? componerPropuestaPublica(snapshot, await hidratarClientePropuestaPorId({ proyectoId }))
    : null

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <p className="text-text-muted">Propuesta no encontrada.</p>
      </div>
    )
  }

  return <PropuestaPublicaClient data={data} />
}
