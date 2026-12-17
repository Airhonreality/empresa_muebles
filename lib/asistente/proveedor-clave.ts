// lib/asistente/proveedor-clave.ts
// Prueba una clave de proveedor ANTES de guardarla. No escribe nada: solo pregunta al proveedor si la
// clave es válida. El resultado tiene tres valores a propósito:
//   - 'valida'           → el proveedor la aceptó (HTTP 200).
//   - 'invalida'         → el proveedor la rechazó (401/403). La UI pide corregirla.
//   - 'no_concluyente'   → red, tiempo de espera o error del proveedor. NO se afirma que la clave sea mala.
// La clave nunca se registra ni se devuelve. Función pura con fetch inyectable (se prueba sin red).
import type { ProveedorAsistente } from './modelo'

export type ResultadoPruebaClave = 'valida' | 'invalida' | 'no_concluyente'

export type FetchPrueba = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; cache: 'no-store' }) => Promise<{ status: number }>

/** Endpoint de consulta de la clave de OpenRouter (documentado: GET /api/v1/auth/key). */
export const URL_PRUEBA_OPENROUTER = process.env.OPENROUTER_PRUEBA_CLAVE_URL_PRUEBA ?? 'https://openrouter.ai/api/v1/auth/key'
const TIMEOUT_PRUEBA_MS = 8000

export async function probarClave(
  proveedor: ProveedorAsistente,
  clave: string,
  fetchPrueba: FetchPrueba = (url, init) => fetch(url, init),
): Promise<ResultadoPruebaClave> {
  if (proveedor !== 'openrouter') return 'no_concluyente'
  try {
    const res = await fetchPrueba(URL_PRUEBA_OPENROUTER, {
      headers: { Authorization: `Bearer ${clave}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_PRUEBA_MS),
      cache: 'no-store',
    })
    if (res.status === 200) return 'valida'
    if (res.status === 401 || res.status === 403) return 'invalida'
    return 'no_concluyente'
  } catch {
    return 'no_concluyente'
  }
}

export const MENSAJE_PRUEBA: Record<ResultadoPruebaClave, string> = {
  valida: 'La clave funciona. Ya puedes guardarla.',
  invalida: 'El proveedor rechazó esta clave. Revísala y vuelve a intentarlo.',
  no_concluyente: 'No se pudo confirmar la clave porque el proveedor no respondió. Intenta de nuevo; no significa que la clave esté mal.',
}
