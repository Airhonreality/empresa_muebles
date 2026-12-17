// Lógica pura del asistente de configuración (sin React). Se prueba con `tsx`.
// Cada paso valida SUS campos antes de dejar avanzar; el guardado final vuelve a validar todo en el servidor.
// Los mensajes de error son accionables: dicen qué elegir, no solo qué está mal.
import { OPCIONES, type FormularioConfiguracion, type ModeloLista } from './configuracion-formulario'
import { CLAVE_MIN_CARACTERES } from '@/lib/asistente/opciones-configuracion'

export type Paso = 'proveedor' | 'modelo' | 'limites' | 'revision'

export const PASOS: ReadonlyArray<{ id: Paso; titulo: string; ayuda: string }> = [
  { id: 'proveedor', titulo: 'Proveedor y clave', ayuda: 'Conecta la cuenta que pagará las respuestas.' },
  { id: 'modelo', titulo: 'Modelo', ayuda: 'Elige qué modelo responde. Los precios vienen del catálogo.' },
  { id: 'limites', titulo: 'Límites y herramientas', ayuda: 'Cuánto puede gastar, qué puede hacer y hasta dónde.' },
  { id: 'revision', titulo: 'Revisar y activar', ayuda: 'Confirma los cambios. El asistente se activa al guardar.' },
]

/** Campos de límites con su mensaje de "falta elegir". Orden = orden de aparición en pantalla. */
export const CAMPOS_LIMITES = [
  'temperatura',
  'maxTokensRespuesta',
  'pasosMaximos',
  'topeDiarioUsuarioUsd',
  'topeDiarioGlobalUsd',
  'alertaFraccion',
  'topesMovimientoPesos',
  'topesLotePesos',
] as const
export type CampoLimite = (typeof CAMPOS_LIMITES)[number]

const FALTA: Record<CampoLimite, string> = {
  temperatura: 'Elige la temperatura',
  maxTokensRespuesta: 'Elige el máximo de tokens por respuesta',
  pasosMaximos: 'Elige cuántos pasos puede encadenar en un turno',
  topeDiarioUsuarioUsd: 'Elige el tope diario por usuario',
  topeDiarioGlobalUsd: 'Elige el tope diario global',
  alertaFraccion: 'Elige a qué porcentaje del tope avisar',
  topesMovimientoPesos: 'Elige el tope por movimiento',
  topesLotePesos: 'Elige el tope por lote',
}

export const MENSAJE_GLOBAL_MENOR = 'El tope global debe ser igual o mayor que el tope por usuario'
export const MENSAJE_LOTE_MENOR = 'El tope por lote debe ser igual o mayor que el tope por movimiento'

/** Clave utilizable de un proveedor: activa o en pausa por límite (vuelve sola). */
export interface ClaveUI {
  id: string
  proveedor: string
  etiqueta: string
  ultimos4: string
  estado: string
}

export function tieneClaveUtil(claves: ClaveUI[], proveedor: string): boolean {
  return claves.some((c) => c.proveedor === proveedor && (c.estado === 'activa' || c.estado === 'enfriada'))
}

/** Errores del paso proveedor. Vacío = el paso está completo. */
export function erroresProveedor(f: FormularioConfiguracion, claves: ClaveUI[]): string[] {
  const errores: string[] = []
  if (f.proveedor !== 'openrouter') errores.push('Elige un proveedor disponible')
  if (!tieneClaveUtil(claves, f.proveedor)) errores.push('Agrega y prueba una clave activa de OpenRouter')
  return errores
}

/** Errores del paso modelo. Si el catálogo no cargó, no se puede validar el modelo. */
export function erroresModelo(f: FormularioConfiguracion, modelos: ModeloLista[] | null): string[] {
  if (!f.modelo) return ['Elige un modelo de la lista']
  if (!modelos?.some((m) => m.id === f.modelo)) return ['El modelo elegido no está en el catálogo. Elige otro de la lista.']
  return []
}

/** Errores por campo del paso límites (incluye reglas cruzadas: global ≥ usuario, lote ≥ movimiento). */
export function erroresLimites(f: FormularioConfiguracion): Partial<Record<CampoLimite, string>> {
  const errores: Partial<Record<CampoLimite, string>> = {}
  for (const campo of CAMPOS_LIMITES) {
    if (!(OPCIONES[campo] as readonly number[]).some((o) => String(o) === f[campo])) errores[campo] = FALTA[campo]
  }
  if (!errores.topeDiarioUsuarioUsd && !errores.topeDiarioGlobalUsd && Number(f.topeDiarioGlobalUsd) < Number(f.topeDiarioUsuarioUsd)) {
    errores.topeDiarioGlobalUsd = MENSAJE_GLOBAL_MENOR
  }
  if (!errores.topesMovimientoPesos && !errores.topesLotePesos && Number(f.topesLotePesos) < Number(f.topesMovimientoPesos)) {
    errores.topesLotePesos = MENSAJE_LOTE_MENOR
  }
  return errores
}

/** Estado de cada paso para el indicador. `visitado` evita marcar error en pasos que el usuario no tocó. */
export type EstadoPaso = 'completo' | 'pendiente' | 'con_errores'

export function estadoDePaso(errores: string[] | Record<string, string | undefined>, tocado: boolean): EstadoPaso {
  const cuenta = Array.isArray(errores) ? errores.length : Object.values(errores).filter(Boolean).length
  if (cuenta === 0) return 'completo'
  return tocado ? 'con_errores' : 'pendiente'
}

/** Qué paso resuelve un error del servidor (para llevar al administrador al lugar correcto). */
export function pasoDeErrorServidor(mensaje: string): Paso {
  if (/clave/i.test(mensaje)) return 'proveedor'
  if (/modelo/i.test(mensaje)) return 'modelo'
  if (/tope|herramienta|parámetro|temperatura|tokens/i.test(mensaje)) return 'limites'
  return 'revision'
}

/** Aviso de alerta en dólares para la vista previa: la fracción del tope diario por usuario. */
export function alertaEnUsd(f: FormularioConfiguracion): number | null {
  const tope = Number(f.topeDiarioUsuarioUsd)
  const fraccion = Number(f.alertaFraccion)
  if (!f.topeDiarioUsuarioUsd || !f.alertaFraccion || !Number.isFinite(tope * fraccion)) return null
  return Math.round(tope * fraccion * 100) / 100
}

/** Paso completo más temprano: a dónde llevar al administrador al abrir la configuración. */
export function primerPasoIncompleto(
  f: FormularioConfiguracion,
  claves: ClaveUI[],
  modelos: ModeloLista[] | null,
): Paso {
  if (erroresProveedor(f, claves).length > 0) return 'proveedor'
  if (erroresModelo(f, modelos).length > 0) return 'modelo'
  if (Object.keys(erroresLimites(f)).length > 0) return 'limites'
  return 'revision'
}

/** Clave nueva: solo se puede guardar si la prueba fue válida para EXACTAMENTE ese texto. */
export function claveLista(clave: string, pruebaValidaPara: string | null): boolean {
  return clave.trim().length >= CLAVE_MIN_CARACTERES && pruebaValidaPara === clave.trim()
}

export const ESTADO_CLAVE_TEXTO: Record<string, string> = {
  activa: 'Activa',
  enfriada: 'En pausa por límite de uso. Vuelve sola.',
  invalida: 'Rechazada por el proveedor. Elimínala y agrega una nueva.',
  desactivada: 'Desactivada',
}
