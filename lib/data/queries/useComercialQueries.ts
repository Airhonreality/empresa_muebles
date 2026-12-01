'use client'

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { actualizarEstadoProyectoAction } from '../actions/core'
import { obtenerSnapshotComercialAction } from '../actions/lecturas-comercial'
import type { ComercialSnapshot } from './comercial-types'
import { comercialKeys } from './queryKeys'

// Tablero comercial (lote 5). Las tablas de proyectos, clientes, espacios e ítems tienen NOTIFY; la pantalla
// invalida con useInvalidarAlCambiarTablas.
export const TABLAS_COMERCIAL = ['proyectos', 'clientes', 'espacio_variantes', 'items_variante', 'parametros'] as const

export function useComercialSnapshot() {
  return useQuery<ComercialSnapshot>({
    queryKey: comercialKeys.snapshot,
    queryFn: obtenerSnapshotComercialAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Cambio de estado desde el kanban (antes store.proyectos.actualizarEstado).
export function useActualizarEstadoComercialMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: string }) => actualizarEstadoProyectoAction(id, estado),
    onSettled: () => { void qc.invalidateQueries({ queryKey: comercialKeys.all }) },
  })
}
