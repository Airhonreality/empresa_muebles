// Topes de movimiento y lote leídos de configuracion_asistente (clave topes_movimientos). Sin base real: la
// conexión es un ejecutor falso que devuelve filas por tabla. Uso: npx tsx lib/ops/__pruebas__/topes-movimientos.test.ts
import assert from 'node:assert/strict'
import * as s from '@/lib/db/schema'
import { finanzasMovimientoRegistrar } from '../entidades/finanzas'
import { finanzasLoteMovimientos } from '../entidades/finanzas-lote'
import { leerTopesMovimientos } from '../topes-movimientos'
import type { Ejecutor } from '../repositorio'
import { ConfiguracionInvalida, EntradaInvalida } from '../errores'
import { esquemaTopesMovimientos } from '../../validacion/topes-movimientos'

const AHORA = new Date('2026-11-30T15:00:00.000Z')
const CUENTA = '11111111-1111-4111-8111-111111111111'
const USUARIO = { usuarioId: '22222222-2222-4222-8222-222222222222', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'admin' as const }
const TOPES = { movimientoPesos: 20_000_000, lotePesos: 100_000_000 }

interface Filas {
  configuracion?: unknown[]
  cuentas?: unknown[]
}

/** Ejecutor falso: `select().from(tabla).where()` devuelve las filas indicadas para cada tabla. */
function exFalso(filas: Filas): Ejecutor {
  const tabla = (t: unknown): unknown[] => {
    if (t === s.configuracionAsistente) return filas.configuracion ?? []
    if (t === s.cuentasFinancieras) return filas.cuentas ?? [{ id: CUENTA, nombre: 'Caja', tipo: 'caja', saldoActual: '0' }]
    return []
  }
  return { select: () => ({ from: (t: unknown) => ({ where: async () => tabla(t) }) }) } as unknown as Ejecutor
}

type Proponer = { proponer: (entrada: unknown, ctx: unknown) => Promise<{ resumen: string }> }
const movimientoOp = finanzasMovimientoRegistrar as unknown as Proponer
const loteOp = finanzasLoteMovimientos as unknown as Proponer

const ctx = (ex: Ejecutor) => ({ usuario: USUARIO, ex, ahora: () => AHORA, producir: async () => {} }) as never
const filaConfig = (valor: unknown) => [{ valor }]
const movimiento = (monto: string) => ({ cuentaId: CUENTA, tipo: 'entrada', monto, fecha: '2026-11-20', descripcion: 'Ingreso de prueba' })
const filaLote = (i: number, monto: string) => ({ fecha: '2026-11-20', tipo: 'entrada', descripcion: `Pago ${i}`, monto })

async function rechaza(promesa: Promise<unknown>, clase: new (...a: never[]) => Error, patron: RegExp) {
  await assert.rejects(promesa, (err: unknown) => err instanceof clase && patron.test((err as Error).message))
}

const casos: Array<[string, () => Promise<void> | void]> = [
  ['movimiento sobre el tope se rechaza', async () => {
    const ex = exFalso({ configuracion: filaConfig(TOPES) })
    await rechaza(movimientoOp.proponer(movimiento('20000001'), ctx(ex)), EntradaInvalida, /supera el tope de/)
  }],
  ['movimiento exactamente en el tope se acepta', async () => {
    const ex = exFalso({ configuracion: filaConfig(TOPES) })
    const r = await movimientoOp.proponer(movimiento('20000000'), ctx(ex))
    assert.match(r.resumen, /Entrada de/)
  }],
  ['lote con monto total sobre su tope se rechaza (6 x 20.000.000 > 100.000.000)', async () => {
    const ex = exFalso({ configuracion: filaConfig(TOPES) })
    const filas = [1, 2, 3, 4, 5, 6].map((i) => filaLote(i, '20000000'))
    await rechaza(loteOp.proponer({ cuentaId: CUENTA, filas }, ctx(ex)), EntradaInvalida, /supera el tope de .* por lote/)
  }],
  ['lote exactamente en su tope se acepta (5 x 20.000.000)', async () => {
    const ex = exFalso({ configuracion: filaConfig(TOPES) })
    const filas = [1, 2, 3, 4, 5].map((i) => filaLote(i, '20000000'))
    const r = await loteOp.proponer({ cuentaId: CUENTA, filas }, ctx(ex))
    assert.match(r.resumen, /Lote de 5 movimientos/)
  }],
  ['sin la clave topes_movimientos: movimiento rechazado con mensaje claro', async () => {
    const ex = exFalso({ configuracion: [] })
    await rechaza(movimientoOp.proponer(movimiento('1000'), ctx(ex)), ConfiguracionInvalida, /Falta el tope de movimientos/)
  }],
  ['sin la clave topes_movimientos: lote rechazado con mensaje claro', async () => {
    const ex = exFalso({ configuracion: [] })
    await rechaza(loteOp.proponer({ cuentaId: CUENTA, filas: [filaLote(1, '1000')] }, ctx(ex)), ConfiguracionInvalida, /Falta el tope de movimientos/)
  }],
  ['clave guardada con lote menor que movimiento: se rechaza al leer', async () => {
    const ex = exFalso({ configuracion: filaConfig({ movimientoPesos: 50_000_000, lotePesos: 25_000_000 }) })
    await rechaza(leerTopesMovimientos(ex), ConfiguracionInvalida, /no es válido/)
  }],
  ['validación: lote menor que movimiento se rechaza en el esquema', () => {
    const r = esquemaTopesMovimientos.safeParse({ movimientoPesos: 50_000_000, lotePesos: 25_000_000 })
    assert.equal(r.success, false)
    assert.match(r.error?.issues[0]?.message ?? '', /no puede ser menor que el tope por movimiento/)
  }],
  ['validación: enteros positivos y forma cerrada', () => {
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: 5_000_000.5, lotePesos: 25_000_000 }).success, false)
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: 0, lotePesos: 25_000_000 }).success, false)
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: -1, lotePesos: 25_000_000 }).success, false)
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: '5000000', lotePesos: 25_000_000 }).success, false)
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: 5_000_000, lotePesos: 25_000_000, extra: 1 }).success, false)
    assert.equal(esquemaTopesMovimientos.safeParse({ movimientoPesos: 5_000_000, lotePesos: 25_000_000 }).success, true)
  }],
  ['lectura: la clave válida devuelve los dos topes', async () => {
    const ex = exFalso({ configuracion: filaConfig(TOPES) })
    assert.deepEqual(await leerTopesMovimientos(ex), TOPES)
  }],
]

let fallos = 0
;(async () => {
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLA - ${nombre}\n${(err as Error).stack ?? err}`)
    }
  }
  if (fallos > 0) process.exitCode = 1
})()
