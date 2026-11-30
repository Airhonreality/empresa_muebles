// Contratos de slots de imagen de pantallas internas (t-200, P5). Sin campos de negocio:
// solo atributos base (alt y pie). Las pantallas no publican estas fotos.
import type { SlotImagen } from '../tipos'

export const SLOT_GARANTIA_FOTOS = {
  id: 'garantia:fotos',
  etiqueta: 'Fotos del caso',
  multiple: true,
  max: 5,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

export const SLOT_ENTREGA_FOTOS = {
  id: 'entrega:fotos',
  etiqueta: 'Fotos de entrega',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen
