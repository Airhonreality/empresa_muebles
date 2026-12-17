import type { Metadata } from 'next'
import Link from 'next/link'
import {
  leerVersionPublica,
} from '@/lib/data/actions/public'
import { componerPropuestaPublica } from '@/lib/propuesta/componer-propuesta-publica'
import { hidratarClientePropuestaPorId } from '@/lib/propuesta/hidratacion-cliente'
import { compararVersiones } from '@/lib/propuesta/diff-versiones'
import { listarVersionesPublicas } from '@/lib/propuesta/versiones-publicas'
import { PropuestaPublicaClient } from './PropuestaPublicaClient'
import { SelectorVersionesPublicas } from './SelectorVersionesPublicas'
import { ComparacionVersionesPublica } from './ComparacionVersionesPublica'

// Server Component (auditoría 2026-08-15, A4): antes 'use client' con store de datos (retirado) (leía el
// snapshot completo del ERP — de cualquier proyecto, no solo el de este link — y filtraba
// client-side). Ahora trae solo los datos de ESTE proyecto, ya proyectados a campos públicos
// (R2 disenio_F08_propuesta_publica.md: sin id interno/costo/margen/proveedorId del catálogo),
// vía leerVersionPublica (lib/data/actions/public.ts).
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
  searchParams: Promise<{ preview?: string; version?: string; comparar?: string }>
}

/** `?comparar=A-B` -> { a, b }. Null si el formato no es dos números de versión distintos. */
function parsearComparar(valor: string | undefined): { a: number; b: number } | null {
  const m = /^(\d+)-(\d+)$/.exec(valor ?? '')
  if (!m) return null
  const a = Number(m[1])
  const b = Number(m[2])
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < 1 || a === b) return null
  return { a, b }
}

export default async function PropuestaPublicaPage({ params, searchParams }: PageProps) {
  const { proyectoId } = await params
  const sp = await searchParams

  // F4 (O1): lista pública de versiones (número, fecha, total). Ascendente: la última es la vigente.
  // Control de versiones amigable (2026-09-11): el empleado necesita ver "cómo quedaría" sin
  // ensuciar el histórico (preview, nunca se guarda) o revisar una versión pasada puntual
  // (version=N) antes de decidir si la elimina — sin esto, la única vista posible era siempre
  // "la última publicada", que no alcanza para el flujo de control de calidad pedido.
  // La vista previa sin publicar NO vive aquí: el parámetro ?preview ya no se atiende en la ruta pública
  // (cambio de comportamiento, 2026-11-25). Ahora es /erp/vista-previa-propuesta/[proyectoId], con sesión.
  // H-4 (opción 1 del director): primero se lee la versión (solo lectura), después se hidrata por id
  // y se compone. El cliente nunca sale del snapshot: se lee del proyecto en base (t-167 / G2).
  const versiones = await listarVersionesPublicas(proyectoId)
  const vigente = versiones.length > 0 ? versiones[versiones.length - 1].version : null

  // F4 (O1): modo ?comparar=A-B. Diff puro entre dos snapshots publicados; si alguna versión no existe,
  // cae a la vista normal.
  const comparar = parsearComparar(sp.comparar)
  if (comparar && vigente !== null) {
    const [antes, despues] = await Promise.all([
      leerVersionPublica(proyectoId, comparar.a),
      leerVersionPublica(proyectoId, comparar.b),
    ])
    if (antes && despues) {
      return (
        <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_var(--color-bg-alt)_0%,_var(--color-bg-paper)_40%,_var(--color-bg-paper)_100%)]">
          <div className="mx-auto flex w-full max-w-3xl min-w-0 justify-end px-4 pt-6 sm:px-6">
            <SelectorVersionesPublicas proyectoId={proyectoId} versiones={versiones} vigente={vigente} activa={comparar.b} />
          </div>
          <ComparacionVersionesPublica
            proyectoId={proyectoId}
            a={comparar.a}
            b={comparar.b}
            vigente={vigente}
            diff={compararVersiones(antes, despues)}
          />
        </div>
      )
    }
  }

  let snapshot: Awaited<ReturnType<typeof leerVersionPublica>>
  const versionPedida = sp.version ? Number(sp.version) : null

  if (sp.version) {
    snapshot = versionPedida !== null && Number.isFinite(versionPedida)
      ? await leerVersionPublica(proyectoId, versionPedida)
      : null
  } else {
    snapshot = await leerVersionPublica(proyectoId)
  }

  const data = snapshot
    ? componerPropuestaPublica(snapshot, await hidratarClientePropuestaPorId({ proyectoId }))
    : null

  if (!data) {
    // D7: un link ?version=N puede apuntar a una versión que se retiró. Estado propio, no un error.
    if (sp.version && vigente !== null) {
      return (
        <div className="mx-auto max-w-2xl px-6 py-24 text-center">
          <p className="text-text-muted">La versión solicitada ya no está disponible.</p>
          <p className="mt-4">
            <Link className="underline" href={`/propuesta/${proyectoId}`}>Ver la propuesta vigente</Link>
          </p>
        </div>
      )
    }
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <p className="text-text-muted">Propuesta no encontrada.</p>
      </div>
    )
  }

  // Versión mostrada: la pedida con ?version=N, o la vigente si no hay parámetro.
  const activa = versionPedida !== null && Number.isFinite(versionPedida) ? versionPedida : vigente

  return (
    <PropuestaPublicaClient
      data={data}
      navVersiones={{ versiones, vigente, activa }}
    />
  )
}
