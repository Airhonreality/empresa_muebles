/**
 * Helpers numéricos puros del cotizador. Sin React ni acceso a datos.
 * Movidos verbatim desde app/erp/(modern)/cotizador/[proyectoId]/page.tsx.
 */

/** Convierte un texto numérico a number. Vacío, nulo o no finito -> 0. */
export function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Formatea un monto en pesos colombianos sin decimales (ej. "$ 1.500.000"). */
export function formatCOP(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}
