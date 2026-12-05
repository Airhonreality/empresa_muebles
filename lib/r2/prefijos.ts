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
] as const
