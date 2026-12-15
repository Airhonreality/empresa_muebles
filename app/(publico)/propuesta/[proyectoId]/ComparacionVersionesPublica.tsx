import Link from 'next/link'
import { formatCurrency } from '@/lib/utils/format'
import type { DiffVersiones, ItemComparado, DatosItemComparado } from '@/lib/propuesta/diff-versiones'
import { rutaPropuesta } from './VersionesPublicas'

// F4 (O1): "Cambios entre versiones" (?comparar=A-B). Solo lectura. Se construye con diffVersiones (pura).
// Móvil primero: cada ítem es una tarjeta apilada con antes/después en filas, sin tabla ni scroll horizontal.

const ETIQUETA_ESTADO: Record<ItemComparado['estado'], string> = {
  agregado: 'Agregado',
  quitado: 'Quitado',
  cambiado: 'Cambió',
}

function numero(n: number): string {
  return n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
}

function lineaDatos(d: DatosItemComparado | null): string {
  if (!d) return '—'
  return `${numero(d.cantidad)} × ${formatCurrency(d.precioUnitario)} = ${formatCurrency(d.totalLinea)}`
}

function signo(delta: number): string {
  if (delta > 0) return `+${formatCurrency(delta)}`
  if (delta < 0) return `−${formatCurrency(Math.abs(delta))}`
  return formatCurrency(0)
}

interface ComparacionVersionesPublicaProps {
  proyectoId: string
  a: number
  b: number
  vigente: number | null
  diff: DiffVersiones
}

export function ComparacionVersionesPublica({ proyectoId, a, b, vigente, diff }: ComparacionVersionesPublicaProps) {
  const itemsPorEspacio = new Map<string, ItemComparado[]>()
  for (const it of diff.items) {
    const arr = itemsPorEspacio.get(it.espacio) ?? []
    arr.push(it)
    itemsPorEspacio.set(it.espacio, arr)
  }

  return (
    <section aria-label="Cambios entre versiones" className="mx-auto w-full max-w-3xl min-w-0 px-4 py-8 sm:px-6">
      <Link href={rutaPropuesta(proyectoId, { version: b })} className="text-sm text-gold-600 underline underline-offset-2">
        ← Volver a la versión {b}
      </Link>

      <h1 className="mt-4 font-display text-2xl font-semibold text-text-heading break-words">
        Cambios de la versión {a} a la versión {b}
      </h1>
      {vigente !== null && b !== vigente ? (
        <p className="mt-1 text-sm text-text-muted">La versión {b} no es la vigente (vigente: {vigente}).</p>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-border-subtle bg-bg-paper px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.12em] text-text-muted">Total versión {a}</p>
          <p className="mt-1 font-display text-lg text-text-heading">{formatCurrency(diff.total.antes)}</p>
        </div>
        <div className="min-w-0 rounded-xl border border-border-subtle bg-bg-paper px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.12em] text-text-muted">Total versión {b}</p>
          <p className="mt-1 font-display text-lg text-text-heading">{formatCurrency(diff.total.despues)}</p>
        </div>
        <div className="min-w-0 rounded-xl border border-border-subtle bg-bg-paper px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.12em] text-text-muted">Diferencia</p>
          <p className="mt-1 font-display text-lg text-text-heading">{signo(diff.total.delta)}</p>
        </div>
      </div>

      {diff.sinCambios ? (
        <p className="mt-8 text-text-muted">No hay diferencias de contenido ni de valor entre estas versiones.</p>
      ) : null}

      {diff.espaciosAgregados.length > 0 || diff.espaciosQuitados.length > 0 || diff.espaciosVarianteCambiada.length > 0 ? (
        <div className="mt-8 flex flex-col gap-3 text-sm">
          {diff.espaciosAgregados.length > 0 ? (
            <p className="break-words"><span className="font-medium text-text-heading">Ambientes agregados:</span> {diff.espaciosAgregados.join(', ')}</p>
          ) : null}
          {diff.espaciosQuitados.length > 0 ? (
            <p className="break-words"><span className="font-medium text-text-heading">Ambientes quitados:</span> {diff.espaciosQuitados.join(', ')}</p>
          ) : null}
          {diff.espaciosVarianteCambiada.length > 0 ? (
            <p className="break-words"><span className="font-medium text-text-heading">Variante cambiada:</span> {diff.espaciosVarianteCambiada.join(', ')}</p>
          ) : null}
        </div>
      ) : null}

      {[...itemsPorEspacio.entries()].map(([espacio, lista]) => (
        <div key={espacio} className="mt-8">
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500 break-words">{espacio}</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {lista.map((it, i) => (
              <li key={`${it.descripcion}-${i}`} className="min-w-0 rounded-xl border border-border-subtle bg-bg-paper px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                  <span className="min-w-0 break-words font-medium text-text-heading">{it.descripcion}</span>
                  <span className="shrink-0 rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] uppercase tracking-[0.12em] text-gold-600">
                    {ETIQUETA_ESTADO[it.estado]}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-text-muted">Versión {a}</dt>
                  <dd className="min-w-0 break-words text-text-heading">{lineaDatos(it.antes)}</dd>
                  <dt className="text-text-muted">Versión {b}</dt>
                  <dd className="min-w-0 break-words text-text-heading">{lineaDatos(it.despues)}</dd>
                </dl>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="mt-10 flex flex-wrap gap-4 text-sm">
        <Link href={rutaPropuesta(proyectoId, { version: a })} className="text-gold-600 underline underline-offset-2">
          Ver versión {a}
        </Link>
        <Link href={rutaPropuesta(proyectoId, { version: b })} className="text-gold-600 underline underline-offset-2">
          Ver versión {b}
        </Link>
      </div>
    </section>
  )
}
