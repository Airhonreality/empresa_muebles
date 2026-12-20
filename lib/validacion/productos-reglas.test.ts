// Test de las reglas puras de productos: precios, stock, tipos e imágenes. Sin DB ni React.
// Ejecutar: npx tsx lib/validacion/productos-reglas.test.ts
import assert from 'node:assert/strict'
import {
  MENSAJE_IMAGEN_REPETIDA,
  MENSAJE_PRECIO_DIRECTO_MAYOR,
  MENSAJE_PRECIO_PUBLICO,
  MENSAJE_PRINCIPAL_CON_TEXTO,
  MENSAJE_STOCK_NEGATIVO,
  TIPOS_PRODUCTO,
  validarImagenesProducto,
  validarPreciosProducto,
} from './productos-reglas'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

test('sin imágenes, o con la lista vacía: válido', () => {
  assert.equal(validarImagenesProducto(undefined), null)
  assert.equal(validarImagenesProducto([]), null)
})

test('la imagen principal no admite texto alternativo ni pie; el texto en blanco no cuenta', () => {
  assert.equal(validarImagenesProducto([{ url: 'a', alt: 'Frente' }]), MENSAJE_PRINCIPAL_CON_TEXTO)
  assert.equal(validarImagenesProducto([{ url: 'a', pie: 'Vista' }]), MENSAJE_PRINCIPAL_CON_TEXTO)
  assert.equal(validarImagenesProducto([{ url: 'a', alt: '   ', pie: '' }]), null)
})

test('las imágenes de la galería sí pueden llevar texto', () => {
  assert.equal(validarImagenesProducto([{ url: 'a' }, { url: 'b', alt: 'Lado', pie: 'Izquierdo' }]), null)
})

test('una misma imagen no se repite en la lista', () => {
  assert.equal(validarImagenesProducto([{ url: 'a' }, { url: 'a' }]), MENSAJE_IMAGEN_REPETIDA)
  assert.equal(validarImagenesProducto([{ url: 'a' }, { url: 'b' }, { url: 'a' }]), MENSAJE_IMAGEN_REPETIDA)
})

test('precios y stock: cada regla devuelve su mensaje; lo correcto devuelve null', () => {
  assert.equal(validarPreciosProducto({ precioPublico: '0' }), MENSAJE_PRECIO_PUBLICO)
  assert.equal(validarPreciosProducto({ precioPublico: '100', precioDirecto: '120' }), MENSAJE_PRECIO_DIRECTO_MAYOR)
  assert.equal(validarPreciosProducto({ precioPublico: '100', stock: -1 }), MENSAJE_STOCK_NEGATIVO)
  assert.equal(validarPreciosProducto({ precioPublico: '100', precioDirecto: '90', stock: 0 }), null)
})

test('los tipos de producto son los del glosario H07, los mismos que ofrece el formulario del ERP', () => {
  assert.deepEqual([...TIPOS_PRODUCTO], ['producto_fijo', 'insumo', 'herraje', 'servicio'])
})

console.log(`productos-reglas: ${pasadas} pruebas pasaron`)
