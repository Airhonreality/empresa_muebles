'use client'

import { useMutation } from '@tanstack/react-query'
import {
  actualizarChecksRecepcionAction,
  crearItemOrdenCompraAction,
  crearItemsOrdenCompraDesdeSugeridosAction,
  crearRecepcionMaterialAction,
} from '../actions/f4'
import { actualizarEstadoOrdenCompraAction, crearOrdenCompraAction } from '../actions/f6'
import { crearReprocesoAction } from '../actions/f5'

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
