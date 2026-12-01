'use client'

import { keepPreviousData, useQuery, useMutation } from '@tanstack/react-query'
import {
  actualizarEstadoHerramientaAction,
  crearHerramientaAction,
  reponerHerramientaAction,
} from '../actions/f4'
import { obtenerSnapshotHerramientasAction } from '../actions/lecturas-herramientas'
import type { HerramientasSnapshot } from './herramientas-types'
import { herramientasKeys } from './queryKeys'

// Snapshot de lectura de la pantalla de herramientas (lote 5). Las escrituras de abajo no
// optimistas: la pantalla invalida por NOTIFY (useInvalidarAlCambiarTablas) y por el settle.
export function useHerramientasSnapshot() {
  return useQuery<HerramientasSnapshot>({
    queryKey: herramientasKeys.snapshot,
    queryFn: obtenerSnapshotHerramientasAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Herramientas (lote 4.4). La pantalla herramientas/page.tsx sigue leyendo herramientas del DataStore,
// que se refresca por NOTIFY (veta_notify_trigger en herramientas). Sin optimismo, sin clave.

export function useCrearHerramientaMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearHerramientaAction>[0]) => crearHerramientaAction(data),
  })
}

export function useActualizarEstadoHerramientaMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoHerramientaAction>[1] }) =>
      actualizarEstadoHerramientaAction(id, estado),
  })
}

export function useReponerHerramientaMutation() {
  return useMutation({
    mutationFn: (id: string) => reponerHerramientaAction(id),
  })
}
