// lib/validacion/topes-movimientos.ts
// Topes de movimientos y lote del asistente, guardados en configuracion_asistente (clave `topes_movimientos`).
// Sin dependencias de servidor: lo usan el esquema del guardado, la lectura de las operaciones de finanzas y el
// panel de Configuración. Sin valor por defecto: si la clave no existe, la operación se rechaza.
import { z } from 'zod'

export const CLAVE_TOPES_MOVIMIENTOS = 'topes_movimientos'

/** Valores predefinidos (pesos enteros). El panel solo permite estos; no hay texto libre. */
export const OPCIONES_TOPE_MOVIMIENTO_PESOS = [5_000_000, 10_000_000, 20_000_000, 50_000_000] as const
export const OPCIONES_TOPE_LOTE_PESOS = [25_000_000, 50_000_000, 100_000_000, 250_000_000] as const

export const MENSAJE_LOTE_MENOR_QUE_MOVIMIENTO = 'El tope de lote no puede ser menor que el tope por movimiento'

export const esquemaTopesMovimientos = z
  .strictObject({
    movimientoPesos: z.number({ error: 'El tope por movimiento debe ser un número' }).int('El tope por movimiento debe ser un entero').positive('El tope por movimiento debe ser positivo'),
    lotePesos: z.number({ error: 'El tope de lote debe ser un número' }).int('El tope de lote debe ser un entero').positive('El tope de lote debe ser positivo'),
  })
  .refine((t) => t.lotePesos >= t.movimientoPesos, { message: MENSAJE_LOTE_MENOR_QUE_MOVIMIENTO, path: ['lotePesos'] })

export type TopesMovimientos = z.infer<typeof esquemaTopesMovimientos>
