// Cambio de estado de un proyecto/cotización: la ÚNICA escritura de proyectos.estado y de su historial.
// La usan la pantalla del ERP (lib/data/actions/core.ts, actualizarEstadoProyectoAction) y el MCP
// (lib/ops/entidades/seguimiento.ts). Valida con la matriz configurada (parámetro transiciones_proyecto,
// o la matriz por defecto) y escribe estado e historial en la misma transacción.
// No controla el acceso: quien la llama debe haberlo hecho (protegerAccion en la pantalla, permisos del
// núcleo en el MCP).
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { validarCambioEstadoProyecto, type ResultadoCambioEstadoProyecto } from './transiciones-proyecto'

export type FilaProyecto = typeof s.proyectos.$inferSelect
type EstadoFila = FilaProyecto['estado']

/** Quién cambia el estado. personaId va a proyectos_estados_historial.cambiado_por (FK a personas). */
export interface AutorCambioEstado {
  personaId: string | null
  razon?: string | null
}

/** Valor crudo del parámetro transiciones_proyecto (null si no existe). Lo normaliza transiciones-proyecto. */
export async function leerMatrizTransiciones(ex: Ejecutor): Promise<unknown> {
  const [fila] = await ex
    .select({ valorTexto: s.parametros.valorTexto })
    .from(s.parametros)
    .where(eq(s.parametros.clave, 'transiciones_proyecto'))
  return fila?.valorTexto ?? null
}

/**
 * Cambia el estado del proyecto dentro de `ex` (conviene que sea una transacción). Si la transición no es
 * válida o el proyecto no existe, devuelve el motivo y no escribe nada: quien llama aborta su transacción.
 */
export async function cambiarEstadoProyectoEn(
  ex: Ejecutor,
  id: string,
  estadoNuevo: string,
  autor: AutorCambioEstado,
  ahora: Date = new Date(),
): Promise<ResultadoCambioEstadoProyecto<FilaProyecto>> {
  const [actual] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, id))
  if (!actual) return { ok: false, motivo: 'La cotización no existe o ya fue eliminada.' }
  const estadoAnterior = actual.estado
  const valida = validarCambioEstadoProyecto(estadoAnterior, estadoNuevo, await leerMatrizTransiciones(ex))
  if (!valida.ok) return valida

  const [actualizado] = await ex
    .update(s.proyectos)
    .set({ estado: estadoNuevo as EstadoFila, updatedAt: ahora.toISOString() })
    .where(eq(s.proyectos.id, id))
    .returning()
  await ex.insert(s.proyectosEstadosHistorial).values({
    proyectoId: id,
    estadoAnterior: estadoAnterior as EstadoFila,
    estadoNuevo: estadoNuevo as EstadoFila,
    cambiadoPor: autor.personaId,
    razon: autor.razon ?? null,
  })
  return { ok: true, proyecto: actualizado }
}
