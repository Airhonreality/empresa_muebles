// WS-L (deuda técnica cero): regla de parseo de montos escritos por personas en formato
// colombiano. Punto = separador de miles, coma = decimal. Ver parseo-montos.ts.
// Ejecutar: npx tsx lib/utils/parseo-montos.test.ts
import assert from 'node:assert/strict'
import { parseMontoEstricto } from './parseo-montos'

// [entrada, esperado] — esperado null = entrada inválida o ambigua (NUNCA 0 en silencio).
const casos: Array<[string | null | undefined, number | null]> = [
  // Casos de la tabla de comportamiento actual (tests/regresion/parseo-montos/antes.md)
  ['250000', 250000],
  ['250.000', 250000],
  ['250,5', 250.5],
  ['250000,50', 250000.5],
  ['250.000,50', 250000.5],
  ['250,000.50', null], // coma y punto mezclados en orden en-US: ambiguo
  ['250000.50', 250000.5], // punto con 2 dígitos = decimal (forma canónica de Postgres)
  ['', null],
  ['abc', null],
  ['-1000', -1000],
  ['0,5', 0.5],
  ['1.250.000', 1250000],

  // Regla: punto seguido de exactamente 3 dígitos (y único) = miles
  ['1.250', 1250],
  ['250.5', 250.5],
  ['250.50', 250.5],
  ['250.0000', 250], // 4 dígitos tras el punto: decimal
  ['1.000.000,00', 1000000],
  ['250.000,5', 250000.5],

  // Coma: decimal; la parte entera admite grupos de miles válidos
  ['250,00', 250],
  ['0,00', 0],
  ['1,000', 1], // en-US "mil" se lee como decimal: queda como decisión a confirmar
  ['1,234,567', null], // dos comas: ambiguo
  ['250.00,50', null], // grupo de miles inválido antes de la coma
  ['250000,', null], // coma sin decimales
  [',5', null], // sin parte entera

  // Espacios y signos
  ['  250000  ', 250000], // se recortan extremos
  ['-0,5', -0.5],
  ['-1.250', -1250],
  ['-', null],
  ['-0', 0],
  ['+5', null],

  // Entradas inválidas o con símbolos: null, nunca 0
  ['$250.000', null],
  ['250 000', null],
  ['250..000', null],
  ['.5', null],
  ['250.', null],
  ['250.5.5', null],
  ['1.25.000', null], // grupo de miles inválido (25)
  ['1234.000', null], // primer grupo de miles con 4 dígitos
  ['12a3', null],
  [null, null],
  [undefined, null],
  ['0', 0],
  ['99999999999999', 99999999999999],
]

for (const [entrada, esperado] of casos) {
  const obtenido = parseMontoEstricto(entrada)
  assert.strictEqual(
    obtenido,
    esperado,
    `parseMontoEstricto(${JSON.stringify(entrada)}) debe ser ${esperado}, dio ${obtenido}`,
  )
}

// El cero nunca es -0 (Object.is distingue -0 de 0; un monto -0 se vería raro al formatear).
assert.ok(Object.is(parseMontoEstricto('-0'), 0), 'parseMontoEstricto("-0") debe ser +0')

console.log(`parseo-montos.test.ts: ${casos.length} casos OK`)
