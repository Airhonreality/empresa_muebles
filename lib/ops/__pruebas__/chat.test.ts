// Pruebas del adaptador de chat (lib/ops/adaptadores/chat.ts) con modelo SIMULADO y repositorios en memoria. Cubren:
// el bucle pide las herramientas fijas y usa su resultado; un id no buscado se rechaza por procedencia y el rechazo
// vuelve al modelo; una operación fuera de alcance no se ejecuta; una escritura queda como propuesta, no aplicada.
// El recorrido con base real (buscar y luego usar el id) está en m3-chat.integracion.ts.
// Uso: npx tsx lib/ops/__pruebas__/chat.test.ts
import assert from 'node:assert/strict'
import { MockLanguageModelV4 } from 'ai/test'
import type { SesionEmpleado } from '../../auth/session'
import { bucleChat } from '../adaptadores/chat'
import type { DepsOps } from '../ejecutar'
import { OPERACIONES } from '../registro'
import { EJECUTOR_FALSO, repoPropuestasMemoria } from './memoria'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const sesion: SesionEmpleado = { usuarioId: '11111111-1111-4111-8111-111111111111', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'comercial' }
const CLIENTE_INVENTADO = '33333333-3333-4333-8333-333333333333'

const usage = () => ({
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
})
const respuestaTexto = (texto: string) => ({ content: [{ type: 'text' as const, text: texto }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: usage(), warnings: [] })
const respuestaHerramienta = (nombre: string, entrada: unknown, id = 'call-1') => ({
  content: [{ type: 'tool-call' as const, toolCallId: id, toolName: nombre, input: JSON.stringify(entrada) }],
  finishReason: { unified: 'tool-calls' as const, raw: undefined },
  usage: usage(),
  warnings: [],
})

/** Núcleo para el chat sin base: procedencia vacía (nada se buscó) y propuestas en memoria. */
function nucleo(propuestas = repoPropuestasMemoria()): DepsOps {
  return {
    ex: EJECUTOR_FALSO as never,
    transaccion: async (fn) => fn(EJECUTOR_FALSO as never),
    ahora: () => AHORA,
    propuestas,
    procedencia: { insertar: async () => {}, vigente: async () => false },
    operaciones: OPERACIONES,
  }
}

/** Texto que el modelo recibió como resultado de herramienta en su segunda llamada. */
const resultadosDeHerramienta = (m: MockLanguageModelV4) => JSON.stringify(m.doGenerateCalls[1]?.prompt ?? [])

const casos: Array<[string, () => Promise<void>]> = []

casos.push(['las herramientas del chat son las tres fijas y el modelo las usa', async () => {
  const modelo = new MockLanguageModelV4({
    doGenerate: [respuestaHerramienta('dominios', {}), respuestaTexto('Tienes acceso a clientes.')],
  })
  const r = await bucleChat({ modelo, system: 'x', mensajes: [{ role: 'user', content: 'qué puedo hacer' }], pasosMaximos: 4, ctx: { sesion, nucleo: nucleo(), conversacion: async () => 'c-1' } })
  assert.equal(r.text, 'Tienes acceso a clientes.')
  assert.match(resultadosDeHerramienta(modelo), /clientes/)
}])

casos.push(['procedencia: un cliente que el modelo inventó se rechaza y el rechazo vuelve al modelo', async () => {
  const propuestas = repoPropuestasMemoria()
  const modelo = new MockLanguageModelV4({
    doGenerate: [
      respuestaHerramienta('ejecutar', { dominio: 'cotizacion', operacion: 'crear_completa', argumentos: { clienteId: CLIENTE_INVENTADO, nombreProyecto: 'x', espacios: [{ tipoEspacio: 'cocina', nombre: 'Cocina', items: [{ productoId: '44444444-4444-4444-8444-444444444444', cantidad: '1' }] }] } }),
      respuestaTexto('No puedo usar ese cliente: primero hay que buscarlo.'),
    ],
  })
  const r = await bucleChat({ modelo, system: 'x', mensajes: [{ role: 'user', content: 'cotiza' }], pasosMaximos: 4, ctx: { sesion, nucleo: nucleo(propuestas), conversacion: async () => 'c-1' } })
  assert.match(resultadosDeHerramienta(modelo), /no viene de una búsqueda reciente/)
  assert.equal(propuestas.filas.length, 0, 'no se propone nada con un id no buscado')
  assert.match(r.text, /primero hay que buscarlo/)
}])

casos.push(['fuera de alcance: una operación de otro dominio no se ejecuta', async () => {
  const modelo = new MockLanguageModelV4({
    doGenerate: [respuestaHerramienta('ejecutar', { dominio: 'finanzas', operacion: 'cuentas', argumentos: {} }), respuestaTexto('No tengo acceso a finanzas.')],
  })
  const ctxSinFinanzas = { sesion, nucleo: nucleo(), conversacion: async () => 'c-1', habilitadas: ['clientes.buscar'] }
  await bucleChat({ modelo, system: 'x', mensajes: [{ role: 'user', content: 'saldo' }], pasosMaximos: 4, ctx: ctxSinFinanzas })
  assert.match(resultadosDeHerramienta(modelo), /no disponible/i)
}])

casos.push(['escritura: el modelo propone y el resultado es una propuesta pendiente, no una escritura', async () => {
  const propuestas = repoPropuestasMemoria()
  let conversaciones = 0
  const modelo = new MockLanguageModelV4({
    doGenerate: [respuestaHerramienta('ejecutar', { dominio: 'clientes', operacion: 'crear', argumentos: { nombre: 'Ana Ruiz' } }), respuestaTexto('Dejé la propuesta lista para confirmar.')],
  })
  await bucleChat({
    modelo,
    system: 'x',
    mensajes: [{ role: 'user', content: 'crea a Ana' }],
    pasosMaximos: 4,
    ctx: { sesion, nucleo: nucleo(propuestas), conversacion: async () => { conversaciones++; return 'c-1' } },
  })
  assert.equal(propuestas.filas.length, 1)
  assert.equal(propuestas.filas[0].estado, 'pendiente')
  assert.equal(conversaciones, 1)
  assert.match(resultadosDeHerramienta(modelo), /pendiente/)
}])

casos.push(['el bucle no conoce operaciones: el sistema del modelo no lista operaciones planas', async () => {
  const modelo = new MockLanguageModelV4({ doGenerate: [respuestaTexto('ok')] })
  await bucleChat({ modelo, system: 'x', mensajes: [{ role: 'user', content: 'hola' }], pasosMaximos: 2, ctx: { sesion, nucleo: nucleo(), conversacion: async () => 'c-1' } })
  const herramientas = (modelo.doGenerateCalls[0] as unknown as { tools?: Array<{ name: string }> }).tools ?? []
  assert.deepEqual(herramientas.map((t) => t.name).sort(), ['dominios', 'ejecutar', 'operaciones'])
}])

let fallos = 0
;(async () => {
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok   ${nombre}`)
    } catch (error) {
      fallos++
      console.log(`FALLA ${nombre}\n${(error as Error).stack ?? error}`)
    }
  }
  console.log(`chat (adaptador): ${casos.length - fallos}/${casos.length} ok`)
  if (fallos > 0) process.exit(1)
})()
