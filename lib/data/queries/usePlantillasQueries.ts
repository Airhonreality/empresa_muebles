'use client'

import { useMutation } from '@tanstack/react-query'
import { eliminarPlantillaEspacioAction } from '../actions/core'

// Plantillas de espacio (lote 4.1). Sin optimismo: la pantalla del catálogo recarga su lista con
// listarPlantillasEspacioAction al terminar, y el editor espera la respuesta del servidor antes de
// devolver la plantilla guardada. No hay snapshot TanStack de plantillas, así que no hay clave que
// invalidar (ver clasificacion-lote-4.md).

export function useEliminarPlantillaEspacioMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarPlantillaEspacioAction(id),
  })
}
