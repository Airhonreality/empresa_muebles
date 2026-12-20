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

/** Galería de una entrada del portafolio público (marketing.portafolio_crear y _actualizar). Sin tope propio: manda el del MCP. */
export const SLOT_PORTAFOLIO_GALERIA = {
  id: 'portafolio:galeria',
  etiqueta: 'Galería del proyecto del portafolio',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

/** Fotos de una persona del equipo (equipo.persona_crear y _actualizar). Sin tope propio: manda el del MCP. */
export const SLOT_PERSONA_FOTOS = {
  id: 'persona:fotos',
  etiqueta: 'Fotos de la persona',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

export const SLOT_ENTREGA_FOTOS = {
  id: 'entrega:fotos',
  etiqueta: 'Fotos de entrega',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

// WS-C (2026-11-30): fotos internas de equipo, herramientas, documentos de proyecto y artefactos.
// Todas guardan ImagenGuardada (alt y pie). Ninguna es pública: las lecturas públicas no las usan.
export const SLOT_EQUIPO_FOTO = {
  id: 'equipo:foto',
  etiqueta: 'Foto de perfil',
  multiple: false,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

export const SLOT_HERRAMIENTA_FOTO = {
  id: 'herramienta:foto',
  etiqueta: 'Foto de la herramienta',
  multiple: false,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

export const SLOT_DOCUMENTO_IMAGEN = {
  id: 'documento:imagen',
  etiqueta: 'Imagen del documento',
  multiple: false,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen

export const SLOT_ARTEFACTO_FOTOS = {
  id: 'artefacto:fotos',
  etiqueta: 'Fotos del artefacto',
  multiple: true,
  atributosBase: { alt: true, pie: true },
} satisfies SlotImagen
