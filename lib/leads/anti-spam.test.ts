// Tests del honeypot del formulario público de leads (DT-SEC-1). Pura, sin DB.
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx lib/leads/anti-spam.test.ts
import assert from 'node:assert/strict'
import { CAMPO_HONEYPOT, esEnvioHoneypot, RESPUESTA_ENVIO_RECHAZADO } from './anti-spam'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

test('el campo honeypot se llama sitio_web', () => {
  assert.equal(CAMPO_HONEYPOT, 'sitio_web')
})

test('sin campo honeypot: humano normal, no es spam', () => {
  assert.equal(esEnvioHoneypot({ telefono: '3001234567', nombre: 'Ana' }), false)
})

test('honeypot vacío o solo espacios: no es spam (humano)', () => {
  assert.equal(esEnvioHoneypot({ sitio_web: '' }), false)
  assert.equal(esEnvioHoneypot({ sitio_web: '   ' }), false)
  assert.equal(esEnvioHoneypot({ sitio_web: null }), false)
  assert.equal(esEnvioHoneypot({ sitio_web: undefined }), false)
})

test('honeypot con contenido: es spam', () => {
  assert.equal(esEnvioHoneypot({ sitio_web: 'https://spam.example' }), true)
  assert.equal(esEnvioHoneypot({ sitio_web: 'x' }), true)
})

test('entrada no-objeto: no es spam y no revienta', () => {
  assert.equal(esEnvioHoneypot(undefined), false)
  assert.equal(esEnvioHoneypot(null), false)
  assert.equal(esEnvioHoneypot('texto'), false)
})

test('la respuesta de rechazo es el error genérico exacto', () => {
  assert.deepEqual(RESPUESTA_ENVIO_RECHAZADO, {
    success: false,
    error: 'No pudimos registrar la solicitud. Intenta de nuevo.',
  })
})

console.log(`anti-spam.test.ts: ${pasadas} pruebas ok`)
