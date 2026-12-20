// Forma a guardar de las fotos de un espacio (columna jsonb). Extraída de lib/data/actions/core.ts.
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { sanitizarGuardadas } from '@/lib/imagen/persistencia'

/** Forma a guardar en la columna jsonb: prefiere `imagenes` (forma nueva) y cae a la lista vieja. */
export function fotosAGuardar(imagenes: unknown, fotosLegacy: unknown) {
  const origen = imagenes !== undefined ? imagenes : fotosLegacy
  return sanitizarGuardadas(origen, (u) => sanitizarUrlsFotos([u])?.[0] ?? null)
}
