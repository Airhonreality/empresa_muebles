/**
 * Parser de entrada de montos en formato colombiano (MoneyInput).
 *
 * Regla (la coma es decimal; el punto es separador de miles, salvo el caso de un único punto
 * con 1-2 dígitos después):
 *   - Miles: punto o espacio. Un grupo de miles válido es exactamente 3 dígitos.
 *   - Decimal: coma (formato colombiano). Se admiten 1 o 2 dígitos después de la coma.
 *   - Un único punto SIN coma: si tiene 1-2 dígitos después es decimal ("1250000.50" -> 1250000.50);
 *     si tiene exactamente 3 dígitos después es separador de miles ("1.250" -> 1250).
 *   - Varios puntos sin coma: deben formar grupos de miles válidos ("1.250.000" -> 1250000).
 *   - Un punto y una coma juntos: el punto va SOLO en la parte entera (miles) y la coma es el decimal.
 *     "1.250.000,50" correcto; "1,250.000,50" o "1.250,000" incorrectos.
 *   - Negativos, letras, vacío con signo, 3+ decimales y separadores mal agrupados se RECHAZAN
 *     (no se redondean en silencio).
 *
 * Salida canónica (lo que se guarda/envía): texto con punto decimal, sin separadores de miles,
 * sin ceros decimales sobrantes: "1250000" o "1250000.50". Es la misma forma que ya acepta la base.
 */

export type ResultadoMontoEntrada = { ok: true; valor: string } | { ok: false; error: string };

const GRUPOS_MILES = /^\d{1,3}(\.\d{3})+$/;

function sinEspacios(s: string): string {
  return s.replace(/\s+/g, '');
}

/** Normaliza dígitos y ceros decimales a la forma canónica. `enteros` puede venir con ceros a la izq. */
function canonico(enteros: string, decimales: string): string {
  const ent = enteros.replace(/^0+(?=\d)/, '');
  const dec = decimales.replace(/0+$/, '');
  return dec ? `${ent}.${dec.padEnd(2, '0')}` : ent;
}

/**
 * Parsea el texto que tecleó el usuario. Vacío => `{ ok: true, valor: '' }` (sin monto).
 */
/** Mensaje único para cualquier decimal distinto de cero ("1250000,50", "1,5", "1.5"). Lo lee MoneyInput. */
export const MENSAJE_SOLO_PESOS_ENTEROS = 'Ingresa pesos enteros, sin centavos'

/** Pesos enteros (regla t-195): se acepta la parte decimal solo si es cero (",00"); los centavos se rechazan. */
export function parsearMontoEntrada(texto: string): ResultadoMontoEntrada {
  const r = parsearMontoEntradaBruto(texto)
  if (r.ok && r.valor.includes('.')) {
    return { ok: false, error: MENSAJE_SOLO_PESOS_ENTEROS }
  }
  return r
}

export function parsearMontoEntradaBruto(texto: string): ResultadoMontoEntrada {
  const s = sinEspacios(texto ?? '');
  if (s === '') return { ok: true, valor: '' };
  if (s.startsWith('-')) return { ok: false, error: 'no se aceptan montos negativos' };
  if (!/^[\d.,]+$/.test(s)) return { ok: false, error: 'solo dígitos, punto o coma' };

  const comas = s.split(',').length - 1;
  if (comas > 1) return { ok: false, error: 'la coma decimal solo puede aparecer una vez' };

  if (comas === 1) {
    const [parteEntera, parteDecimal] = s.split(',') as [string, string];
    if (!/^\d+$/.test(parteDecimal) || parteDecimal.length < 1 || parteDecimal.length > 2) {
      return { ok: false, error: 'después de la coma solo 1 o 2 decimales' };
    }
    if (parteEntera.includes('.')) {
      if (!GRUPOS_MILES.test(parteEntera)) {
        return { ok: false, error: 'separadores de miles mal agrupados (grupos de 3 dígitos)' };
      }
      return { ok: true, valor: canonico(parteEntera.replace(/\./g, ''), parteDecimal) };
    }
    if (!/^\d+$/.test(parteEntera)) return { ok: false, error: 'parte entera inválida' };
    return { ok: true, valor: canonico(parteEntera, parteDecimal) };
  }

  // Sin coma.
  const puntos = s.split('.').length - 1;
  if (puntos === 0) {
    return { ok: true, valor: canonico(s, '') };
  }
  if (puntos === 1) {
    const [, despues] = s.split('.') as [string, string];
    if (despues.length === 1 || despues.length === 2) {
      // Único punto con 1-2 dígitos después: decimal.
      const [antes] = s.split('.') as [string, string];
      if (!/^\d+$/.test(antes) || antes === '') return { ok: false, error: 'parte entera inválida' };
      return { ok: true, valor: canonico(antes, despues) };
    }
    if (despues.length === 3) {
      // Único punto con 3 dígitos después: separador de miles.
      if (!GRUPOS_MILES.test(s)) return { ok: false, error: 'separadores de miles mal agrupados' };
      return { ok: true, valor: canonico(s.replace(/\./g, ''), '') };
    }
    return { ok: false, error: 'el punto decimal admite 1 o 2 dígitos (o 3 si es separador de miles)' };
  }
  // Varios puntos sin coma: deben ser grupos de miles.
  if (!GRUPOS_MILES.test(s)) return { ok: false, error: 'separadores de miles mal agrupados (grupos de 3 dígitos)' };
  return { ok: true, valor: canonico(s.replace(/\./g, ''), '') };
}

/** Texto canónico de un valor guardado (Postgres numeric "250000.00", o canónico "1250000.5").
 *  Devuelve la forma canónica sin ceros sobrantes; "" si no hay monto. */
export function canonicoDesdeDb(valor: string | null | undefined): string {
  if (!valor) return '';
  const r = parsearMontoEntradaBruto(String(valor).trim());
  return r.ok ? r.valor : '';
}

/** Forma de edición: canónico con coma decimal y sin separadores de miles (ej. "1250000,50"). */
export function textoEdicionDesdeCanonico(canonicoValor: string): string {
  return canonicoValor.replace('.', ',');
}

/** Presentación COP (es-CO): "$ 1.250.000,50". Vacío => "". */
export function formatoCOPDesdeCanonico(canonicoValor: string): string {
  if (!canonicoValor) return '';
  const n = Number(canonicoValor);
  if (!Number.isFinite(n)) return canonicoValor;
  const decimales = canonicoValor.includes('.') ? 2 : 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(n);
}
