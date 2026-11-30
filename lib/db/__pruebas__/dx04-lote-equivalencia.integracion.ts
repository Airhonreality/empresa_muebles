// DX-04 (equivalencia del lote contra la base): la operación finanzas.lote_movimientos de la rama anterior
// (feat/asistente-finanzas-lote, commit 5aec9fe, copiada SIN cambios de lógica en referencia/anterior/) y la nueva
// (lib/ops/entidades/finanzas-lote.ts) reciben la MISMA entrada sobre una base efímera idéntica. Se comparan los
// efectos en base: resultado (escribe o rechaza), filas de movimientos, saldo final y que proponer no escribe.
// Lo que cambia entre versiones no se compara: textos de error y ids.
// Diferencias de montaje, documentadas: la versión anterior toma los topes de variables de entorno y la nueva de la
// base (mismos valores); el puerto y la transacción anteriores se enlazan a la base efímera con el mismo SQL del
// adaptador de producción de la rama anterior; la procedencia de la versión anterior se simula (la prueba de
// procedencia es otra).
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { and, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { fijarTopes, TOPES_PRUEBA } from './topes-prueba'
import { operacionFinanzasLote, type DepsFinanzasLote, type RepositorioMovimientosLote, type TxLote } from './referencia/anterior/finanzas-lote'
import type { FilaCuenta, PuertoFinanzas, DatosMovimiento } from './referencia/anterior/finanzas'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba DX-04', email: 'm2-admin@prueba.test', rol: 'admin' }
const CUENTA = SEMBRADO.cuentaCaja

type Db = PostgresJsDatabase<typeof schema>
type TxDb = Parameters<Parameters<Db['transaction']>[0]>[0]

// ── Adaptadores de la versión anterior (mismo SQL que lib/asistente/operaciones/finanzas-produccion.ts, enlazado a `db`) ──

async function insertarEnTx(tx: TxDb, datos: DatosMovimiento): Promise<string> {
  const esEntrada = datos.tipo === 'entrada'
  const [cuenta] = await tx.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, datos.cuentaId))
  if (!cuenta) throw new Error('La cuenta indicada ya no existe.')
  const [movimiento] = await tx
    .insert(s.movimientosFinancieros)
    .values({
      fecha: datos.fecha,
      descripcion: datos.descripcion,
      tipo: esEntrada ? 'credito' : 'debito',
      monto: datos.monto,
      estado: 'asentado',
      cuentaOrigenId: esEntrada ? null : cuenta.id,
      cuentaDestinoId: esEntrada ? cuenta.id : null,
      medioPago: null,
    })
    .returning({ id: s.movimientosFinancieros.id })
  await tx
    .update(s.cuentasFinancieras)
    .set({
      saldoActual: esEntrada
        ? sql`${s.cuentasFinancieras.saldoActual} + ${datos.monto}::numeric`
        : sql`${s.cuentasFinancieras.saldoActual} - ${datos.monto}::numeric`,
    })
    .where(eq(s.cuentasFinancieras.id, cuenta.id))
  return movimiento.id
}

function puertoAnterior(db: Db): PuertoFinanzas {
  return {
    async cuentas(): Promise<FilaCuenta[]> {
      return db.select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre, tipo: s.cuentasFinancieras.tipo, saldoActual: s.cuentasFinancieras.saldoActual }).from(s.cuentasFinancieras)
    },
    async cuentaPorId(id: string): Promise<FilaCuenta | null> {
      const [f] = await db
        .select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre, tipo: s.cuentasFinancieras.tipo, saldoActual: s.cuentasFinancieras.saldoActual })
        .from(s.cuentasFinancieras)
        .where(eq(s.cuentasFinancieras.id, id))
      return f ?? null
    },
    async registrarMovimiento(datos: DatosMovimiento): Promise<string> {
      return db.transaction((tx) => insertarEnTx(tx, datos))
    },
  }
}

function transaccionAnterior(db: Db): DepsFinanzasLote['transaccion'] {
  return (fn) =>
    db.transaction((tx) =>
      fn({
        async cuentaPorId(id: string): Promise<FilaCuenta | null> {
          const [f] = await tx
            .select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre, tipo: s.cuentasFinancieras.tipo, saldoActual: s.cuentasFinancieras.saldoActual })
            .from(s.cuentasFinancieras)
            .where(eq(s.cuentasFinancieras.id, id))
          return f ?? null
        },
        insertarMovimiento: (datos) => insertarEnTx(tx, datos),
      } as TxLote),
    )
}

function repositorioAnterior(db: Db): RepositorioMovimientosLote {
  return {
    async existentes(cuentaId: string, fechas: readonly string[]) {
      const filas = await db
        .select({ fecha: s.movimientosFinancieros.fecha, tipo: s.movimientosFinancieros.tipo, monto: s.movimientosFinancieros.monto })
        .from(s.movimientosFinancieros)
        .where(
          and(
            inArray(s.movimientosFinancieros.fecha, [...fechas]),
            ne(s.movimientosFinancieros.estado, 'anulado'),
            or(
              and(eq(s.movimientosFinancieros.tipo, 'credito'), eq(s.movimientosFinancieros.cuentaDestinoId, cuentaId)),
              and(eq(s.movimientosFinancieros.tipo, 'debito'), eq(s.movimientosFinancieros.cuentaOrigenId, cuentaId)),
            ),
          ),
        )
      return filas.map((f) => ({ fecha: f.fecha, tipo: f.tipo === 'credito' ? ('entrada' as const) : ('salida' as const), monto: String(f.monto) }))
    },
  }
}

// ── Escenarios: mismas entradas para ambas versiones ───────────────────────────

const fila = (sobrescribir: Record<string, unknown> = {}) => ({ fecha: '2026-11-20', tipo: 'entrada', descripcion: 'Pago demo', monto: '150000', ...sobrescribir })
const lote = (filas: unknown[], cuentaId = CUENTA) => ({ cuentaId, filas })

interface Escenario {
  nombre: string
  entrada: unknown
  /** Movimiento preexistente en la base (para el chequeo de duplicados contra la base). */
  previo?: boolean
}

const ESCENARIOS: Escenario[] = [
  { nombre: 'válido: entrada y salida con referencia', entrada: lote([fila(), fila({ tipo: 'salida', descripcion: 'Compra', monto: '50000', referencia: 'FC-9' })]) },
  { nombre: 'fila inválida: tipo y monto', entrada: lote([fila({ tipo: 'otra' }), fila({ monto: '0', descripcion: 'Cero' })]) },
  { nombre: 'duplicado dentro del lote', entrada: lote([fila(), fila({ descripcion: '  PAGO demo ' })]) },
  { nombre: 'duplicado contra la base', previo: true, entrada: lote([fila()]) },
  { nombre: 'tope del lote superado', entrada: lote([fila({ monto: '4000000', descripcion: 'A' }), fila({ monto: '4000000', descripcion: 'B' }), fila({ monto: '4000000', descripcion: 'C' })]) },
  { nombre: 'tope por movimiento superado', entrada: lote([fila({ monto: '6000000' })]) },
  { nombre: 'cuenta inexistente', entrada: lote([fila()], randomUUID()) },
]

interface Efecto {
  resultado: 'escribe' | 'rechaza'
  /** Propuesta/preparación no escribió nada (solo cuenta si la entrada pasó el primer paso). */
  prepararNoEscribe: boolean
  filas: string[]
  saldo: string
  mensaje: string
}

function normalizarFilas(filas: Array<{ fecha: string; tipo: string; monto: unknown; descripcion: string | null; estado: string; cuentaOrigenId: string | null; cuentaDestinoId: string | null }>): string[] {
  return filas
    .map((m) => `${m.fecha}|${m.tipo}|${Number(m.monto)}|${m.descripcion}|${m.estado}|${m.cuentaOrigenId === CUENTA ? 'origen' : ''}${m.cuentaDestinoId === CUENTA ? 'destino' : ''}`)
    .sort()
}

async function estadoBase(ex: Db) {
  const filas = await ex.select().from(s.movimientosFinancieros)
  const [caja] = await ex.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, CUENTA))
  return { filas, saldo: String(Number(caja.saldoActual)), cantidad: filas.length }
}

async function reiniciar(ex: Db, previo: boolean) {
  await ex.delete(s.movimientosFinancieros)
  await ex.update(s.cuentasFinancieras).set({ saldoActual: '1000000' }).where(eq(s.cuentasFinancieras.id, CUENTA))
  if (previo) {
    await ex.insert(s.movimientosFinancieros).values({
      fecha: '2026-11-20', descripcion: 'PRUEBA-DX04 previo', tipo: 'credito', monto: '150000', estado: 'asentado', cuentaDestinoId: CUENTA, medioPago: null,
    })
  }
}

async function correrAnterior(ex: Db, escenario: Escenario): Promise<Efecto> {
  const antes = await estadoBase(ex)
  const def = operacionFinanzasLote({ puerto: puertoAnterior(ex), repo: repositorioAnterior(ex), transaccion: transaccionAnterior(ex), ahora: () => AHORA })
  const ctx = { procedencia: { exigir: () => undefined } }
  let preparado: { datos: unknown } | null = null
  let mensaje = ''
  try {
    const entrada = def.esquema.parse(escenario.entrada)
    preparado = await def.preparar(entrada, { rol: 'admin' }, ctx)
  } catch (e) {
    mensaje = (e as Error).message
  }
  const trasPreparar = await estadoBase(ex)
  const prepararNoEscribe = trasPreparar.cantidad === antes.cantidad
  if (preparado) {
    try {
      await def.confirmar(preparado.datos, { rol: 'admin' })
    } catch (e) {
      mensaje = (e as Error).message
    }
  }
  const despues = await estadoBase(ex)
  return { resultado: despues.cantidad > antes.cantidad ? 'escribe' : 'rechaza', prepararNoEscribe, filas: normalizarFilas(despues.filas), saldo: despues.saldo, mensaje }
}

async function correrNueva(ex: Db, escenario: Escenario): Promise<Efecto> {
  const deps: DepsOps = {
    ex,
    transaccion: (fn) => ex.transaction(fn),
    ahora: () => AHORA,
    propuestas: repositorioPropuestasDrizzle,
    procedencia: repositorioProcedenciaDrizzle,
    operaciones: OPERACIONES,
  }
  await ejecutar('finanzas.cuentas', {}, { sesion: SESION, superficie: 'chat' }, deps)
  const antes = await estadoBase(ex)
  let mensaje = ''
  let id: string | null = null
  try {
    const propuesta = await ejecutar('finanzas.lote_movimientos', escenario.entrada, { sesion: SESION, superficie: 'chat', conversacionId: SEMBRADO.conversacion }, deps)
    id = (propuesta as { propuestaId: string }).propuestaId
  } catch (e) {
    mensaje = (e as Error).message
  }
  const trasPreparar = await estadoBase(ex)
  const prepararNoEscribe = trasPreparar.cantidad === antes.cantidad
  if (id) {
    try {
      await ejecutar('propuestas.confirmar', { id }, { sesion: SESION, superficie: 'mcp' }, deps)
    } catch (e) {
      mensaje = (e as Error).message
    }
  }
  const despues = await estadoBase(ex)
  return { resultado: despues.cantidad > antes.cantidad ? 'escribe' : 'rechaza', prepararNoEscribe, filas: normalizarFilas(despues.filas), saldo: despues.saldo, mensaje }
}

async function main() {
  // Topes: la versión anterior los lee de variables de entorno; la nueva, de la base. Mismos valores.
  process.env.ASISTENTE_TOPE_MOVIMIENTO_PESOS = String(TOPES_PRUEBA.movimientoPesos)
  process.env.ASISTENTE_TOPE_LOTE_PESOS = String(TOPES_PRUEBA.lotePesos)

  const baseAnterior = await crearBaseEfimera('dx04anterior')
  const baseNueva = await crearBaseEfimera('dx04nueva')
  const rawA = postgres(verificarUrlSegura(baseAnterior.url), { prepare: false, max: 2 })
  const rawN = postgres(verificarUrlSegura(baseNueva.url), { prepare: false, max: 2 })
  try {
    await sembrar(rawA)
    await sembrar(rawN)
    await fijarTopes(rawA, TOPES_PRUEBA)
    await fijarTopes(rawN, TOPES_PRUEBA)
    const exA = drizzle(rawA, { schema }) as unknown as Db
    const exN = drizzle(rawN, { schema }) as unknown as Db

    for (const esc of ESCENARIOS) {
      await reiniciar(exA, esc.previo === true)
      await reiniciar(exN, esc.previo === true)
      const anterior = await correrAnterior(exA, esc)
      const nueva = await correrNueva(exN, esc)
      console.log(`- ${esc.nombre}`)
      console.log(`    anterior: ${anterior.resultado}, filas=${anterior.filas.length}, saldo=${anterior.saldo}, preparar no escribe=${anterior.prepararNoEscribe}  | ${anterior.mensaje.split('\n')[0].slice(0, 110)}`)
      console.log(`    nueva:    ${nueva.resultado}, filas=${nueva.filas.length}, saldo=${nueva.saldo}, preparar no escribe=${nueva.prepararNoEscribe}  | ${nueva.mensaje.split('\n')[0].slice(0, 110)}`)
      assert.equal(nueva.resultado, anterior.resultado, `${esc.nombre}: mismo resultado (escribe / rechaza)`)
      assert.deepEqual(nueva.filas, anterior.filas, `${esc.nombre}: mismas filas de movimiento en base`)
      assert.equal(nueva.saldo, anterior.saldo, `${esc.nombre}: mismo saldo final`)
      assert.equal(nueva.prepararNoEscribe, true, `${esc.nombre}: preparar no escribe (nueva)`)
      assert.equal(anterior.prepararNoEscribe, true, `${esc.nombre}: preparar no escribe (anterior)`)
      if (nueva.resultado === 'rechaza') assert.equal(nueva.filas.length, esc.previo ? 1 : 0, `${esc.nombre}: un rechazo no añade filas (solo queda la preexistente)`)
    }
    console.log(`ok   DX-04 ${ESCENARIOS.length} escenarios: mismo resultado, mismas filas y mismo saldo en base (0 diferencias)`)
  } finally {
    await rawA.end({ timeout: 5 })
    await rawN.end({ timeout: 5 })
    await baseAnterior.destruir()
    await baseNueva.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dx04-lote-equivalencia\n', e)
  process.exit(1)
})
