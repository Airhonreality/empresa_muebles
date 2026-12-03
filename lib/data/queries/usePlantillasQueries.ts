'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  actualizarCabeceraPlantillaAction, actualizarPlantillaEspacioAction, actualizarPlantillaGrupoAction,
  actualizarPlantillaItemAction, crearPlantillaEspacioAction, crearPlantillaGrupoAction, crearPlantillaItemAction,
  crearVariantePlantillaAction, eliminarPlantillaEspacioAction, eliminarPlantillaGrupoAction, eliminarPlantillaItemAction,
  eliminarPlantillaVarianteAction, guardarEspacioComoPlantillaAction, listarContenidoPlantillaAction,
  listarVariantesPlantillaAction,
} from '../actions/core'
import { plantillasKeys } from './queryKeys'

// Plantillas de espacio (catálogo y editor de plantilla). Lecturas con useQuery; cada escritura invalida
// `plantillasKeys.all` al asentar (éxito o error). `mutateAsync` espera esa invalidación, así que el
// llamador ya ve las listas recargadas cuando la promesa resuelve.

function useInvalidarPlantillas() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: plantillasKeys.all })
}

/** Variantes de una plantilla (todas las que comparten nombre). Sin plantilla, la consulta queda deshabilitada. */
export function useVariantesPlantillaQuery(plantillaId: string | undefined) {
  return useQuery({
    queryKey: plantillasKeys.variantes(plantillaId ?? ''),
    queryFn: () => listarVariantesPlantillaAction(plantillaId as string),
    enabled: !!plantillaId,
    retry: 1,
  })
}

/** Grupos e ítems de una variante de plantilla (el contenido que edita el editor de estancia). */
export function useContenidoPlantillaQuery(plantillaEspacioId: string) {
  return useQuery({
    queryKey: plantillasKeys.contenido(plantillaEspacioId),
    queryFn: () => listarContenidoPlantillaAction(plantillaEspacioId),
    retry: 1,
  })
}

export function useEliminarPlantillaEspacioMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaEspacioAction(id),
    onSettled: invalidar,
  })
}

export function useCrearPlantillaEspacioMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearPlantillaEspacioAction>[0]) => crearPlantillaEspacioAction(data),
    onSettled: invalidar,
  })
}

export function useCrearVariantePlantillaMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearVariantePlantillaAction>[0]) => crearVariantePlantillaAction(data),
    onSettled: invalidar,
  })
}

/** "Guardar como plantilla" desde el cotizador: copia la variante origen (grupos, subgrupos e ítems) a una plantilla nueva. */
export function useGuardarEspacioComoPlantillaMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ espacioId, nombre }: { espacioId: string; nombre: string }) =>
      guardarEspacioComoPlantillaAction(espacioId, nombre),
    onSettled: invalidar,
  })
}

export function useActualizarCabeceraPlantillaMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ plantillaId, cabecera }: { plantillaId: string; cabecera: Parameters<typeof actualizarCabeceraPlantillaAction>[1] }) =>
      actualizarCabeceraPlantillaAction(plantillaId, cabecera),
    onSettled: invalidar,
  })
}

export function useActualizarPlantillaEspacioMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof actualizarPlantillaEspacioAction>[1] }) =>
      actualizarPlantillaEspacioAction(id, patch),
    onSettled: invalidar,
  })
}

export function useEliminarPlantillaVarianteMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaVarianteAction(id),
    onSettled: invalidar,
  })
}

export function useCrearPlantillaGrupoMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ plantillaEspacioId, nombre, padreId }: { plantillaEspacioId: string; nombre: string; padreId?: string | null }) =>
      crearPlantillaGrupoAction(plantillaEspacioId, nombre, padreId ?? null),
    onSettled: invalidar,
  })
}

export function useActualizarPlantillaGrupoMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof actualizarPlantillaGrupoAction>[1] }) =>
      actualizarPlantillaGrupoAction(id, patch),
    onSettled: invalidar,
  })
}

export function useEliminarPlantillaGrupoMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaGrupoAction(id),
    onSettled: invalidar,
  })
}

export function useCrearPlantillaItemMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ plantillaEspacioId, plantillaGrupoId, data }: {
      plantillaEspacioId: string
      plantillaGrupoId: string | null
      data: Parameters<typeof crearPlantillaItemAction>[2]
    }) => crearPlantillaItemAction(plantillaEspacioId, plantillaGrupoId, data),
    onSettled: invalidar,
  })
}

export function useActualizarPlantillaItemMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof actualizarPlantillaItemAction>[1] }) =>
      actualizarPlantillaItemAction(id, patch),
    onSettled: invalidar,
  })
}

export function useEliminarPlantillaItemMutation() {
  const invalidar = useInvalidarPlantillas()
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaItemAction(id),
    onSettled: invalidar,
  })
}
