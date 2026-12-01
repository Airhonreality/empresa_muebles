'use client'

import { useMutation } from '@tanstack/react-query'
import { actualizarEstadoPedidoWebAction, engancharPedidoWebAction } from '../actions/f5'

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
