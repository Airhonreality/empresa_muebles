// Pruebas puras del límite por IP del formulario (sin base de datos).
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min' npx tsx lib/leads/limite-formulario.test.ts
import assert from 'node:assert/strict'
import { decidirLimite, extraerIp, hashearIp, inicioVentana, LIMITE_FORMULARIO } from './limite-formulario'

const cab = (m: Record<string, string>) => ({ get: (n: string) => m[n.toLowerCase()] ?? null })

// 1. Orden de confianza de la IP: la de la plataforma gana sobre x-forwarded-for (falsificable).
assert.equal(extraerIp(cab({ 'x-vercel-forwarded-for': '190.1.2.3', 'x-forwarded-for': '6.6.6.6' })), '190.1.2.3')
assert.equal(extraerIp(cab({ 'x-real-ip': '190.9.9.9', 'x-forwarded-for': '6.6.6.6' })), '190.9.9.9')
assert.equal(extraerIp(cab({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' })), '10.0.0.1')
assert.equal(extraerIp(cab({})), null, 'sin cabeceras no hay IP')
assert.equal(extraerIp(cab({ 'x-vercel-forwarded-for': '   ' , 'x-real-ip': '190.5.5.5' })), '190.5.5.5', 'cabecera vacía se ignora')

// 2. Hash HMAC: estable, distinto por IP y por secreto, nunca la IP en claro; sin secreto lanza.
const secreto = 'placeholder-test-secret-de-32-caracteres-min'
const h1 = hashearIp('190.1.2.3', secreto)
assert.equal(h1, hashearIp('190.1.2.3', secreto), 'estable')
assert.notEqual(h1, hashearIp('190.1.2.4', secreto), 'distinto por IP')
assert.notEqual(h1, hashearIp('190.1.2.3', 'otro-secreto-de-32-caracteres-minimo-xx'), 'distinto por secreto')
assert.equal(h1.length, 64)
assert.equal(h1.includes('190.1.2.3'), false, 'la IP no aparece en claro')
assert.throws(() => hashearIp('190.1.2.3', undefined), /SESSION_SECRET/)
assert.throws(() => hashearIp('190.1.2.3', 'corta'), /SESSION_SECRET/)

// 3. Decisión: 5 por ventana y 20 por día (las cuentas incluyen el intento actual).
assert.equal(decidirLimite(LIMITE_FORMULARIO.maxPorVentana, 1), true, 'el quinto envío de la ventana entra')
assert.equal(decidirLimite(LIMITE_FORMULARIO.maxPorVentana + 1, 1), false, 'el sexto se rechaza')
assert.equal(decidirLimite(1, LIMITE_FORMULARIO.maxPorDia), true, 'el vigésimo del día entra')
assert.equal(decidirLimite(1, LIMITE_FORMULARIO.maxPorDia + 1), false, 'el vigesimoprimero del día se rechaza')

// 4. Ventanas de 10 minutos: dos instantes del mismo bloque comparten ventana; el siguiente no.
const base = new Date('2026-12-05T15:00:00.000Z')
assert.equal(inicioVentana(base).toISOString(), '2026-12-05T15:00:00.000Z')
assert.equal(inicioVentana(new Date('2026-12-05T15:09:59.000Z')).toISOString(), '2026-12-05T15:00:00.000Z')
assert.equal(inicioVentana(new Date('2026-12-05T15:10:00.000Z')).toISOString(), '2026-12-05T15:10:00.000Z')

console.log('limite-formulario.test.ts: ok (4 grupos)')
