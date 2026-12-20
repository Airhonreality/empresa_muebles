// Prueba unitaria de la tabla de destinos (lib/archivos/destinos.ts). Sin base ni R2.
// Correr: npx tsx lib/archivos/destinos.test.ts
import assert from 'node:assert/strict'
import { PERMISOS } from '../auth/permisos'
import { DESTINOS_ARCHIVO, resolverArchivoPorUrl, resolverDestinoPorPrefijo } from './destinos'
import { origenPublicoR2 } from '../r2/bucket'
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

const BUCKET = origenPublicoR2()
const limpio = (prefijo: string) => prefijo.replace(/\/+$/, '')

test('una URL de archivo registrado resuelve a su destino, su permiso y su clave dentro del bucket', () => {
  for (const [clave, d] of destinos) {
    const url = `${BUCKET}/${limpio(d.prefijo)}/1700000000000-archivo.webp`
    const r = resolverArchivoPorUrl(url)
    assert.ok(r, `${clave}: debe resolverse`)
    assert.equal(r.clave, clave)
    assert.equal(r.destino.permiso, d.permiso)
    assert.equal(r.objeto, `${limpio(d.prefijo)}/1700000000000-archivo.webp`)
  }
})

test('una carpeta hermana o una subcarpeta resuelve al destino correcto, o a ninguno', () => {
  // artefacto_foto usa "cotizador/artefactos"; su hija "cotizador/artefactos/archivos" es otro destino, no una subcarpeta del primero.
  assert.equal(resolverArchivoPorUrl(`${BUCKET}/cotizador/artefactos/archivos/1-f.pdf`)?.clave, 'artefacto_archivo')
  assert.equal(resolverArchivoPorUrl(`${BUCKET}/cotizador/artefactos/sub/1-f.pdf`), null, 'subcarpeta no registrada')
  assert.equal(resolverArchivoPorUrl(`${BUCKET}/cotizador/artefactos/1-f.pdf`)?.clave, 'artefacto_foto')
})

test('URLs que no son archivos registrados: host ajeno, carpeta libre, consulta, recorrido, esquema no https', () => {
  const malas = [
    `https://evil.example/${limpio(destinos[0][1].prefijo)}/1-x.png`,
    `https://${new URL(BUCKET).host}.evil.example/${limpio(destinos[0][1].prefijo)}/1-x.png`,
    `${BUCKET}/carpeta-libre/1-x.png`,
    `${BUCKET}/${limpio(destinos[0][1].prefijo)}/1-x.png?x=1`,
    `${BUCKET}/${limpio(destinos[0][1].prefijo)}/..%2F..%2Fsecreto.png`,
    `http://${new URL(BUCKET).host}/${limpio(destinos[0][1].prefijo)}/1-x.png`,
    'no es una url',
  ]
  for (const url of malas) assert.equal(resolverArchivoPorUrl(url), null, `no debe resolverse: ${url}`)
})

console.log(`\n${pasadas} pruebas pasaron`)
