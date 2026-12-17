// lib/asistente/ruta.ts
// Manejadores HTTP del asistente, sin Next.js: reciben la sesión y las dependencias ya resueltas y
// devuelven { status, body }. Las rutas de app/api/asistente/** solo leen la cookie y delegan acá.
// Reglas: nada de claves, prompts de sistema ni trazas en el cuerpo de respuesta. Los errores
// inesperados responden 500 genérico y solo registran nombre y código en el servidor.
import { z } from 'zod'
import type { SesionEmpleado } from '../auth/session'
import { ErrorConfiguracionIncompleta, ErrorTopesNoConfigurados } from './bucle'
import { ErrorConfiguracionInvalida } from './configuracion-guardada'
import { ErrorSinClavesDisponibles } from './claves'
import { codigoPg } from '../ops/errores'
import { ErrorConversacionNoEncontrada, type ResultadoAtencion } from './servicio'
import type { ProveedorAsistente } from './modelo'
import { ErrorCatalogoNoDisponible, PROVEEDORES_CON_CATALOGO, type CatalogoModelos, type ModeloCatalogo, type ProveedorConCatalogo } from './catalogo-modelos'
import { herramientasHabilitables as herramientasDelRegistro } from '../ops/adaptadores/comun'
import { esquemaConfiguracion, type ConfiguracionAsistenteCuerpo } from './configuracion-esquema'
import { CLAVE_MIN_CARACTERES, ETIQUETA_MAX_CARACTERES, PROVEEDORES_CONFIGURABLES } from './opciones-configuracion'
import { MENSAJE_PRUEBA, probarClave, type ResultadoPruebaClave } from './proveedor-clave'

export interface Respuesta {
  status: number
  body: Record<string, unknown>
}

export const MENSAJE_SIN_BASE = 'Asistente pendiente de activación de base de datos'
const MENSAJE_GENERICO = 'No se pudo completar la solicitud del asistente.'
const MENSAJE_SIN_SESION = 'Inicia sesión en el ERP para usar el asistente.'
const NOMBRE_PROVEEDOR: Record<string, string> = { openrouter: 'OpenRouter', anthropic: 'Anthropic', google: 'Google' }
const MENSAJE_SOLO_ADMIN = 'Solo un administrador puede cambiar la configuración del asistente.'


export function esAdmin(sesion: SesionEmpleado): boolean {
  return sesion.rol === 'admin'
}

/** Convierte un error en respuesta HTTP. Nunca expone el mensaje de errores no previstos. */
export function respuestaDeError(err: unknown, registrar: (texto: string) => void = (t) => console.error(t)): Respuesta {
  if (err instanceof ErrorConversacionNoEncontrada) return { status: 404, body: { error: err.message } }
  if (err instanceof ErrorTopesNoConfigurados) return { status: 409, body: { error: err.message } }
  if (err instanceof ErrorConfiguracionIncompleta) return { status: 409, body: { error: err.message } }
  if (err instanceof ErrorConfiguracionInvalida) return { status: 409, body: { error: err.message } }
  if (err instanceof ErrorSinClavesDisponibles) return { status: 503, body: { error: err.message } }
  if (codigoPg(err) === '42P01') return { status: 503, body: { error: MENSAJE_SIN_BASE } }
  const nombre = err instanceof Error ? err.name : 'desconocido'
  const codigo = codigoPg(err) ?? 'sin_codigo'
  registrar(`[asistente] error no previsto: ${nombre} (${codigo})`)
  return { status: 500, body: { error: MENSAJE_GENERICO } }
}

// ── Turno de chat ───────────────────────────────────────────────────

const esquemaTurno = z.object({
  mensaje: z
    .string()
    .trim()
    .min(1, 'Escribe un mensaje')
    .max(4000, 'El mensaje no puede superar 4.000 caracteres'),
  conversacionId: z.string().uuid('conversacionId inválido').optional(),
})

export type Atender = (p: { usuario: SesionEmpleado; conversacionId?: string; mensaje: string }) => Promise<ResultadoAtencion>

export async function turnoHttp(sesion: SesionEmpleado | null, cuerpo: unknown, atender: Atender): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  const validada = esquemaTurno.safeParse(cuerpo)
  if (!validada.success) {
    return { status: 400, body: { error: validada.error.issues[0]?.message ?? 'Cuerpo inválido' } }
  }
  try {
    const r = await atender({ usuario: sesion, conversacionId: validada.data.conversacionId, mensaje: validada.data.mensaje })
    return {
      status: 200,
      body: {
        respuesta: r.respuesta,
        conversacionId: r.conversacionId,
        ...(r.alerta ? { alerta: r.alerta } : {}),
        ...(r.propuestas ? { propuestas: r.propuestas } : {}),
      },
    }
  } catch (err) {
    return respuestaDeError(err)
  }
}

// ── Historial ───────────────────────────────────────────────────────

export async function listarConversacionesHttp(
  sesion: SesionEmpleado | null,
  listar: (usuarioId: string) => Promise<unknown>,
): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  try {
    return { status: 200, body: { conversaciones: await listar(sesion.usuarioId) } }
  } catch (err) {
    return respuestaDeError(err)
  }
}

export async function detalleConversacionHttp(
  sesion: SesionEmpleado | null,
  conversacionId: string,
  detalle: (conversacionId: string, usuarioId: string) => Promise<unknown>,
): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!z.string().uuid().safeParse(conversacionId).success) return { status: 400, body: { error: 'conversacionId inválido' } }
  try {
    const d = await detalle(conversacionId, sesion.usuarioId)
    if (d === null) return { status: 404, body: { error: 'Conversación no encontrada' } }
    return { status: 200, body: d as Record<string, unknown> }
  } catch (err) {
    return respuestaDeError(err)
  }
}

// ── Propuestas ──────────────────────────────────────────────────────

// ── Configuración (solo admin, verificado aquí y no solo en la UI) ──

/** Claves de configuracion_asistente que escribe el panel. `precios` lo deriva el servidor del catálogo. */
export type ClaveConfiguracion =
  | 'modelo'
  | 'precios'
  | 'topes'
  | 'temperatura'
  | 'maxTokensRespuesta'
  | 'pasosMaximos'
  | 'herramientasHabilitadas'
  | 'topes_movimientos'

export interface DepsConfiguracion {
  leer: () => Promise<unknown>
  guardar: (clave: ClaveConfiguracion, valor: unknown, usuarioId: string) => Promise<void>
  /** Modelos vigentes del proveedor (S2). Lanza ErrorCatalogoNoDisponible si no se pueden consultar. */
  modelos: (proveedor: ProveedorConCatalogo) => Promise<ModeloCatalogo[]>
  /** Operaciones que la sesión puede habilitar (S4), desde el registro de lib/ops. Ya filtradas por permiso. */
  herramientas: (sesion: SesionEmpleado) => ReturnType<typeof herramientasDelRegistro>
  /** Proveedores que tienen al menos una clave utilizable (activa o enfriada). Un modelo sin clave no se guarda. */
  proveedoresConClave: () => Promise<string[]>
}

function herramientasHabilitables(sesion: SesionEmpleado, deps: DepsConfiguracion) {
  return deps.herramientas(sesion)
}

export async function leerConfiguracionHttp(sesion: SesionEmpleado | null, deps: DepsConfiguracion): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  try {
    const base = (await deps.leer()) as Record<string, unknown>
    return {
      status: 200,
      body: { configuracion: { ...base, herramientasDisponibles: herramientasHabilitables(sesion, deps) } },
    }
  } catch (err) {
    return respuestaDeError(err)
  }
}

/** Mapea el cuerpo validado (nombres de la UI) a las claves guardadas en configuracion_asistente. */
function valoresAGuardar(v: ConfiguracionAsistenteCuerpo): Array<[ClaveConfiguracion, unknown]> {
  return [
    ['modelo', { proveedor: v.proveedor, modelo: v.modelo }],
    ['temperatura', v.temperatura],
    ['maxTokensRespuesta', v.maxTokensRespuesta],
    ['pasosMaximos', v.pasosMaximos],
    ['topes', { usuarioDiaUsd: v.topeDiarioUsuarioUsd, globalDiaUsd: v.topeDiarioGlobalUsd, alertaFraccion: v.alertaFraccion }],
    ['herramientasHabilitadas', v.herramientasHabilitadas],
  ]
}

export async function guardarConfiguracionHttp(
  sesion: SesionEmpleado | null,
  cuerpo: unknown,
  deps: DepsConfiguracion,
): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  const validada = esquemaConfiguracion.safeParse(cuerpo)
  if (!validada.success) return { status: 400, body: { error: validada.error.issues[0]?.message ?? 'Cuerpo inválido' } }
  const v = validada.data
  try {
    // S2: el modelo debe existir en el catálogo vigente del proveedor. Sus precios salen de ahí, no del formulario.
    let modelos: ModeloCatalogo[]
    try {
      modelos = await deps.modelos(v.proveedor)
    } catch (err) {
      if (err instanceof ErrorCatalogoNoDisponible) {
        return { status: 503, body: { error: 'No se pudo verificar el modelo: el catálogo del proveedor no responde. Intenta de nuevo.' } }
      }
      throw err
    }
    const modelo = modelos.find((m) => m.id === v.modelo)
    if (!modelo) return { status: 400, body: { error: 'Modelo no disponible para este proveedor' } }

    // Un modelo sin clave del mismo proveedor dejaría el asistente bloqueado en silencio: se rechaza aquí.
    const conClave = await deps.proveedoresConClave()
    if (!conClave.includes(v.proveedor)) {
      return { status: 409, body: { error: `Agrega una clave activa de ${NOMBRE_PROVEEDOR[v.proveedor]} antes de guardar el modelo.` } }
    }

    // S4: cada herramienta debe existir en el registro y estar permitida para quien configura.
    const permitidas = new Set(herramientasHabilitables(sesion, deps).map((h) => h.nombre))
    const noValida = v.herramientasHabilitadas.find((id) => !permitidas.has(id))
    if (noValida !== undefined) return { status: 400, body: { error: `Herramienta no disponible: ${noValida}` } }

    const valores = valoresAGuardar(v)
    if (v.topesMovimientos !== undefined) valores.push(['topes_movimientos', v.topesMovimientos])
    valores.push(['precios', { entradaPorMillon: modelo.precioPor1MEntradaUsd, salidaPorMillon: modelo.precioPor1MSalidaUsd }])
    for (const [clave, valor] of valores) {
      await deps.guardar(clave, valor, sesion.usuarioId)
    }
    return { status: 200, body: { ok: true } }
  } catch (err) {
    return respuestaDeError(err)
  }
}

export interface DepsClaves {
  cifrar: (texto: string) => string
  agregar: (p: { proveedor: ProveedorAsistente; etiqueta: string; claveCifrada: string; ultimos4: string }) => Promise<{
    id: string
    ultimos4: string
    orden: number
  }>
  eliminar: (id: string) => Promise<boolean>
}

const esquemaClaveNueva = z.object({
  // Solo proveedores con catálogo y uso verificados. Anthropic/Google se aceptarían sin poder usarse.
  proveedor: z.enum(PROVEEDORES_CONFIGURABLES),
  etiqueta: z.string().trim().max(ETIQUETA_MAX_CARACTERES, `La etiqueta no puede superar ${ETIQUETA_MAX_CARACTERES} caracteres`).default(''),
  clave: z.string().trim().min(CLAVE_MIN_CARACTERES, `La clave debe tener al menos ${CLAVE_MIN_CARACTERES} caracteres`).max(400),
})

/** Agrega una clave. La respuesta solo trae los últimos 4 caracteres; la clave nunca vuelve. */
export async function agregarClaveHttp(sesion: SesionEmpleado | null, cuerpo: unknown, deps: DepsClaves): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  const validada = esquemaClaveNueva.safeParse(cuerpo)
  if (!validada.success) return { status: 400, body: { error: validada.error.issues[0]?.message ?? 'Cuerpo inválido' } }
  const { proveedor, etiqueta, clave } = validada.data
  try {
    const creada = await deps.agregar({
      proveedor,
      etiqueta,
      claveCifrada: deps.cifrar(clave),
      ultimos4: clave.slice(-4),
    })
    return { status: 201, body: { clave: { id: creada.id, proveedor, etiqueta, ultimos4: creada.ultimos4, orden: creada.orden } } }
  } catch (err) {
    return respuestaDeError(err)
  }
}

export async function eliminarClaveHttp(sesion: SesionEmpleado | null, id: string, deps: DepsClaves): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  if (!z.string().uuid().safeParse(id).success) return { status: 400, body: { error: 'id inválido' } }
  try {
    const ok = await deps.eliminar(id)
    return ok ? { status: 200, body: { ok: true } } : { status: 404, body: { error: 'Clave no encontrada' } }
  } catch (err) {
    return respuestaDeError(err)
  }
}

// ── Catálogo de modelos por proveedor (solo admin) ──────────────────

export interface DepsCatalogoHttp {
  /** Catálogo del proveedor (solo los que tienen listado; ver PROVEEDORES_CON_CATALOGO). */
  catalogo: (proveedor: ProveedorConCatalogo) => CatalogoModelos
}

/** Lista de modelos con herramientas. Si el proveedor no responde, 503 con el último resultado conocido. */
export async function catalogoModelosHttp(
  sesion: SesionEmpleado | null,
  proveedor: string,
  deps: DepsCatalogoHttp,
): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  const validado = z.enum(PROVEEDORES_CON_CATALOGO).safeParse(proveedor)
  if (!validado.success) return { status: 400, body: { error: 'Proveedor sin catálogo de modelos' } }
  const catalogo = deps.catalogo(validado.data)
  try {
    return { status: 200, body: { proveedor: validado.data, modelos: await catalogo.listar() } }
  } catch (err) {
    if (err instanceof ErrorCatalogoNoDisponible) {
      return {
        status: 503,
        body: { error: err.message, modelos: catalogo.ultimoConocido() ?? [] },
      }
    }
    return respuestaDeError(err)
  }
}

// ── Prueba de clave antes de guardarla (solo admin, no escribe nada) ─

export interface DepsPruebaClave {
  probar: (proveedor: ProveedorAsistente, clave: string) => Promise<ResultadoPruebaClave>
}

const esquemaPruebaClave = z.object({
  proveedor: z.enum(PROVEEDORES_CONFIGURABLES),
  clave: z.string().trim().min(CLAVE_MIN_CARACTERES, `La clave debe tener al menos ${CLAVE_MIN_CARACTERES} caracteres`).max(400),
})

/** Responde si el proveedor acepta la clave. Nunca guarda la clave ni la devuelve en la respuesta. */
export async function probarClaveHttp(sesion: SesionEmpleado | null, cuerpo: unknown, deps: DepsPruebaClave): Promise<Respuesta> {
  if (!sesion) return { status: 401, body: { error: MENSAJE_SIN_SESION } }
  if (!esAdmin(sesion)) return { status: 403, body: { error: MENSAJE_SOLO_ADMIN } }
  const validada = esquemaPruebaClave.safeParse(cuerpo)
  if (!validada.success) return { status: 400, body: { error: validada.error.issues[0]?.message ?? 'Cuerpo inválido' } }
  try {
    const resultado = await deps.probar(validada.data.proveedor, validada.data.clave)
    return { status: 200, body: { resultado, mensaje: MENSAJE_PRUEBA[resultado] } }
  } catch (err) {
    return respuestaDeError(err)
  }
}

/** Dependencia real de la prueba: consulta al proveedor. La clave viaja solo en la cabecera de esa llamada. */
export const probarClaveProduccion: DepsPruebaClave['probar'] = (proveedor, clave) => probarClave(proveedor, clave)
