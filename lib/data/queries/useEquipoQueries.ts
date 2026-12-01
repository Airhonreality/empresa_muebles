'use client'

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  actualizarPersonaAction,
  asignarRolAction,
  crearPersonaAction,
  desactivarPersonaAction,
  desasignarRolAction,
  reactivarPersonaAction,
} from '../actions/f3'

// Equipo (personas y roles). Ninguno de los dos está en un snapshot TanStack, así que no hay clave
// de caché que invalidar. La pantalla los lee del DataStore, que se refresca por NOTIFY
// (personas y personas_roles tienen trigger).

export function useActualizarPersonaMutation() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof actualizarPersonaAction>[1] }) =>
      actualizarPersonaAction(id, data),
  })
}

export function useAsignarRolMutation() {
  return useMutation({
    mutationFn: ({ personaId, rolId }: { personaId: string; rolId: Parameters<typeof asignarRolAction>[1] }) =>
      asignarRolAction(personaId, rolId),
  })
}

import { obtenerSnapshotEquipoAction } from '../actions/lecturas-equipo'
import type { EquipoSnapshot } from './equipo-types'
import { equipoKeys } from './queryKeys'

// Snapshot de lectura de las pantallas de equipo (lote 5). Se invalida por NOTIFY desde las pantallas.
export const TABLAS_EQUIPO = ['personas', 'personas_roles', 'proyectos', 'obligaciones_pendientes'] as const

export function useEquipoSnapshot() {
  return useQuery<EquipoSnapshot>({
    queryKey: equipoKeys.snapshot,
    queryFn: obtenerSnapshotEquipoAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// Lote 4.7: alta, baja, reactivación y quitar rol. Sin clave (personas y personas_roles no están en un snapshot).
export function useCrearPersonaMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearPersonaAction>[0]) => crearPersonaAction(data),
  })
}

export function useDesactivarPersonaMutation() {
  return useMutation({
    mutationFn: (id: string) => desactivarPersonaAction(id),
  })
}

export function useReactivarPersonaMutation() {
  return useMutation({
    mutationFn: (id: string) => reactivarPersonaAction(id),
  })
}

export function useDesasignarRolMutation() {
  return useMutation({
    mutationFn: ({ personaId, rolId }: { personaId: string; rolId: Parameters<typeof desasignarRolAction>[1] }) =>
      desasignarRolAction(personaId, rolId),
  })
}
