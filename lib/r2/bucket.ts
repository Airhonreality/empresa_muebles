// Origen del bucket público de R2 y las comprobaciones de URL que dependen de él.
// Un solo lugar decide el origen: la subida (lib/r2/persistir.ts) y todas las validaciones de URL que
// reciben imágenes (renders, fotos de espacio) usan origenPublicoR2(). Así, lo que devuelve archivos.subir
// siempre es aceptado por las operaciones que lo guardan, tenga o no CF_R2_PUBLIC_DOMAIN en el entorno.
// Pura: sin S3, sin base de datos. Solo lee el entorno cuando se le pide.
import { esUrlR2, R2_PUBLIC_DOMAIN, sanitizarUrlsFotos } from './sanitize'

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
 * Además del host: sin consulta ni fragmento, y el archivo debe ser hijo DIRECTO de `carpeta` (sin carpetas
 * hermanas ni subcarpetas: "cotizador/artefactos/archivos/x.pdf" no entra en "cotizador/artefactos"; sin
 * segmentos "." o "..", sin barras codificadas, sin archivo vacío). Cada subida de la app es un hijo directo
 * de su prefijo (buildKey en lib/r2/persistir.ts), así que la regla no rechaza nada que la app haya escrito.
 */
export function esUrlDeCarpetaDelBucket(url: string, carpeta: string, origen: string = origenPublicoR2()): boolean {
  if (!esUrlDelBucket(url, origen)) return false
  const u = new URL(url)
  if (u.search !== '' || u.hash !== '') return false
  const base = carpeta.replace(/^\/+|\/+$/g, '')
  if (base === '') return false
  const prefijo = `/${base}/`
  if (!u.pathname.startsWith(prefijo) || u.pathname.endsWith('/')) return false
  const resto = u.pathname.slice(prefijo.length)
  if (resto.includes('/')) return false
  return segmentoSeguro(resto)
}

/**
 * Lista de archivos (archivosUrls) que se guardan: sanitizada, sin repetidos, y solo URLs del origen
 * configurado (CF_R2_PUBLIC_DOMAIN) o de los hosts r2.dev que ya se guardaron antes. La usan el ERP
 * (lib/cotizador/artefactos.ts) y el MCP (lib/validacion/imagen-mcp.ts), así que lo que el MCP acepta es
 * exactamente lo que el ERP conserva. Antes, el ERP filtraba con un host fijo y descartaba en silencio un
 * archivo subido al dominio configurado.
 */
export function archivosAceptadosDelBucket(urls: string[] | null | undefined, origen: string = origenPublicoR2()): string[] {
  return (sanitizarUrlsFotos(urls) ?? []).filter((u) => esUrlDelBucket(u, origen) || esUrlR2(u))
}

/**
 * Orígenes de NUESTRO bucket que se aceptan como fuente de un archivo: el configurado y el dominio r2.dev
 * histórico (el que ya quedó guardado en la base si CF_R2_PUBLIC_DOMAIN cambió después). Así lo que una
 * lectura devuelve siempre se puede reenviar tal cual en un reemplazo de lista. El dominio histórico está
 * fijo en el código: es nuestro bucket, no un host de terceros.
 */
export function origenesDelBucket(): string[] {
  const actual = origenPublicoR2()
  return actual === R2_PUBLIC_DOMAIN ? [actual] : [actual, R2_PUBLIC_DOMAIN]
}

/** Regla de carpeta para el MCP: la URL es de nuestro bucket (cualquiera de sus orígenes) y es hijo directo de la carpeta. */
export function esUrlDeCarpetaDeNuestroBucket(url: string, carpeta: string): boolean {
  return origenesDelBucket().some((origen) => esUrlDeCarpetaDelBucket(url, carpeta, origen))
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
