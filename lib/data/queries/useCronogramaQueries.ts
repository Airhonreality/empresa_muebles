'use client'

import { useMutation } from '@tanstack/react-query'
import { actualizarEstadoNovedadAction, crearComunicacionAction, crearNovedadAction, decisionManualDesfaseAction } from '../actions/f3'

// Control de cronograma (lote 4.5): novedades críticas, comunicaciones de progreso y decisión manual
// de desfase. La pantalla proyectos/[id]/cronograma sigue leyendo cronograma del DataStore, que se
// refresca por NOTIFY (novedades_criticas, comunicaciones_progreso, desfases_cronograma tienen trigger).
// Las tres tablas no están en ProyectoSnapshot: sin clave que invalidar.

export function useCrearNovedadMutation() {
  return useMutation({
    mutationFn: ({ proyectoId, data }: { proyectoId: string; data: Parameters<typeof crearNovedadAction>[1] }) =>
      crearNovedadAction(proyectoId, data),
  })
}

export function useActualizarEstadoNovedadMutation() {
  return useMutation({
    mutationFn: ({
      id,
      estado,
      escaladoA,
    }: {
      id: string
      estado: Parameters<typeof actualizarEstadoNovedadAction>[1]
      escaladoA?: string
    }) => actualizarEstadoNovedadAction(id, estado, escaladoA),
  })
}

export function useCrearComunicacionMutation() {
  return useMutation({
    mutationFn: ({ proyectoId, data }: { proyectoId: string; data: Parameters<typeof crearComunicacionAction>[1] }) =>
      crearComunicacionAction(proyectoId, data),
  })
}

export function useDecisionManualDesfaseMutation() {
  return useMutation({
    mutationFn: ({ desfaseId, data }: { desfaseId: string; data: Parameters<typeof decisionManualDesfaseAction>[1] }) =>
      decisionManualDesfaseAction(desfaseId, data),
  })
}
