// lib/ops/movimientos-manuales.ts
// Regla única del movimiento financiero manual (D4). La usan la UI (crearMovimientoManualAction, lib/data/actions/f6.ts)
// y la operación MCP finanzas.movimiento_registrar (lib/ops/entidades/finanzas.ts). Ninguna de las dos repite la regla.
//
// Reglas: entrada = crédito a la cuenta, salida = débito; el proveedor solo existe en una salida; el id es opcional y
// la inserción es idempotente por id (si ya existe, devuelve el movimiento existente sin tocar el saldo); el saldo se
// ajusta una sola vez, en la misma transacción que la inserción.
//
// Quien llama debe pasar una transacción (o la base) como `tx`. La validación de forma (zod) la hace cada borde antes.
import { eq, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from './repositorio'
import { EntradaInvalida, NoEncontrado } from './errores'

export interface EntradaMovimientoManual {
  /** Id generado por el cliente: idempotencia por id. */
  id?: string | null
  tipo: 'entrada' | 'salida'
  /** AAAA-MM-DD. */
  fecha: string
  descripcion: string
  /** Pesos enteros como texto (la validación de forma ya lo garantiza). */
  monto: string
  cuentaId: string
  proyectoId?: string | null
  proveedorId?: string | null
  comprobanteUrl?: string | null
}

export type MovimientoFinancieroFila = typeof s.movimientosFinancieros.$inferSelect

async function buscarPorId(tx: Ejecutor, id: string): Promise<MovimientoFinancieroFila | null> {
  const [existente] = await tx.select().from(s.movimientosFinancieros).where(eq(s.movimientosFinancieros.id, id))
  return existente ?? null
}

/** Registra un movimiento manual y ajusta el saldo de su cuenta. Devuelve el movimiento creado o, si el id ya
 *  existía, el movimiento existente (sin cambiar el saldo). Se permite saldo negativo (decisión de Supervisor 2026-10-17). */
export async function registrarMovimientoManual(tx: Ejecutor, entrada: EntradaMovimientoManual): Promise<MovimientoFinancieroFila> {
  if (entrada.id) {
    const existente = await buscarPorId(tx, entrada.id)
    if (existente) return existente
  }

  const [cuenta] = await tx.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, entrada.cuentaId))
  if (!cuenta) throw new NoEncontrado('La cuenta financiera no existe.')

  const esEntrada = entrada.tipo === 'entrada'
  if (esEntrada && entrada.proveedorId) {
    throw new EntradaInvalida('solo se puede asociar un proveedor a una salida')
  }

  const [insertado] = await tx.insert(s.movimientosFinancieros).values({
    ...(entrada.id ? { id: entrada.id } : {}),
    fecha: entrada.fecha,
    descripcion: entrada.descripcion,
    tipo: esEntrada ? 'credito' : 'debito',
    monto: entrada.monto,
    estado: 'asentado',
    cuentaOrigenId: esEntrada ? null : cuenta.id,
    cuentaDestinoId: esEntrada ? cuenta.id : null,
    proyectoId: entrada.proyectoId ?? null,
    proveedorId: entrada.proveedorId ?? null,
    medioPago: null,
    comprobanteUrl: entrada.comprobanteUrl ?? null,
  }).onConflictDoNothing({ target: s.movimientosFinancieros.id }).returning()

  if (!insertado) {
    // Conflicto de id: otra escritura ya registró este movimiento. No se ajusta el saldo otra vez.
    const existente = entrada.id ? await buscarPorId(tx, entrada.id) : null
    if (!existente) throw new Error('No se pudo registrar el movimiento.')
    return existente
  }

  await tx.update(s.cuentasFinancieras).set({
    saldoActual: esEntrada
      ? sql`${s.cuentasFinancieras.saldoActual} + ${entrada.monto}::numeric`
      : sql`${s.cuentasFinancieras.saldoActual} - ${entrada.monto}::numeric`,
  }).where(eq(s.cuentasFinancieras.id, cuenta.id))

  return insertado
}
