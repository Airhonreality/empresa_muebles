// DX-03 (concurrencia de lotes): dos confirmaciones simultáneas de la MISMA propuesta de finanzas.lote_movimientos.
// Una escribe; la otra no duplica. La protección es la transición condicionada pendiente -> ejecutada dentro de la
// transacción (repositorioPropuestasDrizzle.cambiarEstado). Se repite en varias rondas para dar margen a la carrera.
// Base efímera; datos de prueba marcados. Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps, type ResultadoEjecutar } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { ConflictoEstado } from '../../ops/errores'
import { fijarTopes, TOPES_PRUEBA } from './topes-prueba'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba DX-03', email: 'm2-admin@prueba.test', rol: 'admin' }
const RONDAS = 8

async function main() {
  const base = await crearBaseEfimera('dx03lote')
  // max > 1: sin pool de varias conexiones no hay carrera real.
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 8 })
  try {
    await sembrar(raw)
    await fijarTopes(raw, TOPES_PRUEBA)
    const ex = drizzle(raw, { schema })
    const deps: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    }
    const opciones = { sesion: SESION, superficie: 'mcp' as const }
    await ejecutar('finanzas.cuentas', {}, { sesion: SESION, superficie: 'chat' }, deps)

    let saldoEsperado = 1_000_000
    let total = 0
    for (let ronda = 1; ronda <= RONDAS; ronda++) {
      // Monto distinto por ronda: así el chequeo de duplicados contra la base no bloquea la propuesta.
      const monto = String(100_000 + ronda)
      const propuesta = await ejecutar('finanzas.lote_movimientos', {
        cuentaId: SEMBRADO.cuentaCaja,
        filas: [{ fecha: '2026-11-20', tipo: 'entrada', descripcion: `PRUEBA-DX03 ronda ${ronda}`, monto }],
      }, { sesion: SESION, superficie: 'chat', conversacionId: SEMBRADO.conversacion }, deps)
      const id = (propuesta as { propuestaId: string }).propuestaId

      // Dos confirmaciones a la vez.
      const intentos = await Promise.allSettled([
        ejecutar('propuestas.confirmar', { id }, opciones, deps),
        ejecutar('propuestas.confirmar', { id }, opciones, deps),
      ])

      // Resultado permitido: una confirmación ejecuta (sinCambios false) y la otra no escribe (sinCambios true
      // o ConflictoEstado si vio el cambio a mitad). Ninguna puede dejar dos escrituras.
      const exitos = intentos.filter((r): r is PromiseFulfilledResult<ResultadoEjecutar> => r.status === 'fulfilled')
      const rechazos = intentos.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      for (const r of rechazos) assert.ok(r.reason instanceof ConflictoEstado, `solo ConflictoEstado es aceptable en el perdedor: ${String(r.reason)}`)
      const ejecutadas = exitos.filter((r) => (r.value as unknown as { salida: { sinCambios: boolean } }).salida.sinCambios === false)
      assert.equal(ejecutadas.length, 1, `ronda ${ronda}: exactamente una confirmación escribe`)

      const movs = await ex.select().from(s.movimientosFinancieros).where(eq(s.movimientosFinancieros.descripcion, `PRUEBA-DX03 ronda ${ronda}`))
      assert.equal(movs.length, 1, `ronda ${ronda}: una sola fila en base, no duplicada`)
      total += 1
      saldoEsperado += Number(monto)
    }

    const todos = await ex.select().from(s.movimientosFinancieros)
    assert.equal(todos.length, total, 'total de movimientos = una fila por ronda')
    const [caja] = await ex.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, SEMBRADO.cuentaCaja))
    assert.equal(Number(caja.saldoActual), saldoEsperado, 'el saldo cambia una sola vez por ronda')
    console.log(`ok   DX-03 ${RONDAS} rondas de dos confirmaciones simultáneas: una escribe, la otra no duplica (${total} movimientos, saldo ${saldoEsperado})`)
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dx03-lote-concurrencia\n', e)
  process.exit(1)
})
