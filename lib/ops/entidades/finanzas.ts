// lib/ops/entidades/finanzas.ts
// Operaciones de finanzas (plan M2): finanzas.cuentas (lectura) y finanzas.movimiento_registrar (escritura).
// Portadas desde lib/asistente/ops/finanzas.ts y su adaptador (operaciones/finanzas-produccion.ts). La regla del
// movimiento replica crearMovimientoManualAction: entrada = crédito a la cuenta, salida = débito; saldo ajustado
// en la MISMA transacción de la confirmación.
import { z } from 'zod'
import { eq, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConfiguracionInvalida, EntradaInvalida, NoEncontrado } from '../errores'
import { sumarMontos } from '../dinero'
import { movimientoManualSchema } from '../../validacion/finanzas'
import { formatoPesos } from './cotizacion-logica'

export const VARIABLE_TOPE_MOVIMIENTO = 'ASISTENTE_TOPE_MOVIMIENTO_PESOS'

/**
 * Tope por movimiento (pesos enteros). Decisión del director (decisiones_ejecucion_total, M3 §6): SIN valor por
 * defecto. Se lee al usar, no al cargar. Si falta o no es un entero positivo, falla CERRADO (ConfiguracionInvalida).
 */
export function topeMovimientoPesos(entorno: Record<string, string | undefined> = process.env): number {
  const crudo = entorno[VARIABLE_TOPE_MOVIMIENTO]
  if (crudo === undefined || crudo.trim() === '') {
    throw new ConfiguracionInvalida(`Falta la variable ${VARIABLE_TOPE_MOVIMIENTO} (tope por movimiento, en pesos). No se registran movimientos hasta configurarla.`)
  }
  const n = Number(crudo)
  if (!Number.isInteger(n) || n <= 0) {
    throw new ConfiguracionInvalida(`${VARIABLE_TOPE_MOVIMIENTO} debe ser un entero positivo (pesos). No se registran movimientos hasta corregirla.`)
  }
  return n
}

/** Entrada del movimiento. Tipo y formato de monto igual que el alta manual (movimientoManualSchema). */
export const esquemaMovimiento = z.object({
  cuentaId: z.uuid('cuentaId debe ser un identificador válido'),
  tipo: z.enum(movimientoManualSchema.shape.tipo.options),
  monto: z
    .string()
    .regex(/^\d{1,12}(\.0{1,2})?$/, 'monto en pesos enteros, como texto y sin decimales (ej. "150000")')
    .refine((v) => Number(v) > 0, 'el monto debe ser mayor que cero'),
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD')
    .refine((f) => new Date(`${f}T00:00:00Z`).toISOString().slice(0, 10) === f, 'fecha inexistente'),
  descripcion: z.string().trim().min(1, 'la descripción no puede estar vacía').max(200),
})

function verificarTope(monto: string): void {
  const tope = topeMovimientoPesos()
  if (Number(monto) > tope) throw new EntradaInvalida(`El monto supera el tope de ${formatoPesos(tope)} por movimiento.`)
}

export const finanzasCuentas = definir({
  nombre: 'finanzas.cuentas',
  descripcion: `Lista las cuentas financieras (caja, banco, etc.) con su id, nombre, tipo y saldo actual. Usa el id como cuentaId.`,
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cuentas'],
  entrada: z.strictObject({}),
  salida: z.object({
    cuentas: z.array(z.object({ id: z.string(), etiqueta: z.string(), tipo: z.string().nullable(), saldo: z.string() })),
    total: z.number(),
  }),
  ejecutar: async (_entrada, ctx) => {
    const cuentas = await ctx.ex
      .select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre, tipo: s.cuentasFinancieras.tipo, saldoActual: s.cuentasFinancieras.saldoActual })
      .from(s.cuentasFinancieras)
    for (const c of cuentas) await ctx.producir('cuentas', c.id)
    return {
      cuentas: cuentas.map((c) => ({ id: c.id, etiqueta: c.nombre, tipo: c.tipo, saldo: c.saldoActual })),
      total: sumarMontos(cuentas.map((c) => c.saldoActual)),
    }
  },
})

async function buscarCuenta(ex: Ejecutor, id: string) {
  const [f] = await ex
    .select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre, tipo: s.cuentasFinancieras.tipo, saldoActual: s.cuentasFinancieras.saldoActual })
    .from(s.cuentasFinancieras)
    .where(eq(s.cuentasFinancieras.id, id))
  return f ?? null
}

export const finanzasMovimientoRegistrar = definir({
  nombre: 'finanzas.movimiento_registrar',
  descripcion: `Registra una entrada o salida de dinero en una cuenta (cuentaId de finanzas.cuentas). Monto en pesos enteros como texto. Requiere confirmación del empleado.`,
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas'],
  entrada: esquemaMovimiento,
  salida: z.object({ movimientoId: z.string() }),
  proponer: async (entrada, ctx) => {
    verificarTope(entrada.monto)
    const cuenta = await buscarCuenta(ctx.ex, entrada.cuentaId)
    if (!cuenta) throw new NoEncontrado('La cuenta indicada no existe.')
    const sentido = entrada.tipo === 'entrada' ? 'Entrada' : 'Salida'
    return {
      resumen: `${sentido} de ${formatoPesos(Number(entrada.monto))} en "${cuenta.nombre}" el ${entrada.fecha}: ${entrada.descripcion}. Saldo actual: ${formatoPesos(Number(cuenta.saldoActual))}.`,
      payload: { entrada },
    }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaMovimiento.parse((payload as { entrada: unknown }).entrada)
    verificarTope(entrada.monto)
    const cuenta = await buscarCuenta(tx, entrada.cuentaId)
    if (!cuenta) throw new NoEncontrado('La cuenta indicada ya no existe.')
    // Misma regla que crearMovimientoManualAction (lib/data/actions/f6.ts): entrada = crédito, salida = débito.
    const esEntrada = entrada.tipo === 'entrada'
    const [movimiento] = await tx
      .insert(s.movimientosFinancieros)
      .values({
        fecha: entrada.fecha,
        descripcion: entrada.descripcion,
        tipo: esEntrada ? 'credito' : 'debito',
        monto: entrada.monto,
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
          ? sql`${s.cuentasFinancieras.saldoActual} + ${entrada.monto}::numeric`
          : sql`${s.cuentasFinancieras.saldoActual} - ${entrada.monto}::numeric`,
      })
      .where(eq(s.cuentasFinancieras.id, cuenta.id))
    return { movimientoId: movimiento.id }
  },
})
