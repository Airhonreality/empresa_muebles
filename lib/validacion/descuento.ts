// Descuento comercial: porcentaje de 0 a 100, con máximo 2 decimales (regla aprobada por el
// director, 2026-12-19). Módulo puro: sin Zod, sin BD, sin React.
//
// Es la ÚNICA validación de `descuentoComercial`. La usan crearProyectoAction, la escritura de
// parámetros financieros (vía lib/validacion/cotizador.ts) y cualquier otro escritor del campo.
// No hay tope por materiales ni permiso especial: quien entra al ERP puede aplicarlo.
//
// Nota: el cálculo del total (lib/dinero/calculo.ts) todavía resta este valor como pesos. Esa
// fórmula no se cambia aquí; es una decisión pendiente del director.

export const DESCUENTO_COMERCIAL_MIN = 0
export const DESCUENTO_COMERCIAL_MAX = 100

export type ResultadoDescuentoComercial = { ok: true; valor: string } | { ok: false; error: string }

const MENSAJE_ERROR =
  'debe ser un porcentaje entre 0 y 100, con máximo 2 decimales (por ejemplo 15 o 12.5)'

/**
 * Valida un descuento comercial y devuelve el valor normalizado como texto ("15.50" -> "15.5").
 * Acepta texto o número. Rechaza vacío, no numérico, notación científica, negativos, más de 100
 * y más de 2 decimales.
 */
export function validarDescuentoComercial(entrada: unknown): ResultadoDescuentoComercial {
  let texto: string
  if (typeof entrada === 'number') {
    if (!Number.isFinite(entrada)) return { ok: false, error: MENSAJE_ERROR }
    texto = String(entrada)
  } else if (typeof entrada === 'string') {
    texto = entrada.trim()
  } else {
    return { ok: false, error: MENSAJE_ERROR }
  }
  // Solo dígitos con punto opcional y hasta 2 decimales: descarta "-1", "1e2", "+5", "" y "12.345".
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) return { ok: false, error: MENSAJE_ERROR }
  const n = Number(texto)
  if (n < DESCUENTO_COMERCIAL_MIN || n > DESCUENTO_COMERCIAL_MAX) return { ok: false, error: MENSAJE_ERROR }
  return { ok: true, valor: String(n) }
}

/** Igual que validarDescuentoComercial, pero lanza con el mismo formato que validarEntrada. */
export function exigirDescuentoComercial(entrada: unknown): string {
  const r = validarDescuentoComercial(entrada)
  if (!r.ok) throw new Error(`Entrada inválida: descuentoComercial — ${r.error}`)
  return r.valor
}
