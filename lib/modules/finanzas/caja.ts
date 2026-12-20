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
  obligaciones: Array<Pick<ObligacionPendiente, 'montoTotal' | 'montoPagado'> & { estado?: string | null }>
): number {
  const sumaCuentas = cuentas.reduce((acc, c) => acc + numDe(c.saldoActual), 0)
  // Una obligación anulada (p. ej. la de una cuenta de cobro anulada) ya no compromete caja.
  const sumaPendientes = obligaciones.reduce(
    (acc, o) => (o.estado === 'anulada' ? acc : acc + Math.max(0, numDe(o.montoTotal) - numDe(o.montoPagado))),
    0
  )
  return sumaCuentas - sumaPendientes
}
