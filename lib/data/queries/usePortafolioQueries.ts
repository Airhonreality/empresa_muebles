'use client'

import { useMutation } from '@tanstack/react-query'
import { crearAtributoTecnicoAction } from '../actions/atributos-tecnicos'

// Portafolio (atributos técnicos). Ninguno está en un snapshot TanStack, así que no hay clave que
// invalidar. La pantalla los lee del DataStore, que se refresca por NOTIFY (atributos_tecnicos).

export function useCrearAtributoTecnicoMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearAtributoTecnicoAction>[0]) => crearAtributoTecnicoAction(data),
  })
}
