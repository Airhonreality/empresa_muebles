'use client'
// Capa 3 (t-200): editor de UNA foto del slot. Sin selección muestra solo un hint; con selección,
// una barra de iconos (ampliar, mover, quitar) y los campos del slot. Sin preview: la foto ya se
// ve en la colección. En móvil queda debajo de la colección y se lleva a la vista al seleccionar.
import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Eye, Trash2, X } from 'lucide-react'

export interface SeleccionInfo {
  url: string
  posicion: number // 1-based
  total: number
  /** Si la imagen ya está en el borde no se puede mover en esa dirección. */
  primera: boolean
  ultima: boolean
}

export interface PanelProps {
  etiqueta: string
  seleccion: SeleccionInfo | null
  onDeseleccionar: () => void
  onAmpliar: () => void
  onMoverAntes: () => void
  onMoverDespues: () => void
  onQuitar: () => void
  /** Editor de la imagen seleccionada (alt, pie y campos del slot). */
  edicion?: ReactNode
}

const iconoBtn =
  'inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-sm border border-border-subtle text-text-heading transition-colors duration-fast hover:bg-bg-alt focus-visible:shadow-ring-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40'
const iconoPeligro =
  'inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-sm border border-red-200 text-red-700 transition-colors duration-fast hover:bg-red-50 focus-visible:shadow-ring-focus focus-visible:outline-none'

export function Panel({
  etiqueta,
  seleccion,
  onDeseleccionar,
  onAmpliar,
  onMoverAntes,
  onMoverDespues,
  onQuitar,
  edicion,
}: PanelProps) {
  const ref = useRef<HTMLElement>(null)
  const urlSeleccion = seleccion?.url

  // En móvil el editor queda debajo de la colección: al seleccionar una foto se lleva a la vista.
  useEffect(() => {
    if (!urlSeleccion || !ref.current) return
    if (window.matchMedia('(min-width: 1024px)').matches) return
    ref.current.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [urlSeleccion])

  return (
    <aside
      ref={ref}
      aria-label={`Editar ${etiqueta}`}
      className="flex flex-col gap-3 rounded-sm border border-border-subtle bg-bg-alt p-3"
    >
      {seleccion ? (
        <>
          <header className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-heading">
              Foto {seleccion.posicion} de {seleccion.total}
            </h3>
            <button type="button" onClick={onDeseleccionar} aria-label="Deseleccionar foto" title="Deseleccionar" className={iconoBtn}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div className="flex gap-2">
            <button type="button" onClick={onAmpliar} aria-label="Ampliar foto" title="Ampliar" className={iconoBtn}>
              <Eye className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onMoverAntes} disabled={seleccion.primera} aria-label="Mover antes" title="Mover antes" className={iconoBtn}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onMoverDespues} disabled={seleccion.ultima} aria-label="Mover después" title="Mover después" className={iconoBtn}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onQuitar} aria-label="Quitar foto" title="Quitar foto" className={iconoPeligro}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {edicion && <div className="border-t border-border-subtle pt-3">{edicion}</div>}
        </>
      ) : (
        <p className="flex min-h-[44px] items-center text-xs text-text-muted">Tocá una foto para editarla</p>
      )}
    </aside>
  )
}
