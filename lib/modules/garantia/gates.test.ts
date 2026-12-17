// Test del predicado de garantía contractual (P-20 R2).
// Ejecutar: npx tsx lib/modules/garantia/gates.test.ts
import assert from 'node:assert/strict'
import { dentroGarantiaContractual } from './gates'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

test('dentroGarantiaContractual: true dentro de la ventana, false fuera', () => {
  assert.equal(dentroGarantiaContractual('2026-01-01', '2027-06-01', 2), true)
  assert.equal(dentroGarantiaContractual('2020-01-01', '2026-06-01', 2), false)
})

console.log(`\n${pasadas} pruebas OK.`)
