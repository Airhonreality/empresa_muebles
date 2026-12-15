import Link from 'next/link'
import { formatCurrency } from '@/lib/utils/format'
import type { VersionPublicaResumen } from '@/lib/propuesta/versiones-publicas'

// F4 (O1): lista pública de versiones. Solo número, fecha, total y marca de vigente. Sin nombre interno.
// Diseño de tarjetas apiladas: en 390px cada versión ocupa una línea de ancho completo, sin scroll horizontal.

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

interface VersionesPublicasProps {
  proyectoId: string
  versiones: VersionPublicaResumen[]
  /** Número de la versión vigente (la más reciente), o null si nunca se publicó. */
  vigente: number | null
  /** Número de la versión que se está mostrando, o null si no aplica. */
  activa: number | null
}

export function VersionesPublicas({ proyectoId, versiones, vigente, activa }: VersionesPublicasProps) {
  if (versiones.length === 0 || vigente === null) return null

  const ascendentes = [...versiones].sort((a, b) => a.version - b.version)
  const descendentes = [...ascendentes].reverse()
  // Cambios consecutivos (N-1 -> N). Cualquier par A-B funciona en la URL; la UI ofrece los consecutivos.
  const pares = ascendentes.slice(1).map((v, i) => ({ desde: ascendentes[i].version, hasta: v.version }))
  const noVigente = activa !== null && activa !== vigente

  return (
    <section aria-label="Versiones de la propuesta" className="mx-auto w-full max-w-3xl min-w-0 px-4 pt-6 sm:px-6">
      {noVigente ? (
        <div role="status" className="mb-4 rounded-xl border border-gold-500/40 bg-bg-paper px-4 py-3 text-sm text-text-heading">
          <p className="font-medium">Esta no es la versión vigente.</p>
          <p className="mt-1 break-words text-text-muted">
            Estás viendo la versión {activa}. La versión vigente es la {vigente}.{' '}
            <Link href={rutaPropuesta(proyectoId)} className="font-medium text-gold-600 underline underline-offset-2">
              Ver versión vigente
            </Link>
          </p>
        </div>
      ) : null}

      <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Versiones de esta propuesta</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {descendentes.map((v) => {
          const esVigente = v.version === vigente
          const esActiva = v.version === activa
          const href = esVigente && activa === null ? rutaPropuesta(proyectoId) : rutaPropuesta(proyectoId, { version: v.version })
          return (
            <li key={v.version} className="min-w-0">
              <Link
                href={href}
                aria-current={esActiva ? 'true' : undefined}
                className={`flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border px-4 py-3 transition-colors ${
                  esActiva ? 'border-gold-500 bg-bg-paper' : 'border-border-subtle bg-bg-paper hover:border-gold-500/60'
                }`}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium text-text-heading">
                  Versión {v.version}
                  {esVigente ? (
                    <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] uppercase tracking-[0.12em] text-gold-600">
                      Vigente
                    </span>
                  ) : null}
                </span>
                <span className="text-sm text-text-muted">{fechaVersion(v.publicadaEn)}</span>
                <span className="font-display text-lg text-text-heading">{v.total === null ? '—' : formatCurrency(v.total)}</span>
              </Link>
            </li>
          )
        })}
      </ul>

      {pares.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Cambios entre versiones</p>
          <ul className="mt-2 flex flex-col gap-2">
            {pares.map((p) => (
              <li key={`${p.desde}-${p.hasta}`} className="min-w-0">
                <Link
                  href={rutaPropuesta(proyectoId, { comparar: `${p.desde}-${p.hasta}` })}
                  className="block rounded-xl border border-dashed border-border-subtle px-4 py-2.5 text-sm text-text-heading hover:border-gold-500/60 break-words"
                >
                  Qué cambió de la versión {p.desde} a la versión {p.hasta}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
