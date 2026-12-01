'use client'

import { useMutation } from '@tanstack/react-query'
import { crearDocumentoProyectoAction, eliminarDocumentoProyectoAction } from '../actions/f7-tienda'

// Documentos de proyecto (lote 4.6). La pantalla proyectos/[id]/documentos sigue leyendo documentos del
// DataStore, que se refresca por NOTIFY (documentos_proyecto tiene trigger). Sin optimismo, sin clave.

export function useCrearDocumentoProyectoMutation() {
  return useMutation({
    mutationFn: (values: Parameters<typeof crearDocumentoProyectoAction>[0]) => crearDocumentoProyectoAction(values),
  })
}

export function useEliminarDocumentoProyectoMutation() {
  return useMutation({
    mutationFn: (id: string) => eliminarDocumentoProyectoAction(id),
  })
}
