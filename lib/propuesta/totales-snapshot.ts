// Totales de la propuesta pública (WS5). Módulo único para:
//  - totalDeSnapshot: total de una versión publicada tal como lo ve el cliente (lista de versiones,
//    resumen del cotizador). Mismo cálculo que calcularTotalSnapshot, sobre el snapshot ya filtrado G2.
//  - sumarMaterialesContractuales: suma de materiales por espacio en los componentes públicos.
//    Regla canónica: excluye ítems anulados y referenciales (terceros, fuera de todo valor oficial).
// Es puro: no lee base de datos ni React.

import { calcularTotalSnapshot, type SnapshotComparable } from './diff-versiones'
import { esItemMaterial } from '../dinero/materiales'
import { filtrarSnapshotPublico, type SnapshotPublicoLegible } from './snapshot-publico'

/** Total de un snapshot publicado. null si el snapshot no se puede interpretar. */
export function totalDeSnapshot(snapshotJson: unknown): number | null {
  try {
    const publico = filtrarSnapshotPublico(snapshotJson as SnapshotPublicoLegible)
    return calcularTotalSnapshot(publico as SnapshotComparable).total
  } catch {
    return null
  }
}

/** Forma mínima de un ítem para sumar materiales. */
export interface ItemParaSuma {
  totalLinea: string | null | undefined
  anulado?: boolean
  esReferencial?: boolean
}

/** Convierte un importe textual a número (vacío o inválido = 0). Mismo criterio que parseNum de la vista. */
function importe(valor: string | null | undefined): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

/**
 * Suma de materiales contractuales de la lista recibida. La regla de qué cuenta es la canónica de
 * lib/dinero/materiales (`esItemMaterial`: no anulado y no referencial). Se suma sin redondear para
 * conservar el resultado histórico de los componentes públicos (la función canónica `subtotalMaterialesDeItems`
 * redondea a pesos y no se usa aquí a propósito). El llamador filtra antes por espacio (varianteId).
 */
export function sumarMaterialesContractuales(items: readonly ItemParaSuma[]): number {
  return items.filter(esItemMaterial).reduce((acc, it) => acc + importe(it.totalLinea), 0)
}
