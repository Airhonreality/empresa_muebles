// lib/archivos/destinos.ts
// Tabla única de destinos de archivo: qué carpeta de R2 usa cada uso, qué permiso exige y qué formatos acepta.
// La usan dos caminos, y los dos tienen que decidir igual: la operación MCP archivos.subir (lib/ops/entidades/archivos.ts)
// y la subida de archivos del ERP (lib/r2/upload.ts, uploadArchivoToR2). Si cada camino tuviera su lista, se separarían.
//
// Cada destino es una carpeta cerrada: nadie elige una carpeta libre. El permiso de cada destino es el mismo que exige
// la acción del ERP que guarda el registro (verificado en lib/auth/inventario-acciones.json), así que quien puede guardar
// un artefacto puede subir su ficha, y nadie más.
import type { Permiso } from '../auth/permisos'
import {
  PREFIJO_CATALOGO_ACABADO_FOTO,
  PREFIJO_CATALOGO_FICHA_TECNICA,
  PREFIJO_GARANTIA_FOTO,
  PREFIJO_PERSONA_FOTO,
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN,
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_DISENIO,
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA,
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  PREFIJO_FINANZAS_COMPROBANTES,
  PREFIJO_PORTAFOLIO_FICHA,
  PREFIJO_PORTAFOLIO_RENDERS,
} from '../r2/prefijos'
import { FORMATOS_BASE, FORMATOS_PLANOS, type TipoArchivo } from './subida'
import { esUrlDeCarpetaDeNuestroBucket } from '../r2/bucket'

export interface DestinoArchivo {
  /** Carpeta de R2 que usa el ERP para este uso. Las URLs ya guardadas apuntan ahí: no se cambia. */
  prefijo: string
  /** Permiso de la acción del ERP que guarda este archivo. */
  permiso: Permiso
  /** Para qué sirve, en español, para el modelo y para la interfaz. */
  uso: string
  /** Formatos que acepta este destino. */
  formatos: readonly TipoArchivo[]
}

/** Fichas técnicas (artefacto y producto): aceptan planos y documentos de oficina, como su selector en el ERP. */
const FORMATOS_FICHA_TECNICA: readonly TipoArchivo[] = [...FORMATOS_BASE, ...FORMATOS_PLANOS]

export const DESTINOS_ARCHIVO = {
  espacio_foto: { prefijo: PREFIJO_COTIZADOR_ESPACIO_FOTOS, permiso: 'proyectos:escribir', uso: 'foto real del espacio, tomada en visita', formatos: FORMATOS_BASE },
  espacio_diseno: { prefijo: PREFIJO_COTIZADOR_ESPACIO_DISENIO, permiso: 'proyectos:escribir', uso: 'render o boceto de diseño del espacio', formatos: FORMATOS_BASE },
  espacio_referencia: { prefijo: PREFIJO_COTIZADOR_ESPACIO_REFERENCIA, permiso: 'proyectos:escribir', uso: 'referencia visual del cliente para el espacio', formatos: FORMATOS_BASE },
  artefacto_foto: { prefijo: PREFIJO_COTIZADOR_ARTEFACTO_FOTOS, permiso: 'proyectos:escribir', uso: 'foto de un artefacto (mueble o pieza) del espacio', formatos: FORMATOS_BASE },
  artefacto_archivo: {
    prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
    permiso: 'proyectos:escribir',
    uso: 'ficha técnica o plano de un artefacto (PDF, planos DWG o DXF, documentos de Word o Excel, o ZIP)',
    formatos: FORMATOS_FICHA_TECNICA,
  },
  item_imagen: { prefijo: PREFIJO_COTIZADOR_ITEM_IMAGEN, permiso: 'proyectos:escribir', uso: 'imagen de una partida del cotizador', formatos: FORMATOS_BASE },
  producto_imagen: { prefijo: PREFIJO_CATALOGO_PRODUCTO_IMAGEN, permiso: 'catalogo:escribir', uso: 'imagen o foto de un producto del catálogo', formatos: FORMATOS_BASE },
  producto_ficha_tecnica: {
    prefijo: PREFIJO_CATALOGO_FICHA_TECNICA,
    permiso: 'catalogo:escribir',
    uso: 'ficha técnica de un producto (PDF, planos DWG o DXF, documentos de Word o Excel, o ZIP)',
    formatos: FORMATOS_FICHA_TECNICA,
  },
  acabado_foto: { prefijo: PREFIJO_CATALOGO_ACABADO_FOTO, permiso: 'tienda:escribir', uso: 'muestra de un acabado del catálogo', formatos: FORMATOS_BASE },
  portafolio_imagen: { prefijo: PREFIJO_PORTAFOLIO_FICHA, permiso: 'marketing:escribir', uso: 'imagen de portada o de galería de un proyecto del portafolio', formatos: FORMATOS_BASE },
  render_imagen: { prefijo: PREFIJO_PORTAFOLIO_RENDERS, permiso: 'marketing:escribir', uso: 'render conceptual de la galería del portafolio', formatos: FORMATOS_BASE },
  comprobante_financiero: { prefijo: PREFIJO_FINANZAS_COMPROBANTES, permiso: 'finanzas:escribir', uso: 'soporte o comprobante de un movimiento financiero', formatos: FORMATOS_BASE },
  garantia_foto: { prefijo: PREFIJO_GARANTIA_FOTO, permiso: 'garantia:escribir', uso: 'foto de un caso de garantía', formatos: FORMATOS_BASE },
  persona_foto: { prefijo: PREFIJO_PERSONA_FOTO, permiso: 'equipo:escribir', uso: 'foto de una persona del equipo', formatos: FORMATOS_BASE },
} as const satisfies Record<string, DestinoArchivo>

export type ClaveDestino = keyof typeof DESTINOS_ARCHIVO

/**
 * Archivo registrado a partir de su URL: el destino al que pertenece, su clave dentro del bucket y el permiso que se exige
 * para tocarlo. Solo es un archivo registrado si es hijo DIRECTO de la carpeta de un destino y la URL es de nuestro bucket
 * (lib/r2/bucket.ts). Devuelve null para cualquier otra URL: carpetas que no son de un destino, subcarpetas, hosts ajenos,
 * consultas, rutas con "..", o URLs con formato raro.
 */
export function resolverArchivoPorUrl(url: string): { clave: ClaveDestino; destino: DestinoArchivo; objeto: string } | null {
  for (const [clave, destino] of Object.entries(DESTINOS_ARCHIVO) as [ClaveDestino, DestinoArchivo][]) {
    if (esUrlDeCarpetaDeNuestroBucket(url, destino.prefijo)) {
      return { clave, destino, objeto: claveDeUrl(url) }
    }
  }
  return null
}

/** Clave del objeto en el bucket: la ruta de la URL sin la barra inicial, decodificada. Solo se llama con URLs ya validadas. */
function claveDeUrl(url: string): string {
  return decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')
}

/**
 * Destino registrado para una carpeta de R2, o null si la carpeta no es de ningún destino. Se usa para que el ERP
 * no escriba en una carpeta que el cliente elija libremente.
 */
export function resolverDestinoPorPrefijo(prefijo: string): DestinoArchivo | null {
  const coincidencias = Object.values(DESTINOS_ARCHIVO).filter((d) => d.prefijo === prefijo)
  return coincidencias.length === 1 ? coincidencias[0] : null
}
