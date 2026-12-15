import { useState } from 'react'
import { Badge } from '@/components/veta/badge'
import { type EspacioArtefacto } from '@/lib/data'
import { urlsDe } from '@/lib/imagen/persistencia'
import { FormArtefacto } from './FormArtefacto'
import { FormArtefactoEdicion } from './FormArtefactoEdicion'

export function extensionArchivoUrl(url: string): string {
  try {
    const base = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '').replace(/^\d+-/, '')
    const ext = base.split('.').pop()
    return ext && ext !== base ? ext.slice(0, 8).toUpperCase() : 'FILE'
  } catch {
    return 'FILE'
  }
}

/**
 * Cuerpo de la subsección "Artefactos del espacio": alta, edición y listado. Permanece montado
 * aunque la subsección esté colapsada (ver SeccionColapsable); el estado de alta/edición vive acá.
 */
export function SeccionArtefactosEspacio({
  espacioId,
  artefactosList,
  onAbrirZoomFotos,
}: {
  espacioId: string
  artefactosList: EspacioArtefacto[]
  onAbrirZoomFotos: (zoom: { urls: string[]; index: number }) => void
}) {
  const [mostrarFormArtefacto, setMostrarFormArtefacto] = useState(false)
  const [editarArtefactoId, setEditarArtefactoId] = useState<string | null>(null)

  return (
    <div>
      <div className="flex items-center justify-end mb-2">
        <button
          type="button"
          onClick={() => { setMostrarFormArtefacto(!mostrarFormArtefacto); setEditarArtefactoId(null) }}
          className="text-xs text-gold-600 hover:text-gold-700 transition-colors duration-fast"
        >
          {mostrarFormArtefacto ? 'Cancelar' : '+ Artefacto'}
        </button>
      </div>

      {mostrarFormArtefacto && (
        <FormArtefacto
          espacioId={espacioId}
          onGuardado={() => setMostrarFormArtefacto(false)}
          onCancelar={() => setMostrarFormArtefacto(false)}
        />
      )}

      {artefactosList.length === 0 && !mostrarFormArtefacto && (
        <p className="text-xs text-text-muted italic py-1">Sin artefactos registrados.</p>
      )}

      {artefactosList.map((artefacto) => {
        const editando = editarArtefactoId === artefacto.id
        const urlsFotosArtefacto = urlsDe(artefacto.fotoUrls)
        const numFotos = urlsFotosArtefacto.length
        const numArchivos = artefacto.archivosUrls?.length ?? 0
        const artefactoConExtras = Boolean(artefacto.descripcion) || numFotos > 0 || numArchivos > 0
        return (
          <div key={artefacto.id} className="border-b border-border-subtle/50 pb-2 last:pb-0 last:border-0">
            {editando ? (
              <FormArtefactoEdicion
                artefacto={artefacto}
                onGuardado={() => setEditarArtefactoId(null)}
              />
            ) : (
              <>
              <div
                className="flex items-start justify-between text-sm cursor-pointer hover:bg-bg-alt/50 rounded px-2 py-1 -mx-2 transition-colors duration-fast"
                onClick={() => setEditarArtefactoId(artefacto.id)}
                title="Clic para editar"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Badge tone={
                    artefacto.categoria === 'determinante' ? 'info' :
                    artefacto.categoria === 'bloqueante' ? 'danger' :
                    artefacto.categoria === 'electrodomestico' ? 'warning' :
                    'neutral'
                  }>
                    {artefacto.categoria === 'determinante' ? 'Determinante' :
                     artefacto.categoria === 'bloqueante' ? 'Bloqueante' :
                     artefacto.categoria === 'electrodomestico' ? 'Electrodom.' :
                     artefacto.categoria === 'obra_civil' ? 'Obra civil' :
                     'Serv. tercero'}
                  </Badge>
                  <span className="text-text-heading truncate">
                    {artefacto.tipoSpecifique || '(sin descripción)'}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                  {artefacto.ubicacion && (
                    <span className="text-xs text-text-muted">{artefacto.ubicacion}</span>
                  )}
                  {artefacto.dimensionesMm && (
                    <span className="text-xs text-text-muted font-mono">{artefacto.dimensionesMm}</span>
                  )}
                  {numFotos > 0 && (
                    <span className="text-[10px] font-mono text-text-muted" title="Fotos">{numFotos} foto(s)</span>
                  )}
                  {numArchivos > 0 && (
                    <span className="text-[10px] font-mono text-text-muted" title="Archivos">{numArchivos} archivo(s)</span>
                  )}
                  {artefacto.requiereVerificacion ? (
                    <Badge tone="warning">Pendiente</Badge>
                  ) : (
                    <Badge tone="info">Validado</Badge>
                  )}
                </div>
              </div>
              {artefactoConExtras && (
                <div className="-mx-2 mt-0.5 space-y-1 rounded bg-bg-alt/30 px-2 py-1">
                  {artefacto.descripcion && (
                    <p className="text-xs text-text-muted line-clamp-2">{artefacto.descripcion}</p>
                  )}
                  {numFotos > 0 && (
                    <div className="flex items-center gap-1">
                      {urlsFotosArtefacto.slice(0, 8).map((url, fotoIdx) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => onAbrirZoomFotos({ urls: urlsFotosArtefacto, index: fotoIdx })}
                          aria-label={`Ver foto ${fotoIdx + 1} del artefacto ampliada`}
                          title="Clic para ampliar"
                          className="h-10 w-10 overflow-hidden rounded-sm border border-border-subtle bg-bg-paper cursor-zoom-in transition-opacity hover:opacity-80"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- miniaturas de artefacto en el listado del cotizador */}
                          <img src={url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                      {numFotos > 8 && (
                        <span className="text-[10px] font-mono text-text-muted">+{numFotos - 8}</span>
                      )}
                    </div>
                  )}
                  {numArchivos > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {artefacto.archivosUrls.slice(0, 3).map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={url}
                          className="rounded-sm bg-gold-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-gold-700 transition-colors duration-fast hover:bg-gold-500/25"
                        >
                          {extensionArchivoUrl(url)}
                        </a>
                      ))}
                      {numArchivos > 3 && (
                        <span className="text-[10px] font-mono text-text-muted">+{numArchivos - 3}</span>
                      )}
                    </div>
                  )}
                </div>
              )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
