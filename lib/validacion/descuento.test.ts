// Regla del descuento comercial: monto en pesos enteros, no negativo, sin tope por materiales (2026-12-19).
// Ejecutar: npx tsx lib/validacion/descuento.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  exigirDescuentoComercial,
  exigirDescuentoContraSubtotal,
  validarDescuentoComercial,
  validarDescuentoContraSubtotal,
} from './descuento'

test('descuento: montos en pesos enteros válidos, incluido 0 y montos grandes sin tope por materiales', () => {
  assert.deepEqual(validarDescuentoComercial('0'), { ok: true, valor: '0' })
  assert.deepEqual(validarDescuentoComercial('15000'), { ok: true, valor: '15000' })
  assert.deepEqual(validarDescuentoComercial(15000), { ok: true, valor: '15000' })
  assert.deepEqual(validarDescuentoComercial('250000000'), { ok: true, valor: '250000000' })
})

test('descuento: se normaliza a entero sin ceros sobrantes ni espacios (15000.00 -> 15000)', () => {
  assert.deepEqual(validarDescuentoComercial(' 15000 '), { ok: true, valor: '15000' })
  assert.deepEqual(validarDescuentoComercial('15000.00'), { ok: true, valor: '15000' })
  assert.deepEqual(validarDescuentoComercial('015000'), { ok: true, valor: '15000' })
})

test('descuento: negativos se rechazan', () => {
  assert.equal(validarDescuentoComercial('-5').ok, false)
  assert.equal(validarDescuentoComercial(-5).ok, false)
  assert.equal(validarDescuentoComercial('-0').ok, false)
  assert.equal(validarDescuentoComercial('-15000').ok, false)
})

test('descuento: decimales reales se rechazan (no se redondean en silencio)', () => {
  assert.equal(validarDescuentoComercial('1.5').ok, false)
  assert.equal(validarDescuentoComercial(1.5).ok, false)
  assert.equal(validarDescuentoComercial('12.345').ok, false)
  assert.equal(validarDescuentoComercial('15000.5').ok, false)
})

test('descuento: vacío, texto y formatos no numéricos se rechazan', () => {
  for (const malo of ['', '   ', 'abc', '15%', '1e2', '+5', '1,5', '$15000', null, undefined, Number.NaN, Infinity]) {
    const r = validarDescuentoComercial(malo)
    assert.equal(r.ok, false, `debe rechazar ${String(malo)}`)
  }
})

test('descuento: más de 12 dígitos enteros se rechaza (desborde de numeric(14,2))', () => {
  assert.equal(validarDescuentoComercial('1234567890123').ok, false)
  assert.equal(validarDescuentoComercial(1e21).ok, false)
})

test('descuento: el error es claro y dice que es un monto en pesos no negativo', () => {
  const r = validarDescuentoComercial('-5')
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /pesos enteros, no negativo/)
})

test('descuento: exigirDescuentoComercial devuelve el valor o lanza con el nombre del campo', () => {
  assert.equal(exigirDescuentoComercial('15000'), '15000')
  assert.throws(() => exigirDescuentoComercial('-5'), /Entrada inválida: descuentoComercial — debe ser un monto en pesos enteros/)
})

test('descuento contra subtotal: sin conceptos (subtotal 0) no hay tope, solo cuenta la forma', () => {
  assert.deepEqual(validarDescuentoContraSubtotal('15000', 0), { ok: true })
  assert.deepEqual(validarDescuentoContraSubtotal('999999999', 0), { ok: true })
})

test('descuento contra subtotal: mayor que el subtotal se rechaza con error claro', () => {
  const r = validarDescuentoContraSubtotal('30000', 20000)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /no puede superar el subtotal de conceptos.*20000 pesos.*total quedaría negativo/)
})

test('descuento contra subtotal: igual o menor que el subtotal se acepta (el total queda en 0 o más)', () => {
  assert.deepEqual(validarDescuentoContraSubtotal('20000', 20000), { ok: true })
  assert.deepEqual(validarDescuentoContraSubtotal('15000', 20000), { ok: true })
})

test('descuento contra subtotal: exigir lanza con el nombre del campo', () => {
  assert.throws(() => exigirDescuentoContraSubtotal('30000', 20000), /Entrada inválida: descuentoComercial — no puede superar/)
  assert.doesNotThrow(() => exigirDescuentoContraSubtotal('15000', 20000))
})
