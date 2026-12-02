'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { obtenerSnapshotCalidadAction, obtenerSnapshotDesarrolloAction } from '../actions/lecturas-proyecto-detalle'
import type { CalidadSnapshot, DesarrolloSnapshot } from './proyecto-detalle-types'
import { calidadKeys, desarrolloKeys } from './queryKeys'

// Lecturas por proyecto de las pantallas de calidad y desarrollo (lote 5). Se invalidan por NOTIFY desde
// cada pantalla con su lista de tablas.
export const TABLAS_CALIDAD = ['proyectos', 'citaciones_calidad', 'modulos', 'verificaciones', 'reprocesos'] as const
export const TABLAS_DESARROLLO = ['proyectos', 'schemas_proyecto', 'bom_material', 'verificaciones'] as const

export function useCalidadSnapshot(proyectoId: string) {
  return useQuery<CalidadSnapshot>({
    queryKey: calidadKeys.detalle(proyectoId),
    queryFn: () => obtenerSnapshotCalidadAction(proyectoId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

export function useDesarrolloSnapshot(proyectoId: string) {
  return useQuery<DesarrolloSnapshot>({
    queryKey: desarrolloKeys.detalle(proyectoId),
    queryFn: () => obtenerSnapshotDesarrolloAction(proyectoId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}
