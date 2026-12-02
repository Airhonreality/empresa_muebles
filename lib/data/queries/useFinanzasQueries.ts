'use client'

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  actualizarMovimientoManualAction,
  anularMovimientoManualAction,
  autorizarPagoCajaAction,
  crearCuentaFinancieraAction,
  crearMovimientoManualAction,
  crearProveedorAction,
  registrarPagoObligacionAction,
} from '@/lib/data/actions/f6'
import { crearProyectoAction } from '@/lib/data/actions/core'
import {
  adjuntarFacturaCuentaCobroAction,
  anularCuentaCobroAction,
  crearCuentaCobroProveedorAction,
  marcarPagadaCuentaCobroAction,
  vincularOcCuentaCobroAction,
} from '@/lib/data/actions/f7-tienda'
import { obtenerSnapshotFinanzasAction } from '@/lib/data/actions/lecturas-finanzas'
import { actualizarParametroAction } from '../actions/core'
import type { CuentaCobroProveedor, CuentaFinanciera, MovimientoFinanciero } from '../contracts'
import { upsertPorId, useMutationOptGenerico } from './factory'
import {
  actualizarMovimiento,
  agregarCuenta,
  agregarMovimiento,
  anularMovimiento,
  reconciliarCuenta,
  reconciliarMovimiento,
  revertirActualizarMovimiento,
  revertirAgregarCuenta,
  revertirAgregarMovimiento,
  revertirAnularMovimiento,
  type VarsCuentaNueva,
  type VarsMovimientoEdicion,
  type VarsMovimientoNuevo,
} from './finanzas-optimistic'
import type { FinanzasSnapshot } from './finanzas-types'
import { finanzasKeys } from './queryKeys'

export function useFinanzasSnapshot() {
  return useQuery<FinanzasSnapshot>({
    queryKey: finanzasKeys.snapshot,
    queryFn: obtenerSnapshotFinanzasAction,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    placeholderData: keepPreviousData,
  })
}

export function useCrearMovimientoMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, VarsMovimientoNuevo, MovimientoFinanciero>(
    finanzasKeys.snapshot,
    (vars) => crearMovimientoManualAction({ ...vars.values, id: vars.id }),
    (snap, vars) => agregarMovimiento(snap, vars),
    (snap, row) => reconciliarMovimiento(snap, row),
    { revertirOptimista: (actual, vars) => revertirAgregarMovimiento(actual, vars) },
  )
}

export function useActualizarMovimientoMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, VarsMovimientoEdicion, MovimientoFinanciero | null>(
    finanzasKeys.snapshot,
    (vars) => actualizarMovimientoManualAction(vars.id, vars.values),
    (snap, vars) => actualizarMovimiento(snap, vars),
    (snap, row) => (row ? reconciliarMovimiento(snap, row) : snap),
    { revertirOptimista: (actual, vars, previo) => revertirActualizarMovimiento(actual, vars, previo) },
  )
}

export function useAnularMovimientoMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, string, MovimientoFinanciero | null>(
    finanzasKeys.snapshot,
    (id) => anularMovimientoManualAction(id),
    (snap, id) => anularMovimiento(snap, id),
    (snap, row) => (row ? reconciliarMovimiento(snap, row) : snap),
    { revertirOptimista: (actual, id, previo) => revertirAnularMovimiento(actual, id, previo) },
  )
}

export function useCrearCuentaMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, VarsCuentaNueva, CuentaFinanciera>(
    finanzasKeys.snapshot,
    (vars) => crearCuentaFinancieraAction({ ...vars.values, id: vars.id }),
    (snap, vars) => agregarCuenta(snap, vars),
    (snap, row) => reconciliarCuenta(snap, row),
    { revertirOptimista: (actual, vars) => revertirAgregarCuenta(actual, vars.id) },
  )
}

export function useCrearProveedorFinanzasMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearProveedorAction>[0]) => crearProveedorAction(data),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: finanzasKeys.all }) },
  })
}

export function useCrearProyectoFinanzasMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof crearProyectoAction>[0]) => crearProyectoAction(data),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: finanzasKeys.all }) },
  })
}

export function useAutorizarPagoCajaMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { ordenCompraId: string; cuentaId: string; medioPago?: string }) =>
      autorizarPagoCajaAction(data),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: finanzasKeys.all }) },
  })
}

// Cuentas de cobro de proveedor (WS-G2-2). Sin optimismo: cada escritura cambia además
// obligaciones/movimientos (crear genera una obligación; marcar pagada depende del pago), así que
// se reconcilia la fila devuelta y se invalida el snapshot completo (invalidarSiempre).
const cuentasCobroOpciones = { invalidarSiempre: true } as const

function reconciliarCuentaCobro(snap: FinanzasSnapshot, row: CuentaCobroProveedor | null): FinanzasSnapshot {
  return row ? { ...snap, cuentasCobro: upsertPorId(snap.cuentasCobro, row) } : snap
}

export function useCrearCuentaCobroMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, Parameters<typeof crearCuentaCobroProveedorAction>[0], CuentaCobroProveedor | null>(
    finanzasKeys.snapshot,
    (data) => crearCuentaCobroProveedorAction(data),
    (snap) => snap,
    (snap, row) => reconciliarCuentaCobro(snap, row),
    cuentasCobroOpciones,
  )
}

export function useVincularOcCuentaCobroMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, { id: string; ordenCompraId: string }, CuentaCobroProveedor | null>(
    finanzasKeys.snapshot,
    ({ id, ordenCompraId }) => vincularOcCuentaCobroAction(id, ordenCompraId),
    (snap) => snap,
    (snap, row) => reconciliarCuentaCobro(snap, row),
    cuentasCobroOpciones,
  )
}

export function useAdjuntarFacturaCuentaCobroMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, { id: string; urlDocumento: string }, CuentaCobroProveedor | null>(
    finanzasKeys.snapshot,
    ({ id, urlDocumento }) => adjuntarFacturaCuentaCobroAction(id, urlDocumento),
    (snap) => snap,
    (snap, row) => reconciliarCuentaCobro(snap, row),
    cuentasCobroOpciones,
  )
}

export function useMarcarPagadaCuentaCobroMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, string, CuentaCobroProveedor | null>(
    finanzasKeys.snapshot,
    (id) => marcarPagadaCuentaCobroAction(id),
    (snap) => snap,
    (snap, row) => reconciliarCuentaCobro(snap, row),
    cuentasCobroOpciones,
  )
}

export function useAnularCuentaCobroMutation() {
  return useMutationOptGenerico<FinanzasSnapshot, string, CuentaCobroProveedor | null>(
    finanzasKeys.snapshot,
    (id) => anularCuentaCobroAction(id),
    (snap) => snap,
    (snap, row) => reconciliarCuentaCobro(snap, row),
    cuentasCobroOpciones,
  )
}

// Parámetros financieros (pantalla finanzas/parametros). Ninguno de ellos está en FinanzasSnapshot.
// El cotizador sí los lee, pero se refresca por NOTIFY (cotizador-reactividad.ts incluye 'parametros').
export function useActualizarParametroMutation() {
  return useMutation({
    mutationFn: ({ clave, datos }: { clave: string; datos: Parameters<typeof actualizarParametroAction>[1] }) =>
      actualizarParametroAction(clave, datos),
  })
}

// Lote 4.9: pago de obligación (pantalla finanzas/obligaciones). Las obligaciones están en
// FinanzasSnapshot (obligaciones): se invalida el snapshot para que el saldo y la obligación se
// reflejen en las vistas TanStack.
export function useRegistrarPagoObligacionMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: Parameters<typeof registrarPagoObligacionAction>[1] }) =>
      registrarPagoObligacionAction(id, values),
    onSettled: () => void qc.invalidateQueries({ queryKey: finanzasKeys.snapshot }),
  })
}

// Tablas que alimentan el snapshot de finanzas (lecturas-finanzas.ts), para invalidarlo por NOTIFY desde
// pantallas que no montan FinanzasSnapBridge.
export const TABLAS_FINANZAS_SNAPSHOT = [
  'cuentas_financieras', 'movimientos_financieros', 'obligaciones_pendientes', 'cuentas_cobro_proveedor',
  'ordenes_compra', 'proveedores', 'proyectos', 'registros_gate_caja', 'clientes', 'personas', 'parametros',
] as const
