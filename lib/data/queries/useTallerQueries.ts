'use client'

import { keepPreviousData, useQuery, useMutation } from '@tanstack/react-query'
import { actualizarEstadoModuloAction } from '../actions/f3'
import { obtenerSnapshotTallerAction } from '../actions/lecturas-taller'
import type { TallerSnapshot } from './taller-types'
import { tallerKeys } from './queryKeys'

// Snapshot de lectura de la pantalla de taller (lote 5). Se invalida por NOTIFY desde la pantalla.
export function useTallerSnapshot() {
  return useQuery<TallerSnapshot>({
    queryKey: tallerKeys.snapshot,
    queryFn: obtenerSnapshotTallerAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Taller (lote 4.4): avance de módulo por estado. La pantalla taller/page.tsx sigue leyendo módulos del
// DataStore, que se refresca por NOTIFY (veta_notify_trigger en modulos). Sin optimismo, sin clave.

export function useActualizarEstadoModuloMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoModuloAction>[1] }) =>
      actualizarEstadoModuloAction(id, estado),
  })
}
