// Tests de la regla de deduplicación por teléfono de leads -> propuesta (DT-SEC-1).
// Sólo prueba la función pura decidirProyectoParaLead: sin base de datos.
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx lib/data/leads-proyecto.test.ts
import assert from 'node:assert/strict'
import { decidirProyectoParaLead, type LeadCandidatoDedupe, VENTANA_DEDUPE_MS } from './leads-proyecto'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

const AHORA = new Date('2026-12-05T12:00:00.000Z')
const hace = (ms: number) => new Date(AHORA.getTime() - ms).toISOString()
const HORA = 60 * 60 * 1000

const otroConProyecto: LeadCandidatoDedupe = {
  id: 'lead-b', proyectoId: 'proy-1', clienteId: 'cli-1', createdAt: hace(2 * HORA),
}

test('ventana de deduplicación es de 24 horas', () => {
  assert.equal(VENTANA_DEDUPE_MS, 24 * HORA)
})

test('mismo teléfono, otro lead con proyecto en 24 h: reusa cliente y proyecto, no crea', () => {
  const d = decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [otroConProyecto] })
  assert.deepEqual(d, { accion: 'reusar', proyectoId: 'proy-1', clienteId: 'cli-1', leadOrigenId: 'lead-b' })
})

test('candidato hace más de 24 h: crea proyecto nuevo', () => {
  const viejo = { ...otroConProyecto, createdAt: hace(25 * HORA) }
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [viejo] }), { accion: 'crear' })
})

test('candidato justo en el límite de 24 h cuenta como dentro de la ventana', () => {
  const borde = { ...otroConProyecto, createdAt: hace(VENTANA_DEDUPE_MS) }
  assert.equal(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [borde] }).accion, 'reusar')
})

test('candidato sin proyecto_id: no cuenta, crea', () => {
  const sinProy = { ...otroConProyecto, proyectoId: null }
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [sinProy] }), { accion: 'crear' })
})

test('el propio lead nunca es candidato', () => {
  const self = { ...otroConProyecto, id: 'lead-a' }
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [self] }), { accion: 'crear' })
})

test('sin teléfono no se deduplica (no hay llave)', () => {
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: null, ahora: AHORA, candidatos: [otroConProyecto] }), { accion: 'crear' })
})

test('sin candidatos: crea', () => {
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [] }), { accion: 'crear' })
})

test('fecha inválida no se usa para deduplicar (crea)', () => {
  const roto = { ...otroConProyecto, createdAt: 'no-es-fecha' }
  assert.deepEqual(decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [roto] }), { accion: 'crear' })
})

test('con varios candidatos válidos gana el más reciente', () => {
  const antes = { id: 'lead-viejo', proyectoId: 'proy-viejo', clienteId: 'cli-viejo', createdAt: hace(20 * HORA) }
  const reciente = { id: 'lead-nuevo', proyectoId: 'proy-nuevo', clienteId: 'cli-nuevo', createdAt: hace(1 * HORA) }
  const d = decidirProyectoParaLead({ leadId: 'lead-a', telefono: '573001234567', ahora: AHORA, candidatos: [antes, reciente] })
  assert.equal(d.accion, 'reusar')
  assert.equal(d.accion === 'reusar' && d.proyectoId, 'proy-nuevo')
})

console.log(`leads-proyecto.test.ts: ${pasadas} pruebas ok`)
