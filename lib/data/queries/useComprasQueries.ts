'use client'

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  actualizarChecksRecepcionAction,
  crearItemOrdenCompraAction,
  crearItemsOrdenCompraDesdeSugeridosAction,
  crearRecepcionMaterialAction,
} from '../actions/f4'
import { actualizarEstadoOrdenCompraAction, crearOrdenCompraAction } from '../actions/f6'
import { crearReprocesoAction } from '../actions/f5'
import { obtenerSnapshotComprasAction } from '../actions/lecturas-compras'
import type { ComprasSnapshot } from './compras-types'
import { comprasKeys } from './queryKeys'

// Compras y recepción de material (lotes 4.2 y 4.3). Sin optimismo: las pantallas siguen leyendo
// ordenes_compra, items_orden_compra y recepciones_material del DataStore, que se refresca por NOTIFY
// (estas tablas tienen veta_notify_trigger). No hay snapshot TanStack de compras, así que no hay clave.

export function useCrearOrdenCompraMutation() {
  return useMutation({
    mutationFn: (values: Parameters<typeof crearOrdenCompraAction>[0]) => crearOrdenCompraAction(values),
  })
}

export function useActualizarEstadoOrdenCompraMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoOrdenCompraAction>[1] }) =>
      actualizarEstadoOrdenCompraAction(id, estado),
  })
}

export function useCrearItemOrdenCompraMutation() {
  return useMutation({
    mutationFn: (values: Parameters<typeof crearItemOrdenCompraAction>[0]) => crearItemOrdenCompraAction(values),
  })
}

export function useCrearItemsOrdenCompraDesdeSugeridosMutation() {
  return useMutation({
    mutationFn: ({
      ordenCompraId,
      sugeridos,
    }: {
      ordenCompraId: string
      sugeridos: Parameters<typeof crearItemsOrdenCompraDesdeSugeridosAction>[1]
    }) => crearItemsOrdenCompraDesdeSugeridosAction(ordenCompraId, sugeridos),
  })
}

export function useCrearRecepcionMaterialMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearRecepcionMaterialAction>[0]) => crearRecepcionMaterialAction(data),
  })
}

export function useActualizarChecksRecepcionMutation() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof actualizarChecksRecepcionAction>[1] }) =>
      actualizarChecksRecepcionAction(id, data),
  })
}

export function useCrearReprocesoMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearReprocesoAction>[0]) => crearReprocesoAction(data),
  })
}

// Snapshot de lectura de compras y proveedores (lote 5). Las pantallas lo invalidan por NOTIFY.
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

// Tablas que alimentan el snapshot de compras y proveedores (lecturas-compras.ts).
export const TABLAS_COMPRAS = [
  'ordenes_compra', 'items_orden_compra', 'proveedores', 'proveedor_cuentas_bancarias', 'bancos',
  'cuentas_cobro_proveedor', 'obligaciones_pendientes', 'registros_gate_caja', 'proyectos',
  'productos_catalogo', 'verificaciones', 'schemas_proyecto', 'bom_material', 'recepciones_material',
] as const
