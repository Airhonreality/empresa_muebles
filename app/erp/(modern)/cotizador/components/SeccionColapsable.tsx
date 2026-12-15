'use client'

import { useId, useState, type ReactNode } from 'react'

/**
 * Subsección colapsable de un espacio: cabecera con etiqueta + resumen, y cuerpo que solo se
 * oculta con `hidden`. Cada instancia tiene su propio estado, así que abrir una no abre las
 * demás. El cuerpo NO se desmonta al cerrar: así el estado local no guardado (formularios de
 * alta a medias, imágenes, colores, texto) sobrevive a colapsar y volver a abrir.
 */
export function SeccionColapsable({
  titulo,
  resumen,
  abiertaPorDefecto = false,
  primera = false,
  children,
}: {
  titulo: string
  resumen?: ReactNode
  abiertaPorDefecto?: boolean
  /** Sin borde superior (cuando es la primera sección de la variante). */
  primera?: boolean
  children: ReactNode
}) {
  const [abierta, setAbierta] = useState(abiertaPorDefecto)
  const idPanel = useId()

  return (
    <section className={primera ? '' : 'border-t border-border-subtle pt-3'}>
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={idPanel}
        onClick={() => setAbierta((v) => !v)}
        className="group mb-2 flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted group-hover:text-text-heading transition-colors duration-fast">
          {titulo}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          {resumen !== undefined && resumen !== null && resumen !== '' && (
            <span className="truncate font-mono text-[11px] text-text-muted">{resumen}</span>
          )}
          <span
            aria-hidden="true"
            className={`text-[10px] text-text-muted transition-transform duration-fast ${abierta ? 'rotate-180' : ''}`}
          >
            &#9660;
          </span>
        </span>
      </button>
      <div id={idPanel} className={abierta ? '' : 'hidden'}>
        {children}
      </div>
    </section>
  )
}
