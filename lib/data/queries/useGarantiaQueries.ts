'use client'

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  agendarCitaGarantiaAction,
  cerrarCasoGarantiaAction,
  crearOrdenReparacionAction,
  diagnosticarCasoGarantiaAction,
  dispararReprocesoGarantiaAction,
  reportarCasoGarantiaAction,
  resolverCasoGarantiaAction,
} from '../actions/f5'
import { obtenerSnapshotGarantiaAction } from '../actions/lecturas-garantia'
import type { GarantiaSnapshot } from './garantia-types'
import { garantiaKeys } from './queryKeys'

// Lectura de la pantalla ERP de garantía. Sin optimismo: las escrituras de abajo invalidan el
// snapshot al asentar, así que la fila nueva o cambiada aparece cuando responde el servidor.
export function useGarantiaSnapshot() {
  return useQuery<GarantiaSnapshot>({
    queryKey: garantiaKeys.snapshot,
    queryFn: obtenerSnapshotGarantiaAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

function useEscrituraGarantia<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation<TResult, Error, TVars>({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: garantiaKeys.all })
    },
  })
}

export function useReportarCasoGarantiaMutation() {
  return useEscrituraGarantia((vars: Parameters<typeof reportarCasoGarantiaAction>[0]) => reportarCasoGarantiaAction(vars))
}

export function useDiagnosticarCasoGarantiaMutation() {
  return useEscrituraGarantia(({ id, diagnostico }: { id: string; diagnostico: string }) => diagnosticarCasoGarantiaAction(id, diagnostico))
}

export function useCrearOrdenReparacionMutation() {
  return useEscrituraGarantia((id: string) => crearOrdenReparacionAction(id))
}

export function useDispararReprocesoGarantiaMutation() {
  return useEscrituraGarantia((id: string) => dispararReprocesoGarantiaAction(id))
}

export function useResolverCasoGarantiaMutation() {
  return useEscrituraGarantia(({ id, solucionAplicada }: { id: string; solucionAplicada: string }) => resolverCasoGarantiaAction(id, solucionAplicada))
}

export function useCerrarCasoGarantiaMutation() {
  return useEscrituraGarantia((id: string) => cerrarCasoGarantiaAction(id))
}

export function useAgendarCitaGarantiaMutation() {
  return useEscrituraGarantia((vars: Parameters<typeof agendarCitaGarantiaAction>[0]) => agendarCitaGarantiaAction(vars))
}
