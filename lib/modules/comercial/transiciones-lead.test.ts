// Pruebas puras de la matriz de transiciones de lead usada por asociación y conversión de contrato (D8b).
// Sin base de datos. Ejecutar: npx tsx lib/modules/comercial/transiciones-lead.test.ts
import assert from 'node:assert/strict'
import {
  LEAD_ETAPAS,
  TRANSICIONES_LEAD,
  motivoTransicionLeadInvalida,
  transicionLeadValida,
  type LeadEtapa,
} from './leads'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

const VALIDAS: [LeadEtapa, LeadEtapa][] = [
  ['nuevo_lead', 'contactado'],
  ['nuevo_lead', 'descartado'],
  ['contactado', 'asesoria_agendada'],
  ['contactado', 'cotizado'],
  ['contactado', 'descartado'],
  ['asesoria_agendada', 'cotizado'],
  ['asesoria_agendada', 'descartado'],
  ['cotizado', 'contrato_firmado'],
  ['cotizado', 'descartado'],
]

const INVALIDAS: [string, string][] = [
  // La regla central de D8: un lead descartado nunca vuelve a contrato_firmado.
  ['descartado', 'contrato_firmado'],
  ['descartado', 'cotizado'],
  ['descartado', 'nuevo_lead'],
  ['descartado', 'contactado'],
  // Los terminales no salen.
  ['contrato_firmado', 'descartado'],
  ['contrato_firmado', 'cotizado'],
  // No se saltan etapas.
  ['nuevo_lead', 'cotizado'],
  ['nuevo_lead', 'contrato_firmado'],
  ['contactado', 'contrato_firmado'],
  // No se retrocede.
  ['cotizado', 'contactado'],
  ['asesoria_agendada', 'contactado'],
  // Etapas desconocidas.
  ['inventada', 'cotizado'],
  ['cotizado', 'inventada'],
]

test('la matriz cubre todas las etapas y las terminales no tienen salida', () => {
  for (const etapa of LEAD_ETAPAS) assert.ok(Array.isArray(TRANSICIONES_LEAD[etapa]), `${etapa} tiene lista`)
  assert.deepEqual(TRANSICIONES_LEAD.descartado, [])
  assert.deepEqual(TRANSICIONES_LEAD.contrato_firmado, [])
})

test('transiciones válidas de la matriz', () => {
  for (const [origen, destino] of VALIDAS) {
    assert.equal(transicionLeadValida(origen, destino), true, `${origen} -> ${destino}`)
    assert.equal(motivoTransicionLeadInvalida(origen, destino), null, `sin motivo ${origen} -> ${destino}`)
  }
})

test('transiciones inválidas, incluido descartado -> contrato_firmado', () => {
  for (const [origen, destino] of INVALIDAS) {
    assert.equal(transicionLeadValida(origen, destino), false, `${origen} -> ${destino}`)
  }
  assert.equal(transicionLeadValida('descartado', 'contrato_firmado'), false)
})

test('motivoTransicionLeadInvalida explica el rechazo y no lo da para una misma etapa', () => {
  const motivo = motivoTransicionLeadInvalida('descartado', 'contrato_firmado')
  assert.ok(motivo && motivo.includes('descartado') && motivo.includes('contrato_firmado'), 'el motivo nombra ambas etapas')
  assert.equal(motivoTransicionLeadInvalida('contrato_firmado', 'contrato_firmado'), null, 'misma etapa: no es un movimiento')
  assert.ok(motivoTransicionLeadInvalida('inventada', 'cotizado'), 'etapa de origen desconocida se rechaza')
})

test('una matriz sobreescrita manda sobre la por defecto', () => {
  const permisiva: Record<string, string[]> = { ...TRANSICIONES_LEAD, descartado: ['contrato_firmado'] }
  assert.equal(motivoTransicionLeadInvalida('descartado', 'contrato_firmado', permisiva), null)
  assert.ok(motivoTransicionLeadInvalida('descartado', 'contrato_firmado'), 'la por defecto sigue rechazando')
})

console.log(`OK lib/modules/comercial/transiciones-lead.test.ts (${pasadas} casos)`)
