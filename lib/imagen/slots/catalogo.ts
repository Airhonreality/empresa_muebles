// lib/imagen/slots/catalogo.ts
// Slots de imagen del catálogo de productos. Mismo esquema que las fotos internas: alt y pie por imagen, sin campos
// extra. La primera imagen de la galería es la principal (productos_catalogo.imagen_url); las demás van en
// galeria_imagenes_url. La regla de la pantalla y la del MCP son las mismas (lib/ops/entidades/productos.ts y catalogo-ia.ts).
import type { SlotImagen } from '../tipos'

/** Imágenes del producto. La primera es la principal; las demás, la galería. */
export const SLOT_PRODUCTO_GALERIA = {
  id: 'producto:galeria',
  etiqueta: 'Imágenes del producto (la primera es la principal)',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen
