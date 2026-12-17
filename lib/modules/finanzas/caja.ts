// Caja disponible del módulo de finanzas (P-21 / E-20). Función pura: no depende del store ni del tiempo.
import type { CuentaFinanciera, ObligacionPendiente } from '../../data/contracts'

function numDe(s: string | null | undefined): number {
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** P-21 predicado E-20: `caja_disponible = Σcuentas.saldo_actual − Σobligaciones.pendiente(monto_total − monto_pagado)`.
 * Recalculado siempre a partir de los datos vivos (R4: nunca cacheado). */
export function calcularCajaDisponible(
  cuentas: Pick<CuentaFinanciera, 'saldoActual'>[],
  obligaciones: Pick<ObligacionPendiente, 'montoTotal' | 'montoPagado'>[]
): number {
  const sumaCuentas = cuentas.reduce((acc, c) => acc + numDe(c.saldoActual), 0)
  const sumaPendientes = obligaciones.reduce((acc, o) => acc + Math.max(0, numDe(o.montoTotal) - numDe(o.montoPagado)), 0)
  return sumaCuentas - sumaPendientes
}
