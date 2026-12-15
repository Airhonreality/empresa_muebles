import Link from 'next/link'

// F4 (O1): helpers de versiones de la propuesta pública y banda de aviso. Solo número, fecha y total.
// Sin nombre interno. El selector vive en SelectorVersionesPublicas.tsx (barra sticky).

export function fechaVersion(iso: string): string {
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return ''
  return fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' })
}

export function rutaPropuesta(proyectoId: string, query?: Record<string, string | number>): string {
  const base = `/propuesta/${proyectoId}`
  if (!query) return base
  const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))
  return `${base}?${params.toString()}`
}

interface AvisoVersionNoVigenteProps {
  proyectoId: string
  /** Número de la versión vigente (la más reciente), o null si nunca se publicó. */
  vigente: number | null
  /** Número de la versión que se está mostrando, o null si se muestra la vigente. */
  activa: number | null
}

/** Banda de aviso cuando la versión mostrada no es la vigente. No se muestra si coinciden. */
export function AvisoVersionNoVigente({ proyectoId, vigente, activa }: AvisoVersionNoVigenteProps) {
  if (vigente === null || activa === null || activa === vigente) return null
  return (
    <div role="status" className="border-b border-gold-500/40 bg-bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3 text-sm text-text-heading">
        <p className="min-w-0 break-words">
          Estás viendo la versión {activa}. La vigente es la {vigente}.
        </p>
        <Link
          href={rutaPropuesta(proyectoId)}
          className="inline-flex min-h-11 items-center font-medium text-gold-600 underline underline-offset-2"
        >
          Ver vigente
        </Link>
      </div>
    </div>
  )
}
