// lib/ops/adaptadores/ui.ts
// Adaptador de la interfaz (plan MCP axiomático §3.3, M3): confirmar o cancelar una propuesta desde la pantalla del
// asistente. Es un envoltorio fino sobre las operaciones propuestas.confirmar y propuestas.cancelar del núcleo: la
// regla (dueño de la propuesta, idempotencia, vencimiento, permiso) vive en lib/ops/escrituras.ts.
import type { SesionEmpleado } from '../../auth/session'
import type { DepsOps } from '../ejecutar'
import { ejecutar } from '../ejecutar'

export interface RespuestaPropuestaUi {
  estado: string
  sinCambios: boolean
  /** Lo que devolvió la aplicación. Solo aparece cuando la propuesta se ejecutó en esta llamada o antes. */
  resultado?: unknown
}

/** Confirma o cancela una propuesta del usuario desde la superficie chat. Errores: ErrorOperacion (con su status). */
export async function resolverPropuestaUi(
  accion: 'confirmar' | 'cancelar',
  id: string,
  sesion: SesionEmpleado,
  deps: DepsOps,
): Promise<RespuestaPropuestaUi> {
  const r = await ejecutar(`propuestas.${accion}`, { id }, { sesion, superficie: 'chat' }, deps)
  // Confirmar y cancelar son acciones (decisión D1): ejecutan directo, sin propuesta, con permiso y registro.
  if (r.tipo !== 'accion') throw new Error(`propuestas: se esperaba una acción y llegó ${r.tipo}`)
  const salida = r.salida as { estado: string; sinCambios: boolean; resultado?: unknown }
  return {
    estado: salida.estado,
    sinCambios: salida.sinCambios,
    ...(salida.resultado !== undefined && salida.resultado !== null ? { resultado: salida.resultado } : {}),
  }
}
