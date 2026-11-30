// lib/ops/dinero.ts
// Re-exporta el cálculo único de montos del cotizador (lib/dinero/calculo.ts), la misma función que usa F5.
// No se reimplementa aquí: cualquier operación que calcule montos pasa por este módulo.
export { aNumero, calcularTotalLinea, calcularTotalesCotizacion, redondearPesos } from '../dinero/calculo'
export type { EntradaTotalesCotizacion, TotalesCotizacion } from '../dinero/calculo'

/**
 * Suma de montos (texto o número) redondeada a centavos: total de saldos, no un total de cotización.
 * Es la única suma de montos del núcleo; la misma fórmula que usaba la operación anterior de cuentas.
 */
export function sumarMontos(valores: ReadonlyArray<string | number>): number {
  return Math.round(valores.reduce<number>((suma, v) => suma + Number(v), 0) * 100) / 100
}
