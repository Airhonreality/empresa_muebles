// lib/ops/escrituras.ts
// Ciclo de escritura, escrito UNA vez: proponer -> confirmar | cancelar (plan MCP axiomático §3.2).
// Una escritura nunca escribe desde la lectura: proponer guarda una propuesta pendiente de 48 horas.
// Confirmar la reclama con una transición condicionada y aplica dentro de la MISMA transacción: si `aplicar`
// falla, la transacción revierte la reclamación y la propuesta queda `fallida`.
import type { SesionEmpleado } from '../auth/session'
import { puedeEjecutar, type Superficie } from './autorizar'
import { ConfiguracionInvalida, ConflictoEstado, NoAutorizado, NoEncontrado } from './errores'
import type { Ejecutor } from './repositorio'
import type { OperacionDefinida, Escritura } from './definir'
import { z } from 'zod'

/** Horas de vigencia de una propuesta pendiente (decisión del plan: 48 h). */
export const HORAS_VIGENCIA_PROPUESTA = 48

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
}

export interface DepsEscrituras {
  repo: RepositorioPropuestasOps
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
  const { resumen, payload } = await operacion.proponer(entrada, { usuario: pedido.usuario })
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
  if (p.estado !== 'pendiente') throw new ConflictoEstado(`La propuesta está ${p.estado}; no se puede confirmar.`)

  const ahora = deps.ahora()
  if (ahora.getTime() >= p.venceEn.getTime()) {
    await deps.repo.cambiarEstado(deps.ex, id, 'pendiente', 'vencida', ahora)
    throw new ConflictoEstado('La propuesta venció. Vuelve a pedirla.')
  }

  let reclamada: { salida: unknown } | null
  try {
    reclamada = await deps.transaccion(async (tx) => {
      const ok = await deps.repo.cambiarEstado(tx, id, 'pendiente', 'ejecutada', ahora)
      if (!ok) return null
      const salida = await op.aplicar(p.payload, tx, { usuario })
      return { salida }
    })
  } catch (error) {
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
