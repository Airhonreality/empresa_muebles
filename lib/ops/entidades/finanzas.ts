// lib/ops/entidades/finanzas.ts
// Operaciones de finanzas (plan M2): finanzas.cuentas (lectura) y finanzas.movimiento_registrar (escritura).
// Portadas desde lib/asistente/ops/finanzas.ts y su adaptador (operaciones/finanzas-produccion.ts). La regla del
// movimiento replica crearMovimientoManualAction: entrada = crédito a la cuenta, salida = débito; saldo ajustado
// en la MISMA transacción de la confirmación.
import { z } from 'zod'
import { eq, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import { ConfiguracionInvalida, EntradaInvalida, NoEncontrado } from '../errores'
import { sumarMontos } from '../dinero'
import { movimientoManualSchema } from '../../validacion/finanzas'
import { formatoPesos } from './cotizacion-logica'

/** Tope por movimiento si no hay variable de entorno. Pesos enteros. */
export const TOPE_MOVIMIENTO_POR_DEFECTO = 1_000_000
export const VARIABLE_TOPE_MOVIMIENTO = 'ASISTENTE_TOPE_MOVIMIENTO_PESOS'

/**
 * Tope por movimiento (pesos enteros). Se lee al usar, no al cargar. Un valor inválido en la variable falla
 * CERRADO: lanza en vez de usar un tope adivinado.
 */
export function topeMovimientoPesos(entorno: Record<string, string | undefined> = process.env): number {
  const crudo = entorno[VARIABLE_TOPE_MOVIMIENTO]
  if (crudo === undefined || crudo.trim() === '') return TOPE_MOVIMIENTO_POR_DEFECTO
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
