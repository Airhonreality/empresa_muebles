// Reglas de atributos técnicos (tarjetas "Validación Técnica" de cada landing de espacio). Única fuente: la usan
// las server actions del ERP (lib/data/actions/atributos-tecnicos.ts) y las operaciones MCP.
//
// Reglas:
//  - el orden nuevo va al final (número de atributos actuales).
//  - la imagen se sanea antes de guardarse.
//
// Las funciones NO abren transacciones: quien llama decide la transacción.
import { count, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { sanitizarUrlIndividual } from '@/lib/r2/sanitize'

export type FilaAtributo = typeof s.atributosTecnicos.$inferSelect

export interface AltaAtributo {
  tipoEspacio: string
  titulo: string
  cuerpo: string
  badge?: string | null
  imagenUrl?: string | null
  visible?: boolean
  orden?: number
}

export type CambiosAtributo = Partial<AltaAtributo>

export async function crearAtributo(ex: Ejecutor, datos: AltaAtributo): Promise<FilaAtributo> {
  let orden = datos.orden
  if (orden === undefined) {
    const [{ valor }] = await ex.select({ valor: count() }).from(s.atributosTecnicos)
    orden = valor
  }
  const [nuevo] = await ex
    .insert(s.atributosTecnicos)
    .values({
      tipoEspacio: datos.tipoEspacio,
      titulo: datos.titulo,
      cuerpo: datos.cuerpo,
      badge: datos.badge ?? null,
      imagenUrl: datos.imagenUrl ? sanitizarUrlIndividual(datos.imagenUrl) : null,
      visible: datos.visible ?? true,
      orden,
    })
    .returning()
  return nuevo
}

/** Edita un atributo. Devuelve null si no existe. */
export async function actualizarAtributo(ex: Ejecutor, id: string, cambios: CambiosAtributo): Promise<FilaAtributo | null> {
  const saneados: CambiosAtributo = { ...cambios }
  if (cambios.imagenUrl !== undefined) saneados.imagenUrl = sanitizarUrlIndividual(cambios.imagenUrl)
  const [actualizado] = await ex.update(s.atributosTecnicos).set(saneados).where(eq(s.atributosTecnicos.id, id)).returning()
  return actualizado ?? null
}

export async function eliminarAtributo(ex: Ejecutor, id: string): Promise<boolean> {
  const eliminados = await ex.delete(s.atributosTecnicos).where(eq(s.atributosTecnicos.id, id)).returning({ id: s.atributosTecnicos.id })
  return eliminados.length > 0
}
