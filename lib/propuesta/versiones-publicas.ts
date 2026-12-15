// Lista pública de versiones de una propuesta (O1, F4). Devuelve SOLO número, fecha de publicación y total.
// No devuelve propuestas_versiones.nombre (texto libre interno), publicadaPorId, ni el snapshot.
// Lee la base con drizzle, así que se llama desde el Server Component de la página pública (no es
// una Server Action: no entra a la superficie de acciones). El total se calcula en el servidor con el
// mismo cálculo de la propuesta (calcularTotalSnapshot) sobre el snapshot ya filtrado por G2.
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { calcularTotalSnapshot, type SnapshotComparable } from './diff-versiones'
import { filtrarSnapshotPublico, type SnapshotPublicoLegible } from './snapshot-publico'

export interface VersionPublicaResumen {
  version: number
  /** ISO timestamp de publicación. */
  publicadaEn: string
  /** Total de la propuesta tal como se muestra al cliente. null si el snapshot no se puede interpretar. */
  total: number | null
}

function totalDeSnapshot(snapshotJson: unknown): number | null {
  try {
    const publico = filtrarSnapshotPublico(snapshotJson as SnapshotPublicoLegible)
    return calcularTotalSnapshot(publico as SnapshotComparable).total
  } catch {
    return null
  }
}

/** Versiones publicadas del proyecto, orden ascendente. Vacío si nunca se publicó. */
export async function listarVersionesPublicas(proyectoId: string): Promise<VersionPublicaResumen[]> {
  const filas = await db
    .select({
      version: s.propuestasVersiones.version,
      publicadaEn: s.propuestasVersiones.publicadaEn,
      snapshotJson: s.propuestasVersiones.snapshotJson,
    })
    .from(s.propuestasVersiones)
    .where(eq(s.propuestasVersiones.proyectoId, proyectoId))

  return filas
    .slice()
    .sort((a, b) => a.version - b.version)
    .map((f) => ({ version: f.version, publicadaEn: f.publicadaEn, total: totalDeSnapshot(f.snapshotJson) }))
}
