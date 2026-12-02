'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { calcularCajaDisponible } from '@/lib/modules/f4f5f6/gates'
import { actualizarVerificadorAction } from '../actions/core'
import {
  actualizarEstadoSchemaAction,
  aplicarDesfaseAction,
  confirmarCheckAction,
  crearBomAction,
  crearCheckAction,
  crearSchemaAction,
  emitirVeredictoAction,
} from '../actions/f3'
import { obtenerSnapshotProyectoAction } from '../actions/lecturas-proyecto'
import type {
  ActaEntrega,
  CitacionCalidad,
  Cliente,
  Cronograma,
  CronogramaEtapa,
  DesfaseCronograma,
  EspacioArtefacto,
  EspacioVariante,
  Instalacion,
  ItemVariante,
  Modulo,
  ModuloArtefacto,
  NotaReunion,
  ObligacionPendiente,
  OrdenCompra,
  ProductoCatalogo,
  Proyecto,
  RecepcionMaterial,
  Reproceso,
  Verificacion,
} from '../contracts'
import { upsertPorId, useMutationOptGenerico } from './factory'
import { PROYECTO_VACIO, type ProyectoSnapshot } from './proyecto-types'
import { proyectoKeys } from './queryKeys'

export interface ProyectoCompatStore {
  proyectos: { obtenerPorId(id: string): Proyecto | undefined }
  clientes: { obtenerPorId(id: string): Cliente | undefined }
  verificaciones: { porProyecto(id: string): Verificacion[] }
  recepcionesMaterial: { porProyecto(id: string): RecepcionMaterial[] }
  desfases: { porProyecto(id: string): DesfaseCronograma[] }
  citacionesCalidad: { porProyecto(id: string): CitacionCalidad[] }
  reprocesos: { porProyecto(id: string): Reproceso[] }
  instalaciones: { porProyecto(id: string): Instalacion[] }
  actasEntrega: { porProyecto(id: string): ActaEntrega | undefined }
  espacios: { porProyecto(id: string): EspacioVariante[] }
  modulos: { porProyecto(id: string): Modulo[] }
  cronogramas: { porProyecto(id: string): Cronograma | undefined }
  obligacionesPendientes: { porProyecto(id: string): ObligacionPendiente[] }
  ordenesCompra: { listar(): OrdenCompra[] }
  cuentasFinancieras: { disponible(): number }
  cronogramaEtapas: { porCronograma(id: string): CronogramaEtapa[] }
  notasReunion: { porProyecto(id: string): NotaReunion[] }
  catalogo: { listar(): ProductoCatalogo[] }
  modulosArtefactos: { porModulo(id: string): ModuloArtefacto[] }
  items: { porVariante(id: string): ItemVariante[] }
  artefactos: { porEspacio(id: string): EspacioArtefacto[] }
  getVersion(): number
}

interface ProyectoCompatContexto {
  store: ProyectoCompatStore
  cargando: boolean
}

const ProyectoCompatContext = createContext<ProyectoCompatContexto | null>(null)

export function useProyectoSnapshot(proyectoId: string) {
  return useQuery<ProyectoSnapshot>({
    queryKey: proyectoKeys.detalle(proyectoId),
    queryFn: () => obtenerSnapshotProyectoAction(proyectoId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

// WS-G2-2 lote 2.3 (cronograma). El desfase sí vive en ProyectoSnapshot (`desfases`): se
// reconcilia la fila devuelta y se invalida el snapshot del proyecto siempre (invalidarSiempre).
export function useAplicarDesfaseMutation(proyectoId: string) {
  return useMutationOptGenerico<
    ProyectoSnapshot,
    Parameters<typeof aplicarDesfaseAction>[1],
    Awaited<ReturnType<typeof aplicarDesfaseAction>>
  >(
    proyectoKeys.detalle(proyectoId),
    (data) => aplicarDesfaseAction(proyectoId, data),
    (snap) => snap,
    (snap, row) => (row ? { ...snap, desfases: upsertPorId(snap.desfases, row) } : snap),
    { invalidarSiempre: true },
  )
}

// Checks de producción: no están en ProyectoSnapshot, así que no hay clave de caché que invalidar.
// La pantalla los lee del DataStore, que se refresca por NOTIFY (checks_produccion tiene trigger).
export function useCrearCheckMutation() {
  return useMutation({
    mutationFn: ({ proyectoId, data }: { proyectoId: string; data: Parameters<typeof crearCheckAction>[1] }) =>
      crearCheckAction(proyectoId, data),
  })
}

export function useConfirmarCheckMutation() {
  return useMutation({
    mutationFn: ({ checkId, data }: { checkId: string; data: Parameters<typeof confirmarCheckAction>[1] }) =>
      confirmarCheckAction(checkId, data),
  })
}

// Esquema de desarrollo y BOM: ninguno está en ProyectoSnapshot, sin lectura TanStack, sin clave.
// La pantalla los lee del DataStore, que se refresca por NOTIFY (schemas_proyecto y bom_material).
export function useActualizarEstadoSchemaMutation() {
  return useMutation({
    mutationFn: ({ id, estado }: { id: string; estado: Parameters<typeof actualizarEstadoSchemaAction>[1] }) =>
      actualizarEstadoSchemaAction(id, estado),
  })
}

export function useCrearBomMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearBomAction>[0]) => crearBomAction(data),
  })
}

// Verificador del proyecto (equipo). El verificador vive en Proyecto, que está en ProyectoSnapshot:
// la clave depende del proyecto de cada llamada, así que se invalida en onSettled con esa clave.
export function useActualizarVerificadorMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ proyectoId, verificadorId }: { proyectoId: string; verificadorId: string }) =>
      actualizarVerificadorAction(proyectoId, verificadorId),
    onSettled: (_r, _e, vars) => {
      void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) })
    },
  })
}

export function ProyectoCompatProvider({
  proyectoId,
  children,
}: {
  proyectoId: string
  children: ReactNode
}) {
  const snapshot = useProyectoSnapshot(proyectoId)
  const version = snapshot.dataUpdatedAt

  const value = useMemo<ProyectoCompatContexto>(() => {
    const data = snapshot.data ?? PROYECTO_VACIO
    const delProyecto = (id: string) => id === proyectoId
    return {
      cargando: snapshot.isLoading && !snapshot.data,
      store: {
        proyectos: { obtenerPorId: (id) => (data.proyecto?.id === id ? data.proyecto : undefined) },
        clientes: { obtenerPorId: (id) => (data.cliente?.id === id ? data.cliente : undefined) },
        verificaciones: { porProyecto: (id) => (delProyecto(id) ? data.verificaciones : []) },
        recepcionesMaterial: { porProyecto: (id) => (delProyecto(id) ? data.recepciones : []) },
        desfases: { porProyecto: (id) => (delProyecto(id) ? data.desfases : []) },
        citacionesCalidad: { porProyecto: (id) => (delProyecto(id) ? data.citaciones : []) },
        reprocesos: { porProyecto: (id) => (delProyecto(id) ? data.reprocesos : []) },
        instalaciones: { porProyecto: (id) => (delProyecto(id) ? data.instalaciones : []) },
        actasEntrega: { porProyecto: (id) => (delProyecto(id) ? data.acta ?? undefined : undefined) },
        espacios: { porProyecto: (id) => (delProyecto(id) ? data.espacios : []) },
        modulos: { porProyecto: (id) => (delProyecto(id) ? data.modulos : []) },
        cronogramas: { porProyecto: (id) => (delProyecto(id) ? data.cronograma ?? undefined : undefined) },
        obligacionesPendientes: {
          porProyecto: (id) => data.obligaciones.filter((o) => o.proyectoId === id),
        },
        ordenesCompra: { listar: () => data.ordenesCompra },
        cuentasFinancieras: {
          disponible: () => calcularCajaDisponible(data.cuentas, data.obligaciones),
        },
        cronogramaEtapas: {
          porCronograma: (id) => data.cronogramaEtapas.filter((e) => e.cronogramaId === id),
        },
        notasReunion: { porProyecto: (id) => (delProyecto(id) ? data.notas : []) },
        catalogo: { listar: () => data.catalogo },
        modulosArtefactos: {
          porModulo: (id) => data.modulosArtefactos.filter((a) => a.moduloId === id),
        },
        items: { porVariante: (id) => data.items.filter((i) => i.varianteId === id) },
        artefactos: {
          porEspacio: (id) => data.artefactos.filter((a) => a.espacioVarianteId === id),
        },
        getVersion: () => version,
      },
    }
  }, [snapshot.data, snapshot.isLoading, proyectoId, version])

  return <ProyectoCompatContext.Provider value={value}>{children}</ProyectoCompatContext.Provider>
}

export function useProyectoCompat(): ProyectoCompatContexto {
  const ctx = useContext(ProyectoCompatContext)
  if (!ctx) throw new Error('useProyectoCompat debe usarse dentro de <ProyectoCompatProvider>')
  return ctx
}

// Lote 4.9 (gates de desarrollo y calidad). schemas_proyecto no está en ProyectoSnapshot: sin clave.
// verificaciones sí está en ProyectoSnapshot: se invalida el detalle del proyecto de la llamada.
export function useCrearSchemaMutation() {
  return useMutation({
    mutationFn: (proyectoId: string) => crearSchemaAction(proyectoId),
  })
}

export function useEmitirVeredictoMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof emitirVeredictoAction>[0]) => emitirVeredictoAction(data),
    onSettled: (_result, _err, vars) => {
      void qc.invalidateQueries({ queryKey: proyectoKeys.detalle(vars.proyectoId) })
    },
  })
}
