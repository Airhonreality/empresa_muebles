import { MobileActionSheet } from '@/components/veta/mobile-dock'
import { ItemMiniatura } from '@/components/veta/item-miniatura'
import { NumberInput } from '@/components/veta/number-input'
import { MoneyInput } from '@/components/veta/money-input'
import { Trash2 } from 'lucide-react'
import { useToast } from '@/components/veta/toast-provider'
import { type ItemVariante, type ProductoCatalogo } from '@/lib/data'
import { parseNum } from '@/lib/cotizador/tarifas'
import { formatCurrency } from '@/lib/utils/format'

/**
 * Fila de un ítem de contrato de la variante (móvil: tarjeta con action sheet; escritorio:
 * fila con dropdown). Extraído de VarianteContenido sin cambios de comportamiento: el estado
 * y los handlers del orquestador llegan por props.
 */
export function FilaItemContrato({
  item,
  productMap,
  isMobile,
  itemsSeleccionados,
  toggleItemSelection,
  itemDropdownAbierto,
  setItemDropdownAbierto,
  setModalItemId,
  setItemAnidando,
  actualizarItem,
  actualizarComentario,
  onEliminar,
}: {
  item: ItemVariante
  productMap: Map<string, ProductoCatalogo>
  isMobile: boolean
  itemsSeleccionados: Set<string>
  toggleItemSelection: (itemId: string) => void
  itemDropdownAbierto: string | null
  setItemDropdownAbierto: (valor: string | null) => void
  setModalItemId: (valor: string | null) => void
  setItemAnidando: (valor: string | null) => void
  actualizarItem: (id: string, field: 'cantidad' | 'precioUnitario' | 'esReferencial', value: string | boolean) => Promise<void>
  actualizarComentario: (id: string, value: string) => Promise<void>
  onEliminar: (id: string) => Promise<void>
}) {
  const { mostrarInfo } = useToast()
          const prod = item.catalogoId ? productMap.get(item.catalogoId) : undefined
          const cantidadNum = parseNum(item.cantidad)
          const precioNum = parseNum(item.precioUnitario)
          const total = cantidadNum * precioNum
          return (
            <div
              key={item.id}
              id={`item-row-${item.id}`}
              className={`
                flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0 text-sm relative ${itemDropdownAbierto === item.id ? 'z-50' : ''}
                ${isMobile
                  ? 'border-l-3 border-gold-300 bg-surface-50 px-3 py-2 mb-2'
                  : 'sm:border-b sm:border-border-subtle/50 sm:border-l-0 sm:bg-transparent sm:pb-4 sm:pt-2 sm:pb-2 sm:pt-0 sm:last:pb-0 sm:last:border-0 sm:rounded sm:transition-colors sm:duration-500'}
              `}
              // Móvil: tocar el cuerpo de la fila abre la edición del ítem. Los controles
              // (± , cantidad, precio, ⋮, checkbox) son elementos propios y no disparan esto.
              // Se eliminó el "deslizar para editar": su panel de acciones absoluto cubría
              // la fila entera y bloqueaba el − / + / cantidad en el celular.
              onClick={isMobile
                ? (e) => {
                    if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [role="option"]')) return
                    setModalItemId(item.id)
                  }
                : undefined}
              aria-label={`Ítem ${item.nombrePersonalizado ?? prod?.descripcion ?? 'sin nombre'}`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 sm:gap-2">
                  {/* t-160: checkbox para selección múltiple */}
                  <input
                    type="checkbox"
                    checked={itemsSeleccionados.has(item.id)}
                    onChange={() => toggleItemSelection(item.id)}
                    aria-label={`Seleccionar ${item.nombrePersonalizado ?? 'ítem'}`}
                    className="shrink-0 w-4 h-4 rounded text-gold-500 cursor-pointer"
                  />
                  <ItemMiniatura producto={prod} fotoUrl={item.fotoUrl} onClick={() => setModalItemId(item.id)} />
                  <div className="flex flex-col min-w-0">
                    <span className="text-text-heading text-base sm:text-sm font-medium sm:font-normal truncate">
                      {item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem sin catálogo'}
                    </span>
                    {item.comentario && (
                      <input
                        type="text"
                        value={item.comentario}
                        onChange={(e) => actualizarComentario(item.id, e.target.value)}
                        placeholder="Comentario del ítem…"
                        className="w-full border-b border-border-subtle bg-transparent px-0 py-0.5 text-[10px] text-text-muted focus:border-brand focus:ring-0 placeholder-text-text-muted/40"
                        aria-label={`Comentario ${item.nombrePersonalizado ?? item.id}`}
                      />
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 w-full sm:w-auto mt-3 sm:mt-0 bg-surface-100 sm:bg-transparent p-3 sm:p-0 rounded border border-border-subtle/50 sm:border-0">
                <div className="grid grid-cols-12 sm:flex items-center gap-2 w-full sm:w-auto">
                  {/* Móvil: el stepper ocupa la fila completa (con 3 columnas de 144px el campo quedaba en ~26px). */}
                  <div className={isMobile ? 'col-span-12' : 'sm:w-28'}>
                    {isMobile ? (
                      <div className="flex items-center justify-between gap-1 w-full border rounded border-border-subtle bg-bg-paper">
                        <button
                          type="button"
                          onClick={() => {
                            const n = Math.max(0, parseNum(item.cantidad) - 1)
                            void actualizarItem(item.id, 'cantidad', String(n))
                          }}
                          disabled={parseNum(item.cantidad) <= 0}
                          aria-label={`Disminuir cantidad de ${prod?.descripcion ?? item.id}`}
                          className="min-h-11 min-w-11 flex items-center justify-center text-lg text-text-muted hover:text-gold-600 hover:bg-bg-alt rounded-l disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          −
                        </button>
                        {/* Móvil: la cantidad es editable (teclado decimal, ej. 2,5 m²). Antes era un span fijo. */}
                        <NumberInput
                          value={item.cantidad}
                          onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                          step={1}
                          min={0}
                          label=""
                          inputMode="decimal"
                          className="flex-1 min-w-0 text-center font-mono text-sm"
                          aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const n = parseNum(item.cantidad) + 1
                            void actualizarItem(item.id, 'cantidad', String(n))
                          }}
                          aria-label={`Aumentar cantidad de ${prod?.descripcion ?? item.id}`}
                          className="min-h-11 min-w-11 flex items-center justify-center text-lg text-text-muted hover:text-gold-600 hover:bg-bg-alt rounded-r"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <NumberInput
                        value={item.cantidad}
                        onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                        step={0.1}
                        min={0}
                        label=""
                        className="w-full text-right font-mono text-sm"
                        aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                      />
                    )}
                  </div>
                  <div className="hidden sm:block sm:col-span-1 text-center text-text-muted text-xs">×</div>
                  <div className="col-span-6 sm:w-28">
                    <MoneyInput
                      value={item.precioUnitario}
                      onChange={(v) => actualizarItem(item.id, 'precioUnitario', v)}
                      label=""
                      className="w-full text-right font-mono text-sm"
                      aria-label={`Precio ${prod?.descripcion ?? item.id}`}
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-3 text-right min-w-0">
                    <span className="font-mono text-sm font-semibold text-text-heading">
                      {formatCurrency(total)}
                    </span>
                  </div>
                </div>
                {/* Fase V: ⋮ abre Action Sheet flotante inferior en móvil en lugar de dropdown estático */}
                <div className="flex items-center justify-end gap-1 flex-shrink-0">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setItemDropdownAbierto(itemDropdownAbierto === item.id ? null : item.id)
                      }}
                      aria-label="Más opciones"
                      title="Editar, mover, anidar, eliminar"
                      className="p-3 text-text-muted hover:text-gold-600 rounded hover:bg-bg-alt transition-colors duration-fast"
                    >
                      <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
                        <circle cx="8" cy="3" r="1.5" />
                        <circle cx="8" cy="8" r="1.5" />
                        <circle cx="8" cy="13" r="1.5" />
                      </svg>
                    </button>
                    {itemDropdownAbierto === item.id && (
                      <>
                        {isMobile ? (
                          <MobileActionSheet open onClose={() => setItemDropdownAbierto(null)} title="Opciones del ítem">
                            <div className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalItemId(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Editar ítem"
                                >
                                  Editar ítem
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nombre = item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem'
                                    actualizarItem(item.id, 'esReferencial', !item.esReferencial)
                                    mostrarInfo(`"${nombre}" movido a ${item.esReferencial ? 'Ítems' : 'Presupuesto Adicional'}.`, {
                                      etiqueta: 'Deshacer',
                                      onClick: () => actualizarItem(item.id, 'esReferencial', !item.esReferencial),
                                    })
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Mover a ítems o presupuesto"
                                >
                                  ↔ Mover a {item.esReferencial ? 'Ítems' : 'Presupuesto'}
                                </button>
                                <div className="border-t border-border-subtle my-2" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setItemAnidando(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Anidar este item en un grupo"
                                >
                                  Anidar en grupo
                                </button>
                                <div className="border-t border-border-subtle my-2" />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onEliminar(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0 text-red-600 font-medium"
                                  title="Eliminar ítem"
                                >
                                  <Trash2 className="w-4 h-4" /> Eliminar ítem
                                </button>
                              </div>
                          </MobileActionSheet>
                        ) : (
                          <div className="absolute right-0 top-full mt-1 w-44 bg-bg-raised border border-border-subtle rounded shadow-md z-50 py-1" onClick={(e) => e.stopPropagation()}>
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
                                actualizarItem(item.id, 'esReferencial', !item.esReferencial)
                                mostrarInfo(`"${nombre}" movido a ${item.esReferencial ? 'Ítems' : 'Presupuesto Adicional'}.`, {
                                  etiqueta: 'Deshacer',
                                  onClick: () => actualizarItem(item.id, 'esReferencial', !item.esReferencial),
                                })
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              ↔ Mover a {item.esReferencial ? 'Ítems' : 'Presupuesto'}
                            </button>
                            <div className="border-t border-border-subtle my-1" />
                            <button
                              type="button"
                              onClick={() => {
                                setItemAnidando(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                              title="Anidar este item en un grupo"
                            >
                              Anidar en grupo
                            </button>
                            <div className="border-t border-border-subtle my-1" />
                            <button
                              type="button"
                              onClick={async () => {
                                await onEliminar(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast text-red-600 font-medium"
                              title="Eliminar ítem"
                            >
                              <Trash2 className="w-3 h-3" /> Eliminar ítem
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
}
