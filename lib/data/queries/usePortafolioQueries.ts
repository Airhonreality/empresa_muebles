'use client'

import { useMutation } from '@tanstack/react-query'
import {
  actualizarAtributoTecnicoAction,
  crearAtributoTecnicoAction,
  eliminarAtributoTecnicoAction,
} from '../actions/atributos-tecnicos'
import { actualizarPortafolioAction } from '../actions/portafolio'

// Portafolio (entradas publicadas y atributos técnicos). Ninguno está en un snapshot TanStack, así que
// no hay clave que invalidar. Las pantallas los leen del DataStore, que se refresca por NOTIFY
// (portafolio y atributos_tecnicos).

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
