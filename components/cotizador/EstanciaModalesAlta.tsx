'use client'

import type { ReactElement } from 'react'
import { MoneyInput } from '@/components/veta/money-input'
import { Modal } from '@/components/veta/modal'
import { Button } from '@/components/veta/button'
import { ProductoFormModal } from '@/components/veta/producto-form-modal'
import { Check } from 'lucide-react'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { ProductoCatalogo } from '@/lib/data'

export interface EstanciaModalesAltaProps {
  espacioVarianteId: string
  proyectoId: string | null
  crearProducto: { descripcion?: string } | null
  setCrearProducto: (valor: { descripcion?: string } | null) => void
  productoAEditar: ProductoCatalogo | null
  setProductoAEditar: (producto: ProductoCatalogo | null) => void
  creandoItemLibre: boolean
  setCreandoItemLibre: (valor: boolean) => void
  itemLibreNombre: string
  setItemLibreNombre: (valor: string) => void
  itemLibreCantidad: string
  setItemLibreCantidad: (valor: string) => void
  itemLibrePrecio: string
  setItemLibrePrecio: (valor: string) => void
  itemLibreEsRef: boolean
  setItemLibreEsRef: (valor: boolean) => void
  grupoAñadiendo: string | null
  setGrupoAñadiendo: (grupoId: string | null) => void
}

/** Alta de producto (crear/editar) y de ítem a medida dentro de la estancia. Extraído de VarianteContenido. */
export function EstanciaModalesAlta({
  espacioVarianteId,
  proyectoId,
  crearProducto,
  setCrearProducto,
  productoAEditar,
  setProductoAEditar,
  creandoItemLibre,
  setCreandoItemLibre,
  itemLibreNombre,
  setItemLibreNombre,
  itemLibreCantidad,
  setItemLibreCantidad,
  itemLibrePrecio,
  setItemLibrePrecio,
  itemLibreEsRef,
  setItemLibreEsRef,
  grupoAñadiendo,
  setGrupoAñadiendo,
}: EstanciaModalesAltaProps): ReactElement {
  const { store } = useCotizadorCompat()
  return (
    <>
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
              varianteId: espacioVarianteId,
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

      {creandoItemLibre && (
        <Modal
          open={true}
          onClose={() => setCreandoItemLibre(false)}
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
                value={itemLibreNombre}
                onChange={(e) => setItemLibreNombre(e.target.value)}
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
                  value={itemLibreCantidad}
                  onChange={(e) => setItemLibreCantidad(e.target.value)}
                  className="w-full rounded border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">Precio Unitario (COP)</label>
                <MoneyInput
                  value={itemLibrePrecio}
                  onChange={setItemLibrePrecio}
                  className="w-full text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
              <input
                type="checkbox"
                checked={itemLibreEsRef}
                onChange={(e) => setItemLibreEsRef(e.target.checked)}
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
                setCreandoItemLibre(false)
                setGrupoAñadiendo(null)
              }}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!itemLibreNombre.trim()}
                onClick={() => {
                  // 2026-10-01: mismo patrón que la búsqueda de catálogo -- id generado antes de
                  // disparar la mutación, para que el resaltado no espere al servidor.
                  const id = crypto.randomUUID()
                  void store.items.crear({
                    id,
                    varianteId: espacioVarianteId,
                    catalogoId: null,
                    nombrePersonalizado: itemLibreNombre.trim(),
                    cantidad: itemLibreCantidad,
                    precioUnitario: itemLibrePrecio,
                    esReferencial: itemLibreEsRef,
                    grupoItemId: grupoAñadiendo ?? undefined,
                  })
                  setCreandoItemLibre(false)
                  setGrupoAñadiendo(null)
                  setItemLibreNombre('')
                  setItemLibreCantidad('1')
                  setItemLibrePrecio('0')
                }}
              >
                + Agregar a Cotización
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
