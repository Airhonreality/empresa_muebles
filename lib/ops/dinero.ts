// lib/ops/dinero.ts
// Re-exporta el cálculo único de montos del cotizador (lib/dinero/calculo.ts), la misma función que usa F5.
// No se reimplementa aquí: cualquier operación que calcule montos pasa por este módulo.
export { aNumero, calcularTotalLinea, calcularTotalesCotizacion, redondearPesos } from '../dinero/calculo'
export type { EntradaTotalesCotizacion, TotalesCotizacion } from '../dinero/calculo'
