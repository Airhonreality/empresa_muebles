// Condiciones comerciales del proyecto (cotizador). Extraídas de lib/data/actions/condiciones-comerciales.ts:
// el ERP y el MCP guardan por esta misma función. Reemplaza el bloque completo (no mezcla).
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import { validarEntrada } from '@/lib/validacion/validar'
import { validarAbonosCondiciones, type CondicionesComercialesProyecto } from '@/lib/propuesta/condiciones-comerciales'
import type { Conexion } from './conexion'

const TEXTO_MAX = 1000

export const entradaCondicionesComerciales = z.object({
  garantiaAnios: z.number().int().min(1).max(10).nullable().optional(),
  diasEntrega: z.number().int().min(1).max(365).nullable().optional(),
  abonos: z.array(z.object({ razon: z.string(), porcentaje: z.number() })).nullable().optional(),
  textoGarantiaModular: z.string().max(TEXTO_MAX).nullable().optional(),
  textoGarantiaHerrajes: z.string().max(TEXTO_MAX).nullable().optional(),
}).strict()

export type EntradaCondicionesComerciales = z.input<typeof entradaCondicionesComerciales>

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
 * Guarda las condiciones comerciales del proyecto dentro de la conexión dada. Devuelve lo persistido
 * (forma normalizada). Lanza si el proyecto no existe.
 */
export async function guardarCondicionesEn(
  tx: Conexion,
  proyectoId: string,
  entrada: EntradaCondicionesComerciales,
): Promise<CondicionesComercialesProyecto | null> {
  const validada = validarEntrada(entradaCondicionesComerciales, entrada)
  const normalizado = normalizarCondiciones(validada)
  const valor = Object.keys(normalizado).length > 0 ? normalizado : null
  const filas = await tx
    .update(s.proyectos)
    .set({ condicionesComerciales: valor })
    .where(eq(s.proyectos.id, proyectoId))
    .returning({ id: s.proyectos.id })
  if (filas.length === 0) throw new Error(`No existe el proyecto ${proyectoId}`)
  return valor
}
