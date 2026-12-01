'use client'

import { useMutation } from '@tanstack/react-query'
import { guardarRetomaAction } from '../actions/f3'

// Categoría e (lote 4.12): retoma de medidas (desarrollo). Flujo planeado en arnes/nucleo
// (logica_de_negocio.md, Desarrollo: "retoma de medidas -> desarrollo técnico -> check de schema", capa 1
// se construye). Pantalla que falta: botón de retoma en proyectos/[proyectoId]/desarrollo. Sin clave:
// retomas no está en ProyectoSnapshot.
export function useGuardarRetomaMutation() {
  return useMutation({
    mutationFn: ({ proyectoId, data }: { proyectoId: string; data: Parameters<typeof guardarRetomaAction>[1] }) =>
      guardarRetomaAction(proyectoId, data),
  })
}
