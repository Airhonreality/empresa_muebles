// WS-C (t-200): saneamiento de escritura para columnas jsonb internas (no públicas).
// Pura: sin React ni base de datos. Las acciones de servidor la usan antes de insertar.
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { sanitizarGuardadas } from './persistencia'
import type { FotoRaw, ImagenGuardada } from './tipos'

/** Fotos alojadas en R2: whitelist de dominio (sanitizarUrlsFotos), conserva alt y pie. */
export function fotosInternas(raw: unknown): ImagenGuardada[] {
  return sanitizarGuardadas(raw, (u) => sanitizarUrlsFotos([u])?.[0] ?? null)
}

/**
 * Documentos de proyecto: imagen (r2) con la whitelist de R2, o enlace de Drive (un solo
 * elemento http/https, sin whitelist porque el enlace no vive en R2).
 */
export function imagenesDocumento(alojador: 'r2' | 'drive_veta_erp', raw: FotoRaw[] | unknown): ImagenGuardada[] {
  if (alojador === 'r2') return fotosInternas(raw)
  return sanitizarGuardadas(raw, (u) => (/^https?:\/\//i.test(u) ? u : null)).slice(0, 1)
}
