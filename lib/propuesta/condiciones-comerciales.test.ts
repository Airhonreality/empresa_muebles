// Prueba unitaria de las condiciones comerciales de la propuesta pública (sin base de datos).
import assert from 'node:assert/strict'
import { resolverCondicionesComerciales } from './condiciones-comerciales'

// 1) Contrato con garantía 3 y plazo 8 semanas: manda el contrato, no el proyecto.
const conContrato = resolverCondicionesComerciales(
  { garantiaAnios: 3, plazoSemanas: 8 },
  { garantiaAnios: 2, diasEntregaEstimados: 70 },
)
assert.equal(conContrato.garantiaAnios, 3)
assert.match(conContrato.garantiaModular, /^Se garantiza tres años por la estructura modular, lo que incluye: la calidad de armado de los cajones, los entrepaños, la alineación de puertas, frentes y fachadas, el afianzamiento de cantos y bordes de muebles, y la instalación de módulos empotrados\.$/)
assert.equal(conContrato.garantiaHerrajes, 'La garantía de los herrajes y accesorios la suministra cada proveedor específico según el proyecto.')
assert.equal(conContrato.plazoTexto, '8 semanas hábiles')

// 2) Sin contrato: plazo desde días estimados del proyecto (redondeo hacia arriba) y garantía del proyecto.
const sinContrato = resolverCondicionesComerciales(null, { garantiaAnios: 3, diasEntregaEstimados: 50 })
assert.equal(sinContrato.plazoTexto, '8 semanas hábiles') // ceil(50/7) = 8
assert.equal(sinContrato.garantiaAnios, 3)
assert.match(sinContrato.garantiaModular, /^Se garantiza tres años/)

// 3) Sin nada: fallbacks del modal de contrato (garantía 2 años, 7 semanas).
const vacio = resolverCondicionesComerciales(null, { garantiaAnios: 0, diasEntregaEstimados: null })
assert.equal(vacio.garantiaAnios, 2)
assert.equal(vacio.plazoTexto, '7 semanas hábiles')

// 4) Una semana singular y un plazo que el contrato no tiene (null) cae al proyecto.
assert.equal(resolverCondicionesComerciales({ garantiaAnios: 1, plazoSemanas: 1 }, { garantiaAnios: 1, diasEntregaEstimados: null }).plazoTexto, '1 semana hábil')
assert.equal(resolverCondicionesComerciales({ garantiaAnios: 1, plazoSemanas: null }, { garantiaAnios: 1, diasEntregaEstimados: 14 }).plazoTexto, '2 semanas hábiles')

// 5) Modo de pago: sin abonos persistidos, cae al plan por defecto 50/25/25 del contrato.
assert.deepEqual(conContrato.modoPago.map((a) => a.porcentaje), [50, 25, 25])
assert.equal(conContrato.modoPago[0].razon, 'Anticipo al firmar contrato')

// 6) Con abonos persistidos, manda el contrato (orden respetado) y los montos fijos no llevan %.
const conAbonos = resolverCondicionesComerciales(
  { garantiaAnios: 2, plazoSemanas: 6 },
  { garantiaAnios: 2, diasEntregaEstimados: null },
  [
    { orden: 2, tipo: 'percentage', montoOPorcentaje: '30', razon: 'Segundo' },
    { orden: 1, tipo: 'fixed', montoOPorcentaje: '1000000', razon: 'Primero fijo' },
  ],
)
assert.deepEqual(conAbonos.modoPago, [
  { orden: 1, porcentaje: null, razon: 'Primero fijo' },
  { orden: 2, porcentaje: 30, razon: 'Segundo' },
])
assert.equal('mediosPago' in conAbonos, false)

console.log('condiciones-comerciales: OK')
