// lib/asistente/operaciones/cotizacion-completa.ts
// Operación cotizacion.crear_completa del asistente ANTERIOR (t-200 paso 4). La lógica pura vive en
// lib/ops/entidades/cotizacion-logica.ts (M2) y se reexporta aquí; este archivo solo conserva el envoltorio
// legacy (transacción con reintento, ErrorRevalidacion y definición de registro). Se borra en M3.
import { z } from 'zod'
import { codigoPg, ErrorRevalidacion } from '../errores'
import { MAX_INTENTOS_CODIGO } from '../../ops/escrituras'
import type { DefinicionEscritura } from '../herramientas'
import {
  esquemaCotizacionCompleta,
  planificarCotizacion,
  persistirCotizacion,
  formatoPesos,
  type EjecutorTransaccion,
  type EntradaCotizacionCompleta,
  type LecturaCotizacion,
  type ResultadoCotizacionCreada,
} from '../../ops/entidades/cotizacion-logica'

export {
  PORCENTAJE_IVA,
  ErrorCotizacion,
  esquemaCotizacionCompleta,
  planificarCotizacion,
  persistirCotizacion,
  formatoPesos,
} from '../../ops/entidades/cotizacion-logica'
export type {
  EntradaCotizacionCompleta,
  LecturaCotizacion,
  EscrituraCotizacion,
  EjecutorTransaccion,
  FilaProyecto,
  FilaEspacio,
  FilaItem,
  ItemPlan,
  PlanCotizacion,
  ResultadoCotizacionCreada,
} from '../../ops/entidades/cotizacion-logica'

export interface DepsCotizacion {
  lectura: LecturaCotizacion
  transaccion: EjecutorTransaccion
  ahora: () => Date
}

/**
 * Crea la cotización completa en UNA transacción. Si algo lanza, la transacción revierte todo.
 * Si `totalEsperado` no coincide con el recalculado, lanza ErrorRevalidacion ANTES de escribir.
 * Reintenta toda la transacción solo ante un código repetido (23505).
 */
export async function crearCotizacionCompleta(
  entrada: EntradaCotizacionCompleta,
  deps: DepsCotizacion,
  totalEsperado?: number,
): Promise<ResultadoCotizacionCreada> {
  for (let intento = 1; ; intento++) {
    try {
      return await deps.transaccion(async (tx) => {
        const plan = await planificarCotizacion(entrada, tx)
        if (totalEsperado !== undefined && plan.totales.total !== totalEsperado) {
          throw new ErrorRevalidacion(
            `El total de la cotización cambió de ${formatoPesos(totalEsperado)} a ${formatoPesos(plan.totales.total)}. Revisa la propuesta y vuelve a confirmar.`,
            { entrada, totalEsperado: plan.totales.total },
            plan.resumen,
          )
        }
        return persistirCotizacion(plan, tx, deps.ahora())
      })
    } catch (err) {
      if (codigoPg(err) === '23505' && intento < MAX_INTENTOS_CODIGO) continue
      throw err
    }
  }
}

/**
 * Definición de la operación para el registro. Escritura en dos fases: preparar valida y calcula
 * (resumen); confirmar revalida y escribe.
 */
export function operacionCotizacionCrearCompleta(deps: DepsCotizacion): DefinicionEscritura<typeof esquemaCotizacionCompleta> {
  return {
    nombre: 'cotizacion.crear_completa',
    dominio: 'cotizacion',
    operacion: 'crear_completa',
    descripcion:
      'Crea una cotización para un cliente existente (clienteId de clientes.buscar) con espacios e ítems de catálogo (productoId de catalogo.productos_buscar). ' +
      'Requiere confirmación del empleado. No envíes precios ni totales: los pone el sistema.',
    permiso: 'cotizador:escribir',
    canales: ['chat', 'mcp'],
    esEscritura: true,
    esquema: esquemaCotizacionCompleta,
    preparar: async (entrada, _usuario, ctx) => {
      ctx.procedencia.exigir('cliente', entrada.clienteId, 'cliente')
      for (const esp of entrada.espacios) {
        for (const it of esp.items) ctx.procedencia.exigir('producto', it.productoId, 'producto')
      }
      const plan = await planificarCotizacion(entrada, deps.lectura)
      return { resumen: plan.resumen, datos: { entrada, totalEsperado: plan.totales.total } }
    },
    confirmar: async (datos) => {
      const { entrada, totalEsperado } = datos as { entrada: unknown; totalEsperado: number }
      return crearCotizacionCompleta(esquemaCotizacionCompleta.parse(entrada), deps, totalEsperado)
    },
  }
}
