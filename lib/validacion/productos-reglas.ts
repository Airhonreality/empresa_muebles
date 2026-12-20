// Reglas de precios y stock de productos de catálogo (D2, docs/mision_fase2.md). Son la única fuente para la UI
// (lib/data/actions/core.ts: crearProductoCatalogoAction, actualizarProductoCatalogoAction) y el MCP
// (lib/ops/entidades/productos.ts, reglas.validar). Módulo puro: sin base de datos.
//
// Reglas:
//  - precioPublico > 0 (cuando viene; la obligatoriedad en el alta la pone el esquema del MCP).
//  - precioDirecto >= 0 y <= precioPublico (cuando viene).
//  - stock >= 0 (cuando viene).
// Un valor null/undefined no se valida: significa "no informado". Un valor informado que no es número es un error.

export interface EntradaPreciosProducto {
  precioPublico?: string | number | null
  precioDirecto?: string | number | null
  stock?: number | null
}

export const MENSAJE_PRECIO_PUBLICO = 'El precio público debe ser mayor que cero.'
export const MENSAJE_PRECIO_DIRECTO_NEGATIVO = 'El precio directo no puede ser negativo.'
export const MENSAJE_PRECIO_DIRECTO_MAYOR = 'El precio directo no puede ser mayor que el precio público.'
export const MENSAJE_STOCK_NEGATIVO = 'El stock no puede ser negativo.'
/** R5 (t-139): publicar en la web exige precio público e imagen (o galería). Lo usan la acción y la UI. */
export const MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN = 'Para publicar en la web el producto necesita precio público e imagen.'
const MENSAJE_NO_NUMERICO = 'El valor debe ser un número.'

/** Tipos de producto del catálogo (glosario H07). El formulario del ERP ofrece estos mismos valores, más "Sin tipo". */
export const TIPOS_PRODUCTO = ['producto_fijo', 'insumo', 'herraje', 'servicio'] as const
export type TipoProducto = (typeof TIPOS_PRODUCTO)[number]

/**
 * Imágenes de un producto (alta y edición por MCP). La primera es la principal: productos_catalogo.imagen_url guarda
 * solo la URL, así que no puede llevar texto alternativo ni pie. Rechazarlo aquí evita perderlos en silencio.
 */
export const MENSAJE_PRINCIPAL_CON_TEXTO = 'La imagen principal (la primera) no guarda texto alternativo ni pie: quítalos, o pon esa imagen en la galería.'
export const MENSAJE_IMAGEN_REPETIDA = 'Una misma imagen no puede aparecer dos veces en la lista del producto.'

/** Devuelve el primer motivo de rechazo de una lista de imágenes, o null. Lista vacía o ausente = sin imágenes (válido). */
export function validarImagenesProducto(imagenes: readonly { url: string; alt?: string; pie?: string }[] | undefined): string | null {
  if (!imagenes?.length) return null
  const [principal] = imagenes
  if (principal.alt?.trim() || principal.pie?.trim()) return MENSAJE_PRINCIPAL_CON_TEXTO
  const urls = new Set<string>()
  for (const img of imagenes) {
    if (urls.has(img.url)) return MENSAJE_IMAGEN_REPETIDA
    urls.add(img.url)
  }
  return null
}

/** Devuelve el primer motivo de rechazo en español, o null si los valores cumplen las reglas. */
export function validarPreciosProducto(entrada: EntradaPreciosProducto): string | null {
  const { precioPublico, precioDirecto, stock } = entrada

  let publico: number | null = null
  if (precioPublico !== null && precioPublico !== undefined) {
    publico = Number(precioPublico)
    if (!Number.isFinite(publico)) return `Precio público: ${MENSAJE_NO_NUMERICO}`
    if (publico <= 0) return MENSAJE_PRECIO_PUBLICO
  }

  if (precioDirecto !== null && precioDirecto !== undefined) {
    const directo = Number(precioDirecto)
    if (!Number.isFinite(directo)) return `Precio directo: ${MENSAJE_NO_NUMERICO}`
    if (directo < 0) return MENSAJE_PRECIO_DIRECTO_NEGATIVO
    if (publico !== null && directo > publico) return MENSAJE_PRECIO_DIRECTO_MAYOR
  }

  if (stock !== null && stock !== undefined) {
    if (!Number.isFinite(stock)) return `Stock: ${MENSAJE_NO_NUMERICO}`
    if (stock < 0) return MENSAJE_STOCK_NEGATIVO
  }

  return null
}
