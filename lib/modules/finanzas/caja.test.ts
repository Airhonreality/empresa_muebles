// Test de la caja disponible (P-21 / E-20). Ejecutar: npx tsx lib/modules/finanzas/caja.test.ts
import assert from 'node:assert/strict'
import { calcularCajaDisponible } from './caja'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

test('calcularCajaDisponible: resta obligaciones pendientes de la suma de cuentas', () => {
  const cuentas = [{ saldoActual: '1000000' }, { saldoActual: '500000' }]
  const obligaciones = [{ montoTotal: '300000', montoPagado: '100000' }, { montoTotal: '200000', montoPagado: '200000' }]
  // 1.500.000 - (200.000 + 0) = 1.300.000
  assert.equal(calcularCajaDisponible(cuentas, obligaciones), 1300000)
})

test('calcularCajaDisponible: una obligación anulada no compromete caja', () => {
  const cuentas = [{ saldoActual: '1000000' }]
  const obligaciones = [
    { montoTotal: '300000', montoPagado: '0', estado: 'pendiente' },
    { montoTotal: '800000', montoPagado: '0', estado: 'anulada' },
  ]
  // 1.000.000 - 300.000 (la anulada no cuenta)
  assert.equal(calcularCajaDisponible(cuentas, obligaciones), 700000)
})

console.log(`\n${pasadas} pruebas OK.`)
