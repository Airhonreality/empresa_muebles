'use client'

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  actualizarAtributoTecnicoAction,
  crearAtributoTecnicoAction,
  eliminarAtributoTecnicoAction,
  obtenerAtributosTecnicosAdminAction,
} from '../actions/atributos-tecnicos'
import { atributosTecnicosKeys, portafolioKeys } from './queryKeys'
import { obtenerSnapshotPortafolioAction } from '../actions/lecturas-portafolio'
import type { PortafolioSnapshot } from './portafolio-types'

// Snapshot de lectura de las pantallas ERP de portafolio (lote 5). Se invalida por NOTIFY desde cada pantalla.
export const TABLAS_PORTAFOLIO = ['portafolio', 'proyectos', 'espacio_variantes', 'catalogo_espacios_arquitectonicos'] as const

export function usePortafolioSnapshot() {
  return useQuery<PortafolioSnapshot>({
    queryKey: portafolioKeys.snapshot,
    queryFn: obtenerSnapshotPortafolioAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}
import {
  actualizarPortafolioAction,
  crearPortafolioAction,
  despublicarPortafolioAction,
  eliminarPortafolioAction,
  publicarPortafolioAction,
} from '../actions/portafolio'

// Portafolio (entradas publicadas y atributos técnicos). Ninguno está en un snapshot TanStack, así que
// no hay clave que invalidar. Las pantallas los leen del DataStore, que se refresca por NOTIFY
// (portafolio y atributos_tecnicos).

// Listado completo de atributos técnicos para la pantalla de administración (lote 5).
export function useAtributosTecnicosAdminQuery() {
  return useQuery({
    queryKey: atributosTecnicosKeys.listado,
    queryFn: obtenerAtributosTecnicosAdminAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

export function useCrearAtributoTecnicoMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearAtributoTecnicoAction>[0]) => crearAtributoTecnicoAction(data),
  })
}

export function useActualizarPortafolioMutation() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof actualizarPortafolioAction>[1] }) =>
      actualizarPortafolioAction(id, data),
  })
}

// Lote 4.1: edición y borrado de atributos técnicos (pantalla portafolio/atributos-tecnicos).
// atributos_tecnicos no está en un snapshot: el DataStore de la pantalla se refresca por NOTIFY.
export function useActualizarAtributoTecnicoMutation() {
  return useMutation({
    mutationFn: ({ id, partial }: { id: string; partial: Parameters<typeof actualizarAtributoTecnicoAction>[1] }) =>
      actualizarAtributoTecnicoAction(id, partial),
  })
}

export function useEliminarAtributoTecnicoMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarAtributoTecnicoAction(id),
  })
}

// Lote 4.8: alta, publicación, despublicación y borrado de entradas del portafolio. Sin clave: portafolio
// no está en un snapshot TanStack; las pantallas lo leen del DataStore, que se refresca por NOTIFY.
export function useCrearPortafolioMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearPortafolioAction>[0]) => crearPortafolioAction(data),
  })
}

export function usePublicarPortafolioMutation() {
  return useMutation({
    mutationFn: (id: string) => publicarPortafolioAction(id),
  })
}

export function useDespublicarPortafolioMutation() {
  return useMutation({
    mutationFn: (id: string) => despublicarPortafolioAction(id),
  })
}

export function useEliminarPortafolioMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarPortafolioAction(id),
  })
}
