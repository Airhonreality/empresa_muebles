// lib/archivos/subida.ts
// Reglas puras para subir un archivo desde el MCP: qué formatos reconoce, cuánto puede pesar, cómo se decodifica
// y cómo se llama el objeto. No toca R2 ni la base; lo que se escribe en el almacén lo decide el llamador.
//
// Decisiones:
// - El formato se decide por el CONTENIDO (la cabecera de bytes), nunca por el nombre ni por el tipo que declara
//   quien llama. Así un HTML o un ejecutable llamado "plano.jpg" no entra.
// - Imágenes (JPEG, PNG, WebP) y PDF: aceptados en todos los destinos.
// - Planos (DWG, DXF) y documentos de oficina (DOC, DOCX, XLS, XLSX, ZIP): solo en los destinos que los piden
//   (fichas técnicas de artefacto), igual que el selector de esos formularios en el ERP.
// - Sin HTML, SVG ni ejecutables: el dominio público de R2 podría servirlos como página. Planos y oficina se sirven
//   como descarga (application/octet-stream o el MIME de Office).
// - ZIP sirve a .zip, .docx y .xlsx, y OLE2 a .doc y .xls: comparten firma. Ahí el nombre declarado elige el tipo, y
//   tiene que coincidir con el contenido. No se inspeccionan macros ni el contenido de los ZIP (hallazgo 32).
// - Límite de 3 MiB por archivo. La petición MCP lleva el archivo en base64 (+33 %), y Vercel limita el cuerpo de
//   cada petición a 4,5 MB según su documentación pública (no verificado en este entorno). 3 MiB en base64 son 4 MiB.

/** Tamaño máximo del archivo ya decodificado. */
export const LIMITE_BYTES_SUBIDA_MCP = 3 * 1024 * 1024

/** Longitud máxima del texto base64 que cabe en el límite: 4 caracteres por cada 3 bytes. */
export const LIMITE_BASE64_CARACTERES = Math.ceil(LIMITE_BYTES_SUBIDA_MCP / 3) * 4

export const TIPOS_ARCHIVO = ['jpeg', 'png', 'webp', 'pdf', 'dwg', 'dxf', 'doc', 'docx', 'xls', 'xlsx', 'zip'] as const
export type TipoArchivo = (typeof TIPOS_ARCHIVO)[number]

/** Imágenes y PDF: aceptados en todos los destinos. */
export const FORMATOS_BASE: readonly TipoArchivo[] = ['jpeg', 'png', 'webp', 'pdf']

/** Planos y documentos de oficina: solo en los destinos que los piden (fichas técnicas de artefacto). */
export const FORMATOS_PLANOS: readonly TipoArchivo[] = ['dwg', 'dxf', 'doc', 'docx', 'xls', 'xlsx', 'zip']

const ETIQUETA: Record<TipoArchivo, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  pdf: 'PDF',
  dwg: 'DWG',
  dxf: 'DXF',
  doc: 'DOC',
  docx: 'DOCX',
  xls: 'XLS',
  xlsx: 'XLSX',
  zip: 'ZIP',
}

/** Lista legible para mensajes: "JPEG, PNG o WebP". */
export function listarFormatos(tipos: readonly TipoArchivo[]): string {
  const nombres = tipos.map((t) => ETIQUETA[t])
  if (nombres.length <= 1) return nombres.join('')
  return `${nombres.slice(0, -1).join(', ')} o ${nombres[nombres.length - 1]}`
}

export interface TipoDetectado {
  tipo: TipoArchivo
  mime: string
  extension: string
}

const FORMATO: Record<TipoArchivo, Omit<TipoDetectado, 'tipo'>> = {
  jpeg: { mime: 'image/jpeg', extension: '.jpg' },
  png: { mime: 'image/png', extension: '.png' },
  webp: { mime: 'image/webp', extension: '.webp' },
  pdf: { mime: 'application/pdf', extension: '.pdf' },
  dwg: { mime: 'application/octet-stream', extension: '.dwg' },
  dxf: { mime: 'application/octet-stream', extension: '.dxf' },
  doc: { mime: 'application/msword', extension: '.doc' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: '.docx' },
  xls: { mime: 'application/vnd.ms-excel', extension: '.xls' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: '.xlsx' },
  zip: { mime: 'application/zip', extension: '.zip' },
}

export type IdentificacionArchivo = { ok: true; formato: TipoDetectado } | { ok: false; motivo: string }

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const FIRMA_OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

function ascii(bytes: Uint8Array, desde: number, hasta: number): string {
  return String.fromCharCode(...bytes.subarray(desde, hasta))
}

function empiezaCon(bytes: Uint8Array, firma: readonly number[]): boolean {
  return bytes.length >= firma.length && firma.every((b, i) => bytes[i] === b)
}

/** AutoCAD: "AC10" seguido de dos dígitos de versión (AC1015, AC1024, ...). */
function esDwg(bytes: Uint8Array): boolean {
  return bytes.length >= 6 && ascii(bytes, 0, 4) === 'AC10' && /^\d\d$/.test(ascii(bytes, 4, 6))
}

/**
 * DXF es texto: sin bytes nulos en la cabecera y con el primer grupo "0 / SECTION / 2 / nombre". El comentario
 * opcional (999) va antes. Un texto cualquiera no entra: hace falta esa estructura al comienzo.
 */
function esDxf(bytes: Uint8Array): boolean {
  const cabecera = bytes.subarray(0, Math.min(bytes.length, 512))
  if (cabecera.includes(0)) return false
  const texto = ascii(bytes, 0, cabecera.length).replace(/^ï»¿/, '')
  return /^\s*(?:999\r?\n[^\r\n]*\r?\n\s*)?0\r?\nSECTION\r?\n\s*2\r?\n/.test(texto)
}

/** ZIP: "PK" con firma local (03 04) o de archivo vacío (05 06). Sirve a .zip, .docx y .xlsx. */
function esZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
}

/** Extensión que declara el nombre (".docx"), en minúsculas, o "" si no declara ninguna. */
export function extensionDeclarada(nombre: string): string {
  const coincidencia = /\.([A-Za-z0-9]{1,10})$/.exec(nombre.trim())
  return coincidencia ? `.${coincidencia[1].toLowerCase()}` : ''
}

function reconocido(tipo: TipoArchivo): IdentificacionArchivo {
  return { ok: true, formato: { tipo, ...FORMATO[tipo] } }
}

/** Dentro de un contenedor compartido (ZIP u OLE2), el nombre declarado tiene que decir qué formato es. */
function elegirEnFamilia(familia: readonly TipoArchivo[], nombre: string, descripcion: string): IdentificacionArchivo {
  const ext = extensionDeclarada(nombre)
  const tipo = familia.find((t) => FORMATO[t].extension === ext)
  if (tipo) return reconocido(tipo)
  const posibles = familia.map((t) => FORMATO[t].extension).join(', ')
  const declarado = ext ? `termina en ${ext}` : 'no tiene extensión'
  return { ok: false, motivo: `El contenido es ${descripcion}: el nombre debe terminar en ${posibles} (ahora ${declarado}).` }
}

/**
 * Decide el formato por la cabecera del archivo. `nombre` solo pesa dentro de un contenedor compartido (ZIP, OLE2).
 * Si el contenido no es un formato aceptado, el motivo dice cuáles lo son.
 */
export function identificarArchivo(bytes: Uint8Array, nombre: string): IdentificacionArchivo {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return reconocido('jpeg')
  if (empiezaCon(bytes, FIRMA_PNG)) return reconocido('png')
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return reconocido('webp')
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-') return reconocido('pdf')
  if (esDwg(bytes)) return reconocido('dwg')
  if (esDxf(bytes)) return reconocido('dxf')
  if (empiezaCon(bytes, FIRMA_OLE2)) return elegirEnFamilia(['doc', 'xls'], nombre, 'un documento de Word o Excel de formato anterior')
  if (esZip(bytes)) return elegirEnFamilia(['docx', 'xlsx', 'zip'], nombre, 'un archivo ZIP (ZIP, Word o Excel moderno)')
  return { ok: false, motivo: `El contenido no es ${listarFormatos([...FORMATOS_BASE, ...FORMATOS_PLANOS])}. Revisa el archivo.` }
}

export type DecodificacionBase64 = { ok: true; bytes: Buffer } | { ok: false; motivo: string }

const BASE64_ESTRICTO = /^[A-Za-z0-9+/]+={0,2}$/

/**
 * Decodifica base64 estricto: alfabeto estándar, longitud múltiplo de 4, sin prefijo "data:" y con la codificación
 * canónica (sin bits sobrantes). Así no hay dos textos distintos que den el mismo archivo.
 * El mensaje nunca incluye el contenido recibido.
 */
export function decodificarBase64Canonico(texto: string): DecodificacionBase64 {
  if (texto.length === 0) return { ok: false, motivo: 'El contenido del archivo está vacío.' }
  if (texto.length > LIMITE_BASE64_CARACTERES) {
    return { ok: false, motivo: `El archivo supera el límite de ${LIMITE_BYTES_SUBIDA_MCP / 1024 / 1024} MB.` }
  }
  if (texto.length % 4 !== 0 || !BASE64_ESTRICTO.test(texto)) {
    return { ok: false, motivo: 'El contenido no es base64 válido: usa solo base64 estándar, sin prefijo "data:".' }
  }
  const bytes = Buffer.from(texto, 'base64')
  if (bytes.toString('base64') !== texto) {
    return { ok: false, motivo: 'El contenido base64 no está codificado de forma canónica.' }
  }
  return { ok: true, bytes }
}

/**
 * Nombre seguro para el objeto en R2: sin carpetas, sin acentos ni caracteres raros, y con la extensión que
 * corresponde al contenido real (no a la que escribió quien llama).
 */
export function nombreSeguro(nombre: string, extension: string): string {
  const base = nombre.split(/[\\/]/).pop() ?? ''
  const sinExtension = base.replace(/\.[^.]*$/, '')
  const limpio = sinExtension
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80)
  return `${limpio || 'archivo'}${extension}`
}

/** Lo que necesita una operación para guardar un archivo. La implementación de producción es lib/r2/persistir.ts. */
export interface AlmacenArchivos {
  persistir(archivo: { rawBuffer: Buffer; mime: string; prefix: string; fileName: string }): Promise<string>
  /** Borra el objeto con esta clave (ruta dentro del bucket, sin barra inicial). La operación que lo llama ya validó el destino y el permiso. */
  borrar(archivo: { clave: string }): Promise<void>
}
