// Integración de las acciones de propuestas (decisión D1) y del vencimiento en lectura (decisión D9) contra base
// efímera real: propuestas.confirmar y propuestas.cancelar son acciones con dueño, idempotencia y estado.
// Correr: PRUEBA_INT_DATABASE_URL=postgres://postgres:<clave>@127.0.0.1:<puerto>/postgres npx tsx lib/ops/__pruebas__/propuestas.integracion.ts
// Nunca producción: crearBaseEfimera y verificarUrlSegura rechazan el host de producción.

import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import * as schema from '../../db/schema'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps, type ResultadoEjecutar } from '../ejecutar'
import { cancelar, type DepsEscrituras } from '../escrituras'
import { crearRegistro } from '../registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../repositorio'
import { ConflictoEstado, NoEncontrado } from '../errores'
import { propuestasCancelar, propuestasConfirmar, propuestasListar } from '../entidades/propuestas'
import { CONTADORES_PRUEBA, ID_CLIENTE_PRUEBA, escrituraPrueba, lecturaPrueba } from './operaciones-prueba'

const MARCA = 'PRUEBA-INT-propuestas-'
const INICIO = new Date('2026-12-17T12:00:00.000Z')
const HORA = 3600_000
const ops = crearRegistro([lecturaPrueba, escrituraPrueba, propuestasListar, propuestasConfirmar, propuestasCancelar])

/** Devuelve la salida de una acción; falla si el núcleo devolvió otro tipo. */
function salidaDeAccion<T>(r: ResultadoEjecutar): T {
  if (r.tipo !== 'accion') throw new Error(`se esperaba una acción y llegó ${r.tipo}`)
  return r.salida as T
}

async function main() {
  verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL)
  const base = await crearBaseEfimera('propuestas')
  const cliente = postgres(base.url, { prepare: false, max: 1 })
  const db = drizzle(cliente, { schema })
  let fallos = 0
  try {
    const [a] = await cliente<{ id: string }[]>`
      INSERT INTO usuarios (email, tipo, rol_empleado, nombre)
      VALUES (${MARCA + 'a@prueba.test'}, 'empleado', 'comercial', ${MARCA + 'A'}) RETURNING id`
    const [b] = await cliente<{ id: string }[]>`
      INSERT INTO usuarios (email, tipo, rol_empleado, nombre)
      VALUES (${MARCA + 'b@prueba.test'}, 'empleado', 'comercial', ${MARCA + 'B'}) RETURNING id`
    const [convA] = await cliente<{ id: string }[]>`INSERT INTO conversaciones_asistente (usuario_id) VALUES (${a.id}) RETURNING id`
    const sesionA: SesionEmpleado = { usuarioId: a.id, personaId: null, nombre: 'A', email: MARCA + 'a@prueba.test', rol: 'comercial' }
    const sesionB: SesionEmpleado = { usuarioId: b.id, personaId: null, nombre: 'B', email: MARCA + 'b@prueba.test', rol: 'comercial' }

    // Reloj controlado: la prueba adelanta el tiempo para probar el vencimiento.
    let reloj = INICIO.getTime()
    const deps: DepsOps = {
      operaciones: ops,
      ex: db,
      transaccion: (fn) => db.transaction(fn),
      ahora: () => new Date(reloj),
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
    }

    const depsCiclo: DepsEscrituras = {
      repo: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      ex: db,
      transaccion: (fn) => db.transaction(fn),
      ahora: deps.ahora,
      operaciones: ops,
    }

    /** Búsqueda previa del mismo usuario (procedencia) y luego una propuesta de escritura. */
    async function proponer(sesion: SesionEmpleado, texto: string): Promise<string> {
      await ejecutar(lecturaPrueba.nombre, { texto: 'PRUEBA' }, { sesion, superficie: 'chat' }, deps)
      const r = await ejecutar(escrituraPrueba.nombre, { clienteId: ID_CLIENTE_PRUEBA, texto }, { sesion, superficie: 'chat', conversacionId: convA.id }, deps)
      if (r.tipo !== 'escritura') throw new Error('se esperaba una escritura')
      return r.propuestaId
    }

    async function estadoEnBase(id: string): Promise<string> {
      const [f] = await cliente<{ estado: string }[]>`SELECT estado::text AS estado FROM propuestas_asistente WHERE id = ${id}`
      return f.estado
    }

    const casos: Array<[string, () => Promise<void>]> = [
      ['confirmar una propuesta ajena falla como inexistente y no aplica nada', async () => {
        const id = await proponer(sesionA, 'nota de A')
        const aplicarAntes = CONTADORES_PRUEBA.aplicar
        await assert.rejects(
          ejecutar(propuestasConfirmar.nombre, { id }, { sesion: sesionB, superficie: 'mcp' }, deps),
          NoEncontrado,
        )
        assert.equal(CONTADORES_PRUEBA.aplicar, aplicarAntes, 'aplicar no corre')
        assert.equal(await estadoEnBase(id), 'pendiente')
      }],
      ['confirmar dos veces es idempotente: aplica una vez, la segunda responde sin cambios', async () => {
        const id = await proponer(sesionA, 'nota idempotente')
        const aplicarAntes = CONTADORES_PRUEBA.aplicar
        const primera = salidaDeAccion<{ estado: string; sinCambios: boolean }>(
          await ejecutar(propuestasConfirmar.nombre, { id }, { sesion: sesionA, superficie: 'chat' }, deps),
        )
        const segunda = salidaDeAccion<{ estado: string; sinCambios: boolean }>(
          await ejecutar(propuestasConfirmar.nombre, { id }, { sesion: sesionA, superficie: 'chat' }, deps),
        )
        assert.deepEqual(primera, { estado: 'ejecutada', resultado: { ok: true }, sinCambios: false })
        assert.equal(segunda.sinCambios, true)
        assert.equal(segunda.estado, 'ejecutada')
        assert.equal(CONTADORES_PRUEBA.aplicar - aplicarAntes, 1, 'aplicar corre una sola vez')
        assert.equal(await estadoEnBase(id), 'ejecutada')
      }],
      ['cancelar una confirmada es ConflictoEstado explícito (núcleo y operación) y no la toca', async () => {
        const id = await proponer(sesionA, 'nota confirmada')
        await ejecutar(propuestasConfirmar.nombre, { id }, { sesion: sesionA, superficie: 'mcp' }, deps)
        await assert.rejects(cancelar(id, sesionA, depsCiclo), ConflictoEstado)
        await assert.rejects(
          ejecutar(propuestasCancelar.nombre, { id }, { sesion: sesionA, superficie: 'mcp' }, deps),
          (err: unknown) => err instanceof ConflictoEstado && err.status === 409 && /ejecutada/.test(err.message),
        )
        assert.equal(await estadoEnBase(id), 'ejecutada')
      }],
      ['cancelar dos veces una cancelada es idempotente (sinCambios: true)', async () => {
        const id = await proponer(sesionA, 'nota para cancelar dos veces')
        const primera = salidaDeAccion<{ estado: string; sinCambios: boolean }>(
          await ejecutar(propuestasCancelar.nombre, { id }, { sesion: sesionA, superficie: 'mcp' }, deps),
        )
        const segunda = salidaDeAccion<{ estado: string; sinCambios: boolean }>(
          await ejecutar(propuestasCancelar.nombre, { id }, { sesion: sesionA, superficie: 'mcp' }, deps),
        )
        assert.deepEqual(primera, { estado: 'cancelada', sinCambios: false })
        assert.deepEqual(segunda, { estado: 'cancelada', sinCambios: true })
        assert.equal(await estadoEnBase(id), 'cancelada')
      }],
      ['cancelar una ajena falla como inexistente', async () => {
        const id = await proponer(sesionA, 'nota para cancelar')
        await assert.rejects(ejecutar(propuestasCancelar.nombre, { id }, { sesion: sesionB, superficie: 'mcp' }, deps), NoEncontrado)
        assert.equal(await estadoEnBase(id), 'pendiente')
      }],
      ['propuesta vencida no aparece en listar; la base no se modifica', async () => {
        reloj = INICIO.getTime()
        const vieja = await proponer(sesionA, 'vence pronto')
        reloj += 49 * HORA // pasa el vencimiento de 48 h
        const nueva = await proponer(sesionA, 'vigente')
        const lista = await ejecutar(propuestasListar.nombre, {}, { sesion: sesionA, superficie: 'mcp' }, deps)
        if (lista.tipo !== 'lectura') throw new Error('listar es una lectura')
        const ids = (lista.salida as { resultados: Array<{ id: string }> }).resultados.map((r) => r.id)
        assert.deepEqual(ids, [nueva], 'solo la vigente')
        assert.equal(await estadoEnBase(vieja), 'pendiente', 'la vencida sigue pendiente en la base: no se marca')
      }],
    ]

    for (const [nombre, fn] of casos) {
      try {
        await fn()
        console.log(`ok   ${nombre}`)
      } catch (err) {
        fallos++
        console.log(`FALLA ${nombre}\n${(err as Error).stack ?? err}`)
      }
    }
  } finally {
    await cliente.end()
    await base.destruir()
  }
  console.log(fallos === 0 ? 'propuestas (integración): todo ok' : `propuestas (integración): ${fallos} caso(s) fallaron`)
  if (fallos > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
