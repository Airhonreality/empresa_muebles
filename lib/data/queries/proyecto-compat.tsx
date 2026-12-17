'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { calcularCajaDisponible } from '@/lib/modules/finanzas/caja'
import { actualizarVerificadorAction } from '../actions/core'
import { obtenerSnapshotProyectoAction } from '../actions/lecturas-proyecto'
import type {
  Cliente,
  EspacioArtefacto,
  EspacioVariante,
  ItemVariante,
  Modulo,
  ModuloArtefacto,
  NotaReunion,
  ObligacionPendiente,
  OrdenCompra,
  ProductoCatalogo,
  Proyecto,
  RecepcionMaterial,
} from '../contracts'
import { PROYECTO_VACIO, type ProyectoSnapshot } from './proyecto-types'
import { proyectoKeys } from './queryKeys'

export interface ProyectoCompatStore {
  proyectos: { obtenerPorId(id: string): Proyecto | undefined }
  clientes: { obtenerPorId(id: string): Cliente | undefined }
  recepcionesMaterial: { porProyecto(id: string): RecepcionMaterial[] }
  espacios: { porProyecto(id: string): EspacioVariante[] }
  modulos: { porProyecto(id: string): Modulo[] }
  obligacionesPendientes: { porProyecto(id: string): ObligacionPendiente[] }
  ordenesCompra: { listar(): OrdenCompra[] }
  cuentasFinancieras: { disponible(): number }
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
        recepcionesMaterial: { porProyecto: (id) => (delProyecto(id) ? data.recepciones : []) },
        espacios: { porProyecto: (id) => (delProyecto(id) ? data.espacios : []) },
        modulos: { porProyecto: (id) => (delProyecto(id) ? data.modulos : []) },
        obligacionesPendientes: {
          porProyecto: (id) => data.obligaciones.filter((o) => o.proyectoId === id),
        },
        ordenesCompra: { listar: () => data.ordenesCompra },
        cuentasFinancieras: {
          disponible: () => calcularCajaDisponible(data.cuentas, data.obligaciones),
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
