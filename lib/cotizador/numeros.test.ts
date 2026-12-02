// Prueba de caracterización de helpers numéricos del cotizador.
// Ejecutar: npx tsx lib/cotizador/numeros.test.ts
import assert from 'node:assert/strict'
import { parseNum, formatCOP } from './numeros'

// parseNum: vacío/nulo/no numérico -> 0; números válidos pasan tal cual.
assert.equal(parseNum(null), 0)
assert.equal(parseNum(undefined), 0)
assert.equal(parseNum(''), 0)
assert.equal(parseNum('abc'), 0)
assert.equal(parseNum('Infinity'), 0)
assert.equal(parseNum('0'), 0)
assert.equal(parseNum('12'), 12)
assert.equal(parseNum('12.5'), 12.5)
assert.equal(parseNum('250000.00'), 250000)

// formatCOP: pesos colombianos sin decimales. Se normalizan los espacios (NBSP según ICU).
const norm = (s: string) => s.replace(/\s/g, ' ')
assert.equal(norm(formatCOP(0)), '$ 0')
assert.equal(norm(formatCOP(1500000)), '$ 1.500.000')
assert.equal(norm(formatCOP(1234.6)), '$ 1.235')
assert.ok(norm(formatCOP(-2500)).includes('2.500'))

console.log('numeros.test.ts: OK')
