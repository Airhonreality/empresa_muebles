'use client'

import { useMutation } from '@tanstack/react-query'
import { enviarActaEntregaAction, firmarActaEntregaAction, generarActaEntregaAction } from '../actions/f5'

// Actas de entrega (lote 4.10). actas_entrega no está en ProyectoSnapshot: sin clave. La pantalla
// proyectos/[id]/entrega sigue leyendo actas del DataStore, refrescado por NOTIFY.

export function useGenerarActaEntregaMutation() {
  return useMutation({
    mutationFn: ({ proyectoId, data }: { proyectoId: string; data: Parameters<typeof generarActaEntregaAction>[1] }) =>
      generarActaEntregaAction(proyectoId, data),
  })
}

export function useEnviarActaEntregaMutation() {
  return useMutation({
    mutationFn: (id: string) => enviarActaEntregaAction(id),
  })
}

export function useFirmarActaEntregaMutation() {
  return useMutation({
    mutationFn: (id: string) => firmarActaEntregaAction(id),
  })
}
