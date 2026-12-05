import { Check } from 'lucide-react'
import { Button } from '@/components/veta/button'
import { MoneyInput } from '@/components/veta/money-input'
import { GalleryOverlay } from '@/components/veta/gallery-lightbox'
import { Modal } from '@/components/veta/modal'
import { ContenedorDetalles } from '@/components/veta/contenedor-detalles'
import { ItemEditorModal } from '@/components/negocio/item-editor-modal'
import { ProductoFormModal } from '@/components/negocio/producto-form-modal'
import { type ContenedorDescriptivo, type GrupoItem, type ItemVariante, type ProductoCatalogo } from '@/lib/data'
import { obtenerContenedorDescriptivoGrupoAction } from '@/lib/data/actions/core'
import { type useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { type useItemLibreVariante } from './useItemLibreVariante'

export type ContenedorModalEstado = {
  grupoId: string
  contenedor: ContenedorDescriptivo | null
  cargando: boolean
  error: string | null
}

/**
 * Modales de una variante: editor de ítem, detalles de grupo, anidar en grupo, crear/editar
 * producto de catálogo, ítem a medida y visor de fotos de artefactos. Extraído de
 * VarianteContenido sin cambios de comportamiento; el estado llega por props.
 */
export function ModalesItemVariante({
  store,
  espacioId,
  proyectoId,
  catalogo,
  grupos,
  modalItem,
  modalProd,
  onCerrarModalItem,
  contenedorModal,
  setContenedorModal,
  itemAnidando,
  setItemAnidando,
  crearProducto,
  setCrearProducto,
  productoAEditar,
  setProductoAEditar,
  itemLibre,
  grupoAñadiendo,
  setGrupoAñadiendo,
  zoomFotosArtefacto,
  setZoomFotosArtefacto,
}: {
  store: ReturnType<typeof useCotizadorCompat>['store']
  espacioId: string
  proyectoId: string
  catalogo: ProductoCatalogo[]
  grupos: GrupoItem[]
  modalItem: ItemVariante | undefined
  modalProd: ProductoCatalogo | undefined
  onCerrarModalItem: () => void
  contenedorModal: ContenedorModalEstado | null
  setContenedorModal: (valor: ContenedorModalEstado | null) => void
  itemAnidando: string | null
  setItemAnidando: (valor: string | null) => void
  crearProducto: { descripcion?: string } | null
  setCrearProducto: (valor: { descripcion?: string } | null) => void
  productoAEditar: ProductoCatalogo | null
  setProductoAEditar: (valor: ProductoCatalogo | null) => void
  itemLibre: ReturnType<typeof useItemLibreVariante>
  grupoAñadiendo: string | null
  setGrupoAñadiendo: (valor: string | null) => void
  zoomFotosArtefacto: { urls: string[]; index: number } | null
  setZoomFotosArtefacto: (valor: { urls: string[]; index: number } | null) => void
}) {
  return (
    <>
      {modalItem && (
        <ItemEditorModal
          item={modalItem}
          producto={modalProd}
          catalogo={catalogo}
          grupos={grupos}
          onClose={() => onCerrarModalItem()}
          onSave={async (cambios) => {
            await store.items.actualizar(modalItem.id, cambios)
          }}
          onReemplazarProducto={async (nuevoProducto, mantenerPrecioActual) => {
            const nuevoPrecio = mantenerPrecioActual
              ? modalItem.precioUnitario
              : (nuevoProducto.precioPublico ?? modalItem.precioUnitario)
            await store.items.actualizar(modalItem.id, {
              catalogoId: nuevoProducto.id,
              nombrePersonalizado: null,
              precioUnitario: nuevoPrecio,
            })
          }}
          onEliminar={async () => {
            await store.items.eliminar(modalItem.id)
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

      {crearProducto && (
        <ProductoFormModal
          open={true}
          proyectoOrigenId={proyectoId}
          initialDescripcion={crearProducto.descripcion}
          catalogo={store.catalogo.listar()}
          proveedores={store.proveedores.listar()}
          crearProducto={store.catalogo.crear}
          actualizarProducto={store.catalogo.actualizar}
          eliminarProducto={store.catalogo.eliminar}
          crearProveedor={store.proveedores.crear}
          onClose={() => setCrearProducto(null)}
          onSaved={(producto) => {
            // Crear desde el cotizador = crear + agregar al espacio actual. El id se
            // genera acá para reutilizar el mismo resaltado optimista de la búsqueda.
            const id = crypto.randomUUID()
            void store.items.crear({
              id,
              varianteId: espacioId,
              catalogoId: producto.id,
              nombrePersonalizado: null,
              cantidad: '1',
              precioUnitario: producto.precioPublico ?? '0',
              esReferencial: false,
            })
            setCrearProducto(null)
          }}
        />
      )}

      {productoAEditar && (
        <ProductoFormModal
          open={true}
          producto={productoAEditar}
          catalogo={store.catalogo.listar()}
          proveedores={store.proveedores.listar()}
          crearProducto={store.catalogo.crear}
          actualizarProducto={store.catalogo.actualizar}
          eliminarProducto={store.catalogo.eliminar}
          crearProveedor={store.proveedores.crear}
          onClose={() => setProductoAEditar(null)}
        />
      )}

      {itemLibre.creando && (
        <Modal
          open={true}
          onClose={() => itemLibre.setCreando(false)}
          title="Agregar Ítem a Medida (Sin Catálogo)"
        >
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              Crea un ítem a la medida para este espacio sin salir de la cotización.
            </p>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">
                Descripción o Nombre del Ítem *
              </label>
              <input
                type="text"
                value={itemLibre.nombre}
                onChange={(e) => itemLibre.setNombre(e.target.value)}
                placeholder="Ej: Módulo especial a medida"
                className="w-full rounded border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">Cantidad</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={itemLibre.cantidad}
                  onChange={(e) => itemLibre.setCantidad(e.target.value)}
                  className="w-full rounded border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">Precio Unitario (COP)</label>
                <MoneyInput
                  value={itemLibre.precio}
                  onChange={itemLibre.setPrecio}
                  className="w-full text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
              <input
                type="checkbox"
                checked={itemLibre.esRef}
                onChange={(e) => itemLibre.setEsRef(e.target.checked)}
                className="rounded text-gold-500 focus:ring-gold-400"
              />
              <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
            </label>
            {grupoAñadiendo && (
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 rounded bg-blue-50/50 px-2 py-1">
                <Check className="w-3 h-3 shrink-0" /> Se agregará dentro del grupo
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
              <Button variant="ghost" size="md" onClick={() => {
                itemLibre.setCreando(false)
                setGrupoAñadiendo(null)
              }}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!itemLibre.nombre.trim()}
                onClick={() => {
                  // 2026-10-01: mismo patrón que la búsqueda de catálogo -- id generado antes de
                  // disparar la mutación, para que el resaltado no espere al servidor.
                  const id = crypto.randomUUID()
                  void store.items.crear({
                    id,
                    varianteId: espacioId,
                    catalogoId: null,
                    nombrePersonalizado: itemLibre.nombre.trim(),
                    cantidad: itemLibre.cantidad,
                    precioUnitario: itemLibre.precio,
                    esReferencial: itemLibre.esRef,
                    grupoItemId: grupoAñadiendo ?? undefined,
                  })
                  itemLibre.setCreando(false)
                  setGrupoAñadiendo(null)
                  itemLibre.setNombre('')
                  itemLibre.setCantidad('1')
                  itemLibre.setPrecio('0')
                }}
              >
                + Agregar a Cotización
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {zoomFotosArtefacto && (
        <GalleryOverlay
          imagenes={zoomFotosArtefacto.urls.map((url, i) => ({ url, alt: `Foto del artefacto ${i + 1}`, id: `${url}-${i}` }))}
          initialIndex={zoomFotosArtefacto.index}
          onClose={() => setZoomFotosArtefacto(null)}
        />
      )}
    </>
  )
}
