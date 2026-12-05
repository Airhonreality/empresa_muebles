import { DropdownMenu } from '@/components/veta/dropdown-menu'
import { Button } from '@/components/veta/button'
import { GrupoDescripcionEditor } from '@/components/cotizador/GrupoDescripcionEditor'
import { type GrupoItem, type ItemVariante } from '@/lib/data'
import { actualizarGrupoItemAction, obtenerContenedorDescriptivoGrupoAction } from '@/lib/data/actions/core'
import { type useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { type ReactElement } from 'react'
import { type ContenedorModalEstado } from './ModalesItemVariante'

/**
 * Nodo recursivo de grupo/subgrupo de la variante (toolbar del grupo, descripción, subgrupos e
 * ítems propios). Extraído de VarianteContenido sin cambios de comportamiento: el estado de
 * edición de grupos vive en el orquestador y llega por props.
 */
export function GrupoItemNodo({
  grupo,
  grupos,
  itemsContractuales,
  espacioId,
  store,
  nombreNuevoGrupo,
  setNombreNuevoGrupo,
  creandoGrupoPadreId,
  setCreandoGrupoPadreId,
  setContenedorModal,
  setCrearProducto,
  setModoBusquedaItem,
  setBusquedaEsReferencial,
  setGrupoAñadiendo,
  renderItemRow,
}: {
  grupo: GrupoItem
  grupos: GrupoItem[]
  itemsContractuales: ItemVariante[]
  espacioId: string
  store: ReturnType<typeof useCotizadorCompat>['store']
  nombreNuevoGrupo: string
  setNombreNuevoGrupo: (valor: string) => void
  creandoGrupoPadreId: string | null | undefined
  setCreandoGrupoPadreId: (valor: string | null | undefined) => void
  setContenedorModal: (valor: ContenedorModalEstado | null) => void
  setCrearProducto: (valor: { descripcion?: string } | null) => void
  setModoBusquedaItem: (valor: 'off' | 'normal') => void
  setBusquedaEsReferencial: (valor: boolean) => void
  setGrupoAñadiendo: (valor: string | null) => void
  renderItemRow: (item: ItemVariante) => ReactElement
}) {
  const hijos = grupos.filter((g) => g.padreId === grupo.id).sort((a, b) => a.orden - b.orden)
  const itemsPropios = itemsContractuales.filter((it) => it.grupoItemId === grupo.id)
  const renderSubgrupo = (h: GrupoItem): ReactElement => (
    <GrupoItemNodo
      key={h.id}
      grupo={h}
      grupos={grupos}
      itemsContractuales={itemsContractuales}
      espacioId={espacioId}
      store={store}
      nombreNuevoGrupo={nombreNuevoGrupo}
      setNombreNuevoGrupo={setNombreNuevoGrupo}
      creandoGrupoPadreId={creandoGrupoPadreId}
      setCreandoGrupoPadreId={setCreandoGrupoPadreId}
      setContenedorModal={setContenedorModal}
      setCrearProducto={setCrearProducto}
      setModoBusquedaItem={setModoBusquedaItem}
      setBusquedaEsReferencial={setBusquedaEsReferencial}
      setGrupoAñadiendo={setGrupoAñadiendo}
      renderItemRow={renderItemRow}
    />
  )
            return (
              <div key={grupo.id} className="mb-2 ml-3">
                {/* t-160: Toolbar de grupo — diseñada para agregar items dentro de este grupo */}
                <div className="flex items-center justify-between gap-2 border-l-3 border-gold-400 bg-bg-raised/30 px-3 py-2">
                  <span className="text-xs font-semibold text-text-heading truncate">{grupo.nombre}</span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <DropdownMenu
                      items={[
                        {
                          id: 'editar-grupo',
                          label: 'Editar nombre',
                          onClick: () => setNombreNuevoGrupo(grupo.nombre),
                          title: 'Editar nombre del grupo',
                        },
                        {
                          id: 'clonar-grupo',
                          label: 'Clonar grupo',
                          onClick: async () => {
                            if (!confirm("¿Clonar este grupo y sus ítems?")) return
                            const clonado = await store.gruposItem.duplicar(grupo.id)
                            if (clonado) {
                              // refresh handled by store reactivity
                            }
                          },
                          title: 'Clonar grupo y sus ítems',
                        },
                        {
                          id: 'publicar-grupo',
                          label: 'Publicar grupo',
                          variant: 'secondary',
                          disabled: grupo.estado === 'permanente',
                          onClick: async () => {
                            await actualizarGrupoItemAction(grupo.id, { estado: 'permanente' })
                          },
                          title: grupo.estado === 'permanente' ? 'Ya está publicado' : 'Publicar grupo',
                        },
                        {
                          id: 'detalles-grupo',
                          label: 'Detalles',
                          onClick: async () => {
                            setContenedorModal({ grupoId: grupo.id, contenedor: null, cargando: true, error: null })
                            try {
                              const contenedor = await Promise.race([
                                obtenerContenedorDescriptivoGrupoAction(grupo.id),
                                new Promise<never>((_, reject) =>
                                  setTimeout(() => reject(new Error('La consulta tardó demasiado. Revisa tu conexión e intenta de nuevo.')), 15000),
                                ),
                              ])
                              setContenedorModal({
                                grupoId: grupo.id,
                                contenedor: contenedor ?? null,
                                cargando: false,
                                error: null,
                              })
                            } catch (err) {
                              setContenedorModal({
                                grupoId: grupo.id,
                                contenedor: null,
                                cargando: false,
                                error: err instanceof Error ? err.message : 'No se pudieron cargar los detalles.',
                              })
                            }
                          },
                          title: 'Ver detalles del grupo',
                        },
                        {
                          id: 'convertir-grupo',
                          label: 'Convertir a producto',
                          variant: 'secondary',
                          onClick: () => {
                            setCrearProducto({})
                            setContenedorModal(null)
                          },
                          title: 'Convertir grupo a producto del catálogo',
                        },
                        {
                          id: 'eliminar-grupo',
                          label: 'Eliminar grupo',
                          variant: 'destructive',
                          onClick: async () => {
                            const ok = await store.gruposItem.eliminar(grupo.id)
                            if (!ok) window.alert('No se puede eliminar: este grupo tiene subgrupos dentro. Elimínalos primero.')
                            setContenedorModal(null)
                          },
                          title: 'Eliminar grupo (los ítems pasan a Sin grupo)',
                        },
                      ]}
                      menuWidth="w-56"
                    />
                    <Button
                      variant="secondary"
                      size="md"
                      className="text-xs h-6"
                      onClick={() => {
                        setModoBusquedaItem('normal')
                        setBusquedaEsReferencial(false)
                        setGrupoAñadiendo(grupo.id)
                      }}
                      title="Agregar item dentro de este grupo"
                    >
                      + Item
                    </Button>

                    {/* Menú de opciones del grupo */}
                    <button
                      type="button"
                      onClick={() => { setCreandoGrupoPadreId(grupo.id); setNombreNuevoGrupo('') }}
                      className="text-[11px] text-gold-600 hover:text-gold-700 px-1.5 py-0.5 rounded transition-colors duration-fast"
                      title="Crear subgrupo dentro de este grupo"
                    >
                      + Sub
                    </button>
                  </div>
                </div>
                <GrupoDescripcionEditor grupoId={grupo.id} />
                {creandoGrupoPadreId === grupo.id && (
                  <div className="flex items-center gap-2 mt-2 ml-2">
                    <input
                      type="text"
                      autoFocus
                      value={nombreNuevoGrupo}
                      onChange={(e) => setNombreNuevoGrupo(e.target.value)}
                      placeholder="Nombre del subgrupo"
                      className="flex-1 rounded-sm border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-brand focus:outline-none"
                    />
                    <Button
                      variant="primary"
                      size="md"
                      disabled={!nombreNuevoGrupo.trim()}
                      onClick={async () => {
                        await store.gruposItem.crear(espacioId, nombreNuevoGrupo.trim(), grupo.id)
                        setCreandoGrupoPadreId(undefined)
                        setNombreNuevoGrupo('')
                      }}
                    >
                      Crear
                    </Button>
                    <Button variant="ghost" size="md" onClick={() => setCreandoGrupoPadreId(undefined)}>Cancelar</Button>
                  </div>
                )}
                <div className="pl-2 mt-1">
                  {itemsPropios.map(renderItemRow)}
                  {hijos.map((h) => renderSubgrupo(h))}
                </div>
              </div>
            )
}
