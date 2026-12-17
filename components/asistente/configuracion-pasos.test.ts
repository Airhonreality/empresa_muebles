// Ejecutar: npx tsx components/asistente/configuracion-pasos.test.ts
import assert from 'node:assert/strict'
import { FORMULARIO_VACIO, type FormularioConfiguracion, type ModeloLista } from './configuracion-formulario'
import {
  alertaEnUsd,
  claveLista,
  erroresLimites,
  erroresModelo,
  erroresProveedor,
  estadoDePaso,
  pasoDeErrorServidor,
  primerPasoIncompleto,
  type ClaveUI,
} from './configuracion-pasos'

const MODELO: ModeloLista = { id: 'vendor/modelo', nombre: 'Modelo', gratis: true, precioPor1MEntradaUsd: 0, precioPor1MSalidaUsd: 0, contexto: 8000 }
const CLAVE: ClaveUI = { id: 'c1', proveedor: 'openrouter', etiqueta: '', ultimos4: '1234', estado: 'activa' }
const LIMITES_OK: FormularioConfiguracion = {
  ...FORMULARIO_VACIO,
  proveedor: 'openrouter',
  modelo: 'vendor/modelo',
  temperatura: '0.2',
  maxTokensRespuesta: '1024',
  pasosMaximos: '8',
  topeDiarioUsuarioUsd: '5',
  topeDiarioGlobalUsd: '50',
  alertaFraccion: '0.8',
  topesMovimientoPesos: '20000000',
  topesLotePesos: '100000000',
}

const casos: Array<[string, () => void]> = [
  ['paso proveedor: sin clave útil pide agregar y probar una', () => {
    assert.deepEqual(erroresProveedor(LIMITES_OK, []), ['Agrega y prueba una clave activa de OpenRouter'])
  }],
  ['paso proveedor: clave en pausa cuenta como útil; inválida no', () => {
    assert.deepEqual(erroresProveedor(LIMITES_OK, [{ ...CLAVE, estado: 'enfriada' }]), [])
    assert.equal(erroresProveedor(LIMITES_OK, [{ ...CLAVE, estado: 'invalida' }]).length, 1)
  }],
  ['paso modelo: sin modelo o modelo fuera del catálogo', () => {
    assert.deepEqual(erroresModelo({ ...LIMITES_OK, modelo: '' }, [MODELO]), ['Elige un modelo de la lista'])
    assert.equal(erroresModelo({ ...LIMITES_OK, modelo: 'x/y' }, [MODELO]).length, 1)
    assert.deepEqual(erroresModelo(LIMITES_OK, [MODELO]), [])
  }],
  ['paso límites: cada campo vacío nombra qué elegir', () => {
    const e = erroresLimites(FORMULARIO_VACIO)
    assert.equal(e.temperatura, 'Elige la temperatura')
    assert.equal(e.topesLotePesos, 'Elige el tope por lote')
    assert.equal(Object.keys(e).length, 8)
  }],
  ['paso límites: sin errores con valores válidos', () => {
    assert.deepEqual(erroresLimites(LIMITES_OK), {})
  }],
  ['regla cruzada: global menor que usuario marca el campo global', () => {
    const e = erroresLimites({ ...LIMITES_OK, topeDiarioUsuarioUsd: '25', topeDiarioGlobalUsd: '10' })
    assert.match(String(e.topeDiarioGlobalUsd), /igual o mayor/)
  }],
  ['regla cruzada: lote menor que movimiento marca el campo lote', () => {
    const e = erroresLimites({ ...LIMITES_OK, topesMovimientoPesos: '50000000', topesLotePesos: '25000000' })
    assert.match(String(e.topesLotePesos), /igual o mayor/)
  }],
  ['la regla cruzada no duplica el mensaje si el campo ya está vacío', () => {
    const e = erroresLimites({ ...LIMITES_OK, topeDiarioGlobalUsd: '' })
    assert.equal(e.topeDiarioGlobalUsd, 'Elige el tope diario global')
  }],
  ['estado de paso: pendiente sin tocar, con errores tras tocar, completo sin errores', () => {
    assert.equal(estadoDePaso(['x'], false), 'pendiente')
    assert.equal(estadoDePaso(['x'], true), 'con_errores')
    assert.equal(estadoDePaso([], true), 'completo')
    assert.equal(estadoDePaso({ a: undefined, b: 'x' }, true), 'con_errores')
  }],
  ['errores del servidor llevan al paso que los resuelve', () => {
    assert.equal(pasoDeErrorServidor('Agrega una clave activa de OpenRouter antes de guardar el modelo.'), 'proveedor')
    assert.equal(pasoDeErrorServidor('Modelo no disponible para este proveedor'), 'modelo')
    assert.equal(pasoDeErrorServidor('Herramienta no disponible: x'), 'limites')
    assert.equal(pasoDeErrorServidor('No se pudo guardar la configuración.'), 'revision')
  }],
  ['alerta en dólares: fracción del tope diario por usuario', () => {
    assert.equal(alertaEnUsd(LIMITES_OK), 4)
    assert.equal(alertaEnUsd({ ...LIMITES_OK, topeDiarioUsuarioUsd: '' }), null)
  }],
  ['primer paso incompleto: el orden es proveedor, modelo, límites, revisión', () => {
    assert.equal(primerPasoIncompleto(FORMULARIO_VACIO, [], null), 'proveedor')
    assert.equal(primerPasoIncompleto(LIMITES_OK, [CLAVE], [MODELO]), 'revision')
    assert.equal(primerPasoIncompleto(LIMITES_OK, [CLAVE], null), 'modelo')
    assert.equal(primerPasoIncompleto({ ...LIMITES_OK, pasosMaximos: '' }, [CLAVE], [MODELO]), 'limites')
  }],
  ['clave nueva solo es lista si la prueba fue válida para el mismo texto', () => {
    const clave = 'sk-or-v1-clave-de-prueba-larga'
    assert.equal(claveLista(clave, null), false)
    assert.equal(claveLista(clave, clave), true)
    assert.equal(claveLista(clave + 'x', clave), false)
    assert.equal(claveLista('corta', 'corta'), false)
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.error(`FALLA - ${nombre}\n${(err as Error).message}`)
  }
}
if (fallos > 0) {
  console.error(`${fallos} caso(s) fallaron`)
  process.exitCode = 1
}
