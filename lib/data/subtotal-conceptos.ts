// Subtotal de conceptos de un proyecto para el ERP (conexión de la base). La regla vive en
// lib/cotizador/subtotal-conceptos.ts y la comparten el ERP y el MCP.
import { db } from '@/lib/db/client'
import { subtotalConceptosProyectoEn, type MontosConceptosProyecto } from '@/lib/cotizador/subtotal-conceptos'

export type { MontosConceptosProyecto }

/** Subtotal de conceptos del proyecto usando la base del ERP. Ver subtotalConceptosProyectoEn. */
export async function subtotalConceptosProyecto(proyectoId: string, montos: MontosConceptosProyecto): Promise<number> {
  return subtotalConceptosProyectoEn(db, proyectoId, montos)
}
