// lib/archivos/subida.ts
// Reglas puras para subir un archivo desde el MCP: qué formatos se aceptan, cuánto puede pesar, cómo se decodifica
// y cómo se llama el objeto. No toca R2 ni la base; lo que se escribe en el almacén lo decide el llamador.
//
// Decisiones:
// - El formato se decide por el CONTENIDO (la cabecera de bytes), nunca por el nombre ni por el tipo que declara
//   quien llama. Así un HTML o un ejecutable llamado "plano.jpg" no entra.
// - Solo JPEG, PNG, WebP y PDF. Sin SVG: puede llevar scripts y el dominio público de R2 lo serviría como documento.
// - Límite de 3 MiB por archivo. La petición MCP lleva el archivo en base64 (+33 %), y Vercel limita el cuerpo de
//   cada petición a 4,5 MB según su documentación pública (no verificado en este entorno). 3 MiB en base64 son 4 MiB.

/** Tamaño máximo del archivo ya decodificado. */
export const LIMITE_BYTES_SUBIDA_MCP = 3 * 1024 * 1024

/** Longitud máxima del texto base64 que cabe en el límite: 4 caracteres por cada 3 bytes. */
export const LIMITE_BASE64_CARACTERES = Math.ceil(LIMITE_BYTES_SUBIDA_MCP / 3) * 4

export type TipoArchivo = 'jpeg' | 'png' | 'webp' | 'pdf'

export interface TipoDetectado {
  tipo: TipoArchivo
  mime: string
  extension: string
}

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function ascii(bytes: Uint8Array, desde: number, hasta: number): string {
  return String.fromCharCode(...bytes.subarray(desde, hasta))
}

/** Decide el formato por la cabecera del archivo. Devuelve null si no es uno de los formatos aceptados. */
export function detectarTipoArchivo(bytes: Uint8Array): TipoDetectado | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { tipo: 'jpeg', mime: 'image/jpeg', extension: '.jpg' }
  }
  if (bytes.length >= FIRMA_PNG.length && FIRMA_PNG.every((b, i) => bytes[i] === b)) {
    return { tipo: 'png', mime: 'image/png', extension: '.png' }
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    return { tipo: 'webp', mime: 'image/webp', extension: '.webp' }
  }
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-') {
    return { tipo: 'pdf', mime: 'application/pdf', extension: '.pdf' }
  }
  return null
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
}
