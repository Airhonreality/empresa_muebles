// Regla del descuento comercial: porcentaje 0-100, máximo 2 decimales (2026-12-19).
// Ejecutar: npx tsx lib/validacion/descuento.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exigirDescuentoComercial, validarDescuentoComercial } from './descuento'

test('descuento: los bordes 0 y 100 y valores intermedios son válidos', () => {
  assert.deepEqual(validarDescuentoComercial('0'), { ok: true, valor: '0' })
  assert.deepEqual(validarDescuentoComercial('100'), { ok: true, valor: '100' })
  assert.deepEqual(validarDescuentoComercial('50'), { ok: true, valor: '50' })
  assert.deepEqual(validarDescuentoComercial(15), { ok: true, valor: '15' })
})

test('descuento: se normaliza a texto sin ceros sobrantes y sin espacios', () => {
  assert.deepEqual(validarDescuentoComercial(' 15 '), { ok: true, valor: '15' })
  assert.deepEqual(validarDescuentoComercial('15.00'), { ok: true, valor: '15' })
  assert.deepEqual(validarDescuentoComercial('12.50'), { ok: true, valor: '12.5' })
  assert.deepEqual(validarDescuentoComercial(12.5), { ok: true, valor: '12.5' })
})

test('descuento: -1 y 101 se rechazan (fuera de 0-100)', () => {
  assert.equal(validarDescuentoComercial('-1').ok, false)
  assert.equal(validarDescuentoComercial(-1).ok, false)
  assert.equal(validarDescuentoComercial('101').ok, false)
  assert.equal(validarDescuentoComercial(101).ok, false)
  assert.equal(validarDescuentoComercial('100.01').ok, false)
})

test('descuento: texto, vacío y formatos no numéricos se rechazan', () => {
  for (const malo of ['', '   ', 'abc', '15%', '1e2', '+5', '1,5', '12.345', null, undefined, Number.NaN, Infinity]) {
    const r = validarDescuentoComercial(malo)
    assert.equal(r.ok, false, `debe rechazar ${String(malo)}`)
  }
})

test('descuento: el error es claro y nombra el rango permitido', () => {
  const r = validarDescuentoComercial('150')
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /entre 0 y 100/)
})

test('descuento: exigirDescuentoComercial devuelve el valor o lanza con el nombre del campo', () => {
  assert.equal(exigirDescuentoComercial('15'), '15')
  assert.throws(() => exigirDescuentoComercial('150'), /Entrada inválida: descuentoComercial — debe ser un porcentaje/)
})
