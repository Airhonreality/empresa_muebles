// Pruebas puras de la regla de cliente de un lead (D8a). Sin base de datos.
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx lib/data/leads-cliente.test.ts
// (el módulo importa lib/db/client.ts, que exige DATABASE_URL al cargarse; el placeholder no abre conexión).
import assert from 'node:assert/strict'
import { decidirClienteParaLead, nombreClienteDesdeLead, type LeadParaCliente } from './leads-cliente'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`  ok - ${nombre}`)
}

const leadBase: LeadParaCliente = { nombre: 'Ana', telefonoWhatsapp: '573001234567', email: null, clienteId: null }

test('lead con cliente_id existente: reutiliza por id, aunque haya otro con el mismo teléfono', () => {
  const d = decidirClienteParaLead({ lead: { ...leadBase, clienteId: 'cli-1' }, existePorId: true, existePorTelefono: true })
  assert.deepEqual(d, { accion: 'reusar_por_id' })
})

test('cliente_id apunta a una fila que no existe: cae a deduplicar por teléfono', () => {
  const d = decidirClienteParaLead({ lead: { ...leadBase, clienteId: 'fantasma' }, existePorId: false, existePorTelefono: true })
  assert.deepEqual(d, { accion: 'reusar_por_telefono' })
})

test('sin cliente_id y con cliente del mismo teléfono: reutiliza por teléfono (regla de D8a)', () => {
  assert.deepEqual(decidirClienteParaLead({ lead: leadBase, existePorId: false, existePorTelefono: true }), { accion: 'reusar_por_telefono' })
})

test('sin cliente_id y sin teléfono coincidente: crea', () => {
  assert.deepEqual(decidirClienteParaLead({ lead: leadBase, existePorId: false, existePorTelefono: false }), { accion: 'crear' })
})

test('sin teléfono no hay llave: crea aunque exista algún cliente', () => {
  const sinTel = { ...leadBase, telefonoWhatsapp: null }
  assert.deepEqual(decidirClienteParaLead({ lead: sinTel, existePorId: false, existePorTelefono: true }), { accion: 'crear' })
})

test('nombre del cliente nuevo: nombre del lead, o rótulo por teléfono, o rótulo web', () => {
  assert.equal(nombreClienteDesdeLead({ nombre: '  Ana  ', telefonoWhatsapp: '573001' }), 'Ana')
  assert.equal(nombreClienteDesdeLead({ nombre: '   ', telefonoWhatsapp: '573001' }), 'Cliente 573001')
  assert.equal(nombreClienteDesdeLead({ nombre: null, telefonoWhatsapp: null }), 'Cliente web')
})

console.log(`OK lib/data/leads-cliente.test.ts (${pasadas} casos)`)
