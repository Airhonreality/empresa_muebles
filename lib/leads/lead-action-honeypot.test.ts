// Prueba de la acción real submitLeadAction con honeypot lleno (DT-SEC-1).
// Si el honeypot dejara pasar el envío, la acción tocaría la base (placeholder: ECONNREFUSED)
// y respondería "Error interno..."; por eso la respuesta exacta del error genérico demuestra que
// el rechazo ocurrió ANTES de cualquier escritura. El control con honeypot vacío demuestra que
// un humano sí llega a la validación de datos.
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min' npx tsx lib/leads/lead-action-honeypot.test.ts
import assert from 'node:assert/strict'
import { submitLeadAction } from '@/app/actions/lead-actions'

async function run(): Promise<void> {
  const base = { telefono: '3001234567', nombre: 'Ana', tipoProyecto: 'Cocina', ubicacion: 'Bogotá D.C.' }

  // 1. Bot: honeypot con contenido -> error genérico, sin escritura.
  const bot = await submitLeadAction({ ...base, sitio_web: 'https://spam.example' })
  assert.deepEqual(bot, { success: false, error: 'No pudimos registrar la solicitud. Intenta de nuevo.' })
  assert.equal('leadId' in bot, false, 'el rechazo no devuelve leadId')
  assert.equal('whatsappUrl' in bot, false, 'el rechazo no devuelve URL de WhatsApp')

  // 2. Control humano: honeypot vacío -> pasa el honeypot y falla en validación (teléfono vacío),
  //    sin tocar la base. Así se ve que el honeypot no bloquea a un humano.
  const humanoSinTelefono = await submitLeadAction({ ...base, telefono: '', sitio_web: '' })
  assert.equal(humanoSinTelefono.success, false)
  assert.match(humanoSinTelefono.error ?? '', /^Datos inválidos: telefono/)

  console.log('lead-action-honeypot.test.ts: ok (2 casos)')
}

void run()
