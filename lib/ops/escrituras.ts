// lib/ops/escrituras.ts
// Ciclo de escritura, escrito UNA vez: proponer -> confirmar | cancelar (plan MCP axiomático §3.2).
// Una escritura nunca escribe desde la lectura: proponer guarda una propuesta pendiente de 48 horas.
// Confirmar aplica dentro de una transacción que también contiene la transición pendiente -> ejecutada: si
// `aplicar` falla, la transacción revierte y la propuesta queda `fallida`. Si la revalidación detecta un
// cambio (ErrorRevalidacion), la propuesta vuelve a `pendiente` con los datos y el resumen nuevos.
import { z } from 'zod'
import type { SesionEmpleado } from '../auth/session'
import { puedeEjecutar, type Superficie } from './autorizar'
import { ConfiguracionInvalida, ConflictoEstado, ErrorRevalidacion, NoAutorizado, NoEncontrado, PropuestaNoPendiente, codigoPg } from './errores'
import { registrarProduccion, type RepositorioProcedenciaOps } from './procedencia'
import type { Ejecutor } from './repositorio'
import type { OperacionDefinida, Escritura, ContextoEscritura, ContextoAplicar } from './definir'

/** Horas de vigencia de una propuesta pendiente (decisión del plan: 48 h). */
export const HORAS_VIGENCIA_PROPUESTA = 48

/** Intentos máximos de la transacción de confirmación ante un código repetido (23505). Mismo valor que el asistente anterior. */
export const MAX_INTENTOS_CODIGO = 5

export type EstadoPropuesta = 'pendiente' | 'ejecutada' | 'fallida' | 'cancelada' | 'vencida'

export interface PropuestaOps {
  id: string
  conversacionId: string
  usuarioId: string
  /** Nombre de la operación ("dominio.operacion"). */
  operacion: string
  payload: unknown
  resumen: string
  estado: EstadoPropuesta
  venceEn: Date
}

export interface NuevaPropuesta {
  conversacionId: string
  usuarioId: string
  operacion: string
  payload: unknown
  resumen: string
  venceEn: Date
}

export interface RepositorioPropuestasOps {
  insertar(ex: Ejecutor, p: NuevaPropuesta): Promise<string>
  obtener(ex: Ejecutor, id: string): Promise<PropuestaOps | null>
  /** Cambia el estado SOLO si la fila sigue en `desde`. Devuelve true si cambió. */
  cambiarEstado(ex: Ejecutor, id: string, desde: EstadoPropuesta, nuevo: EstadoPropuesta, cuando: Date): Promise<boolean>
  /** Vuelve una propuesta `pendiente` a sí misma con datos y resumen nuevos (revalidación). Devuelve true si cambió. */
  reabrir(ex: Ejecutor, id: string, payload: unknown, resumen: string): Promise<boolean>
}

export interface DepsEscrituras {
  repo: RepositorioPropuestasOps
  /** Procedencia: `producir` la usa al proponer (cliente duplicado). */
  procedencia: RepositorioProcedenciaOps
  /** Ejecutor fuera de transacción. */
  ex: Ejecutor
  /** Ejecuta `fn` en una transacción. La confirmación aplica dentro de ella. */
  transaccion<T>(fn: (tx: Ejecutor) => Promise<T>): Promise<T>
  ahora: () => Date
  /** Operaciones disponibles: la confirmación busca por nombre la operación que propuso la fila. */
  operaciones: readonly OperacionDefinida[]
}

export interface ResultadoProponer {
  propuestaId: string
  resumen: string
  venceEn: Date
}

type EscrituraDeCualquierEsquema = Escritura<z.ZodType, z.ZodType>

/**
 * Crea una propuesta pendiente. `entrada` ya viene validada por el núcleo (ejecutar).
 * El resumen lo produce la propia operación: el empleado lo lee antes de confirmar.
 */
export async function proponer(
  operacion: EscrituraDeCualquierEsquema,
  entrada: unknown,
  pedido: { usuario: SesionEmpleado; conversacionId: string },
  deps: DepsEscrituras,
): Promise<ResultadoProponer> {
  const ctx: ContextoEscritura = {
    usuario: pedido.usuario,
    ex: deps.ex,
    ahora: deps.ahora,
    producir: async (tipo, valor) => {
      if (!operacion.produce?.includes(tipo)) {
        throw new ConfiguracionInvalida(`Operación "${operacion.nombre}" produce "${tipo}" sin declararlo en produce`)
      }
      await registrarProduccion(pedido.usuario.usuarioId, tipo, valor, { repo: deps.procedencia, ex: deps.ex, ahora: deps.ahora })
    },
  }
  const { resumen, payload } = await operacion.proponer(entrada as never, ctx)
  const venceEn = new Date(deps.ahora().getTime() + HORAS_VIGENCIA_PROPUESTA * 3600_000)
  const propuestaId = await deps.repo.insertar(deps.ex, {
    conversacionId: pedido.conversacionId,
    usuarioId: pedido.usuario.usuarioId,
    operacion: operacion.nombre,
    payload,
    resumen,
    venceEn,
  })
  return { propuestaId, resumen, venceEn }
}

/** Propuesta del usuario. Una propuesta ajena se trata como inexistente: no se revela su estado. */
async function propuestaDelUsuario(id: string, usuario: SesionEmpleado, deps: DepsEscrituras): Promise<PropuestaOps> {
  const p = await deps.repo.obtener(deps.ex, id)
  if (!p || p.usuarioId !== usuario.usuarioId) throw new NoEncontrado('La propuesta no existe.')
  return p
}

function operacionDeLaPropuesta(p: PropuestaOps, deps: DepsEscrituras): EscrituraDeCualquierEsquema {
  const op = deps.operaciones.find((o) => o.nombre === p.operacion)
  if (!op || op.tipo !== 'escritura') throw new ConfiguracionInvalida(`La propuesta apunta a una operación que no es de escritura: ${p.operacion}`)
  return op
}

export interface ResultadoConfirmar {
  propuestaId: string
  estado: EstadoPropuesta
  /** Lo que devolvió `aplicar`. Ausente si la confirmación no ejecutó nada. */
  salida?: unknown
  /** true si la propuesta ya estaba ejecutada: no se volvió a aplicar. */
  sinCambios: boolean
}

/**
 * Confirma y aplica una propuesta. Idempotente: solo una confirmación reclama la transición pendiente ->
 * ejecutada; las demás reciben sinCambios. Vence a las 48 h: una confirmación tardía la marca vencida.
 */
export async function confirmar(
  id: string,
  usuario: SesionEmpleado,
  superficie: Superficie,
  deps: DepsEscrituras,
): Promise<ResultadoConfirmar> {
  const p = await propuestaDelUsuario(id, usuario, deps)
  const op = operacionDeLaPropuesta(p, deps)
  if (!puedeEjecutar(usuario, op, superficie)) {
    if (!op.superficies.includes(superficie)) throw new NoEncontrado('La propuesta no existe.')
    throw new NoAutorizado(op.permiso)
  }

  if (p.estado === 'ejecutada') return { propuestaId: id, estado: 'ejecutada', sinCambios: true }
  if (p.estado !== 'pendiente') throw new PropuestaNoPendiente(`La propuesta está ${p.estado}; no se puede confirmar.`)

  const ahora = deps.ahora()
  if (ahora.getTime() >= p.venceEn.getTime()) {
    await deps.repo.cambiarEstado(deps.ex, id, 'pendiente', 'vencida', ahora)
    throw new PropuestaNoPendiente('La propuesta venció. Vuelve a pedirla.')
  }

  const ctxAplicar: ContextoAplicar = { usuario, ahora: deps.ahora }
  const intentar = () =>
    deps.transaccion(async (tx) => {
      const ok = await deps.repo.cambiarEstado(tx, id, 'pendiente', 'ejecutada', ahora)
      if (!ok) return null
      const salida = await op.aplicar(p.payload, tx, ctxAplicar)
      return { salida }
    })

  let reclamada: { salida: unknown } | null
  try {
    reclamada = await reintentar(op, intentar)
  } catch (error) {
    if (error instanceof ErrorRevalidacion) {
      // La transacción ya revirtió: la propuesta sigue pendiente. Se guardan los datos y el resumen nuevos.
      await deps.repo.reabrir(deps.ex, id, error.datosNuevos, error.resumenNuevo)
      throw error
    }
    // La transacción ya revirtió: la propuesta vuelve a pendiente. Se marca fallida solo si sigue así.
    await deps.repo.cambiarEstado(deps.ex, id, 'pendiente', 'fallida', deps.ahora()).catch(() => false)
    throw error
  }

  if (reclamada === null) {
    const actual = await deps.repo.obtener(deps.ex, id)
    if (actual?.estado === 'ejecutada') return { propuestaId: id, estado: 'ejecutada', sinCambios: true }
    throw new ConflictoEstado(`La propuesta cambió mientras se confirmaba (estado ${actual?.estado ?? 'desconocido'}).`)
  }
  return { propuestaId: id, estado: 'ejecutada', salida: reclamada.salida, sinCambios: false }
}

/** Reintenta la transacción completa solo si la operación lo declara y Postgres devuelve un código repetido (23505). */
async function reintentar<T>(op: EscrituraDeCualquierEsquema, intentar: () => Promise<T>): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      return await intentar()
    } catch (error) {
      if (op.reintentaCodigoRepetido && codigoPg(error) === '23505' && intento < MAX_INTENTOS_CODIGO) continue
      throw error
    }
  }
}

/** Cancela una propuesta pendiente. Cancelar dos veces no hace nada. Una ejecutada no se cancela. */
export async function cancelar(id: string, usuario: SesionEmpleado, deps: DepsEscrituras): Promise<{ propuestaId: string; estado: EstadoPropuesta; sinCambios: boolean }> {
  const p = await propuestaDelUsuario(id, usuario, deps)
  if (p.estado === 'cancelada') return { propuestaId: id, estado: 'cancelada', sinCambios: true }
  if (p.estado !== 'pendiente') throw new ConflictoEstado(`La propuesta está ${p.estado}; no se puede cancelar.`)
  const cambiada = await deps.repo.cambiarEstado(deps.ex, id, 'pendiente', 'cancelada', deps.ahora())
  if (cambiada) return { propuestaId: id, estado: 'cancelada', sinCambios: false }
  const actual = await deps.repo.obtener(deps.ex, id)
  if (actual?.estado === 'cancelada') return { propuestaId: id, estado: 'cancelada', sinCambios: true }
  throw new ConflictoEstado(`La propuesta cambió mientras se cancelaba (estado ${actual?.estado ?? 'desconocido'}).`)
}
