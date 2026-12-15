'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  actualizarEstadoProyectoAction,
  actualizarProyectoAction,
  crearClienteAction,
  crearProyectoAction,
  eliminarProyectoAction,
} from '../actions/core'
import { obtenerSnapshotCotizadorListaAction } from '../actions/lecturas-cotizador-lista'
import type { Cliente, Proyecto } from '../contracts'
import { cotizadorListaKeys } from './queryKeys'
export { cotizadorListaKeys }
import { upsertPorId, useMutationOptGenerico } from './factory'
import { COTIZADOR_LISTA_VACIO, type CotizadorListaSnapshot } from './cotizador-lista-types'

export interface CotizadorListaCompatStore {
  proyectos: {
    listar(): Proyecto[]
    crear(data: Partial<Proyecto> & { nombreProyecto: string }): Promise<Proyecto>
    actualizar(id: string, partial: Partial<Proyecto>): Promise<Proyecto | null>
    /** Rechaza con Error(motivo) cuando la transición no es válida (O10). */
    actualizarEstado(id: string, estado: string): Promise<Proyecto>
    eliminar(id: string): Promise<boolean>
  }
  clientes: {
    listar(): Cliente[]
    crear(data: Partial<Cliente> & { nombre: string }): Promise<Cliente>
  }
  getVersion(): number
}

interface CotizadorListaCompatContexto {
  store: CotizadorListaCompatStore
  cargando: boolean
  /** proyectoId -> última versión publicada (O9). Ausente = sin propuesta publicada. */
  ultimasVersiones: CotizadorListaSnapshot['ultimasVersiones']
  /** Parámetro `transiciones_proyecto` crudo (mismo origen que el encabezado del cotizador). */
  transicionesProyecto: string | null
}

const CotizadorListaCompatContext = createContext<CotizadorListaCompatContexto | null>(null)

export function useCotizadorListaSnapshot() {
  return useQuery<CotizadorListaSnapshot>({
    queryKey: cotizadorListaKeys.all,
    queryFn: obtenerSnapshotCotizadorListaAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

export function useActualizarEstadoProyectoListaMutation() {
  return useMutationOptGenerico<
    CotizadorListaSnapshot,
    { id: string; estado: string },
    Proyecto
  >(
    cotizadorListaKeys.all,
    ({ id, estado }) =>
      actualizarEstadoProyectoAction(id, estado).then((r) => {
        // Transición rechazada: se lanza con el motivo; la mutación revierte el optimismo.
        if (!r.ok) throw new Error(r.motivo)
        return r.proyecto
      }),
    (snap, { id, estado }) => ({
      ...snap,
      proyectos: snap.proyectos.map((p) => (p.id === id ? { ...p, estado: estado as Proyecto['estado'] } : p)),
    }),
    (snap, row) => ({ ...snap, proyectos: upsertPorId(snap.proyectos, row) }),
    {
      revertirOptimista: (actual, { id }, previo) => {
        const anterior = previo.proyectos.find((p) => p.id === id)
        return anterior ? { ...actual, proyectos: upsertPorId(actual.proyectos, anterior) } : actual
      },
    },
  )
}

export function useCrearProyectoListaMutation() {
  return useMutationOptGenerico<
    CotizadorListaSnapshot,
    Parameters<typeof crearProyectoAction>[0],
    Proyecto
  >(
    cotizadorListaKeys.all,
    (data) => crearProyectoAction(data),
    (snap) => snap,
    (snap, row) => ({ ...snap, proyectos: upsertPorId(snap.proyectos, row) }),
  )
}

export function useActualizarProyectoListaMutation() {
  return useMutationOptGenerico<
    CotizadorListaSnapshot,
    { id: string; partial: Parameters<typeof actualizarProyectoAction>[1] },
    Proyecto | null
  >(
    cotizadorListaKeys.all,
    ({ id, partial }) => actualizarProyectoAction(id, partial),
    (snap, { id, partial }) => ({
      ...snap,
      proyectos: snap.proyectos.map((p) => (p.id === id ? { ...p, ...partial } : p)),
    }),
    (snap, row) => (row ? { ...snap, proyectos: upsertPorId(snap.proyectos, row) } : snap),
    {
      revertirOptimista: (actual, { id }, previo) => {
        const anterior = previo.proyectos.find((p) => p.id === id)
        return anterior ? { ...actual, proyectos: upsertPorId(actual.proyectos, anterior) } : actual
      },
    },
  )
}

export function useEliminarProyectoListaMutation() {
  return useMutationOptGenerico<CotizadorListaSnapshot, string, boolean>(
    cotizadorListaKeys.all,
    (id) => eliminarProyectoAction(id),
    (snap, id) => ({ ...snap, proyectos: snap.proyectos.filter((p) => p.id !== id) }),
    undefined,
    {
      invalidarSiempre: true,
      revertirOptimista: (actual, id, previo) => {
        const anterior = previo.proyectos.find((p) => p.id === id)
        return anterior ? { ...actual, proyectos: upsertPorId(actual.proyectos, anterior) } : actual
      },
    },
  )
}

export function useCrearClienteListaMutation() {
  return useMutationOptGenerico<
    CotizadorListaSnapshot,
    Parameters<typeof crearClienteAction>[0],
    Cliente
  >(
    cotizadorListaKeys.all,
    (data) => crearClienteAction(data),
    (snap) => snap,
    (snap, row) => ({ ...snap, clientes: upsertPorId(snap.clientes, row) }),
  )
}

export function CotizadorListaCompatProvider({ children }: { children: ReactNode }) {
  const snapshot = useCotizadorListaSnapshot()
  const crearProyecto = useCrearProyectoListaMutation()
  const actualizarProyecto = useActualizarProyectoListaMutation()
  const eliminarProyecto = useEliminarProyectoListaMutation()
  const actualizarEstadoProyecto = useActualizarEstadoProyectoListaMutation()
  const crearCliente = useCrearClienteListaMutation()
  const version = snapshot.dataUpdatedAt

  const value = useMemo<CotizadorListaCompatContexto>(() => {
    const data = snapshot.data ?? COTIZADOR_LISTA_VACIO
    return {
      cargando: snapshot.isLoading && !snapshot.data,
      ultimasVersiones: data.ultimasVersiones,
      transicionesProyecto: data.transicionesProyecto,
      store: {
        proyectos: {
          listar: () => data.proyectos,
          crear: (values) => crearProyecto.mutateAsync(values),
          actualizar: (id, partial) => actualizarProyecto.mutateAsync({ id, partial }),
          actualizarEstado: (id, estado) => actualizarEstadoProyecto.mutateAsync({ id, estado }),
          eliminar: (id) => eliminarProyecto.mutateAsync(id),
        },
        clientes: {
          listar: () => data.clientes,
          crear: (values) => crearCliente.mutateAsync(values),
        },
        getVersion: () => version,
      },
    }
  }, [snapshot.data, snapshot.isLoading, crearProyecto, actualizarProyecto, actualizarEstadoProyecto, eliminarProyecto, crearCliente, version])

  return <CotizadorListaCompatContext.Provider value={value}>{children}</CotizadorListaCompatContext.Provider>
}

export function useCotizadorListaCompat(): CotizadorListaCompatContexto {
  const ctx = useContext(CotizadorListaCompatContext)
  if (!ctx) throw new Error('useCotizadorListaCompat debe usarse dentro de <CotizadorListaCompatProvider>')
  return ctx
}
