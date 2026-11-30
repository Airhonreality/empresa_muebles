// Parser de montos en formato colombiano (MoneyInput). Ejecutar: npx tsx lib/utils/monto-entrada.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsearMontoEntrada, canonicoDesdeDb, formatoCOPDesdeCanonico, textoEdicionDesdeCanonico } from './monto-entrada'

const ok = (texto: string) => {
  const r = parsearMontoEntrada(texto)
  if (!r.ok) throw new Error(`se esperaba ok para "${texto}": ${r.error}`)
  return r.valor
}
const falla = (texto: string) => {
  const r = parsearMontoEntrada(texto)
  assert.equal(r.ok, false, `se esperaba rechazo para "${texto}"`)
}

test('1. coma decimal con miles con punto: "1.250.000,50" -> 1250000.50', () => {
  assert.equal(ok('1.250.000,50'), '1250000.50')
})

test('2. coma decimal sin separadores: "1250000,50" -> mismo número', () => {
  assert.equal(ok('1250000,50'), '1250000.50')
})

test('3. punto decimal (2 dígitos) sin miles: "1250000.50" -> mismo número', () => {
  assert.equal(ok('1250000.50'), '1250000.50')
})

test('4. miles con punto solo: "1.250.000" -> 1250000', () => {
  assert.equal(ok('1.250.000'), '1250000')
})

test('5. miles con espacio: "1 250 000" -> 1250000', () => {
  assert.equal(ok('1 250 000'), '1250000')
  assert.equal(ok('1 250 000,50'), '1250000.50')
})

test('6. solo entero: "250000" -> 250000', () => {
  assert.equal(ok('250000'), '250000')
})

test('7. vacío: sin monto, no es error', () => {
  assert.equal(ok(''), '')
  assert.equal(ok('   '), '')
})

test('8. negativo rechazado (con y sin decimales)', () => {
  falla('-5')
  falla('-1.250,50')
})

test('9. dos decimales: "1250000,75" -> 1250000.75; "1250000.5" -> 1250000.50', () => {
  assert.equal(ok('1250000,75'), '1250000.75')
  assert.equal(ok('1250000.5'), '1250000.50')
})

test('10. tres decimales rechazados (no se redondea en silencio)', () => {
  falla('1250000,125')
  falla('1250000.125')
})

test('11. letras rechazadas', () => {
  falla('12abc')
  falla('$250.000')
  falla('abc')
})

test('12a. mezcla correcta: punto de miles + coma decimal "1.250.000,50"', () => {
  assert.equal(ok('1.250.000,50'), '1250000.50')
})

test('12b. mezcla incorrecta: coma de miles + punto decimal "1,250.000,50" rechazada', () => {
  falla('1,250.000,50')
})

test('12c. mezcla incorrecta: "1.250,000" (miles en la parte decimal) rechazada', () => {
  falla('1.250,000')
})

test('12d. punto de miles mal agrupado "12.50.000" rechazado', () => {
  falla('12.50.000')
})

test('13. dos comas rechazadas', () => {
  falla('1,2,3')
})

test('14. único punto con 3 dígitos es miles: "1.250" -> 1250; "0.500" -> 500', () => {
  assert.equal(ok('1.250'), '1250')
  assert.equal(ok('0.500'), '500')
})

test('15. "0,50" y "0.00" dan forma canónica estable', () => {
  assert.equal(ok('0,50'), '0.50')
  assert.equal(ok('0.00'), '0')
})

test('canonicoDesdeDb: numeric de Postgres "250000.00" -> "250000" (sin multiplicar)', () => {
  assert.equal(canonicoDesdeDb('250000.00'), '250000')
  assert.equal(canonicoDesdeDb('1250000.50'), '1250000.50')
  assert.equal(canonicoDesdeDb(null), '')
})

test('presentación: textoEdicion usa coma; formato COP muestra miles y decimales', () => {
  assert.equal(textoEdicionDesdeCanonico('1250000.50'), '1250000,50')
  assert.equal(formatoCOPDesdeCanonico(''), '')
  assert.equal(formatoCOPDesdeCanonico('1250000'), formatoCOPDesdeCanonico('1250000'))
  assert.match(formatoCOPDesdeCanonico('1250000.50'), /1\.250\.000,50/)
})
