'use client'

import { useMutation } from '@tanstack/react-query'
import { actualizarPersonaAction, asignarRolAction } from '../actions/f3'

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
