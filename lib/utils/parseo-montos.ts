/**
 * Parseo estricto de montos escritos por personas (WS-L, deuda técnica cero).
 *
 * Problema: `Number("250000,50")` es NaN y los helpers que lo envuelven devuelven 0. Un monto de
 * cotización podía quedar en cero sin aviso. Esta función NO devuelve 0 para entradas inválidas:
 * devuelve `null` y la UI debe mostrarlo como error.
 *
 * Regla (formato colombiano: punto = miles, coma = decimal):
 * - Coma presente (solo una): es el decimal. Los puntos de la parte entera son miles y deben
 *   agruparse en bloques de 3 dígitos (primer bloque de 1 a 3). "250.000,50" -> 250000.5.
 * - Sin coma, con puntos: si el bloque tras el ÚLTIMO punto tiene exactamente 3 dígitos, los
 *   puntos son miles ("250.000" -> 250000, "1.250" -> 1250, "1.250.000" -> 1250000). Si no, el
 *   punto es decimal ("250.5" -> 250.5, "250.50" -> 250.5); con decimal solo cabe un punto.
 * - Sin coma ni punto: entero.
 * - Negativo: un "-" inicial ("-1000" -> -1000). Espacios de los extremos se recortan.
 * - Null, vacío, letras, símbolos ("$"), signo "+", coma y punto mezclados en orden en-US
 *   ("250,000.50"), comas repetidas, grupos de miles mal formados ("1.25.000"): devuelven null.
 */
export function parseMontoEstricto(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null
  const s = texto.trim()
  const coincide = /^(-?)([0-9.,]+)$/.exec(s)
  if (!coincide) return null
  const signo = coincide[1] === '-' ? -1 : 1
  const cuerpo = coincide[2]
  const comas = cuerpo.split(',').length - 1
  const puntos = cuerpo.split('.').length - 1

  let valor: number
  if (comas > 1) {
    return null
  } else if (comas === 1) {
    const [entera, decimales] = cuerpo.split(',')
    if (!/^\d+$/.test(decimales ?? '')) return null
    if (!gruposDeMilesValidos(entera ?? '')) return null
    valor = Number(`${(entera ?? '').replace(/\./g, '')}.${decimales}`)
  } else if (puntos === 0) {
    if (!/^\d+$/.test(cuerpo)) return null
    valor = Number(cuerpo)
  } else {
    const grupos = cuerpo.split('.')
    if (grupos.some((g) => g === '')) return null
    const ultimo = grupos[grupos.length - 1] ?? ''
    if (ultimo.length === 3) {
      if (!gruposDeMilesValidos(cuerpo)) return null
      valor = Number(grupos.join(''))
    } else {
      if (puntos > 1) return null
      valor = Number(cuerpo)
    }
  }

  if (!Number.isFinite(valor)) return null
  return valor === 0 ? 0 : signo * valor
}

/** "250" o "250.000.000" válidos; "1234.000", "1.25.000" o "" no. */
function gruposDeMilesValidos(entera: string): boolean {
  if (!entera.includes('.')) return /^\d+$/.test(entera)
  const grupos = entera.split('.')
  const [primero, ...resto] = grupos
  return /^\d{1,3}$/.test(primero ?? '') && resto.every((g) => /^\d{3}$/.test(g))
}
