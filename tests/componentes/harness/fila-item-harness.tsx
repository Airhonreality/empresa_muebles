'use client'
// Harness: monta FilaItemContrato (vista móvil real) con estado local, sin store ni base de datos.
// La cantidad emitida por actualizarItem se expone en <pre data-testid="cantidad-emitida"> para que
// la prueba verifique que el cambio se propaga al orquestador.
import { useState } from 'react'
import { ToastProvider } from '@/components/veta/toast-provider'
import { FilaItemContrato } from '@/app/erp/(modern)/cotizador/components/FilaItemContrato'
import type { ItemVariante, ProductoCatalogo } from '@/lib/data/contracts'

const ITEM_INICIAL: ItemVariante = {
  id: 'item-1',
  varianteId: 'var-1',
  catalogoId: 'cat-1',
  nombrePersonalizado: 'Mesón de cuarzo',
  cantidad: '1',
  precioUnitario: '250000',
  totalLinea: null,
  anulado: false,
  esReferencial: false,
  fuenteReferencial: null,
  grupoReferencial: null,
  comentario: null,
  grupoItemId: null,
} as unknown as ItemVariante

const PRODUCTO: ProductoCatalogo = {
  id: 'cat-1',
  sku: 'MES-1',
  descripcion: 'Mesón de cuarzo',
  tipo: null,
  unidadMedida: 'm2',
  precioDirecto: null,
  precioPublico: null,
  stockActual: 0,
  proveedorId: null,
  imagenUrl: null,
} as unknown as ProductoCatalogo

export function FilaItemHarness() {
  const [item, setItem] = useState<ItemVariante>(ITEM_INICIAL)
  const actualizarItem = async (_id: string, field: string, value: string | boolean) => {
    if (field === 'cantidad') setItem((prev) => ({ ...prev, cantidad: String(value) }))
  }
  return (
    <ToastProvider>
      <div style={{ width: 390, padding: 16 }}>
        <div>
          <FilaItemContrato
            item={item}
            productMap={new Map([[PRODUCTO.id, PRODUCTO]])}
            isMobile
            itemsSeleccionados={new Set()}
            toggleItemSelection={() => {}}
            itemDropdownAbierto={null}
            setItemDropdownAbierto={() => {}}
            setModalItemId={() => {}}
            setItemAnidando={() => {}}
            actualizarItem={actualizarItem}
            actualizarComentario={async () => {}}
            onEliminar={async () => {}}
          />
        </div>
        <pre data-testid="cantidad-emitida">{item.cantidad}</pre>
        <button type="button">fuera</button>
      </div>
    </ToastProvider>
  )
}
