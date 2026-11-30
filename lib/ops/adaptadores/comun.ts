// lib/ops/adaptadores/comun.ts
// Lo que comparten TODOS los adaptadores (MCP, chat): listar dominios y operaciones de la sesión, y ejecutar una
// operación del registro devolviendo texto. Un solo lugar para: alcance por dominio, límites de resultado, errores
// y la conversación de las propuestas. Ningún adaptador decide permisos ni códigos por su cuenta.
import { z } from 'zod'
import type { SesionEmpleado } from '../../auth/session'
import { MAX_CARACTERES_RESULTADO, acotarElementos } from '../limites'
import { ejecutar, type DepsOps } from '../ejecutar'
import { dominiosDisponibles, operacionesDeDominio, OPERACIONES } from '../registro'
import { ErrorOperacion } from '../errores'
import type { OperacionDefinida } from '../definir'
import type { Superficie } from '../autorizar'

export interface Resultado {
  texto: string
  esError: boolean
}

export const ok = (texto: string): Resultado => ({ texto, esError: false })
export const error = (texto: string): Resultado => ({ texto, esError: true })

/** Dominios que la sesión puede usar desde la superficie, dentro del alcance del token (null = sin alcance). */
export function dominiosVisibles(sesion: SesionEmpleado, superficie: Superficie, dominios: readonly string[] | null): string[] {
  return dominiosDisponibles(sesion, superficie, OPERACIONES, dominios)
}

/** Forma pública de las operaciones de un dominio: nombre, tipo y JSON Schema de los argumentos. */
export function operacionesVisibles(dominio: string, sesion: SesionEmpleado, superficie: Superficie, dominios: readonly string[] | null) {
  // Un dominio fuera de alcance responde lo mismo que uno sin operaciones: no se revela si existe.
  return operacionesDeDominio(dominio, sesion, superficie, OPERACIONES, dominios).map((op: OperacionDefinida) => {
    const esquema = op.entradaPara?.(sesion) ?? op.entrada
    return { nombre: op.nombre, tipo: op.tipo, argumentos: z.toJSONSchema(esquema) }
  })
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
  dominios: readonly string[] | null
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
    const op = OPERACIONES.find((o) => o.nombre === p.nombre)
    const conversacionId = op?.tipo === 'escritura' ? await p.conversacion() : undefined
    const r = await ejecutar(p.nombre, p.argumentos ?? {}, { sesion: p.sesion, superficie: p.superficie, conversacionId, dominiosPermitidos: p.dominios }, p.nucleo)
    if (r.tipo === 'escritura') {
      return ok(
        JSON.stringify({
          estado: 'pendiente',
          propuestaId: r.propuestaId,
          resumen: r.resumen,
          venceEn: r.venceEn.toISOString(),
          aviso: 'No se aplicó. Solo se aplica cuando el empleado la confirma.',
        }),
      )
    }
    return ok(acotarElementos(JSON.stringify(r.salida)).slice(0, MAX_CARACTERES_RESULTADO))
  } catch (err) {
    return error(textoDeError(err))
  }
}
