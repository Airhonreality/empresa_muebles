'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { obtenerSnapshotComprasAction } from '../actions/lecturas-compras'
import type { ComprasSnapshot } from './compras-types'
import { comprasKeys } from './queryKeys'

// Snapshot de lectura de proveedores (lote 5). Las pantallas lo invalidan por NOTIFY.
// Las mutaciones de órdenes de compra se retiraron del ERP: el maestro de proveedores
// (y sus cuentas bancarias) sigue en uso por el cotizador y el MCP.
export function useComprasSnapshot() {
  return useQuery<ComprasSnapshot>({
    queryKey: comprasKeys.snapshot,
    queryFn: obtenerSnapshotComprasAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Tablas que alimentan el snapshot de proveedores (lecturas-compras.ts).
export const TABLAS_COMPRAS = [
  'ordenes_compra', 'items_orden_compra', 'proveedores', 'proveedor_cuentas_bancarias', 'bancos',
  'cuentas_cobro_proveedor', 'obligaciones_pendientes', 'registros_gate_caja', 'proyectos',
  'productos_catalogo', 'verificaciones', 'schemas_proyecto', 'bom_material', 'recepciones_material',
] as const
