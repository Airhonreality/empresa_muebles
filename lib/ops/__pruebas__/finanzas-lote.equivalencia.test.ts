// Equivalencia de las reglas puras de finanzas.lote_movimientos: lib/ops/entidades/finanzas-lote.ts contra la copia
// de referencia de la rama feat/asistente-finanzas-lote (referencia/finanzas-lote-rama.ts). Mismas entradas, mismas
// salidas. Uso: npx tsx lib/ops/__pruebas__/finanzas-lote.equivalencia.test.ts
import assert from 'node:assert/strict'
import * as nueva from '../entidades/finanzas-lote'
import * as rama from './referencia/finanzas-lote-rama'

const FECHA_LIMITE = '2026-11-28'
const TOPE_FILA = 1_000_000

const filasCasos: Array<{ nombre: string; filas: unknown[] }> = [
  { nombre: 'válidas', filas: [
    { fecha: '2026-11-20', tipo: 'entrada', descripcion: 'Pago A', monto: '150000' },
    { fecha: '2026-11-21', tipo: 'salida', descripcion: 'Compra B', monto: '50000.00', referencia: 'FC-9' },
  ] },
  { nombre: 'fecha inexistente y futura', filas: [
    { fecha: '2026-02-30', tipo: 'entrada', descripcion: 'x', monto: '10' },
    { fecha: '2026-12-15', tipo: 'entrada', descripcion: 'y', monto: '10' },
  ] },
  { nombre: 'fila con tipo inválido y monto cero', filas: [
    { fecha: '2026-11-20', tipo: 'otra', descripcion: 'x', monto: '10' },
    { fecha: '2026-11-20', tipo: 'entrada', descripcion: 'y', monto: '0' },
  ] },
  { nombre: 'sobre el tope por fila', filas: [{ fecha: '2026-11-20', tipo: 'entrada', descripcion: 'z', monto: '1000001' }] },
  { nombre: 'duplicados dentro del lote (acentos y espacios)', filas: [
    { fecha: '2026-11-20', tipo: 'salida', descripcion: 'Pago Proveedor', monto: '900' },
    { fecha: '2026-11-20', tipo: 'salida', descripcion: '  pago   proveedór ', monto: '900.00' },
    { fecha: '2026-11-20', tipo: 'salida', descripcion: 'Otro', monto: '900' },
  ] },
  { nombre: 'descripción de 201 caracteres', filas: [{ fecha: '2026-11-20', tipo: 'entrada', descripcion: 'a'.repeat(201), monto: '5' }] },
]

const existentesCasos: Array<Array<{ fecha: string; tipo: 'entrada' | 'salida'; monto: string }>> = [
  [],
  [{ fecha: '2026-11-20', tipo: 'entrada', monto: '150000' }],
  [{ fecha: '2026-11-20', tipo: 'entrada', monto: '150000.00' }, { fecha: '2026-11-21', tipo: 'salida', monto: '50000' }],
]

const casos: Array<[string, () => void]> = []

casos.push(['validarFilas: mismas filas válidas y mismos problemas (base 1)', () => {
  for (const c of filasCasos) {
    const a = nueva.validarFilas(c.filas, { fechaLimite: FECHA_LIMITE, topeFila: TOPE_FILA })
    const b = rama.validarFilas(c.filas, { fechaLimite: FECHA_LIMITE, topeFila: TOPE_FILA })
    assert.deepEqual(a, b, `caso "${c.nombre}"`)
  }
}])

casos.push(['duplicados dentro del lote: mismas líneas', () => {
  for (const c of filasCasos) {
    const { validas } = rama.validarFilas(c.filas, { fechaLimite: FECHA_LIMITE, topeFila: TOPE_FILA })
    const numeros = validas.map((_, i) => i + 1)
    assert.deepEqual(nueva.lineasDuplicadosEnLote(validas, numeros), rama.lineasDuplicadosEnLote(validas, numeros), `caso "${c.nombre}"`)
  }
}])

casos.push(['duplicados contra la base: mismos problemas para cada existente', () => {
  for (const c of filasCasos) {
    const { validas } = rama.validarFilas(c.filas, { fechaLimite: FECHA_LIMITE, topeFila: TOPE_FILA })
    const numeros = validas.map((_, i) => i + 1)
    for (const existentes of existentesCasos) {
      assert.deepEqual(
        nueva.problemasContraBase(validas, numeros, existentes),
        rama.problemasContraBase(validas, numeros, existentes),
        `caso "${c.nombre}"`,
      )
    }
  }
}])

casos.push(['resumirLote: mismos totales en centavos, neto y bruto', () => {
  for (const c of filasCasos) {
    const { validas } = rama.validarFilas(c.filas, { fechaLimite: FECHA_LIMITE, topeFila: TOPE_FILA })
    assert.deepEqual(nueva.resumirLote(validas), rama.resumirLote(validas), `caso "${c.nombre}"`)
  }
}])

casos.push(['normalizarDescripcion, centavos y componerDescripcion iguales', () => {
  for (const t of ['  Pago  Ñandú ', 'ÁÉÍÓÚ abc', '']) assert.equal(nueva.normalizarDescripcion(t), rama.normalizarDescripcion(t))
  for (const m of ['1.50', '0.1', '2000000', '12.345']) assert.equal(nueva.centavos(m), rama.centavos(m))
  const f = { descripcion: 'Pago', referencia: 'FC-1' }
  assert.equal(nueva.componerDescripcion(f), rama.componerDescripcion(f))
  assert.equal(nueva.componerDescripcion({ descripcion: 'Pago' }), rama.componerDescripcion({ descripcion: 'Pago' }))
}])

casos.push(['topeLotePesos: mismo valor con variable válida; ambas fallan sin variable o con valor inválido', () => {
  assert.equal(nueva.topeLotePesos({ ASISTENTE_TOPE_LOTE_PESOS: '5000000' }), rama.topeLotePesos({ ASISTENTE_TOPE_LOTE_PESOS: '5000000' }))
  for (const entorno of [{}, { ASISTENTE_TOPE_LOTE_PESOS: '' }, { ASISTENTE_TOPE_LOTE_PESOS: '-1' }, { ASISTENTE_TOPE_LOTE_PESOS: 'mil' }]) {
    assert.throws(() => nueva.topeLotePesos(entorno))
    assert.throws(() => rama.topeLotePesos(entorno))
  }
}])

casos.push(['fechaBogota y diaSiguiente coinciden con la rama', () => {
  const ahora = new Date('2026-11-29T03:00:00.000Z') // 28 de noviembre en Bogotá
  assert.equal(nueva.fechaBogota(ahora), rama.fechaBogota(ahora))
  assert.equal(nueva.fechaBogota(ahora), '2026-11-28')
}])

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok   ${nombre}`)
  } catch (error) {
    fallos++
    console.log(`FALLA ${nombre}\n${(error as Error).message}`)
  }
}
console.log(`equivalencia finanzas.lote_movimientos: ${casos.length - fallos}/${casos.length} iguales`)
if (fallos > 0) process.exit(1)
