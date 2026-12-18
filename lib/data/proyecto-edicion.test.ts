/**
 * Pruebas puras de la lista blanca de edición de la cotización (corrección 1).
 * Patrón del repo: `node:assert` + `npx tsx`, sin runner.
 *
 *   npx tsx lib/data/proyecto-edicion.test.ts
 *
 * Invariantes:
 * 1. Solo pasan los campos que la pantalla edita (EditarProyectoModal y vínculo de cliente).
 * 2. estado, montos e IVA nunca pasan por actualizarProyectoAction; lanzan con el destino correcto.
 * 3. Crear nace en 'activa': cualquier otro estado se rechaza, 'activa' explícita se tolera.
 */

import assert from 'node:assert/strict'
import {
  CAMPOS_EDITABLES_PROYECTO,
  exigirEstadoInicialProyecto,
  filtrarEdicionProyecto,
} from './proyecto-edicion'

// Lo que manda hoy EditarProyectoModal (components/negocio/editar-proyecto-modal.tsx).
const EDICION_PANTALLA = {
  nombreProyecto: 'Cocina Pérez',
  clienteId: null,
  tipoProyecto: 'personalizado',
  direccionObra: null,
  descripcionSemantica: 'Cocina integral',
  diasEntregaEstimados: 45,
}

let pasadas = 0
function caso(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

caso('la lista blanca tiene exactamente los seis campos que edita la pantalla', () => {
  assert.deepEqual(
    [...CAMPOS_EDITABLES_PROYECTO].sort(),
    ['clienteId', 'descripcionSemantica', 'diasEntregaEstimados', 'direccionObra', 'nombreProyecto', 'tipoProyecto'],
  )
})

caso('edición de la pantalla pasa completa, con null donde la UI limpia un campo', () => {
  assert.deepEqual(filtrarEdicionProyecto(EDICION_PANTALLA), EDICION_PANTALLA)
})

caso('una clave con valor undefined se considera ausente (no lanza)', () => {
  assert.deepEqual(filtrarEdicionProyecto({ nombreProyecto: 'X', estado: undefined }), { nombreProyecto: 'X' })
})

caso('estado se rechaza y apunta a la matriz de transiciones', () => {
  assert.throws(() => filtrarEdicionProyecto({ estado: 'enviada' }), /actualizarEstadoProyectoAction/)
})

caso('descuentoComercial y aplicaIva se rechazan y apuntan a actualizarParametrosFinancierosAction', () => {
  assert.throws(() => filtrarEdicionProyecto({ descuentoComercial: '1000' }), /actualizarParametrosFinancierosAction/)
  assert.throws(() => filtrarEdicionProyecto({ aplicaIva: true }), /actualizarParametrosFinancierosAction/)
})

caso('todos los montos e IVA quedan fuera, no solo descuento', () => {
  for (const campo of ['porcentajeIva', 'garantiaAnios', 'costosOperativos', 'imprevistosInstalacion', 'ajusteArbitrario']) {
    assert.throws(() => filtrarEdicionProyecto({ [campo]: '1' }), /actualizarParametrosFinancierosAction/, campo)
  }
})

caso('una clave desconocida se rechaza nombrándola (no se ignora en silencio)', () => {
  assert.throws(() => filtrarEdicionProyecto({ nombreProyecto: 'X', inventado: 1 }), /"inventado"/)
})

caso('un error en una clave impide devolver los campos válidos del mismo payload', () => {
  assert.throws(() => filtrarEdicionProyecto({ nombreProyecto: 'X', estado: 'enviada' }))
})

caso('crear sin estado y con activa explícita pasan', () => {
  assert.doesNotThrow(() => exigirEstadoInicialProyecto(undefined))
  assert.doesNotThrow(() => exigirEstadoInicialProyecto('activa'))
})

caso('crear con cualquier otro estado se rechaza', () => {
  for (const estado of ['enviada', 'en_contrato', 'produccion', 'entregado', 'perdida']) {
    assert.throws(() => exigirEstadoInicialProyecto(estado), /siempre "activa"/, estado)
  }
})

console.log(`\n${pasadas} casos pasaron`)
