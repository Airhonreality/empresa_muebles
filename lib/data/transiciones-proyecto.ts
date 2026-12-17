// Matriz de transiciones del ciclo de vida de un proyecto/cotización.
// Fuente única de parseo y validación (D6, docs/mision_fase2.md): core.ts, f3.ts, f5.ts, lecturas-comercial.ts
// y lecturas-cotizador-lista.ts pasan por aquí. Sin BD ni React: la lectura del parámetro la hace el llamador.
import { ETIQUETA_ESTADO_PROYECTO_ERP } from '@/lib/dominio/estados-proyecto'
// Es la misma que trae el fixture `transiciones_proyecto` (par08) y la que valida
// `actualizarEstadoProyectoAction`. El parámetro sigue siendo la fuente configurable:
// esta matriz es solo el fallback cuando en la base no existe el parámetro o su JSON
// quedó vacío/roto — sin este fallback el proyecto quedaba congelado en `activa`
// (Lead) para siempre porque el header no tenía ningún destino que ofrecer.
export const TRANSICIONES_PROYECTO_DEFAULT: Record<string, string[]> = {
  activa: ['enviada', 'perdida', 'cancelada'],
  enviada: ['activa', 'negociacion', 'en_contrato', 'perdida', 'cancelada'],
  negociacion: ['en_contrato', 'enviada', 'perdida', 'cancelada'],
  en_contrato: ['pre_produccion', 'retoma', 'negociacion', 'perdida', 'cancelada'],
  retoma: ['en_contrato', 'pre_produccion', 'perdida', 'cancelada'],
  pre_produccion: ['produccion', 'retoma', 'cancelada'],
  produccion: ['entregado', 'retoma', 'pre_produccion', 'cancelada'],
  entregado: ['produccion', 'perdida', 'cancelada'],
  perdida: [],
  cancelada: [],
}

function esMatrizValida(valor: unknown): valor is Record<string, string[]> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return false
  const entradas = Object.entries(valor as Record<string, unknown>)
  if (entradas.length === 0) return false
  return entradas.every(
    ([, destinos]) => Array.isArray(destinos) && destinos.every((d) => typeof d === 'string')
  )
}

/**
 * Normaliza el valor del parámetro `transiciones_proyecto` (JSON string u objeto).
 * Devuelve `null` si no es una matriz usable, para que el llamador caiga en la
 * matriz por defecto en vez de dejar el proyecto sin ninguna transición.
 */
export function normalizarMatrizTransicionesProyecto(valor: unknown): Record<string, string[]> | null {
  if (typeof valor === 'string') {
    if (!valor.trim()) return null
    try {
      return normalizarMatrizTransicionesProyecto(JSON.parse(valor))
    } catch {
      return null
    }
  }
  return esMatrizValida(valor) ? valor : null
}

/** Destinos válidos desde `estadoActual`: parámetro si define ese estado, default si no.
 *  Un `[]` explícito en el parámetro se respeta (estado terminal); solo se cae al default
 *  cuando el parámetro no trae NINGUNA regla para ese estado (matriz ausente o incompleta). */
export function destinosProyectoValidos(estadoActual: string, valorParametro: unknown): string[] {
  const matriz = normalizarMatrizTransicionesProyecto(valorParametro)
  const propios = matriz?.[estadoActual]
  if (propios !== undefined) return propios
  return TRANSICIONES_PROYECTO_DEFAULT[estadoActual] ?? []
}

// Macro-fase de cada estado del proyecto. Regla de la UI de comercial: un proyecto solo puede
// pasar a un destino de su misma macro-fase o de una macro-fase adyacente (ver abajo).
export type MacroFase = 'pre_venta' | 'cotizacion' | 'produccion' | 'instalacion' | 'post_venta'

export const MACRO_FASE_POR_ESTADO: Record<string, MacroFase> = {
  activa: 'pre_venta',
  enviada: 'cotizacion',
  negociacion: 'cotizacion',
  en_contrato: 'cotizacion',
  retoma: 'cotizacion',
  pre_produccion: 'produccion',
  produccion: 'produccion',
  entregado: 'instalacion',
  perdida: 'post_venta',
  cancelada: 'post_venta',
}

// Orden de macro-fases para validar adyacencia
export const ORDEN_MACRO_FASES: MacroFase[] = ['pre_venta', 'cotizacion', 'produccion', 'instalacion', 'post_venta']

// Verifica si dos macro-fases son adyacentes (diferencia de 1 en el orden)
export function sonMacrosAdyacentes(a: MacroFase, b: MacroFase): boolean {
  const idxA = ORDEN_MACRO_FASES.indexOf(a)
  const idxB = ORDEN_MACRO_FASES.indexOf(b)
  if (idxA === -1 || idxB === -1) return false
  return Math.abs(idxA - idxB) <= 1
}

// Valida si una transición es válida según macro-fases
export function esTransicionValidaMacroFase(estadoActual: string, estadoDestino: string): boolean {
  const macroActual = MACRO_FASE_POR_ESTADO[estadoActual]
  const macroDestino = MACRO_FASE_POR_ESTADO[estadoDestino]
  if (!macroActual || !macroDestino) return false
  return macroActual === macroDestino || sonMacrosAdyacentes(macroActual, macroDestino)
}

/** Resultado de cambiar el estado de un proyecto. Una transición rechazada NO es un `null`
 *  silencioso: trae el motivo para que la UI lo muestre. */
export type ResultadoCambioEstadoProyecto<P> =
  | { ok: true; proyecto: P }
  | { ok: false; motivo: string }

/**
 * Tramo de producción/instalación. La matriz comercial (parámetro `transiciones_proyecto`) solo modela
 * activa→entregado; los estados de producción los mueven los gates de f3/f5 (schema → aprobado_compras,
 * iniciar instalación, marcar instalada, firmar acta). Estas aristas son las que esas rutas ejecutan hoy.
 * Una transición es válida si la matriz comercial O este tramo la permiten.
 * `desarrollo → aprobado_compras` es la arista real del veredicto de schema: P18 exige estado `desarrollo`
 * (lib/modules/f3/gates.ts). `armado → en_instalacion` es la de iniciar instalación: P24 exige estado `armado`
 * (lib/modules/f4f5f6/gates.ts). Sin ellas, esos flujos quedaban bloqueados.
 * PENDIENTE DE CONFIRMAR por el Supervisor: el orden exacto de origen de aprobado_compras.
 */
export const TRANSICIONES_TRAMO_PRODUCCION: Record<string, string[]> = {
  desarrollo: ['aprobado_compras'],
  armado: ['en_instalacion'],
  en_contrato: ['aprobado_compras'],
  retoma: ['aprobado_compras'],
  pre_produccion: ['aprobado_compras'],
  aprobado_compras: ['produccion', 'cancelada'],
  produccion: ['en_instalacion'],
  en_instalacion: ['instalado', 'cancelada'],
  instalado: ['entregado', 'cancelada'],
}

export type ResultadoValidacionTransicion = { ok: true } | { ok: false; motivo: string }

/**
 * Valida un cambio de estado de proyecto contra la matriz configurada (parámetro, o default) y el tramo de
 * producción. No escribe nada: el llamador aborta su transacción si el resultado es `ok: false`.
 */
export function validarCambioEstadoProyecto(
  estadoActual: string,
  estadoDestino: string,
  valorParametro: unknown,
): ResultadoValidacionTransicion {
  const etiqueta = (e: string) => ETIQUETA_ESTADO_PROYECTO_ERP[e] ?? e
  if (estadoActual === estadoDestino) {
    return { ok: false, motivo: `La cotización ya está en ${etiqueta(estadoDestino)}.` }
  }
  const permitidos = [
    ...destinosProyectoValidos(estadoActual, valorParametro),
    ...(TRANSICIONES_TRAMO_PRODUCCION[estadoActual] ?? []),
  ]
  if (permitidos.includes(estadoDestino)) return { ok: true }
  return {
    ok: false,
    motivo: `No se puede pasar de ${etiqueta(estadoActual)} a ${etiqueta(estadoDestino)}.`,
  }
}
