'use client'

import { useQuery } from '@tanstack/react-query'
import { obtenerUsuarioActualAction } from '../actions/lecturas-sesion'
import { sesionKeys } from './queryKeys'

// Usuario en sesión. Cambia solo al iniciar o cerrar sesión: sin refresco periódico.
export function useUsuarioActual() {
  return useQuery({
    queryKey: sesionKeys.usuario,
    queryFn: obtenerUsuarioActualAction,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  })
}
