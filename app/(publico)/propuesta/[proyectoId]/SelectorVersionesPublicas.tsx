'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatCurrency } from '@/lib/utils/format'
import type { VersionPublicaResumen } from '@/lib/propuesta/versiones-publicas'
import { fechaVersion, rutaPropuesta } from './VersionesPublicas'

// Selector de versión para la barra sticky de la propuesta pública. Solo lee número, fecha y total
// (VersionPublicaResumen). Sin nombre interno ni snapshot. Con una sola versión no se muestra.

/** Par A-B (ascendente) que compara la versión mostrada con la vigente o con la anterior a la vigente. */
function parComparacion(versiones: VersionPublicaResumen[], vigente: number, mostrada: number): string | null {
  const numeros = versiones.map((v) => v.version).sort((a, b) => a - b)
  if (numeros.length < 2) return null
  const otra = mostrada !== vigente ? vigente : numeros[numeros.length - 2]
  return `${Math.min(mostrada, otra)}-${Math.max(mostrada, otra)}`
}

interface SelectorVersionesPublicasProps {
  proyectoId: string
  versiones: VersionPublicaResumen[]
  vigente: number | null
  /** Versión que se muestra, o null si se muestra la vigente. */
  activa: number | null
}

export function SelectorVersionesPublicas({ proyectoId, versiones, vigente, activa }: SelectorVersionesPublicasProps) {
  const router = useRouter()
  if (vigente === null || versiones.length < 2) return null

  const mostrada = activa ?? vigente
  const descendentes = [...versiones].sort((a, b) => b.version - a.version)
  const par = parComparacion(versiones, vigente, mostrada)

  const hrefDe = (version: number) =>
    version === vigente ? rutaPropuesta(proyectoId) : rutaPropuesta(proyectoId, { version })

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
      <label htmlFor="selector-version-propuesta" className="text-xs font-semibold uppercase tracking-[0.15em] text-gold-600">
        Versión
      </label>
      <select
        id="selector-version-propuesta"
        value={mostrada}
        onChange={(e) => router.push(hrefDe(Number(e.target.value)))}
        className="min-h-11 w-full min-w-0 rounded-lg border border-border-subtle bg-bg-paper px-3 text-sm text-text-heading sm:w-auto"
      >
        {descendentes.map((v) => (
          <option key={v.version} value={v.version}>
            {`Versión ${v.version} · ${fechaVersion(v.publicadaEn)} · ${v.total === null ? '—' : formatCurrency(v.total)}${v.version === vigente ? ' · Vigente' : ''}`}
          </option>
        ))}
      </select>
      {par ? (
        <Link
          href={rutaPropuesta(proyectoId, { comparar: par })}
          className="inline-flex min-h-11 items-center text-sm font-medium text-gold-600 underline underline-offset-2"
        >
          Comparar con otra versión
        </Link>
      ) : null}
    </div>
  )
}
