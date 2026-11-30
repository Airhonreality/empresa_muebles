// lib/mcp/limites.ts
// Límites del servidor MCP (t-200 §6.4). Constantes fijas: no son configurables desde la base.
import { MAX_CARACTERES_RESULTADO, MAX_ELEMENTOS_RESULTADO, acotarElementos } from '../ops/limites'

/** Llamadas a herramientas MCP por petición HTTP del cliente (la misma regla del bucle del chat). */
export const MAX_LLAMADAS_POR_PETICION = 8
/** Peticiones HTTP máximas por token y minuto (D-G). La petición 61 del mismo minuto responde 429. */
export const LIMITE_PETICIONES_POR_MINUTO = 60
/** Elementos máximos de cualquier lista de un resultado de lectura. */
export { MAX_CARACTERES_RESULTADO, MAX_ELEMENTOS_RESULTADO, acotarElementos }

/** Inicio del minuto que contiene `ahora`: es la clave de la ventana del límite. */
export function ventanaDeMinuto(ahora: Date): Date {
  return new Date(Math.floor(ahora.getTime() / 60_000) * 60_000)
}

/** Segundos hasta que empieza la siguiente ventana (valor de Retry-After). Siempre al menos 1. */
export function segundosHastaSiguienteVentana(ahora: Date): number {
  const restante = ventanaDeMinuto(ahora).getTime() + 60_000 - ahora.getTime()
  return Math.max(1, Math.ceil(restante / 1000))
}

/** Contador por token y ventana. Implementación real: INSERT ... ON CONFLICT DO UPDATE (repositorio-tokens.ts). */
export interface RepositorioLimiteMcp {
  /** Suma una petición a la ventana y devuelve el conteo resultante (incluida esta petición). */
  incrementar(tokenId: string, ventana: Date): Promise<number>
}
