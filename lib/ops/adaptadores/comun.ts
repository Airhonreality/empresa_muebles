// lib/ops/adaptadores/comun.ts
// Lo que comparten TODOS los adaptadores (MCP, chat, configuración): listar dominios y operaciones de la sesión,
// y ejecutar una operación del registro devolviendo texto. Un solo lugar para: alcance (dominios del token y
// operaciones habilitadas por configuración), límites de resultado, errores y la conversación de las propuestas.
import { z } from 'zod'
import type { SesionEmpleado } from '../../auth/session'
import { PRESUPUESTO_SALIDA, acotarSalida } from '../limites'
import { ejecutar, type DepsOps } from '../ejecutar'
import { OPERACIONES } from '../registro'
import { puedeEjecutar, type Superficie } from '../autorizar'
import { ErrorOperacion } from '../errores'
import type { OperacionDefinida } from '../definir'
import { DESCRIPCION_DOMINIOS, type DominioCatalogo } from '../dominios'

export interface Resultado {
  texto: string
  esError: boolean
  /** Presente cuando una escritura quedó como propuesta pendiente. */
  propuesta?: { id: string; herramienta: string; resumen: string; venceEn: string }
}

export const ok = (texto: string): Resultado => ({ texto, esError: false })
export const error = (texto: string): Resultado => ({ texto, esError: true })

/**
 * Alcance de una lista o ejecución: `habilitadas` (configuración del asistente, por nombre "dominio.operacion")
 * solo puede REDUCIR lo que el rol y la superficie ya permiten. null/ausente = sin límite.
 * (El MCP no usa alcance: lo que ve y ejecuta cada token depende solo del rol de su usuario.)
 */
export interface Alcance {
  habilitadas?: readonly string[] | null
}

/** Operaciones que la sesión puede ver y usar desde una superficie, dentro del alcance. */
export function operacionesDelAlcance(sesion: SesionEmpleado, superficie: Superficie, alcance: Alcance): OperacionDefinida[] {
  return OPERACIONES.filter(
    (op) =>
      puedeEjecutar(sesion, op, superficie) &&
      (alcance.habilitadas == null || alcance.habilitadas.includes(op.nombre)) &&
      (op.disponible?.(sesion) ?? true),
  )
}

/** Dominios con al menos una operación visible. Nombre y descripción, nunca nombres de operaciones. */
export function dominiosVisibles(sesion: SesionEmpleado, superficie: Superficie, alcance: Alcance): DominioCatalogo[] {
  const dominios = [...new Set(operacionesDelAlcance(sesion, superficie, alcance).map((op) => op.dominio))].sort()
  return dominios.map((dominio) => ({
    dominio,
    nombre: metaDominio(dominio).nombre,
    descripcion: metaDominio(dominio).descripcion,
  }))
}

function metaDominio(dominio: string): { nombre: string; descripcion: string } {
  return DESCRIPCION_DOMINIOS[dominio] ?? { nombre: dominio, descripcion: '' }
}

/** Forma pública de las operaciones de un dominio: nombre, tipo, descripción y JSON Schema de los argumentos. */
export function operacionesVisibles(dominio: string, sesion: SesionEmpleado, superficie: Superficie, alcance: Alcance) {
  // Un dominio fuera de alcance responde lo mismo que uno sin operaciones: no se revela si existe.
  return operacionesDelAlcance(sesion, superficie, alcance)
    .filter((op) => op.dominio === dominio)
    .map((op) => {
      const esquema = op.entradaPara?.(sesion) ?? op.entrada
      return { nombre: op.nombre, tipo: op.tipo, descripcion: op.descripcion, argumentos: z.toJSONSchema(esquema) }
    })
}

/** Operaciones que la configuración puede habilitar para el chat (para la pantalla de configuración). */
export function herramientasHabilitables(sesion: SesionEmpleado) {
  return operacionesDelAlcance(sesion, 'chat', {}).map((op) => ({
    nombre: op.nombre,
    dominio: op.dominio,
    operacion: op.nombre.slice(op.dominio.length + 1),
    descripcion: op.descripcion,
    esEscritura: op.tipo === 'escritura',
  }))
}

/** Texto de un error para el cliente: los del núcleo llevan mensaje pensado para el usuario; el resto, genérico. */
export function textoDeError(err: unknown): string {
  if (err instanceof ErrorOperacion) return err.message
  if (err instanceof z.ZodError) return `Argumentos inválidos: ${err.issues.map((i) => i.message).join('; ')}`
  console.error('[ops] error interno en un adaptador', err instanceof Error ? err.name : 'desconocido')
  return 'No se pudo completar la operación.'
}

export interface ParamsEjecutar {
  nombre: string
  argumentos: Record<string, unknown> | undefined
  sesion: SesionEmpleado
  superficie: Superficie
  alcance: Alcance
  nucleo: DepsOps
  /** Solo se llama si la operación es una escritura: la propuesta vive en una conversación. */
  conversacion: () => Promise<string>
}

/**
 * Ejecuta una operación por su nombre "dominio.operacion". Lecturas: datos JSON acotados. Escrituras: la propuesta
 * (no se aplica hasta confirmarla). Nunca lanza: los errores vuelven como texto con esError.
 */
export async function ejecutarOperacion(p: ParamsEjecutar): Promise<Resultado> {
  try {
    if (p.alcance.habilitadas != null && !p.alcance.habilitadas.includes(p.nombre)) {
      return error(`Operación no disponible: ${p.nombre}`)
    }
    // Mismo registro que usa el ejecutor (nucleo.operaciones), no el global: si no, una operación que el núcleo
    // conoce pero el registro global no lista nunca recibe conversación y su escritura falla.
    const op = (p.nucleo.operaciones ?? OPERACIONES).find((o) => o.nombre === p.nombre)
    const conversacionId = op?.tipo === 'escritura' ? await p.conversacion() : undefined
    const r = await ejecutar(
      p.nombre,
      p.argumentos ?? {},
      { sesion: p.sesion, superficie: p.superficie, conversacionId },
      p.nucleo,
    )
    if (r.tipo === 'escritura') {
      const datos = { id: r.propuestaId, herramienta: p.nombre, resumen: r.resumen, venceEn: r.venceEn.toISOString() }
      return {
        ...ok(
          JSON.stringify({
            estado: 'pendiente',
            propuestaId: r.propuestaId,
            resumen: r.resumen,
            venceEn: datos.venceEn,
            aviso: 'No se aplicó. Solo se aplica cuando el empleado la confirma.',
          }),
        ),
        propuesta: datos,
      }
    }
    // Presupuesto según la superficie (MCP completo, chat acotado). Nunca se corta el texto a la mitad: ver acotarSalida.
    return ok(acotarSalida(JSON.stringify(r.salida), PRESUPUESTO_SALIDA[p.superficie]))
  } catch (err) {
    return error(textoDeError(err))
  }
}
