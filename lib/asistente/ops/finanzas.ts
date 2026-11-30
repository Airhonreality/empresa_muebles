// lib/asistente/ops/finanzas.ts
// Operaciones de finanzas del asistente (t-200): cuentas (paso 3) y registro de movimientos (paso 4).
// El movimiento replica la regla de crearMovimientoManualAction (lib/data/actions/f6.ts): entrada =
// crédito a la cuenta, salida = débito, saldo ajustado en la misma transacción. Aquí no se importa la
// acción (es una server action con sesión); la escritura va por el puerto `registrarMovimiento`.
import { z } from 'zod'
import type { DefinicionAsistente } from '../herramientas'
import { formatoPesos } from '../operaciones/cotizacion-completa'
import {
  esquemaMovimiento,
  topeMovimientoPesos,
} from '../../ops/entidades/finanzas'

export {
  TOPE_MOVIMIENTO_POR_DEFECTO,
  VARIABLE_TOPE_MOVIMIENTO,
  esquemaMovimiento,
  topeMovimientoPesos,
} from '../../ops/entidades/finanzas'

export interface FilaCuenta {
  id: string
  nombre: string
  tipo: string | null
  saldoActual: string
}

export interface DatosMovimiento {
  cuentaId: string
  tipo: 'entrada' | 'salida'
  monto: string
  fecha: string
  descripcion: string
}

/** Puerto de finanzas. Implementación Drizzle: operaciones/finanzas-produccion.ts. */
export interface PuertoFinanzas {
  cuentas(): Promise<FilaCuenta[]>
  cuentaPorId(id: string): Promise<FilaCuenta | null>
  /** Registra el movimiento y ajusta el saldo en una sola transacción. Devuelve el id. */
  registrarMovimiento(datos: DatosMovimiento): Promise<string>
}

export function operacionesFinanzas(puerto: PuertoFinanzas): DefinicionAsistente[] {
  const verificarTope = (monto: string) => {
    const tope = topeMovimientoPesos()
    if (Number(monto) > tope) throw new Error(`El monto supera el tope de ${formatoPesos(tope)} por movimiento.`)
  }

  return [
    {
      nombre: 'finanzas.cuentas',
      dominio: 'finanzas',
      operacion: 'cuentas',
      descripcion: 'Lista las cuentas financieras (caja, banco, etc.) con su id, nombre, tipo y saldo actual. Usa el id como cuentaId.',
      permiso: 'finanzas:leer',
      canales: ['chat', 'mcp'],
      esEscritura: false,
      esquema: z.strictObject({}),
      ejecutar: async (_entrada, _usuario, ctx) => {
        const cuentas = await puerto.cuentas()
        ctx.procedencia.registrar('cuenta', cuentas.map((c) => c.id))
        return {
          cuentas: cuentas.map((c) => ({ id: c.id, etiqueta: c.nombre, tipo: c.tipo, saldo: c.saldoActual })),
          total: Math.round(cuentas.reduce((suma, c) => suma + Number(c.saldoActual), 0) * 100) / 100,
        }
      },
    },
    {
      nombre: 'finanzas.movimiento_registrar',
      dominio: 'finanzas',
      operacion: 'movimiento_registrar',
      descripcion:
        'Registra una entrada o salida de dinero en una cuenta (cuentaId de finanzas.cuentas). Monto en pesos enteros como texto. ' +
        'Requiere confirmación del empleado.',
      permiso: 'finanzas:escribir',
      canales: ['chat', 'mcp'],
      esEscritura: true,
      esquema: esquemaMovimiento,
      preparar: async (entrada, _usuario, ctx) => {
        ctx.procedencia.exigir('cuenta', entrada.cuentaId, 'cuenta financiera')
        verificarTope(entrada.monto)
        const cuenta = await puerto.cuentaPorId(entrada.cuentaId)
        if (!cuenta) throw new Error('La cuenta indicada no existe.')
        const sentido = entrada.tipo === 'entrada' ? 'Entrada' : 'Salida'
        return {
          resumen: `${sentido} de ${formatoPesos(Number(entrada.monto))} en "${cuenta.nombre}" el ${entrada.fecha}: ${entrada.descripcion}. Saldo actual: ${formatoPesos(Number(cuenta.saldoActual))}.`,
          datos: { entrada },
        }
      },
      confirmar: async (datos) => {
        const entrada = esquemaMovimiento.parse((datos as { entrada: unknown }).entrada)
        verificarTope(entrada.monto)
        if (!(await puerto.cuentaPorId(entrada.cuentaId))) throw new Error('La cuenta indicada ya no existe.')
        const movimientoId = await puerto.registrarMovimiento(entrada)
        return { movimientoId }
      },
    },
  ]
}
