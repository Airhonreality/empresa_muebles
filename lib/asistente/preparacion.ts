// lib/asistente/preparacion.ts
// Diagnóstico de preparación del asistente: ¿puede un turno de chat empezar ahora mismo y, si no,
// qué paso del asistente de configuración lo resuelve?
// Es la MISMA regla que aplican cargarConfiguracion (repositorio.ts), validarConfiguracionGuardada
// (configuracion-guardada.ts) y ejecutarConRotacion (claves.ts), expresada como datos para la UI.
// Lógica pura + manejador HTTP con dependencias inyectadas (sin db): se prueba con `tsx` sin Neon.
// Reglas: nunca devuelve claves, valores de configuración ni trazas. Solo códigos y textos fijos.
import type { SesionEmpleado } from '../auth/session'

/** Forma mínima de leerConfiguracionAdmin(). Se declara aquí para no importar repositorio.ts (db). */
export interface ConfiguracionLeidaPreparacion {
  modelo: { proveedor: string; modelo: string } | null
  temperatura: unknown
  maxTokensRespuesta: unknown
  pasosMaximos: unknown
  topes: unknown
  topesMovimientos: unknown
  precios: unknown
  claves: Array<{ proveedor: string; estado: string }>
}

/** Pasos del asistente de configuración, en el orden en que se muestran. */
export type PasoConfiguracion = 'proveedor' | 'modelo' | 'limites'

export type CodigoPreparacion =
  | 'sin_clave'
  | 'clave_otro_proveedor'
  | 'sin_modelo'
  | 'sin_parametros'
  | 'sin_topes'
  | 'sin_topes_movimientos'

export interface ItemPreparacion {
  codigo: CodigoPreparacion
  paso: PasoConfiguracion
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

  const claveUtil = (proveedor: string) => c.claves.some((k) => k.proveedor === proveedor && ESTADOS_UTILES.has(k.estado))
  const hayClaveUtil = c.claves.some((k) => ESTADOS_UTILES.has(k.estado))

  // 1) Sin ninguna clave útil, nada puede responder: es el primer paso.
  if (!hayClaveUtil) {
    bloqueos.push({ codigo: 'sin_clave', paso: 'proveedor', texto: 'Agrega una clave de proveedor activa.' })
  }
  // 2) Modelo elegido y guardado (con precios, que salen del catálogo al guardar).
  if (c.modelo === null || c.precios === null || c.precios === undefined) {
    bloqueos.push({ codigo: 'sin_modelo', paso: 'modelo', texto: 'Elige y guarda el modelo.' })
  } else if (hayClaveUtil && !claveUtil(c.modelo.proveedor)) {
    // 3) Hay claves, pero ninguna del proveedor del modelo: el turno fallaría con "sin claves disponibles".
    bloqueos.push({
      codigo: 'clave_otro_proveedor',
      paso: 'proveedor',
      texto: `Agrega una clave activa de ${nombreProveedor(c.modelo.proveedor)}. El modelo elegido la necesita.`,
    })
  }
  if (c.temperatura === null || c.maxTokensRespuesta === null || c.pasosMaximos === null) {
    bloqueos.push({ codigo: 'sin_parametros', paso: 'limites', texto: 'Faltan parámetros del modelo (temperatura, tokens de respuesta o pasos).' })
  }
  if (c.topes === null || c.topes === undefined) {
    bloqueos.push({ codigo: 'sin_topes', paso: 'limites', texto: 'Define el tope de gasto diario. Sin tope, el asistente no llama al modelo.' })
  }
  if (c.topesMovimientos === null || c.topesMovimientos === undefined) {
    avisos.push({
      codigo: 'sin_topes_movimientos',
      paso: 'limites',
      texto: 'Sin tope de movimientos y lote: el asistente no podrá registrar movimientos ni lotes.',
    })
  }

  return { listo: bloqueos.length === 0, bloqueos, avisos }
}

function nombreProveedor(proveedor: string): string {
  return proveedor === 'openrouter' ? 'OpenRouter' : proveedor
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
