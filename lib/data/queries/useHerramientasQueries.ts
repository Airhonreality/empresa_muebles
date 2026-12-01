'use client'

import { useMutation } from '@tanstack/react-query'
import {
  actualizarEstadoHerramientaAction,
  crearHerramientaAction,
  reponerHerramientaAction,
} from '../actions/f4'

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
