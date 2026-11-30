// Pruebas del mapa único de errores a código HTTP.
import assert from 'node:assert/strict'
import { ConfiguracionInvalida, ConflictoEstado, EntradaInvalida, LimiteSuperado, MAPA_HTTP, NoAutenticado, NoAutorizado, NoEncontrado, ProcedenciaInvalida, estadoHttp } from '../errores'

const casos: Array<[string, () => void]> = [
  ['cada código del mapa tiene su estado HTTP fijo', () => {
    assert.deepEqual(MAPA_HTTP, {
      NO_AUTENTICADO: 401, NO_AUTORIZADO: 403, ENTRADA_INVALIDA: 400, NO_ENCONTRADO: 404,
      PROCEDENCIA_INVALIDA: 422, CONFLICTO_ESTADO: 409, LIMITE_SUPERADO: 429, CONFIGURACION_INVALIDA: 500,
    })
  }],
  ['cada clase tipada responde su código HTTP', () => {
    assert.equal(estadoHttp(new NoAutenticado()), 401)
    assert.equal(estadoHttp(new NoAutorizado('clientes:leer')), 403)
    assert.equal(estadoHttp(new EntradaInvalida('x')), 400)
    assert.equal(estadoHttp(new NoEncontrado('x')), 404)
    assert.equal(estadoHttp(new ProcedenciaInvalida('x')), 422)
    assert.equal(estadoHttp(new ConflictoEstado('x')), 409)
    assert.equal(estadoHttp(new LimiteSuperado('x')), 429)
    assert.equal(estadoHttp(new ConfiguracionInvalida('x')), 500)
  }],
  ['un error no tipado cuenta como 500', () => {
    assert.equal(estadoHttp(new Error('algo')), 500)
  }],
  ['el nombre de la clase y el código quedan en el error', () => {
    const e = new ConflictoEstado('ya ejecutada')
    assert.equal(e.name, 'ConflictoEstado')
    assert.equal(e.codigo, 'CONFLICTO_ESTADO')
    assert.ok(e instanceof Error)
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.log(`FALLA - ${nombre}\n${(err as Error).message}`)
  }
}
if (fallos > 0) {
  console.log(`${fallos} caso(s) fallaron`)
  process.exit(1)
}
