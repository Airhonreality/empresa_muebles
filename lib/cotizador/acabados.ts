// Acabados de un espacio de cotización (puente con el catálogo de tienda). Reemplazo completo: quitar un acabado del
// medio no deja huecos en la numeración. Extraído de lib/data/actions/core.ts sin cambiar su lógica: la Server Action
// del ERP (reemplazarAcabadosEspacioAction) y la operación del MCP (ficha.espacio_acabados_fijar) llaman a esta misma
// función. `tx` es la base o una transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { EspacioVarianteAcabado } from '@/lib/data/contracts'
import type { Conexion } from './conexion'

export interface AcabadoDeEspacioEntrada {
  acabadoId: string
  descripcionUso: string
}

export async function fijarAcabadosEspacioEn(
  tx: Conexion,
  espacioVarianteId: string,
  items: AcabadoDeEspacioEntrada[],
): Promise<EspacioVarianteAcabado[]> {
  await tx.delete(s.espacioVarianteAcabados).where(eq(s.espacioVarianteAcabados.espacioVarianteId, espacioVarianteId))
  if (items.length === 0) return []
  const filas = await tx.insert(s.espacioVarianteAcabados).values(
    items.map((item, orden) => ({
      espacioVarianteId,
      acabadoId: item.acabadoId,
      descripcionUso: item.descripcionUso,
      orden,
    })),
  ).returning()
  return filas as unknown as EspacioVarianteAcabado[]
}
