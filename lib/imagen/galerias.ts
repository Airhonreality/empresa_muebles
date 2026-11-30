// WS-D (deuda cero): galerías de imagen PÚBLICAS (portafolio.galeria_portafolio_url y
// productos_catalogo.galeria_imagenes_url). Pura: sin React ni base de datos.
// Escritura: whitelist R2 + alt/pie. Lectura: ver urlsDe / leerImagenes en ./persistencia.
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { leerImagenes, sanitizarGuardadas, urlsDe } from './persistencia'
import type { FotoRaw, ImagenGuardada } from './tipos'

/**
 * Galería a guardar: whitelist R2 (sanitizarUrlsFotos), conserva alt y pie y no repite URLs.
 * Acepta la forma vieja (lista de strings) y la nueva (objetos). Mismo orden y dedupe que antes
 * (sanitizarUrlsFotos ya deduplicaba la lista de strings).
 */
export function galeriaAGuardar(raw: FotoRaw[] | unknown): ImagenGuardada[] {
  const guardadas = sanitizarGuardadas(raw, (u) => sanitizarUrlsFotos([u])?.[0] ?? null)
  const vistas = new Set<string>()
  return guardadas.filter((img) => {
    if (vistas.has(img.url)) return false
    vistas.add(img.url)
    return true
  })
}

/**
 * Editor (ImagePicker trabaja con URLs sueltas): al guardar, cada URL que sigue en la galería
 * recupera su objeto original, con alt y pie. Las URLs nuevas entran como string y se sanean después.
 */
export function conservarAtributos(urls: string[], originales: readonly FotoRaw[] | null | undefined): FotoRaw[] {
  const porUrl = new Map<string, FotoRaw>()
  for (const o of originales ?? []) {
    const url = typeof o === 'string' ? o.trim() : (o?.url ?? '').trim()
    if (url && !porUrl.has(url)) porUrl.set(url, o)
  }
  return urls.map((u) => porUrl.get(u.trim()) ?? u)
}

/** Foto pública de un proyecto del portafolio. alt solo si la galería guardó uno. */
export interface FotoPublicaPortafolio {
  url: string
  alt?: string
}

/**
 * Fotos del detalle público de un proyecto: portada primero, luego la galería, sin URLs repetidas.
 * El alt guardado en la galería gana; si no hay, el llamador pone su alt por defecto.
 */
export function fotosPublicasPortafolio(portada: string | null | undefined, galeria: unknown): FotoPublicaPortafolio[] {
  const galeriaImgs = leerImagenes(galeria)
  const altPorUrl = new Map<string, string>()
  for (const img of galeriaImgs) {
    if (img.alt && !altPorUrl.has(img.url)) altPorUrl.set(img.url, img.alt)
  }
  const vistas = new Set<string>()
  const salida: FotoPublicaPortafolio[] = []
  for (const url of [portada?.trim() ?? '', ...galeriaImgs.map((img) => img.url)]) {
    if (!url || vistas.has(url)) continue
    vistas.add(url)
    const alt = altPorUrl.get(url)
    salida.push(alt ? { url, alt } : { url })
  }
  return salida
}

/**
 * Lista de imágenes del JSON-LD (CreativeWork.image) de un proyecto. Conserva la forma original:
 * portada y galería en orden, SIN deduplicar (así sale hoy en la página).
 */
export function imagenesJsonLdPortafolio(portada: string | null | undefined, galeria: unknown): string[] {
  return [portada, ...urlsDe(galeria)].filter(Boolean) as string[]
}
