'use client'

import type { ReactElement } from 'react'
import { ItemEditorModal } from '@/components/negocio/item-editor-modal'
import { Modal } from '@/components/veta/modal'
import { ContenedorDetalles } from '@/components/veta/contenedor-detalles'
import { Button } from '@/components/veta/button'
import { obtenerContenedorDescriptivoGrupoAction } from '@/lib/data/actions/core'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { GrupoItem, ItemVariante, ProductoCatalogo } from '@/lib/data'
import { quitarPrecioDeCatalogo } from '@/lib/cotizador/plantilla-estancia'
import type { ContenedorModalEstado } from './estancia-tipos'

export interface EstanciaModalesItemProps {
  item: ItemVariante | undefined
  producto: ProductoCatalogo | undefined
  catalogo: ProductoCatalogo[]
  grupos: GrupoItem[]
  setModalItemId: (itemId: string | null) => void
  setProductoAEditar: (producto: ProductoCatalogo | null) => void
  contenedorModal: ContenedorModalEstado | null
  setContenedorModal: (valor: ContenedorModalEstado | null) => void
  itemAnidando: string | null
  setItemAnidando: (itemId: string | null) => void
  /** Destino plantilla: el editor de ítem oculta los campos que la plantilla no guarda. */
  modoPlantilla: boolean
}

/** Modales de un ítem de la estancia: editor de ítem, detalles de grupo y anidar en grupo. Extraídos de VarianteContenido. */
export function EstanciaModalesItem({
  item,
  producto,
  catalogo,
  grupos,
  setModalItemId,
  setProductoAEditar,
  contenedorModal,
  setContenedorModal,
  itemAnidando,
  setItemAnidando,
  modoPlantilla,
}: EstanciaModalesItemProps): ReactElement {
  const { store } = useCotizadorCompat()
  return (
    <>
      {item && (
        <ItemEditorModal
          item={item}
          producto={producto}
          catalogo={catalogo}
          grupos={grupos}
          destino={modoPlantilla ? 'plantilla' : 'proyecto'}
          onClose={() => setModalItemId(null)}
          onSave={async (cambios) => {
            // En plantilla, el precio de un ítem de catálogo no se edita: no viaja en el parche (H4).
            await store.items.actualizar(item.id, modoPlantilla ? quitarPrecioDeCatalogo(cambios, Boolean(item.catalogoId)) : cambios)
          }}
          onReemplazarProducto={async (nuevoProducto, mantenerPrecioActual) => {
            const nuevoPrecio = mantenerPrecioActual
              ? item.precioUnitario
              : (nuevoProducto.precioPublico ?? item.precioUnitario)
            const parche = {
              catalogoId: nuevoProducto.id,
              nombrePersonalizado: null,
              precioUnitario: nuevoPrecio,
            }
            await store.items.actualizar(item.id, modoPlantilla ? quitarPrecioDeCatalogo(parche, true) : parche)
          }}
          onEliminar={async () => {
            await store.items.eliminar(item.id)
          }}
          onEditarProducto={(producto) => setProductoAEditar(producto)}
        />
      )}

      {/* Modal de detalles del grupo (Compartido con espacio vía ContenedorDescriptivo) */}
      {contenedorModal && (
        <Modal
          open={true}
          onClose={() => setContenedorModal(null)}
          title={contenedorModal.cargando ? 'Cargando detalles…' : `Detalles del grupo`}
          maxWidthClassName="max-w-2xl"
        >
          {contenedorModal.cargando ? (
            <p className="text-xs text-text-muted italic">Cargando detalles del grupo…</p>
          ) : contenedorModal.error ? (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {contenedorModal.error}
              <button
                type="button"
                onClick={() => {
                  setContenedorModal({ ...contenedorModal, cargando: true, error: null })
                  void obtenerContenedorDescriptivoGrupoAction(contenedorModal.grupoId).then(
                    (c) =>
                      setContenedorModal({
                        grupoId: contenedorModal.grupoId,
                        contenedor: c ?? null,
                        cargando: false,
                        error: null,
                      }),
                    (err) =>
                      setContenedorModal({
                        grupoId: contenedorModal.grupoId,
                        contenedor: null,
                        cargando: false,
                        error: err instanceof Error ? err.message : 'No se pudieron cargar los detalles.',
                      }),
                  )
                }}
                className="mt-2 underline text-sm text-red-600 hover:text-red-700"
              >
                Reintentar
              </button>
            </div>
          ) : !contenedorModal.contenedor ? (
            <div className="rounded border border-border-subtle bg-bg-paper p-4 text-sm text-text-muted">
              Este grupo aún no tiene detalles cargados.
            </div>
          ) : (
            <ContenedorDetalles contenedor={contenedorModal.contenedor} />
          )}
        </Modal>
      )}

      {/* Modal para anidar item en grupo */}
      {itemAnidando && (
        <Modal
          open={true}
          onClose={() => setItemAnidando(null)}
          title="Anidar Item en Grupo"
        >
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              Selecciona el grupo donde deseas anidar este item:
            </p>
            {grupos.length === 0 ? (
              <p className="text-xs text-text-muted italic">
                No hay grupos creados. Crea un grupo primero.
              </p>
            ) : (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {grupos.map((grupo) => (
                  <button
                    key={grupo.id}
                    type="button"
                    onClick={async () => {
                      await store.items.actualizar(itemAnidando, { grupoItemId: grupo.id })
                      setItemAnidando(null)
                    }}
                    className="w-full text-left px-3 py-2 rounded border border-border-subtle hover:bg-bg-alt hover:border-gold-400 transition-all text-xs text-text-heading"
                  >
                    {'  '.repeat(grupo.padreId ? 1 : 0)}{grupo.nombre}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-2 border-t border-border-subtle">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setItemAnidando(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
