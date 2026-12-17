// Regla base de total de materiales (D5). Pura. Ejecutar: npx tsx lib/dinero/materiales.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  esItemMaterial,
  subtotalMaterialesDeEspacios,
  subtotalMaterialesDeItems,
  subtotalMaterialesDeSumas,
} from './materiales'

test('esItemMaterial: excluye anulados y referenciales', () => {
  assert.equal(esItemMaterial({ totalLinea: '1' }), true)
  assert.equal(esItemMaterial({ totalLinea: '1', anulado: true }), false)
  assert.equal(esItemMaterial({ totalLinea: '1', esReferencial: true }), false)
})

test('subtotalMaterialesDeEspacios: suma solo espacios activos e ítems vigentes', () => {
  const total = subtotalMaterialesDeEspacios([
    { activa: true, items: [{ totalLinea: '100000' }, { totalLinea: '40000', anulado: true }, { totalLinea: '75000', esReferencial: true }] },
    { activa: false, items: [{ totalLinea: '900000' }] },
    { activa: true, items: [{ totalLinea: '250000' }] },
  ])
  assert.equal(total, 350000)
})

test('subtotalMaterialesDeEspacios: lista vacía y espacio sin ítems dan 0', () => {
  assert.equal(subtotalMaterialesDeEspacios([]), 0)
  assert.equal(subtotalMaterialesDeEspacios([{ activa: true, items: [] }]), 0)
})

test('subtotalMaterialesDeEspacios: acepta totales de texto de BD y de UI, nulos y no numéricos como 0', () => {
  const total = subtotalMaterialesDeEspacios([
    { activa: true, items: [{ totalLinea: '1500' }, { totalLinea: 2500 }, { totalLinea: null }, { totalLinea: '' }, { totalLinea: 'abc' }] },
  ])
  assert.equal(total, 4000)
})

test('redondeo a pesos una sola vez, half-up', () => {
  assert.equal(subtotalMaterialesDeEspacios([{ activa: true, items: [{ totalLinea: '1000.4' }, { totalLinea: '1000.4' }] }]), 2001)
  assert.equal(subtotalMaterialesDeEspacios([{ activa: true, items: [{ totalLinea: '0.5' }] }]), 1)
  assert.equal(subtotalMaterialesDeEspacios([{ activa: true, items: [{ totalLinea: '0.49' }] }]), 0)
})

test('subtotalMaterialesDeItems: aplica la misma regla de ítems', () => {
  assert.equal(subtotalMaterialesDeItems([
    { totalLinea: '10' }, { totalLinea: '5', anulado: true }, { totalLinea: '7', esReferencial: true },
  ]), 10)
})

test('subtotalMaterialesDeSumas: solo redondea (el filtro vive en la consulta)', () => {
  assert.equal(subtotalMaterialesDeSumas(['1000.4', 1000.4, null]), 2001)
  assert.equal(subtotalMaterialesDeSumas([]), 0)
})
