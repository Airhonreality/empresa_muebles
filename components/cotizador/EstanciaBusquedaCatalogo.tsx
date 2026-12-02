'use client'

import { SmartSearch } from '@/components/veta/smart-search'
import { useIsMobile } from '@/lib/hooks/useMediaQuery'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { ProductoCatalogo } from '@/lib/data'

export interface EstanciaBusquedaCatalogoProps {
  espacioVarianteId: string
  catalogo: ProductoCatalogo[]
  busquedaEsReferencial: boolean
  setBusquedaEsReferencial: (valor: boolean) => void
  grupoAñadiendo: string | null
  setGrupoAñadiendo: (grupoId: string | null) => void
  setModoBusquedaItem: (modo: 'off' | 'normal') => void
  setCrearProducto: (valor: { descripcion?: string } | null) => void
}

/** Panel de búsqueda de catálogo para agregar ítems a la estancia (móvil: hoja; escritorio: panel inline). */
export function EstanciaBusquedaCatalogo({
  espacioVarianteId,
  catalogo,
  busquedaEsReferencial,
  setBusquedaEsReferencial,
  grupoAñadiendo,
  setGrupoAñadiendo,
  setModoBusquedaItem,
  setCrearProducto,
}: EstanciaBusquedaCatalogoProps) {
  const { store } = useCotizadorCompat()
  const isMobile = useIsMobile()
  return (
          <>
            {isMobile ? (
            // Bottom Sheet de búsqueda de catálogo (móvil): foco de teclado, overlay flotante inferior.
            <div className="fixed inset-0 z-[70] flex flex-col bg-black/40 backdrop-blur-sm">
              {/* Overlay para cerrar al hacer clic fuera */}
              <button
                type="button"
                onClick={() => setModoBusquedaItem('off')}
                className="absolute inset-0 z-10"
                aria-label="Cerrar búsqueda de catálogo"
              />
              {/* Panel del bottom sheet */}
              <div className="absolute bottom-0 left-0 right-0 z-20 h-full sm:h-auto sm:max-h-[60vh] sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 bg-bg-raised rounded-t-2xl sm:rounded-2xl border-t border-t-border-subtle sm:border shadow-2xl flex flex-col overflow-hidden">
                <div className="p-4 border-b border-border-subtle bg-bg-paper flex items-center justify-between">
                  <span className="font-semibold text-text-heading">Buscar en catálogo</span>
                  <button
                    type="button"
                    onClick={() => setModoBusquedaItem('off')}
                    className="p-1.5 text-text-muted hover:text-gold-600 rounded hover:bg-bg-alt"
                    aria-label="Cerrar búsqueda"
                  >
                    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M6 6L10 10M10 6L6 10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div id={`panel-busqueda-item-${espacioVarianteId}`} className={`space-y-2 ${busquedaEsReferencial ? 'border-dashed border-gold-400 bg-gold-50/30 p-2 rounded' : grupoAñadiendo ? 'border-dashed border-blue-400 bg-blue-50/30 p-2 rounded' : ''}`}>
                    {busquedaEsReferencial && (
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gold-700">
                        Agregando a Presupuesto Adicional — no cuenta en el contrato
                      </p>
                    )}
                    {grupoAñadiendo && (
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                        Agregando dentro del grupo — se anidarán automáticamente
                      </p>
                    )}
                    <SmartSearch
                      items={catalogo.map(p => ({ id: p.id, sku: p.sku, descripcion: p.descripcion, tipo: p.tipo, precioPublico: p.precioPublico, precioDirecto: p.precioDirecto, categoriaComercial: p.categoriaComercial }))}
                      onSelect={(producto) => {
                        // 2026-10-01: id generado ANTES de disparar la mutación -- se engancha al mismo
                        // id que usa la actualización optimista de caché (síncrona, antes de cualquier
                        // round-trip de red), así el resaltado de la fila nueva no espera al servidor
                        // (bug real reportado por Javier: "el feedback de agregación tarda mucho en salir").
                        const id = crypto.randomUUID()
                        void store.items.crear({
                          id,
                          varianteId: espacioVarianteId,
                          catalogoId: producto.id,
                          nombrePersonalizado: null,
                          cantidad: '1',
                          precioUnitario: producto.precioPublico ?? '0',
                          esReferencial: busquedaEsReferencial,
                          grupoItemId: grupoAñadiendo ?? undefined,
                        })
                        // Móvil: la hoja queda abierta para agregar varios ítems seguidos (se cierra con "Listo").
                        setGrupoAñadiendo(null)
                        if (!isMobile) setModoBusquedaItem('off')
                      }}
                      onCreateNew={(descripcion) => {
                        setCrearProducto({ descripcion })
                        setModoBusquedaItem('off')
                      }}
                      createActionLabel={(q) => `+ Crear producto "${q}"`}
                      placeholder="Buscar en catálogo..."
                      label="Producto"
                      allowCreate
                      contexto="cotizador-items"
                    />
                    {/* 2026-09-30 (diagnóstico UX): checkbox explícito para el caso de entrar por
                        "+ Ítem de catálogo" y decidir ahí mismo que es referencial -- complementa, no
                        reemplaza, el camino directo de "+ Presupuesto adicional" (ver sección de abajo). */}
                    <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={busquedaEsReferencial}
                        onChange={(e) => setBusquedaEsReferencial(e.target.checked)}
                        className="rounded text-gold-500 focus:ring-gold-400"
                      />
                      <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
                    </label>
                  </div>
                </div>
                <div className="p-4 border-t border-border-subtle bg-bg-paper">
                  <button
                    type="button"
                    onClick={() => setModoBusquedaItem('off')}
                    className="w-full py-3 rounded bg-gold-600 text-white font-medium hover:bg-gold-700 transition-colors"
                  >
                    Listo
                  </button>
                </div>
              </div>
            </div>
          ) : (
            // Escritorio: panel inline sin overlay (HEAD~3).
            <div className="mb-3 space-y-2 rounded border border-border-subtle p-2 bg-bg-raised">
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-text-heading">Buscar en catálogo</span>
                <button
                  type="button"
                  onClick={() => setModoBusquedaItem('off')}
                  className="text-xs text-text-muted underline underline-offset-4 hover:text-gold-600"
                  aria-label="Cerrar búsqueda de catálogo"
                >
                  Cerrar
                </button>
              </div>
              <div id={`panel-busqueda-item-${espacioVarianteId}`} className={`space-y-2 ${busquedaEsReferencial ? 'border-dashed border-gold-400 bg-gold-50/30 p-2 rounded' : grupoAñadiendo ? 'border-dashed border-blue-400 bg-blue-50/30 p-2 rounded' : ''}`}>
                {busquedaEsReferencial && (
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gold-700">
                    Agregando a Presupuesto Adicional — no cuenta en el contrato
                  </p>
                )}
                {grupoAñadiendo && (
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    Agregando dentro del grupo — se anidarán automáticamente
                  </p>
                )}
                <SmartSearch
                  items={catalogo.map(p => ({ id: p.id, sku: p.sku, descripcion: p.descripcion, tipo: p.tipo, precioPublico: p.precioPublico, precioDirecto: p.precioDirecto, categoriaComercial: p.categoriaComercial }))}
                  onSelect={(producto) => {
                    const id = crypto.randomUUID()
                    void store.items.crear({
                      id,
                      varianteId: espacioVarianteId,
                      catalogoId: producto.id,
                      nombrePersonalizado: null,
                      cantidad: '1',
                      precioUnitario: producto.precioPublico ?? '0',
                      esReferencial: busquedaEsReferencial,
                      grupoItemId: grupoAñadiendo ?? undefined,
                    })
                    setModoBusquedaItem('off')
                    setGrupoAñadiendo(null)
                  }}
                  onCreateNew={(descripcion) => {
                    setCrearProducto({ descripcion })
                    setModoBusquedaItem('off')
                  }}
                  createActionLabel={(q) => `+ Crear producto "${q}"`}
                  placeholder="Buscar en catálogo..."
                  label="Producto"
                  allowCreate
                  contexto="cotizador-items"
                />
                <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={busquedaEsReferencial}
                    onChange={(e) => setBusquedaEsReferencial(e.target.checked)}
                    className="rounded text-gold-500 focus:ring-gold-400"
                  />
                  <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
                </label>
              </div>
            </div>
          )}
          </>
  )
}
