'use server'
// Condiciones comerciales del proyecto (cotizador). Única vía de escritura de `proyectos.condiciones_comerciales`:
// valida la forma (zod) y la regla de negocio (abonos que suman 100) antes de tocar la base.
// Lo que no se llena hereda del contrato y de los parámetros `condiciones_*` (ver condiciones-comerciales.ts).
import { inArray } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import {
  CLAVES_PARAMETROS_CONDICIONES,
  parametrosCondicionesDesdeFilas,
  type CondicionesComercialesProyecto,
  type ParametrosCondiciones,
} from '@/lib/propuesta/condiciones-comerciales'
import { guardarCondicionesEn, type EntradaCondicionesComerciales } from '@/lib/cotizador/condiciones'

export type { EntradaCondicionesComerciales } from '@/lib/cotizador/condiciones'

/**
 * Guarda las condiciones comerciales del proyecto. Regla y forma: lib/cotizador/condiciones.ts.
 */
export const guardarCondicionesComercialesAction = protegerAccion({ permiso: 'cotizador:escribir' }, async function guardarCondicionesComercialesAction(
  proyectoId: string,
  entrada: EntradaCondicionesComerciales,
): Promise<CondicionesComercialesProyecto | null> {
  return guardarCondicionesEn(db, proyectoId, entrada)
})

/**
 * Valores por defecto vigentes en `parametros` (lo que hereda un proyecto sin condiciones propias).
 * Sirve para mostrar en el cotizador de qué valor se parte. Un parámetro ausente o inválido llega null.
 */
export const obtenerParametrosCondicionesAction = protegerAccion({ permiso: 'cotizador:leer' }, async function obtenerParametrosCondicionesAction(): Promise<ParametrosCondiciones> {
  const claves = Object.values(CLAVES_PARAMETROS_CONDICIONES)
  const filas = await db.select().from(s.parametros).where(inArray(s.parametros.clave, claves))
  return parametrosCondicionesDesdeFilas(filas)
})
