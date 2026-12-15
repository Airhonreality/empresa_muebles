'use client'
// Capa 2 (t-200): colección de miniaturas de UN slot. Cada miniatura tiene una sola superficie
// de interacción (seleccionar). Ningún control flota encima de la imagen: mover, ampliar y
// quitar viven en el panel (capa 3) y en el teclado. Sin imágenes ni subidas no renderiza nada.
import { useId, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import type { ImagenItem } from '@/lib/imagen/tipos'

export interface SubidaEnCurso {
  id: string
  objectUrl: string
  nombre: string
}

export interface ColeccionProps {
  items: ImagenItem[]
  pendientes?: SubidaEnCurso[]
  seleccionadoId: string | null
  onSeleccionar: (clienteId: string) => void
  onMoverRelativo: (clienteId: string, delta: 1 | -1) => void
  onQuitar: (clienteId: string) => void
  /** Abre la galería sobre la foto (doble toque, Shift+Enter). */
  onAmpliar: (clienteId: string) => void
  onQuitarTodas: () => void
  etiqueta: string
}

export function Coleccion({
  items,
  pendientes = [],
  seleccionadoId,
  onSeleccionar,
  onMoverRelativo,
  onQuitar,
  onAmpliar,
  onQuitarTodas,
  etiqueta,
}: ColeccionProps) {
  const idAyuda = useId()
  if (items.length === 0 && pendientes.length === 0) return null

  const teclado = (clienteId: string) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); onMoverRelativo(clienteId, -1) }
    else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); onMoverRelativo(clienteId, 1) }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onQuitar(clienteId) }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); onAmpliar(clienteId) }
  }

  const total = items.length + pendientes.length

  return (
    <section aria-label={`Fotos: ${etiqueta}`} className="flex flex-col gap-2">
      <header className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-text-muted">{total}</span>
        <button
          type="button"
          onClick={onQuitarTodas}
          className="text-xs text-red-700 underline-offset-2 hover:underline focus-visible:shadow-ring-focus focus-visible:outline-none"
        >
          Quitar todas
        </button>
      </header>
      <span id={idAyuda} className="sr-only">
        Alt+flechas mueve · Supr quita · Shift+Enter amplía
      </span>
      <ul
        aria-describedby={idAyuda}
        className="grid max-h-[352px] grid-cols-[repeat(auto-fill,minmax(80px,1fr))] gap-2 overflow-y-auto p-0.5 lg:max-h-[416px] lg:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]"
      >
        {items.map((it, idx) => {
          const seleccionado = it.clienteId === seleccionadoId
          return (
            <li key={it.clienteId}>
              <button
                type="button"
                aria-pressed={seleccionado}
                aria-label={`Foto ${idx + 1}${it.base.alt ? `, ${it.base.alt}` : ''}`}
                onClick={(e) => (e.detail >= 2 ? onAmpliar(it.clienteId) : onSeleccionar(it.clienteId))}
                onKeyDown={teclado(it.clienteId)}
                className={`relative block w-full overflow-hidden rounded-sm border-2 bg-bg-paper transition-colors duration-fast focus:outline-none focus-visible:shadow-ring-focus ${
                  seleccionado ? 'border-gold-500' : 'border-border-subtle hover:border-gold-400'
                }`}
              >
                <div className="aspect-square w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URLs de R2 o externas clonadas, no assets estáticos */}
                  <img src={it.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1 top-1 rounded-sm bg-black/70 px-1 py-0.5 font-mono text-[10px] leading-none text-white"
                >
                  {idx + 1}
                </span>
                {seleccionado && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-gold-500 text-white"
                  >
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            </li>
          )
        })}

        {pendientes.map((p) => (
          <li key={p.id} aria-live="polite">
            <div className="relative aspect-square w-full overflow-hidden rounded-sm border border-border-subtle bg-bg-paper opacity-70">
              {/* eslint-disable-next-line @next/next/no-img-element -- preview local temporal (blob:) mientras sube */}
              <img src={p.objectUrl} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              </div>
              <span className="sr-only">Subiendo {p.nombre}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
