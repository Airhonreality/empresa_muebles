'use server'
// Condiciones comerciales del proyecto (cotizador). Única vía de escritura de `proyectos.condiciones_comerciales`:
// valida la forma (zod) y la regla de negocio (abonos que suman 100) antes de tocar la base.
// Lo que no se llena hereda del contrato y de los parámetros `condiciones_*` (ver condiciones-comerciales.ts).
import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import { validarEntrada } from '@/lib/validacion/validar'
import {
  CLAVES_PARAMETROS_CONDICIONES,
  parametrosCondicionesDesdeFilas,
  validarAbonosCondiciones,
  type CondicionesComercialesProyecto,
  type ParametrosCondiciones,
} from '@/lib/propuesta/condiciones-comerciales'

const TEXTO_MAX = 1000

const entradaCondiciones = z.object({
  garantiaAnios: z.number().int().min(1).max(10).nullable().optional(),
  diasEntrega: z.number().int().min(1).max(365).nullable().optional(),
  abonos: z.array(z.object({ razon: z.string(), porcentaje: z.number() })).nullable().optional(),
  textoGarantiaModular: z.string().max(TEXTO_MAX).nullable().optional(),
  textoGarantiaHerrajes: z.string().max(TEXTO_MAX).nullable().optional(),
}).strict()

export type EntradaCondicionesComerciales = z.input<typeof entradaCondiciones>

function textoONull(valor: string | null | undefined): string | undefined {
  const limpio = valor?.trim() ?? ''
  return limpio === '' ? undefined : limpio
}

/** Forma persistida: solo las claves con valor. Vacío = hereda. */
function normalizarCondiciones(entrada: EntradaCondicionesComerciales): CondicionesComercialesProyecto {
  const salida: CondicionesComercialesProyecto = {}
  if (entrada.garantiaAnios != null) salida.garantiaAnios = entrada.garantiaAnios
  if (entrada.diasEntrega != null) salida.diasEntrega = entrada.diasEntrega
  if (entrada.abonos != null) {
    const r = validarAbonosCondiciones(entrada.abonos)
    if (!r.ok) throw new Error(r.error)
    salida.abonos = r.abonos
  }
  const modular = textoONull(entrada.textoGarantiaModular)
  if (modular) salida.textoGarantiaModular = modular
  const herrajes = textoONull(entrada.textoGarantiaHerrajes)
  if (herrajes) salida.textoGarantiaHerrajes = herrajes
  return salida
}

/**
 * Guarda las condiciones comerciales del proyecto. Reemplaza el bloque completo (no mezcla):
 * el formulario envía todo lo que el equipo quiere fijar en la cotización.
 * Devuelve lo persistido (forma normalizada).
 */
export const guardarCondicionesComercialesAction = protegerAccion({ permiso: 'cotizador:escribir' }, async function guardarCondicionesComercialesAction(
  proyectoId: string,
  entrada: EntradaCondicionesComerciales,
): Promise<CondicionesComercialesProyecto | null> {
  const validada = validarEntrada(entradaCondiciones, entrada)
  const normalizado = normalizarCondiciones(validada)
  const valor = Object.keys(normalizado).length > 0 ? normalizado : null
  const filas = await db
    .update(s.proyectos)
    .set({ condicionesComerciales: valor })
    .where(eq(s.proyectos.id, proyectoId))
    .returning({ id: s.proyectos.id })
  if (filas.length === 0) throw new Error(`No existe el proyecto ${proyectoId}`)
  return valor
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
