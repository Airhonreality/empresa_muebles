// Prueba unitaria de la salida de las operaciones (lib/ops/limites.ts). Garantías: nunca JSON cortado y nunca un recorte
// sin anotar. El MCP recibe la cotización completa; el chat, un presupuesto acotado. Correr: npx tsx <este archivo>.
import assert from 'node:assert/strict'
import { PRESUPUESTO_SALIDA, acotarElementos, acotarSalida, truncarResultado } from '../limites'

const chat = PRESUPUESTO_SALIDA.chat
const mcp = PRESUPUESTO_SALIDA.mcp

// 1) Sin recorte: el texto original, byte a byte.
{
  const t = JSON.stringify({ a: 1, lista: [1, 2, 3] })
  assert.equal(acotarSalida(t, chat), t)
}

// 2) Una lista por encima de los elementos del presupuesto: JSON válido y anotada con su total y lo mostrado.
{
  const lista = Array.from({ length: 25 }, (_, i) => ({ i }))
  const r = JSON.parse(acotarSalida(JSON.stringify({ items: lista }), chat))
  assert.equal(r.items.length, 20)
  assert.deepEqual(r._recortes, { items: { total: 25, mostrados: 20 } })
}

// 3) Con el presupuesto del MCP (500 elementos) la misma lista entra completa, sin anotar.
{
  const lista = Array.from({ length: 25 }, (_, i) => ({ i }))
  const t = JSON.stringify({ items: lista })
  assert.equal(acotarSalida(t, mcp), t)
}

// 4) Respuesta mayor que el presupuesto de caracteres: la lista más grande se recorta a la mitad hasta caber.
//    Sigue siendo JSON válido, conserva los escalares y deja anotado el total real.
{
  const lista = Array.from({ length: 200 }, (_, i) => ({ i, texto: 'x'.repeat(60) }))
  const s = acotarSalida(JSON.stringify({ items: lista, nombre: 'cot' }), { caracteres: 8000, elementos: 500 })
  const r = JSON.parse(s)
  assert.ok(s.length <= 8000, `longitud ${s.length}`)
  assert.equal(r.nombre, 'cot')
  assert.equal(r._recortes.items.total, 200)
  assert.ok(r.items.length > 0 && r.items.length < 200, `mostrados ${r.items.length}`)
  assert.equal(r.items.length, r._recortes.items.mostrados)
}

// 5) Sobre presupuesto sin listas que recortar: sobre JSON explícito, nunca un texto cortado.
{
  const s = acotarSalida(JSON.stringify({ texto: 'y'.repeat(9000) }), { caracteres: 8000, elementos: 20 })
  const r = JSON.parse(s)
  assert.equal(r._truncado, true)
  assert.ok(r._caracteres > 8000)
}

// 6) Lista en la raíz: se envuelve en `datos` solo cuando hay que recortarla.
{
  const r = JSON.parse(acotarSalida(JSON.stringify(Array.from({ length: 25 }, (_, i) => i)), chat))
  assert.equal(r.datos.length, 20)
  assert.deepEqual(r._recortes, { datos: { total: 25, mostrados: 20 } })
  const pequena = JSON.stringify([1, 2])
  assert.equal(acotarSalida(pequena, chat), pequena)
}

// 7) Escalares y texto que no es JSON: sin cambios, o el aviso de truncarResultado.
{
  assert.equal(acotarSalida('5', chat), '5')
  assert.equal(acotarSalida('null', chat), 'null')
  const noJson = 'z'.repeat(9000)
  const s = acotarSalida(noJson, chat)
  assert.equal(s, truncarResultado(noJson, chat.caracteres))
  assert.ok(s.length <= chat.caracteres)
}

// 8) El chat y el MCP tienen presupuestos distintos: el MCP no recorta una cotización de 60 ítems; el chat sí.
{
  const items = Array.from({ length: 60 }, (_, i) => ({ id: i, descripcion: 'ítem ' + i }))
  const t = JSON.stringify({ items })
  assert.equal(acotarSalida(t, PRESUPUESTO_SALIDA.mcp), t)
  assert.equal(JSON.parse(acotarSalida(t, PRESUPUESTO_SALIDA.chat)).items.length, 20)
}

// 9) La función de compatibilidad sigue devolviendo JSON válido y anotado.
{
  const r = JSON.parse(acotarElementos(JSON.stringify({ items: Array.from({ length: 30 }, (_, i) => i) }), 20))
  assert.equal(r.items.length, 20)
  assert.deepEqual(r._recortes, { items: { total: 30, mostrados: 20 } })
}

console.log('limites-salida: ok (9 bloques)')
