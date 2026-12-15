// Resumen de la ÚLTIMA versión publicada por proyecto, para la lista de cotizaciones del cotizador (O9, F6).
// Es pura: no lee base de datos ni React. La lectura del servidor (lib/data/actions/lecturas-cotizador-lista.ts)
// trae UNA fila por proyecto (DISTINCT ON, la de mayor version) y aquí se calcula el total con la misma
// regla que ve el cliente (filtrarSnapshotPublico + calcularTotalSnapshot). No se devuelve el snapshot.

import { calcularTotalSnapshot, type SnapshotComparable } from './diff-versiones'
import { filtrarSnapshotPublico, type SnapshotPublicoLegible } from './snapshot-publico'

export interface FilaUltimaVersion {
  proyectoId: string
  version: number
  /** ISO timestamp de publicación. */
  publicadaEn: string
  snapshotJson: unknown
}

export interface UltimaVersionLista {
  version: number
  publicadaEn: string
  /** Total tal como lo ve el cliente. null si el snapshot no se puede interpretar. */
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

/** proyectoId -> resumen de su última versión. Proyectos sin versiones no aparecen en el mapa. */
export function resumirUltimasVersiones(filas: FilaUltimaVersion[]): Record<string, UltimaVersionLista> {
  const ultimas = new Map<string, FilaUltimaVersion>()
  for (const f of filas) {
    const previa = ultimas.get(f.proyectoId)
    if (!previa || f.version > previa.version) ultimas.set(f.proyectoId, f)
  }
  const resultado: Record<string, UltimaVersionLista> = {}
  for (const [proyectoId, f] of ultimas) {
    resultado[proyectoId] = { version: f.version, publicadaEn: f.publicadaEn, total: totalDeSnapshot(f.snapshotJson) }
  }
  return resultado
}
