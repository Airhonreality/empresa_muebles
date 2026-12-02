// Las claves de cache deben ser arrays con un prefijo de texto. Si una clave llega undefined a la
// caché (p. ej. importada desde un módulo 'use client' en un layout de servidor), la persistencia de
// TanStack revienta al leer queryKey[0]. Esta prueba fija el contrato de las claves exportadas.
import assert from 'node:assert/strict'
import { catalogoKeys, clientesKeys, cotizadorListaKeys, cotizadorKeys, finanzasKeys, plantillasKeys, proyectoKeys } from './queryKeys'

const claves: Array<[string, readonly unknown[]]> = [
  ['catalogoKeys.all', catalogoKeys.all],
  ['clientesKeys.all', clientesKeys.all],
  ['cotizadorListaKeys.all', cotizadorListaKeys.all],
  ['cotizadorKeys.all', cotizadorKeys.all],
  ['cotizadorKeys.detalle', cotizadorKeys.detalle('p1')],
  ['finanzasKeys.snapshot', finanzasKeys.snapshot],
  ['proyectoKeys.detalle', proyectoKeys.detalle('p1')],
  ['plantillasKeys.all', plantillasKeys.all],
  ['plantillasKeys.variantes', plantillasKeys.variantes('p1')],
  ['plantillasKeys.contenido', plantillasKeys.contenido('p1')],
]

for (const [nombre, clave] of claves) {
  assert.ok(Array.isArray(clave), `${nombre} debe ser un array`)
  assert.equal(typeof clave[0], 'string', `${nombre}[0] debe ser texto`)
}

assert.deepEqual(catalogoKeys.all, ['catalogo', 'snapshot'])
assert.deepEqual(clientesKeys.all, ['clientes', 'snapshot'])
assert.deepEqual(cotizadorListaKeys.all, ['cotizador-lista'])
// Toda clave de plantilla cuelga de plantillasKeys.all: invalidar all refresca variantes y contenido.
assert.deepEqual(plantillasKeys.all, ['plantillas'])
assert.equal(plantillasKeys.variantes('p1')[0], plantillasKeys.all[0])
assert.equal(plantillasKeys.contenido('p1')[0], plantillasKeys.all[0])

console.log('queryKeys.test.ts: OK')
