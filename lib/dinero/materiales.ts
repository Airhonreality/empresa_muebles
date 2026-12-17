// Total de materiales: UNA regla para ficha, cotizador, presentación y MCP (decisión D5, docs/mision_fase2.md).
// Pura: sin React, sin BD, sin I/O. Redondeo con la misma función que el resto del dinero (lib/dinero/calculo).
//
// Regla canónica: solo espacios activos, ítems no anulados y no referenciales. Los filtros de visibilidad
// pública (visibleEnPropuestaPublica) NO son parte de la regla base: los aplica la presentación encima.
import { aNumero, redondearPesos } from './calculo'

/** Línea de ítem con lo mínimo que la regla necesita. Acepta los tipos de BD (texto) y de UI (número). */
export interface ItemMaterial {
  totalLinea: string | number | null | undefined
  anulado?: boolean
  esReferencial?: boolean
}

/** Espacio (variante) con sus ítems. `activa=false` excluye el espacio entero. */
export interface EspacioMaterial {
  activa: boolean
  items: ReadonlyArray<ItemMaterial>
}

/** true si el ítem cuenta para materiales: no anulado y no referencial. */
export function esItemMaterial(item: ItemMaterial): boolean {
  return !item.anulado && !item.esReferencial
}

/**
 * Subtotal de materiales de una lista de espacios. Suma los totales de línea de los ítems que cuentan
 * (ver `esItemMaterial`) de los espacios activos y redondea a pesos una sola vez al final.
 */
export function subtotalMaterialesDeEspacios(espacios: ReadonlyArray<EspacioMaterial>): number {
  const suma = espacios
    .filter((e) => e.activa)
    .reduce((acc, e) => acc + e.items.filter(esItemMaterial).reduce((s, i) => s + aNumero(i.totalLinea), 0), 0)
  return redondearPesos(suma)
}

/** Subtotal de materiales de una lista de ítems ya filtrados por espacio (p. ej. un espacio de la presentación). */
export function subtotalMaterialesDeItems(items: ReadonlyArray<ItemMaterial>): number {
  return redondearPesos(items.filter(esItemMaterial).reduce((s, i) => s + aNumero(i.totalLinea), 0))
}

/**
 * Subtotal a partir de sumas ya calculadas en BD (agregado SQL con los mismos filtros). Solo redondea:
 * el filtro vive en la consulta, esta función no lo repite.
 */
export function subtotalMaterialesDeSumas(sumas: ReadonlyArray<string | number | null | undefined>): number {
  return redondearPesos(sumas.reduce<number>((s, t) => s + aNumero(t), 0))
}
