/**
 * Prefijos (carpetas) de Cloudflare R2 usados por la aplicación.
 *
 * REGLA: un prefijo define DÓNDE quedan los objetos. Cambiar el valor de una
 * constante NO mueve los objetos ya subidos: las URLs guardadas en la base
 * apuntan a la clave exacta, así que un cambio de valor rompería imágenes
 * existentes. Si un prefijo necesita cambiar, es una migración de objetos y
 * requiere checkpoint del Supervisor.
 *
 * Todo uso de un prefijo de R2 en código debe leer de este módulo. Los
 * valores aquí son los históricos, copiados literalmente del código original.
 *
 * Inventario (caso de uso -> constante -> ruta -> archivos que la usan):
 * ver arnes/planes/evidencia/WS-H-R2.md.
 */

/**
 * Fotos del espacio del cotizador (fotos reales del ambiente, tomadas en visita).
 * Legado: tiene objetos existentes. No se mueve.
 */
export const PREFIJO_COTIZADOR_ESPACIO_FOTOS = 'cotizador/espacio' as const

/**
 * Fotos de diseño del espacio del cotizador (render o boceto del diseñador).
 * Legado: tiene objetos existentes. No se mueve.
 */
export const PREFIJO_COTIZADOR_ESPACIO_DISENIO = 'cotizador/disenio' as const

/**
 * Fotos de referencia del espacio del cotizador (inspiración del cliente).
 * Legado: tiene objetos existentes. No se mueve.
 */
export const PREFIJO_COTIZADOR_ESPACIO_REFERENCIA = 'cotizador/referencia' as const

/**
 * Imagen de ficha y galería de proyectos del portafolio público.
 * Usada por la pantalla global de alta (/erp/portafolio/nuevo) y por la
 * pestaña de portafolio de un proyecto (/erp/proyectos/[id]/portafolio): ambas
 * son el mismo caso de uso (imagen de portada y fotos de una entrada de
 * portafolio), por eso comparten prefijo. Legado: tiene objetos existentes.
 */
export const PREFIJO_PORTAFOLIO_FICHA = 'portafolio' as const

/**
 * Renders conceptuales de la galería de portafolio (/erp/portafolio/galeria).
 * Es un caso de uso distinto de la ficha (renders conceptuales, no fotos de
 * obra terminada) y por eso tiene prefijo propio. Legado: tiene objetos
 * existentes. No se mueve.
 */
export const PREFIJO_PORTAFOLIO_RENDERS = 'renders-conceptuales' as const

/**
 * Foto de acabado (muestra de material) del catálogo.
 * Nota: el valor lleva barra final y se conserva así. Legado: tiene objetos
 * existentes. No se mueve.
 */
export const PREFIJO_CATALOGO_ACABADO_FOTO = 'catalogo/acabados/' as const

/**
 * Fotos de artefacto del cotizador. Literal en FormArtefacto.tsx y FormArtefactoEdicion.tsx hasta esta migración.
 * Valor en uso: no se cambia, porque las URLs guardadas apuntan a esta carpeta.
 */
export const PREFIJO_COTIZADOR_ARTEFACTO_FOTOS = 'cotizador/artefactos' as const

/**
 * Archivos de artefacto del cotizador (fichas técnicas en PDF). Literal en FormArtefacto.tsx y
 * FormArtefactoEdicion.tsx hasta esta migración. Valor en uso: no se cambia.
 */
export const PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS = 'cotizador/artefactos/archivos' as const

/**
 * Imagen de una partida (ítem) del cotizador. Literal en item-editor-modal.tsx hasta esta migración.
 * Valor en uso: no se cambia.
 */
export const PREFIJO_COTIZADOR_ITEM_IMAGEN = 'cotizador/items/' as const

/**
 * Imagen y galería de un producto del catálogo. Literal en producto-form-modal.tsx hasta esta migración.
 * Valor en uso: no se cambia.
 */
export const PREFIJO_CATALOGO_PRODUCTO_IMAGEN = 'catalogo/' as const

/**
 * Ficha técnica (PDF) de un producto del catálogo. Literal en producto-form-modal.tsx hasta esta migración.
 * Valor en uso: no se cambia.
 */
export const PREFIJO_CATALOGO_FICHA_TECNICA = 'catalogo/ficha-tecnica/' as const

/**
 * Comprobantes (soportes) de los movimientos financieros. Literal en movimiento-financiero-modal.tsx hasta esta
 * migración. Valor en uso: no se cambia.
 */
export const PREFIJO_FINANZAS_COMPROBANTES = 'finanzas/comprobantes' as const

/**
 * Fotos de un caso de garantía (garantia.caso_reportar). Nuevo: no hay objetos previos. El ERP todavía no sube fotos
 * (reportar-garantia-modal.tsx tiene un TODO de R2); el MCP sí las acepta, con el mismo tope de 5 que el slot.
 */
export const PREFIJO_GARANTIA_FOTO = 'garantia/fotos/' as const

/**
 * Fotos de una persona del equipo (equipo.persona_crear y equipo.persona_actualizar). Nuevo: la pantalla de personas no
 * existe en el ERP, así que la carpeta no tiene objetos subidos por la pantalla.
 */
export const PREFIJO_PERSONA_FOTO = 'personas/fotos/' as const

/** Prefijo por defecto del uploader de imágenes cuando el llamador no pasa uno. */
export const PREFIJO_PORTAFOLIO_POR_DEFECTO = PREFIJO_PORTAFOLIO_FICHA

/**
 * Lista de todos los prefijos de este módulo, para los tests de inventario.
 * Agregar aquí cada constante nueva.
 */
export const TODOS_LOS_PREFIJOS_R2 = [
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_DISENIO,
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA,
  PREFIJO_PORTAFOLIO_FICHA,
  PREFIJO_PORTAFOLIO_RENDERS,
  PREFIJO_CATALOGO_ACABADO_FOTO,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN,
  PREFIJO_CATALOGO_FICHA_TECNICA,
  PREFIJO_FINANZAS_COMPROBANTES,
  PREFIJO_GARANTIA_FOTO,
  PREFIJO_PERSONA_FOTO,
] as const
