// Reglas de ítems de plantilla de espacio (puro: sin DB, sin React).
//
// Un ítem de plantilla es de UNA de dos clases:
//   - De catálogo: lleva catalogoId. Su nombre y precio NO son verdad en plantilla_items: se leen
//     vivos del producto (ver resolverNombrePrecioItem).
//   - Referencial: esReferencial=true, lleva fuenteReferencial y precio propio. No vincula producto.
// Nunca puede faltar ambas cosas. Es el mismo criterio que el CHECK de la migración 0039
// (catalogo_id IS NOT NULL OR (es_referencial AND fuente_referencial IS NOT NULL)), más las
// reglas de coherencia que el CHECK no expresa (no mezclar catálogo con referencial).

export const FUENTES_REFERENCIAL_PLANTILLA = ['electrodomestico', 'obra_civil', 'servicio_tercero', 'otro'] as const
export type FuenteReferencialPlantilla = (typeof FUENTES_REFERENCIAL_PLANTILLA)[number]

export interface EntradaItemPlantilla {
  catalogoId: string | null
  esReferencial: boolean
  fuenteReferencial: string | null
}

export type ResultadoItemPlantilla = { ok: true } | { ok: false; error: string }

function esFuenteValida(valor: string | null): valor is FuenteReferencialPlantilla {
  return valor !== null && (FUENTES_REFERENCIAL_PLANTILLA as readonly string[]).includes(valor)
}

/** Valida la combinación catálogo / referencial / fuente de un ítem de plantilla antes de guardarlo. */
export function validarItemPlantilla(entrada: EntradaItemPlantilla): ResultadoItemPlantilla {
  const tieneCatalogo = entrada.catalogoId !== null && entrada.catalogoId.trim() !== ''

  if (entrada.esReferencial) {
    if (tieneCatalogo) {
      return { ok: false, error: 'Un ítem referencial no vincula producto de catálogo: lleva nombre y precio propios.' }
    }
    if (!esFuenteValida(entrada.fuenteReferencial)) {
      return { ok: false, error: 'Un ítem referencial necesita fuente (electrodoméstico, obra civil, servicio de tercero u otro).' }
    }
    return { ok: true }
  }

  if (!tieneCatalogo) {
    return { ok: false, error: 'Un ítem de plantilla debe ser de catálogo (catalogoId) o referencial con fuente.' }
  }
  if (entrada.fuenteReferencial !== null) {
    return { ok: false, error: 'Solo un ítem referencial puede llevar fuente.' }
  }
  return { ok: true }
}

export interface ProductoVivo {
  descripcion: string
  precioPublico: string | null
}

/** Lectura viva: para ítems de catálogo, nombre y precio vienen del producto vigente. Si el producto
 *  no existe (no debería pasar, el catálogo es soft-delete), se conserva lo guardado. */
export function resolverNombrePrecioItem(
  item: { catalogoId: string | null; nombrePersonalizado: string; precioUnitario: string },
  producto: ProductoVivo | undefined,
): { nombrePersonalizado: string; precioUnitario: string } {
  if (item.catalogoId && producto) {
    return { nombrePersonalizado: producto.descripcion, precioUnitario: producto.precioPublico ?? '0' }
  }
  return { nombrePersonalizado: item.nombrePersonalizado, precioUnitario: item.precioUnitario }
}
