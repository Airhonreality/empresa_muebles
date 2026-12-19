// Descuento comercial de un proyecto: monto en PESOS enteros, no negativo, sin tope por materiales
// (decisión del director, 2026-12-19). Módulo puro: sin Zod, sin BD, sin React.
//
// Es la ÚNICA validación de `descuentoComercial`. La usan crearProyectoAction, la escritura de
// parámetros financieros (vía lib/validacion/cotizador.ts) y el escritor de ops. El descuento se
// resta del subtotal como pesos: esa fórmula vive en lib/dinero/calculo.ts y no cambia aquí.
//
// Dos reglas:
// - Forma (validarDescuentoComercial): entero en pesos >= 0. "15000" y "15000.00" valen; "-5", "1.5",
//   "" y texto no numérico no.
// - Total no negativo (validarDescuentoContraSubtotal): cuando el proyecto ya tiene conceptos, el
//   descuento no puede superar el subtotal de conceptos. Sin conceptos solo aplica la forma: al
//   crear un proyecto todavía no hay ítems, y la regla se aplica al actualizar cuando los hay.

export const DESCUENTO_COMERCIAL_MIN = 0

export type ResultadoDescuentoComercial = { ok: true; valor: string } | { ok: false; error: string }
export type ResultadoDescuentoContraSubtotal = { ok: true } | { ok: false; error: string }

const MENSAJE_ERROR = 'debe ser un monto en pesos enteros, no negativo (por ejemplo 15000)'

/**
 * Valida un descuento comercial y devuelve el valor normalizado como texto de pesos enteros
 * ("15000.00" -> "15000"). Acepta texto o número. Rechaza vacío, no numérico, notación científica,
 * negativos y decimales reales. Hasta 12 dígitos enteros: el mismo límite que el resto de montos
 * (numeric(14,2)); no es un tope de negocio.
 */
export function validarDescuentoComercial(entrada: unknown): ResultadoDescuentoComercial {
  let texto: string
  if (typeof entrada === 'number') {
    if (!Number.isSafeInteger(entrada)) return { ok: false, error: MENSAJE_ERROR }
    texto = String(entrada)
  } else if (typeof entrada === 'string') {
    texto = entrada.trim()
  } else {
    return { ok: false, error: MENSAJE_ERROR }
  }
  // Solo dígitos, con cero o dos ceros decimales opcionales (forma numeric de Postgres).
  // Descarta "-5", "1.5", "1e2", "+5", "1,5", "" y "12.345".
  if (!/^\d{1,12}(\.0{1,2})?$/.test(texto)) return { ok: false, error: MENSAJE_ERROR }
  return { ok: true, valor: String(Number(texto)) }
}

/** Igual que validarDescuentoComercial, pero lanza con el mismo formato que validarEntrada. */
export function exigirDescuentoComercial(entrada: unknown): string {
  const r = validarDescuentoComercial(entrada)
  if (!r.ok) throw new Error(`Entrada inválida: descuentoComercial — ${r.error}`)
  return r.valor
}

/**
 * Total no negativo: el descuento (ya normalizado) no puede superar el subtotal de conceptos del
 * proyecto, calculado antes de restar el descuento. Sin conceptos (subtotal 0) no hay contra qué
 * comparar y la regla no aplica.
 */
export function validarDescuentoContraSubtotal(descuento: string, subtotalConceptos: number): ResultadoDescuentoContraSubtotal {
  if (subtotalConceptos <= 0) return { ok: true }
  if (Number(descuento) > subtotalConceptos) {
    return {
      ok: false,
      error: `no puede superar el subtotal de conceptos de la cotización (${subtotalConceptos} pesos); el total quedaría negativo`,
    }
  }
  return { ok: true }
}

/** Igual que validarDescuentoContraSubtotal, pero lanza con el mismo formato que exigirDescuentoComercial. */
export function exigirDescuentoContraSubtotal(descuento: string, subtotalConceptos: number): void {
  const r = validarDescuentoContraSubtotal(descuento, subtotalConceptos)
  if (!r.ok) throw new Error(`Entrada inválida: descuentoComercial — ${r.error}`)
}
