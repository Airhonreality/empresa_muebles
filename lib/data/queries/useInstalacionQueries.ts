'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  iniciarInstalacionAction,
  marcarFallidaInstalacionAction,
  marcarInstaladaAction,
  programarInstalacionAction,
} from '../actions/f5'
import { proyectoKeys } from './queryKeys'

// Instalaciones (lote 4.10/4.11). instalaciones sí está en ProyectoSnapshot: cada escritura invalida el
// detalle del proyecto al que pertenece la instalación (proyectoId viaja en las variables).

export function useProgramarInstalacionMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof programarInstalacionAction>[0]) => programarInstalacionAction(data),
    onSettled: (_r, _e, vars) => void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) }),
  })
}

export function useIniciarInstalacionMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string; proyectoId: string }) => iniciarInstalacionAction(id),
    onSettled: (_r, _e, vars) => void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) }),
  })
}

export function useMarcarInstaladaMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string; proyectoId: string }) => marcarInstaladaAction(id),
    onSettled: (_r, _e, vars) => void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) }),
  })
}

export function useMarcarFallidaInstalacionMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string; proyectoId: string }) =>
      marcarFallidaInstalacionAction(id, motivo),
    onSettled: (_r, _e, vars) => void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) }),
  })
}
