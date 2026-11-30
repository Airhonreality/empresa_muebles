// finanzas.lote_movimientos (plan M3, paso 4) contra base efímera: proponer no escribe; confirmar inserta todas las
// filas y ajusta el saldo en una transacción; confirmar dos veces no escribe; duplicados (lote y base), procedencia
// del cuentaId, tope por movimiento (falla cerrado si falta la variable) y tope revalidado al confirmar.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { ConfiguracionInvalida, EntradaInvalida, ProcedenciaInvalida, NoEncontrado } from '../../ops/errores'
import { VARIABLE_TOPE_MOVIMIENTO } from '../../ops/entidades/finanzas'
import { VARIABLE_TOPE_LOTE } from '../../ops/entidades/finanzas-lote'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M3', email: 'm2-admin@prueba.test', rol: 'admin' }
const OTRO: SesionEmpleado = { usuarioId: 'aaaaaaaa-0000-4000-8000-0000000000f2', personaId: null, nombre: 'Otro', email: 'otro@prueba.test', rol: 'admin' }

function entorno(vars: Record<string, string | undefined>): () => void {
  const previas = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  return () => {
    for (const [k, v] of Object.entries(previas)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

async function main() {
  const base = await crearBaseEfimera('m3lote')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  const restaurar = entorno({ [VARIABLE_TOPE_MOVIMIENTO]: '5000000', [VARIABLE_TOPE_LOTE]: '10000000' })
  try {
    await sembrar(raw)
    const ex = drizzle(raw, { schema })
    const deps: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    }
    const correr = (nombre: string, entrada: unknown, sesion = SESION, superficie: 'chat' | 'mcp' = 'chat') =>
      ejecutar(nombre, entrada, { sesion, superficie, conversacionId: SEMBRADO.conversacion }, deps)

    // Procedencia: buscar cuentas (lectura) produce los ids de cuenta del usuario.
    await correr('finanzas.cuentas', {}, SESION, 'chat')
    const lote = (filas: unknown[]) => ({ cuentaId: SEMBRADO.cuentaCaja, filas })
    const filaOk = (sobrescribir: Record<string, unknown> = {}) => ({ fecha: '2026-11-20', tipo: 'entrada', descripcion: 'Pago demo', monto: '150000', ...sobrescribir })

    // 1) Proponer no escribe nada.
    const propuesta = await correr('finanzas.lote_movimientos', lote([filaOk(), filaOk({ tipo: 'salida', descripcion: 'Compra', monto: '50000', referencia: 'FC-9' })]))
    assert.equal(propuesta.tipo, 'escritura')
    const movsAntes = await ex.select().from(s.movimientosFinancieros)
    assert.equal(movsAntes.length, 0, 'proponer no inserta movimientos')
    console.log('ok   proponer no escribe; la propuesta queda pendiente')

    // 2) Confirmar: todas las filas por id, saldo ajustado en la transacción.
    const conf = await ejecutar('propuestas.confirmar', { id: (propuesta as { propuestaId: string }).propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps)
    assert.equal(conf.tipo, 'lectura')
    const salida = (conf as { salida: { estado: string; resultado: { filasInsertadas: number; movimientoIds: string[] }; sinCambios: boolean } }).salida
    assert.equal(salida.estado, 'ejecutada')
    assert.equal(salida.sinCambios, false)
    assert.equal(salida.resultado.filasInsertadas, 2)
    const movs = await ex.select().from(s.movimientosFinancieros)
    assert.equal(movs.length, 2, 'dos filas en base')
    const porId = Object.fromEntries(movs.map((m) => [m.id, m]))
    for (const id of salida.resultado.movimientoIds) assert.ok(porId[id], `movimiento ${id} existe por id`)
    const salidaFila = movs.find((m) => m.tipo === 'debito')
    assert.equal(salidaFila?.descripcion, 'Compra (Ref. FC-9)', 'la referencia va al final de la descripción')
    const [caja] = await ex.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, SEMBRADO.cuentaCaja))
    assert.equal(Number(caja.saldoActual), 1100000, 'saldo: 1.000.000 + 150.000 - 50.000')
    console.log('ok   confirmar inserta las dos filas por id y ajusta el saldo (1.100.000)')

    // 3) Confirmar otra vez no escribe.
    const otra = await ejecutar('propuestas.confirmar', { id: (propuesta as { propuestaId: string }).propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps)
    assert.equal((otra as { salida: { sinCambios: boolean } }).salida.sinCambios, true)
    assert.equal((await ex.select().from(s.movimientosFinancieros)).length, 2)
    console.log('ok   segunda confirmación no escribe')

    // 4) Otro usuario no ve ni confirma la propuesta.
    const p2 = await correr('finanzas.lote_movimientos', lote([filaOk({ descripcion: 'Otro lote', monto: '160000' })]))
    await assert.rejects(
      ejecutar('propuestas.confirmar', { id: (p2 as { propuestaId: string }).propuestaId }, { sesion: OTRO, superficie: 'mcp' }, deps),
      NoEncontrado,
    )
    await assert.rejects(
      ejecutar('propuestas.cancelar', { id: (p2 as { propuestaId: string }).propuestaId }, { sesion: OTRO, superficie: 'mcp' }, deps),
      (e: unknown) => e instanceof NoEncontrado,
    )
    console.log('ok   otro usuario no confirma ni cancela el lote')

    // 5) Duplicados dentro del lote y contra la base se rechazan al proponer.
    await assert.rejects(
      correr('finanzas.lote_movimientos', lote([filaOk(), filaOk({ descripcion: '  PAGO demo ' })])),
      (e: unknown) => e instanceof EntradaInvalida && /duplicadas dentro del lote/.test((e as Error).message),
    )
    await assert.rejects(
      correr('finanzas.lote_movimientos', lote([filaOk()])),
      (e: unknown) => e instanceof EntradaInvalida && /posible duplicado/.test((e as Error).message),
    )
    console.log('ok   duplicados dentro del lote y contra la base se rechazan')

    // 6) Procedencia: un cuentaId que no devolvió una búsqueda del usuario se rechaza.
    await assert.rejects(
      correr('finanzas.lote_movimientos', { cuentaId: '99999999-9999-4999-8999-999999999999', filas: [filaOk({ descripcion: 'Ajena' })] }),
      ProcedenciaInvalida,
    )
    console.log('ok   cuenta no buscada: procedencia rechaza la propuesta')

    // 7) Tope por movimiento: falla cerrado si la variable falta, y rechaza montos sobre el tope.
    const sinTope = entorno({ [VARIABLE_TOPE_MOVIMIENTO]: undefined })
    await assert.rejects(correr('finanzas.lote_movimientos', lote([filaOk({ descripcion: 'Sin tope' })])), ConfiguracionInvalida)
    sinTope()
    const topeBajo = entorno({ [VARIABLE_TOPE_MOVIMIENTO]: '100000' })
    await assert.rejects(correr('finanzas.lote_movimientos', lote([filaOk({ descripcion: 'Tope', monto: '150000' })])), EntradaInvalida)
    topeBajo()
    console.log('ok   tope por movimiento: falla cerrado sin variable y rechaza sobre el tope')

    // 8) Tope revalidado al confirmar: si baja el tope entre proponer y confirmar, no se escribe nada.
    const p3 = await correr('finanzas.lote_movimientos', lote([filaOk({ descripcion: 'Revalida', monto: '400000' })]))
    const antesConfirmar = (await ex.select().from(s.movimientosFinancieros)).length
    const bajar = entorno({ [VARIABLE_TOPE_MOVIMIENTO]: '100000' })
    await assert.rejects(ejecutar('propuestas.confirmar', { id: (p3 as { propuestaId: string }).propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps))
    bajar()
    assert.equal((await ex.select().from(s.movimientosFinancieros)).length, antesConfirmar, 'cero filas nuevas si falla la revalidación')
    console.log('ok   tope revalidado al confirmar: cero filas escritas')

    console.log('m3-lote: completo')
  } finally {
    restaurar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
