// Origen del bucket público de R2 y las comprobaciones de URL que dependen de él.
// Un solo lugar decide el origen: la subida (lib/r2/persistir.ts) y todas las validaciones de URL que
// reciben imágenes (renders, fotos de espacio) usan origenPublicoR2(). Así, lo que devuelve archivos.subir
// siempre es aceptado por las operaciones que lo guardan, tenga o no CF_R2_PUBLIC_DOMAIN en el entorno.
// Pura: sin S3, sin base de datos. Solo lee el entorno cuando se le pide.
import { R2_PUBLIC_DOMAIN } from './sanitize'

/**
 * Origen público del bucket, sin barra final. Usa CF_R2_PUBLIC_DOMAIN si está definida y no es el endpoint
 * privado; si no, el dominio público r2.dev de Veta Dorada (la misma regla que usaba la subida del ERP).
 */
export function origenPublicoR2(env: Record<string, string | undefined> = process.env): string {
  const configurado = env.CF_R2_PUBLIC_DOMAIN
  if (configurado && !configurado.includes('r2.cloudflarestorage.com')) return configurado.replace(/\/$/, '')
  return R2_PUBLIC_DOMAIN
}

/**
 * https, sin credenciales y con el host exacto del origen. Comparar el host (no buscar subcadenas)
 * evita dominios como "pub-...r2.dev.evil.example". Devuelve false ante cualquier URL que no parsea.
 */
export function esUrlDelBucket(url: string, origen: string = origenPublicoR2()): boolean {
  try {
    const u = new URL(url)
    const o = new URL(origen)
    return u.protocol === 'https:' && u.username === '' && u.password === '' && u.host === o.host
  } catch {
    return false
  }
}

/**
 * Además del host: sin consulta ni fragmento, y la ruta debe quedar dentro de `carpeta` (sin carpetas
 * hermanas, sin segmentos "." o "..", sin barras codificadas, sin archivo vacío). Es la regla de las fotos
 * de espacio: cada campo acepta solo archivos de su propia carpeta, la que usa archivos.subir.
 */
export function esUrlDeCarpetaDelBucket(url: string, carpeta: string, origen: string = origenPublicoR2()): boolean {
  if (!esUrlDelBucket(url, origen)) return false
  const u = new URL(url)
  if (u.search !== '' || u.hash !== '') return false
  const base = carpeta.replace(/^\/+|\/+$/g, '')
  if (base === '') return false
  const prefijo = `/${base}/`
  if (!u.pathname.startsWith(prefijo) || u.pathname.endsWith('/')) return false
  return u.pathname.split('/').every(segmentoSeguro)
}

function segmentoSeguro(segmento: string): boolean {
  let decodificado: string
  try {
    decodificado = decodeURIComponent(segmento)
  } catch {
    return false
  }
  if (decodificado === '.' || decodificado === '..') return false
  if (decodificado.includes('/') || decodificado.includes('\\')) return false
  return !/[\u0000-\u001f\u007f]/.test(decodificado)
}
