'use client'

import { useMutation } from '@tanstack/react-query'
import { actualizarEstadoModuloAction } from '../actions/f3'

// Taller (lote 4.4): avance de módulo por estado. La pantalla taller/page.tsx sigue leyendo módulos del
// DataStore, que se refresca por NOTIFY (veta_notify_trigger en modulos). Sin optimismo, sin clave.

export function useActualizarEstadoModuloMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoModuloAction>[1] }) =>
      actualizarEstadoModuloAction(id, estado),
  })
}
