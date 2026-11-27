'use client'

import { useDebouncedInput } from '@/lib/hooks/useDebouncedInput'
import { useToast } from '@/components/veta/toast-provider'
import { ItemMiniatura } from '@/components/veta/item-miniatura'
import { NumberInput } from '@/components/veta/number-input'
import { MoneyInput } from '@/components/veta/money-input'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { ItemVariante, ProductoCatalogo } from '@/lib/data'
import { parseNum, formatCOP } from '@/lib/cotizador/numeros'
import type { ActualizarCampoItem, ActualizarComentarioItem } from './estancia-tipos'

/* Wrapper local para el input de "Grupo referencial": vive dentro de un `.map()`, así que el hook
   no puede llamarse directamente en el callback del map (violaría Rules of Hooks) -- por eso se
   envuelve en su propio componente, igual que NumberInput/MoneyInput envuelven useDebouncedInput. */
function GrupoReferencialInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { local, onChangeLocal, onBlurLocal } = useDebouncedInput(value, onChange)
  return (
    <input
      type="text"
      value={local}
      onChange={(e) => onChangeLocal(e.target.value)}
      onBlur={onBlurLocal}
      placeholder="Grupo (ej. Ventanas)"
      className="rounded border border-border-subtle bg-bg-paper px-1.5 py-0.5 text-xs text-text-heading focus:border-gold-400 focus:outline-none w-full sm:w-48"
      aria-label="Grupo referencial"
    />
  )
}

const FUENTE_REFERENCIAL_LABEL: Record<string, string> = {
  electrodomestico: 'Electrodoméstico',
  obra_civil: 'Obra civil',
  servicio_tercero: 'Servicio tercero',
  otro: 'Otro',
}

export interface EstanciaPresupuestoProps {
  itemsReferenciales: ItemVariante[]
  totalReferencial: number
  productMap: Map<string, ProductoCatalogo>
  itemsSeleccionados: Set<string>
  toggleItemSelection: (itemId: string) => void
  setModalItemId: (itemId: string | null) => void
  actualizarItem: ActualizarCampoItem
  actualizarComentario: ActualizarComentarioItem
  itemDropdownAbierto: string | null
  setItemDropdownAbierto: (itemId: string | null) => void
  setModoBusquedaItem: (modo: 'off' | 'normal') => void
  setBusquedaEsReferencial: (valor: boolean) => void
}

/** Sección "Presupuesto Adicional (Referenciales)" de la estancia. Extraída tal cual de VarianteContenido. */
export function EstanciaPresupuesto({
  itemsReferenciales,
  totalReferencial,
  productMap,
  itemsSeleccionados,
  toggleItemSelection,
  setModalItemId,
  actualizarItem,
  actualizarComentario,
  itemDropdownAbierto,
  setItemDropdownAbierto,
  setModoBusquedaItem,
  setBusquedaEsReferencial,
}: EstanciaPresupuestoProps) {
  const { store } = useCotizadorCompat()
  const { mostrarInfo } = useToast()
  return (
    <>
      {/* Presupuesto Adicional (Referenciales) — D-09b: reubicado justo debajo de Ítems (2026-08-10, decisión
          Javier) porque leerlo tras el Subtotal se sentía desconectado de la lista. La distancia ya no es la
          señal de "no cuenta"; el borde punteado ámbar + el subtítulo explícito de abajo cumplen ese rol ahora. */}
      <div className="border-t-2 border-dashed border-gold-300 pt-3">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gold-700">Presupuesto Adicional (Referenciales)</p>
            <p className="text-[11px] text-text-muted">
              No suma al Subtotal Espacio ni al contrato — estimado informativo.
            </p>
          </div>
          {/* 2026-10-01 (diagnóstico UX, ronda 2): quitar el botón por completo (ronda 1) resolvía
              la confusión pero no era el diseño correcto -- la idea es jerarquizar con
              affordances, no borrar caminos (feedback directo de Javier). Este botón vive DENTRO
              de su sección (proximidad real, Gestalt) y usa el lenguaje visual ámbar/punteado de
              esta sección, no el gris neutro de los botones de Ítems -- nunca puede leerse como
              gemelo de "+ Ítem de catálogo" aunque abra el mismo panel de búsqueda (con el modo
              referencial ya marcado y el panel visiblemente re-coloreado, ver más arriba). */}
          <button
            type="button"
            onClick={() => { setModoBusquedaItem('normal'); setBusquedaEsReferencial(true) }}
            className="shrink-0 text-xs font-medium text-gold-700 border border-dashed border-gold-400 rounded px-2 py-1.5 hover:bg-gold-50"
          >
            + Presupuesto adicional
          </button>
        </div>

        {itemsReferenciales.length === 0 ? (
          <p className="text-xs text-text-muted italic py-1">Sin ítems referenciales.</p>
        ) : (
          <>
            {itemsReferenciales.map((item) => {
              const prod = item.catalogoId ? productMap.get(item.catalogoId) : undefined
              const total = parseNum(item.cantidad) * parseNum(item.precioUnitario)
              return (
                <div
                  key={item.id}
                  id={`item-row-${item.id}`}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0 text-sm border-b border-border-subtle/50 pb-4 pt-2 sm:pb-2 sm:pt-1 last:pb-0 last:border-0 rounded transition-colors duration-500`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 sm:gap-2">
                      {/* Checkbox para selección múltiple */}
                      <input
                        type="checkbox"
                        checked={itemsSeleccionados.has(item.id)}
                        onChange={(e) => toggleItemSelection(item.id)}
                        aria-label={`Seleccionar ${item.nombrePersonalizado ?? 'ítem'}`}
                        className="shrink-0 w-4 h-4 rounded text-gold-500 cursor-pointer"
                      />
                      <ItemMiniatura producto={prod} fotoUrl={item.fotoUrl} onClick={() => setModalItemId(item.id)} />
                      <span className="w-2 h-2 sm:w-1.5 sm:h-1.5 rounded-full bg-gold-500 flex-shrink-0" title="Referencial" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-text-heading text-base sm:text-sm font-medium sm:font-normal truncate">
                          {item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem sin catálogo'}
                        </span>
                        <div className="flex items-center gap-2 mt-1 sm:mt-0">
                          <select
                            value={item.fuenteReferencial ?? ''}
                            onChange={(e) => actualizarItem(item.id, 'fuenteReferencial', e.target.value)}
                            className="rounded border border-border-subtle bg-bg-paper px-1.5 py-0.5 text-xs text-text-heading focus:border-gold-400 focus:outline-none h-8 sm:h-6"
                            aria-label="Fuente del ítem referencial"
                          >
                            <option value="">Fuente…</option>
                            {Object.entries(FUENTE_REFERENCIAL_LABEL).map(([valor, label]) => (
                              <option key={valor} value={valor}>{label}</option>
                            ))}
                          </select>
                          <GrupoReferencialInput
                            value={item.grupoReferencial ?? ''}
                            onChange={(v) => actualizarItem(item.id, 'grupoReferencial', v)}
                          />
                          {item.comentario && (
                            <input
                              type="text"
                              value={item.comentario}
                              onChange={(e) => actualizarComentario(item.id, e.target.value)}
                              placeholder="Comentario del ítem…"
                              className="w-full border-b border-border-subtle bg-transparent px-0 py-0.5 text-[10px] text-text-muted focus:border-brand focus:ring-0 placeholder-text-text-muted/40 mt-1 sm:mt-0"
                              aria-label={`Comentario ${item.nombrePersonalizado ?? item.id}`}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 w-full sm:w-auto mt-3 sm:mt-0 bg-surface-100 sm:bg-transparent p-3 sm:p-0 rounded border border-border-subtle/50 sm:border-0">
                    <div className="grid grid-cols-12 sm:flex items-center gap-2 w-full sm:w-auto">
                      <div className="col-span-3 sm:w-20">
                        <NumberInput
                          value={item.cantidad}
                          onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                          step={0.1}
                          min={0}
                          label=""
                          className="w-full text-right font-mono text-sm"
                          aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                        />
                      </div>
                      <div className="col-span-1 text-center text-text-muted text-xs">×</div>
                      <div className="col-span-4 sm:w-28">
                        <MoneyInput
                          value={item.precioUnitario}
                          onChange={(v) => actualizarItem(item.id, 'precioUnitario', v)}
                          label=""
                          className="w-full text-right font-mono text-sm"
                          aria-label={`Precio ${prod?.descripcion ?? item.id}`}
                        />
                      </div>
                      <div className="col-span-4 text-right">
                        <span className="font-mono text-sm font-semibold text-text-heading">
                          {formatCOP(total)}
                        </span>
                      </div>
                    </div>
                    {/* Acciones simplificadas */}
                    <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t border-border-subtle/50 sm:mt-0 sm:pt-0 sm:border-0 flex-shrink-0">
                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={async () => await store.items.eliminar(item.id)}
                        aria-label={`Eliminar ${item.nombrePersonalizado ?? 'ítem'}`}
                        title="Eliminar"
                        className="p-2 sm:p-1 text-text-muted hover:text-red-500 rounded transition-colors duration-fast"
                      >
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2.5 4h11M6.2 4V2.6h3.6V4M3.8 4l.65 9.3h7.1L12.2 4" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M6.6 7v4M9.4 7v4" strokeLinecap="round" />
                        </svg>
                      </button>

                      {/* Options dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setItemDropdownAbierto(itemDropdownAbierto === item.id ? null : item.id)
                          }}
                          aria-label="Más opciones"
                          title="Editar, mover"
                          className="p-2 sm:p-1 text-text-muted hover:text-gold-600 rounded transition-colors duration-fast"
                        >
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                            <circle cx="8" cy="3" r="1.5" />
                            <circle cx="8" cy="8" r="1.5" />
                            <circle cx="8" cy="13" r="1.5" />
                          </svg>
                        </button>
                        {itemDropdownAbierto === item.id && (
                      <div className="absolute top-full mt-1 w-full md:w-44 md:left-auto md:right-0 border border-border-subtle bg-bg-raised rounded shadow-md z-20 py-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                setModalItemId(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nombre = item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem'
                                actualizarItem(item.id, 'esReferencial', false)
                                mostrarInfo(`"${nombre}" movido a Ítems — ahora cuenta en el contrato.`, {
                                  etiqueta: 'Deshacer',
                                  onClick: () => actualizarItem(item.id, 'esReferencial', true),
                                })
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              ↔ Mover a Ítems
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
            <div className="flex justify-between text-sm font-semibold mt-2 border-t border-border-subtle pt-2">
              <span className="text-text-heading">Total Referencial</span>
              <span className="font-mono text-gold-600">{formatCOP(totalReferencial)}</span>
            </div>
            <p className="text-[11px] text-text-muted italic mt-1">No incluido en el contrato — inversión estimada informativa para el cliente.</p>
          </>
        )}
      </div>
    </>
  )
}
