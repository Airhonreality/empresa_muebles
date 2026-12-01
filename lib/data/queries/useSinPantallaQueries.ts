'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { crearCambioContratoAction } from '../actions/f3'
import { crearCitacionCalidadAction } from '../actions/f5'
import { crearBitacoraArticuloAction } from '../actions/portafolio'
import { proyectoKeys } from './queryKeys'

// Escrituras con flujo planeado en arnes/ que todavía NO tienen pantalla que las llame.
// Se conservan (no se borran) y quedan cableadas para cuando la pantalla exista. Pantalla que falta:
//   - useCrearCambioContratoMutation: registrar cambio de contrato (I-027; causa del desfase E-33,
//     tarea t-080 planificada). El contrato no expone un botón de cambio.
//   - useCrearCitacionCalidadMutation: citar módulos a calidad (E-23, tarea t-099). La pantalla
//     proyectos/[proyectoId]/calidad solo lee citaciones.
//   - useCrearBitacoraArticuloMutation: redactar artículos de bitácora (F-15, plan_diseno_web_publica
//     §2.2, "por diseñar"). No hay editor en el ERP.

// cambios_contrato no está en ningún snapshot TanStack: sin clave que invalidar.
export function useCrearCambioContratoMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearCambioContratoAction>[0]) => crearCambioContratoAction(data),
  })
}

// citaciones_calidad sí está en ProyectoSnapshot (proyectoKeys.detalle): se invalida el proyecto de la llamada.
export function useCrearCitacionCalidadMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearCitacionCalidadAction>[0]) => crearCitacionCalidadAction(data),
    onSettled: (_result, _err, vars) => {
      void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) })
    },
  })
}

// bitacora_articulos no está en ningún snapshot TanStack: sin clave que invalidar.
export function useCrearBitacoraArticuloMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearBitacoraArticuloAction>[0]) => crearBitacoraArticuloAction(data),
  })
}
