// lib/asistente/preparacion.ts
// Diagnóstico de preparación del asistente: ¿puede un turno de chat empezar ahora mismo?
// Es la MISMA regla que aplican cargarConfiguracion (repositorio.ts), validarConfiguracionGuardada
// (configuracion-guardada.ts) y ejecutarConRotacion (claves.ts), pero expresada como datos para que la
// UI bloquee el chat ANTES de que el usuario escriba, en vez de fallar al enviar.
// Lógica pura + manejador HTTP con dependencias inyectadas (sin db), así se prueba con `tsx` sin Neon.
// Reglas: nunca devuelve claves, valores de configuración ni trazas. Solo códigos y textos fijos.
import type { SesionEmpleado } from '../auth/session'

/** Forma mínima de leerConfiguracionAdmin(). Se declara aquí para no importar repositorio.ts (db). */
export interface ConfiguracionLeidaPreparacion {
  modelo: unknown
  temperatura: unknown
  maxTokensRespuesta: unknown
  pasosMaximos: unknown
  topes: unknown
  topesMovimientos: unknown
  precios: unknown
  claves: Array<{ estado: string }>
}

export type CodigoPreparacion =
  | 'sin_clave'
  | 'sin_modelo'
  | 'sin_parametros'
  | 'sin_topes'
  | 'sin_topes_movimientos'

export interface ItemPreparacion {
  codigo: CodigoPreparacion
  texto: string
}

export interface DiagnosticoPreparacion {
  /** true solo si un turno de chat puede llegar al modelo. Lo que bloquea el chat va en `bloqueos`. */
  listo: boolean
  bloqueos: ItemPreparacion[]
  /** No impiden chatear, pero sí una función concreta (por ejemplo, registrar movimientos). */
  avisos: ItemPreparacion[]
}

/** Estados de clave que cuentan como disponibles. Una clave 'enfriada' vuelve sola; 'invalida' y 'desactivada' no. */
const ESTADOS_UTILES = new Set(['activa', 'enfriada'])

export function diagnosticarPreparacion(c: ConfiguracionLeidaPreparacion): DiagnosticoPreparacion {
  const bloqueos: ItemPreparacion[] = []
  const avisos: ItemPreparacion[] = []

  if (!c.claves.some((k) => ESTADOS_UTILES.has(k.estado))) {
    bloqueos.push({ codigo: 'sin_clave', texto: 'Agrega una clave de proveedor activa (OpenRouter, Anthropic o Google).' })
  }
  if (c.modelo === null || c.modelo === undefined || c.precios === null || c.precios === undefined) {
    bloqueos.push({ codigo: 'sin_modelo', texto: 'Elige y guarda el modelo.' })
  }
  if (c.temperatura === null || c.maxTokensRespuesta === null || c.pasosMaximos === null) {
    bloqueos.push({ codigo: 'sin_parametros', texto: 'Faltan parámetros del modelo (temperatura, tokens de respuesta o pasos).' })
  }
  if (c.topes === null || c.topes === undefined) {
    bloqueos.push({ codigo: 'sin_topes', texto: 'Define el tope de gasto diario. Sin tope, el asistente no llama al modelo.' })
  }
  if (c.topesMovimientos === null || c.topesMovimientos === undefined) {
    avisos.push({ codigo: 'sin_topes_movimientos', texto: 'Sin tope de movimientos y lote: el asistente no podrá registrar movimientos ni lotes.' })
  }

  return { listo: bloqueos.length === 0, bloqueos, avisos }
}

/**
 * GET /api/asistente/preparacion. Lo puede leer cualquier sesión ERP: solo devuelve códigos y textos fijos,
 * nunca valores de configuración. Así un no-admin ve qué falta (y que debe pedírselo a un admin).
 */
export async function preparacionHttp(
  sesion: SesionEmpleado | null,
  leer: () => Promise<unknown>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!sesion) return { status: 401, body: { error: 'Inicia sesión en el ERP para usar el asistente.' } }
  try {
    const configuracion = (await leer()) as ConfiguracionLeidaPreparacion
    return { status: 200, body: { ...diagnosticarPreparacion(configuracion), puedeConfigurar: sesion.rol === 'admin' } }
  } catch {
    // Sin detalle de error: la causa real (base, permisos) queda en el servidor, no en la respuesta.
    return { status: 503, body: { error: 'No se pudo revisar la configuración del asistente. Intenta de nuevo.' } }
  }
}
