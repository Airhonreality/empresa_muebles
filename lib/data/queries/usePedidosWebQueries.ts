'use client'

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { actualizarEstadoPedidoWebAction, crearPedidoWebAction, engancharPedidoWebAction } from '../actions/f5'
import { crearProyectoAction } from '../actions/core'
import { obtenerSnapshotPedidosWebAction } from '../actions/lecturas-pedidos-web'
import type { PedidosWebSnapshot } from './pedidos-web-types'
import { pedidosWebKeys } from './queryKeys'

// Snapshot de lectura de la pantalla ERP de pedidos web (lote 5). Se invalida por NOTIFY desde la pantalla.
export const TABLAS_PEDIDOS_WEB = ['pedidos_web', 'clientes', 'proyectos'] as const

export function usePedidosWebSnapshot() {
  return useQuery<PedidosWebSnapshot>({
    queryKey: pedidosWebKeys.snapshot,
    queryFn: obtenerSnapshotPedidosWebAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Alta de proyecto desde el enganche de un pedido web (antes store.proyectos.crear en la pantalla).
export function useCrearProyectoDesdePedidoMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearProyectoAction>[0]) => crearProyectoAction(data),
    onSettled: () => { void qc.invalidateQueries({ queryKey: pedidosWebKeys.all }) },
  })
}

// Pedidos web (lote 4.6). La pantalla pedidos-web/page.tsx sigue leyendo pedidos del DataStore, que se
// refresca por NOTIFY (pedidos_web tiene veta_notify_trigger). Sin optimismo, sin clave: pedidos_web no
// está en ProyectoSnapshot.

export function useEngancharPedidoWebMutation() {
  return useMutation({
    mutationFn: ({ id, proyectoId }: { id: string; proyectoId: string }) => engancharPedidoWebAction(id, proyectoId),
  })
}

export function useActualizarEstadoPedidoWebMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoPedidoWebAction>[1] }) =>
      actualizarEstadoPedidoWebAction(id, estado),
  })
}

// Categoría e (lote 4.12): flujo planeado sin pantalla. Checkout de cliente (t-015, esperando_humano):
// el cliente autenticado crea un pedido web desde el catálogo público. No hay llamador todavía; el hook
// queda listo para cuando exista la pantalla. Sin clave: pedidos_web no está en un snapshot.
export function useCrearPedidoWebMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearPedidoWebAction>[0]) => crearPedidoWebAction(data),
  })
}
