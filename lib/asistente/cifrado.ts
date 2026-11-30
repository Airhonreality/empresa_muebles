// lib/asistente/cifrado.ts
// Cifrado de las claves de proveedor del asistente (AES-256-GCM).
// La clave de cifrado se DERIVA de SESSION_SECRET (ya existe en el entorno del ERP) con HKDF-SHA256
// y una etiqueta fija de contexto. No se necesita ninguna variable nueva.
// Consecuencia documentada: si SESSION_SECRET cambia, las claves guardadas dejan de descifrarse
// y deben volver a ingresarse desde Configuración del asistente. No hay re-cifrado automático.
// Formato del texto cifrado (versionado, decisión D-I):  "v1:" + base64( iv[12] | tag[16] | ciphertext ).
// IV aleatorio por cada cifrado. Un texto sin prefijo se rechaza; un prefijo de versión desconocida también.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

const ALGORITMO = 'aes-256-gcm'
const LONG_IV = 12
const LONG_TAG = 16
const LONG_CLAVE = 32
const MIN_LONG_SECRETO = 32
const ETIQUETA_CONTEXTO = 'veta-erp/asistente/claves-proveedor/v1'
const VERSION_ACTUAL = 'v1'
const PREFIJO_VERSION = /^v(\d+):/

function claveDeCifrado(): Buffer {
  const secreto = process.env.SESSION_SECRET
  if (!secreto || secreto.length < MIN_LONG_SECRETO) {
    throw new Error('SESSION_SECRET no definida o demasiado corta: el asistente no puede cifrar ni descifrar claves.')
  }
  const derivada = hkdfSync('sha256', Buffer.from(secreto, 'utf8'), Buffer.alloc(0), ETIQUETA_CONTEXTO, LONG_CLAVE)
  return Buffer.from(derivada)
}

export function cifrar(texto: string): string {
  const clave = claveDeCifrado()
  const iv = randomBytes(LONG_IV)
  const cifrador = createCipheriv(ALGORITMO, clave, iv)
  const contenido = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()])
  const tag = cifrador.getAuthTag()
  return `${VERSION_ACTUAL}:${Buffer.concat([iv, tag, contenido]).toString('base64')}`
}

export function descifrar(cifrado: string): string {
  const prefijo = PREFIJO_VERSION.exec(cifrado)
  if (!prefijo) {
    throw new Error('formato de clave no reconocido')
  }
  if (`v${prefijo[1]}` !== VERSION_ACTUAL) {
    throw new Error('versión de clave no soportada')
  }
  const clave = claveDeCifrado()
  const datos = Buffer.from(cifrado.slice(prefijo[0].length), 'base64')
  if (datos.length <= LONG_IV + LONG_TAG) {
    throw new Error('formato de clave no reconocido')
  }
  const iv = datos.subarray(0, LONG_IV)
  const tag = datos.subarray(LONG_IV, LONG_IV + LONG_TAG)
  const contenido = datos.subarray(LONG_IV + LONG_TAG)
  const descifrador = createDecipheriv(ALGORITMO, clave, iv)
  descifrador.setAuthTag(tag)
  try {
    return Buffer.concat([descifrador.update(contenido), descifrador.final()]).toString('utf8')
  } catch {
    // Mensaje genérico: no revelar si falló la clave, el secreto o el contenido.
    throw new Error('no se pudo descifrar la clave guardada: vuelva a ingresarla en Configuración del asistente')
  }
}
