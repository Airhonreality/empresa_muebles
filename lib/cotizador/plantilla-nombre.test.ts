// Prueba de nombres de plantilla. Ejecutar: npx tsx lib/cotizador/plantilla-nombre.test.ts
import assert from 'node:assert/strict'
import { normalizarNombrePlantilla, nombreDePlantillaDuplicado, mensajeNombrePlantillaDuplicado } from './plantilla-nombre'

// Normalización: sin mayúsculas, sin espacios sobrantes ni internos repetidos.
assert.equal(normalizarNombrePlantilla('  Cocina   Alta  '), 'cocina alta')

// Duplicado sin distinguir mayúsculas ni espacios.
assert.equal(nombreDePlantillaDuplicado('cocina alta', ['Cocina Alta', 'Baño']), true)
assert.equal(nombreDePlantillaDuplicado('  COCINA   ALTA ', ['Cocina Alta']), true)

// Nombre libre.
assert.equal(nombreDePlantillaDuplicado('Cocina baja', ['Cocina Alta']), false)

// Renombrar la propia plantilla (cambio de mayúsculas o de espacios) no es duplicado.
assert.equal(nombreDePlantillaDuplicado('COCINA ALTA', ['Cocina Alta', 'Baño'], 'Cocina Alta'), false)

// Renombrar hacia el nombre de otra plantilla sí es duplicado, aunque haya otra propia.
assert.equal(nombreDePlantillaDuplicado('baño', ['Cocina Alta', 'Baño'], 'Cocina Alta'), true)

// Mensaje claro con el nombre tal como lo escribió el usuario (sin espacios sobrantes).
assert.equal(
  mensajeNombrePlantillaDuplicado('  Baño  '),
  'Ya existe otra plantilla llamada "Baño". Elige otro nombre; las plantillas no se fusionan.',
)

console.log('plantilla-nombre: OK')
