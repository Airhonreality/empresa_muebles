'use client'

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { actualizarCatalogoAcabadoAction, crearCatalogoAcabadoAction, eliminarCatalogoAcabadoAction } from '../actions/f7-tienda'
import { obtenerAcabadosCatalogoAction } from '../actions/lecturas-catalogo'
import { catalogoAcabadosKeys } from './queryKeys'

// Lote 4.1 / lote 5: catálogo de acabados. La pantalla de administración lee el listado
// completo; las escrituras invalidan el listado al asentar (y el NOTIFY sobre catalogo_acabados
// lo refresca también desde otras pestañas, ver useInvalidarAlCambiarTablas en la pantalla).

export function useAcabadosCatalogoQuery() {
  return useQuery({
    queryKey: catalogoAcabadosKeys.listado,
    queryFn: obtenerAcabadosCatalogoAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

function useInvalidarListadoAcabados() {
  const qc = useQueryClient()
  return () => { void qc.invalidateQueries({ queryKey: catalogoAcabadosKeys.all }) }
}

export function useCrearCatalogoAcabadoListadoMutation() {
  const invalidar = useInvalidarListadoAcabados()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearCatalogoAcabadoAction>[0]) => crearCatalogoAcabadoAction(data),
    onSettled: invalidar,
  })
}

export function useActualizarCatalogoAcabadoMutation() {
  const invalidar = useInvalidarListadoAcabados()
  return useMutation({
    mutationFn: ({ id, partial }: { id: string; partial: Parameters<typeof actualizarCatalogoAcabadoAction>[1] }) =>
      actualizarCatalogoAcabadoAction(id, partial),
    onSettled: invalidar,
  })
}

export function useEliminarCatalogoAcabadoMutation() {
  const invalidar = useInvalidarListadoAcabados()
  return useMutation({
    mutationFn: (id: string) => eliminarCatalogoAcabadoAction(id),
    onSettled: invalidar,
  })
}
