// Prueba unitaria de las condiciones comerciales de la propuesta pública (sin base de datos).
import assert from 'node:assert/strict'
import {
  parametrosCondicionesDesdeFilas,
  resolverCondicionesComerciales,
  validarAbonosCondiciones,
} from './condiciones-comerciales'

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

// 7) Jerarquía completa: contrato > condiciones del proyecto > parámetros > código.
const sinNada = { garantiaAnios: 0, diasEntregaEstimados: null }
const soloParametros = resolverCondicionesComerciales(null, sinNada, [], { garantiaAnios: 4, diasEntrega: 21, textoGarantiaHerrajes: 'Herrajes según parámetro.' })
assert.equal(soloParametros.garantiaAnios, 4)
assert.equal(soloParametros.plazoTexto, '3 semanas hábiles')
assert.equal(soloParametros.garantiaHerrajes, 'Herrajes según parámetro.')
assert.match(soloParametros.garantiaModular, /^Se garantiza cuatro años por la estructura modular/)

const ccGana = resolverCondicionesComerciales(
  null,
  { garantiaAnios: 2, diasEntregaEstimados: null, condiciones: { garantiaAnios: 5, diasEntrega: 35, abonos: [{ razon: 'Solo anticipo', porcentaje: 100 }] } },
  [],
  { garantiaAnios: 4, diasEntrega: 21, abonos: [{ razon: 'Del parámetro', porcentaje: 100 }] },
)
assert.equal(ccGana.garantiaAnios, 5)
assert.equal(ccGana.plazoTexto, '5 semanas hábiles')
assert.deepEqual(ccGana.modoPago.map((a) => [a.razon, a.porcentaje]), [['Solo anticipo', 100]])

// El contrato vence al proyecto y a los parámetros, también en garantía y plazo.
const contratoGana = resolverCondicionesComerciales(
  { garantiaAnios: 3, plazoSemanas: 6 },
  { garantiaAnios: 5, diasEntregaEstimados: 14, condiciones: { garantiaAnios: 5, diasEntrega: 35 } },
  [],
  { garantiaAnios: 4, diasEntrega: 21 },
)
assert.equal(contratoGana.garantiaAnios, 3)
assert.equal(contratoGana.plazoTexto, '6 semanas hábiles')

// Textos del proyecto ganan a los parámetros; el marcador {anios} sigue a la garantía resuelta.
const textoProyecto = resolverCondicionesComerciales(
  null,
  { garantiaAnios: 1, diasEntregaEstimados: null, condiciones: { textoGarantiaModular: 'Garantía de {anios} sobre el mueble.' } },
  [],
  { textoGarantiaModular: 'Texto del parámetro' },
)
assert.equal(textoProyecto.garantiaModular, 'Garantía de un año sobre el mueble.')

// Un texto vacío en el proyecto no pisa al parámetro.
assert.equal(
  resolverCondicionesComerciales(null, { garantiaAnios: 2, diasEntregaEstimados: null, condiciones: { textoGarantiaHerrajes: '   ' } }, [], { textoGarantiaHerrajes: 'Del parámetro' }).garantiaHerrajes,
  'Del parámetro',
)

// Abonos del contrato persistidos ganan a los abonos del proyecto.
const hitosGanan = resolverCondicionesComerciales(
  null,
  { garantiaAnios: 2, diasEntregaEstimados: null, condiciones: { abonos: [{ razon: 'Proyecto', porcentaje: 100 }] } },
  [{ orden: 1, tipo: 'percentage', montoOPorcentaje: '100', razon: 'Contrato' }],
)
assert.deepEqual(hitosGanan.modoPago.map((a) => a.razon), ['Contrato'])

// Parámetros convertidos desde filas: valores inválidos quedan en null (no rompen la propuesta).
const filas = parametrosCondicionesDesdeFilas([
  { clave: 'condiciones_garantia_anios', valorNumeric: '3', valorTexto: null },
  { clave: 'condiciones_dias_entrega', valorNumeric: '0', valorTexto: null },
  { clave: 'condiciones_abonos', valorNumeric: null, valorTexto: '[{"razon":"A","porcentaje":60},{"razon":"B","porcentaje":40}]' },
  { clave: 'condiciones_texto_garantia_modular', valorNumeric: null, valorTexto: 'Modular {anios}.' },
])
assert.equal(filas.garantiaAnios, 3)
assert.equal(filas.diasEntrega, null)
assert.deepEqual(filas.abonos, [{ razon: 'A', porcentaje: 60 }, { razon: 'B', porcentaje: 40 }])
assert.equal(filas.textoGarantiaModular, 'Modular {anios}.')
assert.equal(parametrosCondicionesDesdeFilas([{ clave: 'condiciones_abonos', valorNumeric: null, valorTexto: '[{"razon":"A","porcentaje":70}]' }]).abonos, null)
assert.equal(parametrosCondicionesDesdeFilas([{ clave: 'condiciones_abonos', valorNumeric: null, valorTexto: 'no es json' }]).abonos, null)

// 8) Validación de abonos: deben sumar exactamente 100.
const ok = validarAbonosCondiciones([{ razon: 'Anticipo', porcentaje: 50 }, { razon: 'Entrega', porcentaje: 50 }])
assert.equal(ok.ok, true)
assert.equal(validarAbonosCondiciones([{ razon: 'Anticipo', porcentaje: 50 }, { razon: 'Entrega', porcentaje: 40 }]).ok, false)
assert.equal(validarAbonosCondiciones([{ razon: 'Anticipo', porcentaje: 60 }, { razon: 'Entrega', porcentaje: 50 }]).ok, false)
assert.equal(validarAbonosCondiciones([{ razon: 'A', porcentaje: 33.33 }, { razon: 'B', porcentaje: 33.33 }, { razon: 'C', porcentaje: 33.34 }]).ok, true)
assert.equal(validarAbonosCondiciones([{ razon: 'A', porcentaje: 33.333 }, { razon: 'B', porcentaje: 66.667 }]).ok, false) // 3 decimales
assert.equal(validarAbonosCondiciones([{ razon: '  ', porcentaje: 100 }]).ok, false) // razón vacía
assert.equal(validarAbonosCondiciones([{ razon: 'A', porcentaje: 0 }, { razon: 'B', porcentaje: 100 }]).ok, false) // 0 no vale
assert.equal(validarAbonosCondiciones([{ razon: 'A', porcentaje: 101 }]).ok, false)
assert.equal(validarAbonosCondiciones([]).ok, false)
assert.equal(validarAbonosCondiciones('100').ok, false)
assert.equal(validarAbonosCondiciones(Array.from({ length: 11 }, () => ({ razon: 'x', porcentaje: 1 }))).ok, false)

console.log('condiciones-comerciales: OK')
