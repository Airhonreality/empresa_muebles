// Matriz de transiciones de proyecto (D6). Pura: sin BD, sin React.
// Ejecutar: npx tsx lib/data/transiciones-proyecto.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  TRANSICIONES_PROYECTO_DEFAULT,
  destinosProyectoValidos,
  normalizarMatrizTransicionesProyecto,
  validarCambioEstadoProyecto,
} from './transiciones-proyecto'

const MATRIZ_PARAMETRO = JSON.stringify({
  activa: ['enviada', 'perdida', 'cancelada'],
  enviada: ['activa', 'negociacion', 'en_contrato', 'perdida', 'cancelada'],
  en_contrato: ['pre_produccion', 'retoma', 'negociacion', 'perdida', 'cancelada'],
  pre_produccion: ['produccion', 'retoma', 'cancelada'],
  produccion: ['entregado', 'retoma', 'pre_produccion', 'cancelada'],
  entregado: ['produccion', 'perdida', 'cancelada'],
  perdida: [],
  cancelada: [],
})

test('matriz por defecto: transiciones comerciales válidas', () => {
  assert.equal(validarCambioEstadoProyecto('activa', 'enviada', undefined).ok, true)
  assert.equal(validarCambioEstadoProyecto('enviada', 'en_contrato', undefined).ok, true)
  assert.equal(validarCambioEstadoProyecto('en_contrato', 'pre_produccion', undefined).ok, true)
  assert.equal(validarCambioEstadoProyecto('produccion', 'entregado', undefined).ok, true)
})

test('matriz por defecto: transición comercial inválida se rechaza con motivo', () => {
  const r = validarCambioEstadoProyecto('activa', 'entregado', undefined)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.motivo, /^No se puede pasar de Lead a Entregado\.$/)
})

test('estado terminal no tiene salidas (perdida, cancelada)', () => {
  assert.equal(validarCambioEstadoProyecto('perdida', 'activa', undefined).ok, false)
  assert.equal(validarCambioEstadoProyecto('cancelada', 'enviada', undefined).ok, false)
})

test('mismo estado -> rechazado (no escribe nada)', () => {
  const r = validarCambioEstadoProyecto('negociacion', 'negociacion', undefined)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.motivo, /ya está en/)
})

test('parámetro configurado manda sobre el default', () => {
  // en_contrato -> activa es válida solo si el parámetro la define; el parámetro no la trae: se rechaza.
  assert.equal(validarCambioEstadoProyecto('en_contrato', 'activa', MATRIZ_PARAMETRO).ok, false)
  assert.equal(validarCambioEstadoProyecto('en_contrato', 'activa', undefined).ok, false)
  // Y una que el parámetro sí define se acepta aunque el default no la tenga.
  assert.equal(validarCambioEstadoProyecto('en_contrato', 'negociacion', MATRIZ_PARAMETRO).ok, true)
  // Un `[]` explícito en el parámetro se respeta como terminal aunque el default tenga salidas.
  assert.deepEqual(destinosProyectoValidos('perdida', MATRIZ_PARAMETRO), [])
})

test('parámetro roto o vacío cae a la matriz por defecto', () => {
  assert.deepEqual(destinosProyectoValidos('activa', 'no-es-json'), TRANSICIONES_PROYECTO_DEFAULT.activa)
  assert.deepEqual(destinosProyectoValidos('activa', ''), TRANSICIONES_PROYECTO_DEFAULT.activa)
  assert.equal(validarCambioEstadoProyecto('activa', 'enviada', '[]').ok, true)
})

test('tramo de producción: transiciones que ejecutan los gates de f3/f5 son válidas', () => {
  // Parámetro comercial sin estados de instalación (como el fixture par08).
  assert.equal(validarCambioEstadoProyecto('en_contrato', 'aprobado_compras', MATRIZ_PARAMETRO).ok, true)
  assert.equal(validarCambioEstadoProyecto('aprobado_compras', 'produccion', MATRIZ_PARAMETRO).ok, true)
  assert.equal(validarCambioEstadoProyecto('produccion', 'en_instalacion', MATRIZ_PARAMETRO).ok, true)
  assert.equal(validarCambioEstadoProyecto('en_instalacion', 'instalado', MATRIZ_PARAMETRO).ok, true)
  assert.equal(validarCambioEstadoProyecto('instalado', 'entregado', MATRIZ_PARAMETRO).ok, true)
})

test('tramo de producción: saltos no previstos se rechazan', () => {
  assert.equal(validarCambioEstadoProyecto('activa', 'aprobado_compras', undefined).ok, false)
  assert.equal(validarCambioEstadoProyecto('en_instalacion', 'entregado', undefined).ok, false)
  assert.equal(validarCambioEstadoProyecto('instalado', 'produccion', undefined).ok, false)
})

test('normalizarMatrizTransicionesProyecto: acepta JSON de matriz y rechaza lo que no lo es', () => {
  assert.deepEqual(normalizarMatrizTransicionesProyecto(MATRIZ_PARAMETRO), JSON.parse(MATRIZ_PARAMETRO))
  assert.deepEqual(normalizarMatrizTransicionesProyecto({ a: ['b'] }), { a: ['b'] })
  assert.equal(normalizarMatrizTransicionesProyecto(''), null)
  assert.equal(normalizarMatrizTransicionesProyecto('[]'), null)
  assert.equal(normalizarMatrizTransicionesProyecto('{"a":"x"}'), null)
  assert.equal(normalizarMatrizTransicionesProyecto(null), null)
})
