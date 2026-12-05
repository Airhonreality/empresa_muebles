import { useState } from 'react'
import { Badge } from '@/components/veta/badge'
import { type EspacioVariante, type EspacioArtefacto } from '@/lib/data'
import { urlsDe } from '@/lib/imagen/persistencia'
import { FormArtefacto } from './FormArtefacto'
import { FormArtefactoEdicion } from './FormArtefactoEdicion'
import { FormDetallesEspacio } from './FormDetallesEspacio'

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
 * Bloque "Contexto del espacio" de una variante: resumen colapsado o edición completa
 * (detalles, fotos, acabados y artefactos). Extraído de VarianteContenido sin cambios de
 * comportamiento: el estado de alta/edición de artefactos vive acá porque solo se usa acá.
 */
export function BloqueContextoEspacio({
  espacio,
  artefactosList,
  nombresAcabadosDelEspacio,
  mostrarContexto,
  onCambiarContexto,
  onAbrirZoomFotos,
}: {
  espacio: EspacioVariante
  artefactosList: EspacioArtefacto[]
  nombresAcabadosDelEspacio: string[]
  mostrarContexto: boolean
  onCambiarContexto: (valor: boolean) => void
  onAbrirZoomFotos: (zoom: { urls: string[]; index: number }) => void
}) {
  const [mostrarFormArtefacto, setMostrarFormArtefacto] = useState(false)
  const [editarArtefactoId, setEditarArtefactoId] = useState<string | null>(null)

  return (
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Contexto del espacio</p>
          {mostrarContexto && (
            <button
              type="button"
              onClick={() => onCambiarContexto(false)}
              className="text-xs text-text-muted hover:text-text-heading transition-colors duration-fast"
            >
              Cerrar
            </button>
          )}
        </div>

        {!mostrarContexto && (
          <button
            type="button"
            onClick={() => onCambiarContexto(true)}
            className="w-full flex items-center gap-3 py-1 text-left hover:bg-bg-alt/50 rounded transition-colors duration-fast"
          >
            {(( espacio.fotosEspacio ?? [] )[0] ?? ( espacio.fotosDisenio ?? [] )[0]) ? (
              // eslint-disable-next-line @next/next/no-img-element -- URLs mock/blob:, no assets estáticos optimizables
              <img src={( espacio.fotosEspacio ?? [] )[0] ?? ( espacio.fotosDisenio ?? [] )[0]} alt="" className="w-10 h-10 rounded object-cover border border-border-subtle flex-shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded border border-dashed border-border-subtle flex-shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-text-muted truncate">{espacio.descripcion || '(sin descripción)'}</p>
              {nombresAcabadosDelEspacio.length > 0 && (
                <p className="text-[11px] text-text-muted truncate">{nombresAcabadosDelEspacio.join(', ')}</p>
              )}
            </div>
            {artefactosList.length > 0 && (
              <span className="text-[11px] text-text-muted shrink-0 font-mono">
                {artefactosList.length} artefacto{artefactosList.length === 1 ? '' : 's'}
                {artefactosList.some((a) => a.requiereVerificacion) ? ' · pendiente' : ''}
              </span>
            )}
            <span
              className="p-1 rounded text-text-muted hover:text-gold-600 flex-shrink-0"
              aria-label="Editar contexto del espacio"
              title="Editar contexto del espacio"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M11.5 2.5l2 2L5 13l-2.5.5.5-2.5 8.5-8.5z" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            </span>
          </button>
        )}

        {mostrarContexto && (
          <div className="space-y-4">
            <FormDetallesEspacio
              espacio={espacio}
              onGuardado={() => onCambiarContexto(false)}
            />

            <div className="border-t border-border-subtle pt-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Artefactos del espacio</p>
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
                  espacioId={espacio.id}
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
          </div>
        )}
      </div>
  )
}
