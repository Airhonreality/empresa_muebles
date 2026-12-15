'use client'
// Capa 1 (t-200): cargador. Captura entradas crudas (archivos, pegado, arrastre, URL) y las
// entrega. No conoce colecciones, orden ni almacenamiento: no tiene grilla ni estado de slot.
import { useId, useState, type ClipboardEvent, type DragEvent } from 'react'
import { ImagePlus, Link2 } from 'lucide-react'

export type EntradaImagen = { tipo: 'archivo'; archivo: File } | { tipo: 'url'; url: string }

export interface CargadorProps {
  onIngresar: (entradas: EntradaImagen[]) => void
  /** false = el cargador no acepta nada (ej. el slot está lleno). Solo muestra una línea de límite. */
  activo?: boolean
  /** Texto corto de ayuda visible en la zona. */
  ayuda?: string
}

export function Cargador({ onIngresar, activo = true, ayuda }: CargadorProps) {
  const idCampo = useId()
  const [arrastrando, setArrastrando] = useState(false)
  const [borrador, setBorrador] = useState('')

  const archivosDe = (lista: FileList | File[] | null | undefined): EntradaImagen[] =>
    Array.from(lista ?? [])
      .filter((f) => f.type.startsWith('image/'))
      .map((archivo) => ({ tipo: 'archivo' as const, archivo }))

  const enviarUrl = () => {
    const url = borrador.trim()
    if (!url) return
    onIngresar([{ tipo: 'url', url }])
    setBorrador('')
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setArrastrando(false)
    if (!activo) return
    const archivos = archivosDe(e.dataTransfer.files)
    if (archivos.length > 0) return onIngresar(archivos)
    const texto = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
    if (texto.trim()) onIngresar([{ tipo: 'url', url: texto.trim() }])
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!activo) return
    const archivos = archivosDe(Array.from(e.clipboardData.items).map((it) => it.getAsFile()).filter((f): f is File => f !== null))
    if (archivos.length > 0) return onIngresar(archivos)
    const texto = e.clipboardData.getData('text').trim()
    if (texto) onIngresar([{ tipo: 'url', url: texto }])
  }

  return (
    <div role="group" aria-label="Cargar fotos" aria-disabled={!activo} className="flex flex-col gap-2">
      {!activo ? (
        <p className="text-xs text-text-muted">Límite de fotos alcanzado.</p>
      ) : (
        <>
          <div
            tabIndex={0}
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true) }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={onDrop}
            onPaste={onPaste}
            className={`flex h-14 items-center gap-3 rounded-sm border-2 border-dashed px-3 transition-colors duration-fast focus:outline-none focus:shadow-ring-focus ${
              arrastrando ? 'border-gold-400 bg-bg-alt' : 'border-border-subtle'
            }`}
          >
            <p className="min-w-0 flex-1 truncate text-xs text-text-muted">{ayuda ?? 'Arrastrá, pegá o elegí'}</p>
            <input
              id={`${idCampo}-archivo`}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const archivos = archivosDe(e.target.files)
                if (archivos.length > 0) onIngresar(archivos)
                e.target.value = ''
              }}
              data-testid="cargador-archivo"
            />
            <label
              htmlFor={`${idCampo}-archivo`}
              className="inline-flex h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border-subtle px-3 text-sm text-text-heading transition-colors duration-fast hover:bg-bg-alt"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              Elegir fotos
            </label>
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); enviarUrl() }}
          >
            <label htmlFor={`${idCampo}-url`} className="sr-only">Pegar enlace de imagen</label>
            <input
              id={`${idCampo}-url`}
              type="url"
              inputMode="url"
              value={borrador}
              onChange={(e) => setBorrador(e.target.value)}
              placeholder="https://…"
              className="min-h-[44px] min-w-0 flex-1 rounded-sm border border-border-subtle bg-bg-paper px-3 text-sm text-text-primary outline-none focus:border-brand focus:shadow-ring-focus"
            />
            <button
              type="submit"
              aria-label="Agregar enlace"
              title="Agregar enlace"
              disabled={borrador.trim() === ''}
              className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-sm border border-border-subtle text-text-heading transition-colors duration-fast hover:bg-bg-alt focus-visible:shadow-ring-focus focus-visible:outline-none disabled:opacity-40"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </>
      )}
    </div>
  )
}
