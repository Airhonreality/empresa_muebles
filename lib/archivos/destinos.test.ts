// Prueba unitaria de la tabla de destinos (lib/archivos/destinos.ts). Sin base ni R2.
// Correr: npx tsx lib/archivos/destinos.test.ts
import assert from 'node:assert/strict'
import { PERMISOS } from '../auth/permisos'
import { DESTINOS_ARCHIVO, resolverDestinoPorPrefijo } from './destinos'
import { FORMATOS_BASE, FORMATOS_PLANOS } from './subida'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

const destinos = Object.entries(DESTINOS_ARCHIVO)
const FICHAS_TECNICAS = ['artefacto_archivo', 'producto_ficha_tecnica']

test('cada destino exige un permiso que existe en la lista de permisos', () => {
  for (const [clave, d] of destinos) {
    assert.ok((PERMISOS as readonly string[]).includes(d.permiso), `${clave}: el permiso ${d.permiso} no existe`)
  }
})

test('cada carpeta pertenece a un solo destino (si no, la búsqueda por carpeta sería ambigua)', () => {
  const prefijos = destinos.map(([, d]) => d.prefijo)
  assert.equal(new Set(prefijos).size, prefijos.length, 'hay dos destinos con la misma carpeta')
})

test('resuelve cada carpeta registrada a su destino, y rechaza las que no son de ningún destino', () => {
  for (const [clave, d] of destinos) {
    assert.equal(resolverDestinoPorPrefijo(d.prefijo), d, `${clave} debe resolverse a sí mismo`)
  }
  for (const libre of ['', 'archivos', 'cotizador/otra-carpeta', '../etc', 'catalogo/producto/otra']) {
    assert.equal(resolverDestinoPorPrefijo(libre), null, `"${libre}" no es una carpeta de destino`)
  }
})

test('planos y oficina: solo en las fichas técnicas (artefacto y producto), como su selector en el ERP', () => {
  for (const [clave, d] of destinos) {
    for (const tipo of FORMATOS_PLANOS) {
      assert.equal(d.formatos.includes(tipo), FICHAS_TECNICAS.includes(clave), `${clave}: ${tipo}`)
    }
  }
})

test('imagen y PDF: en todos los destinos', () => {
  for (const [clave, d] of destinos) {
    for (const tipo of FORMATOS_BASE) assert.ok(d.formatos.includes(tipo), `${clave} debe aceptar ${tipo}`)
  }
})

console.log(`\n${pasadas} pruebas pasaron`)
