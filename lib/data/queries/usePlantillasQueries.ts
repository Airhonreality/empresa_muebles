'use client'

import { useMutation } from '@tanstack/react-query'
import { eliminarPlantillaEspacioAction, guardarPlantillaCompletaAction } from '../actions/core'

// Plantillas de espacio (lote 4.1). Sin optimismo: la pantalla del catálogo recarga su lista con
// listarPlantillasEspacioAction al terminar, y el editor espera la respuesta del servidor antes de
// devolver la plantilla guardada. No hay snapshot TanStack de plantillas, así que no hay clave que
// invalidar (ver clasificacion-lote-4.md).

// Guardado transaccional de plantilla + grupos + ítems (reemplaza la secuencia del modal).
export function useGuardarPlantillaCompletaMutation() {
  return useMutation({
    mutationFn: (payload: Parameters<typeof guardarPlantillaCompletaAction>[0]) => guardarPlantillaCompletaAction(payload),
  })
}

export function useEliminarPlantillaEspacioMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaEspacioAction(id),
  })
}
