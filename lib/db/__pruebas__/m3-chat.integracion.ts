// Bucle del chat (plan M3, pruebas obligatorias) contra base efímera, con modelo SIMULADO que decide por el prompt:
//  - válido: pide finanzas.cuentas, USA el id que devolvió la búsqueda y propone un movimiento (propuesta pendiente,
//    ninguna fila escrita).
//  - inventado: propone un movimiento con un cuentaId que nunca buscó: la procedencia lo rechaza y el rechazo vuelve
//    al modelo como texto; no se crea propuesta.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { MockLanguageModelV4 } from 'ai/test'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { bucleChat } from '../../ops/adaptadores/chat'
import type { DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { VARIABLE_TOPE_MOVIMIENTO } from '../../ops/entidades/finanzas'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M3', email: 'm2-admin@prueba.test', rol: 'admin' }
const INVENTADO = '99999999-9999-4999-8999-999999999999'

const usage = () => ({
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
})
const texto = (t: string) => ({ content: [{ type: 'text' as const, text: t }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: usage(), warnings: [] })
const herramienta = (nombre: string, entrada: unknown) => ({
  content: [{ type: 'tool-call' as const, toolCallId: `call-${nombre}-${Math.random()}`, toolName: nombre, input: JSON.stringify(entrada) }],
  finishReason: { unified: 'tool-calls' as const, raw: undefined },
  usage: usage(),
  warnings: [],
})

/** Salidas de herramienta que el modelo ya recibió en este turno, en orden. */
function salidasPrevias(prompt: Array<{ role: string; content?: unknown }>): string[] {
  const salidas: string[] = []
  for (const m of prompt) {
    if (m.role !== 'tool' || !Array.isArray(m.content)) continue
    for (const c of m.content as Array<{ type: string; output?: { value?: unknown } }>) {
      if (c.type === 'tool-result' && typeof c.output?.value === 'string') salidas.push(c.output.value)
    }
  }
  return salidas
}

/** Modelo simulado: el turno "válido" usa el id de la búsqueda; el turno "inventado" lo fabrica. */
function modeloSimulado(escenario: 'valido' | 'inventado') {
  return new MockLanguageModelV4({
    doGenerate: async (opciones) => {
      const previas = salidasPrevias(opciones.prompt as unknown as Array<{ role: string; content?: unknown }>)
      if (escenario === 'inventado') {
        if (previas.length === 0) return herramienta('ejecutar', { dominio: 'finanzas', operacion: 'movimiento_registrar', argumentos: { cuentaId: INVENTADO, tipo: 'entrada', monto: '1000', fecha: '2026-11-20', descripcion: 'Ingreso inventado' } })
        return texto('No pude registrarlo: la cuenta no vino de una búsqueda.')
      }
      if (previas.length === 0) return herramienta('ejecutar', { dominio: 'finanzas', operacion: 'cuentas', argumentos: {} })
      if (previas.length === 1) {
        const cuentas = (JSON.parse(previas[0]) as { cuentas: Array<{ id: string }> }).cuentas
        return herramienta('ejecutar', { dominio: 'finanzas', operacion: 'movimiento_registrar', argumentos: { cuentaId: cuentas[0].id, tipo: 'entrada', monto: '1000', fecha: '2026-11-20', descripcion: 'Ingreso con id buscado' } })
      }
      return texto('Dejé el movimiento propuesto para que lo confirmes.')
    },
  })
}

async function main() {
  const base = await crearBaseEfimera('m3chat')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  const previo = process.env[VARIABLE_TOPE_MOVIMIENTO]
  process.env[VARIABLE_TOPE_MOVIMIENTO] = '5000000'
  try {
    await sembrar(raw)
    const ex = drizzle(raw, { schema })
    const nucleo: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    }
    const ctx = { sesion: SESION, nucleo, conversacion: async () => SEMBRADO.conversacion }

    // Escenario válido: el modelo usa el id devuelto por la búsqueda y propone.
    const r1 = await bucleChat({ modelo: modeloSimulado('valido'), system: 'x', mensajes: [{ role: 'user', content: 'registra un ingreso' }], pasosMaximos: 6, ctx })
    assert.match(r1.text, /Dejé el movimiento propuesto/)
    const propuestas = await ex.select().from(s.propuestasAsistente)
    assert.equal(propuestas.length, 1, 'una propuesta creada con el id buscado')
    assert.equal(propuestas[0].herramienta, 'finanzas.movimiento_registrar')
    assert.equal(propuestas[0].estado, 'pendiente')
    const movs = await ex.select().from(s.movimientosFinancieros)
    assert.equal(movs.length, 0, 'el bucle no aplica: ninguna fila escrita')
    console.log('ok   el bucle usa el id de la búsqueda y deja una propuesta pendiente (sin escribir)')

    // Escenario inventado: la procedencia rechaza el id y no se crea propuesta.
    const r2 = await bucleChat({ modelo: modeloSimulado('inventado'), system: 'x', mensajes: [{ role: 'user', content: 'registra otro' }], pasosMaximos: 6, ctx })
    assert.match(r2.text, /no vino de una búsqueda/)
    const propuestasTras = await ex.select().from(s.propuestasAsistente)
    assert.equal(propuestasTras.length, 1, 'con id inventado no se crea propuesta')
    console.log('ok   un id no buscado se rechaza por procedencia; no hay propuesta')

    console.log('m3-chat: completo')
  } finally {
    if (previo === undefined) delete process.env[VARIABLE_TOPE_MOVIMIENTO]
    else process.env[VARIABLE_TOPE_MOVIMIENTO] = previo
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
