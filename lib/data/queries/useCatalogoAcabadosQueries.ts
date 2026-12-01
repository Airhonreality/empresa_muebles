'use client'

import { useMutation } from '@tanstack/react-query'
import { actualizarCatalogoAcabadoAction, eliminarCatalogoAcabadoAction } from '../actions/f7-tienda'

// Lote 4.1: edición y borrado de acabados del catálogo (componente acabado-admin-row). El alta
// sigue en el DataStore: crearCatalogoAcabadoAction ya tiene hook (useCrearAcabadoCatalogoMutation,
// ligado al cotizador por proyectoId), así que no se duplica aquí.
// catalogo_acabados no está en un snapshot: la fila se refresca por NOTIFY.

export function useActualizarCatalogoAcabadoMutation() {
  return useMutation({
    mutationFn: ({ id, partial }: { id: string; partial: Parameters<typeof actualizarCatalogoAcabadoAction>[1] }) =>
      actualizarCatalogoAcabadoAction(id, partial),
  })
}

export function useEliminarCatalogoAcabadoMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarCatalogoAcabadoAction(id),
  })
}
