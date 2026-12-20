// Reglas del portafolio público de proyectos. Única fuente: la usan las server actions del ERP
// (lib/data/actions/portafolio.ts) y las operaciones MCP (lib/ops/entidades/equipo-catalogos.ts).
//
// Reglas:
//  - el slug se genera desde la categoría y el barrio, y se le añade sufijo -2, -3… si ya existe. No se cambia al editar.
//  - las URLs de imagen y galería se sanean antes de guardarse (mismo criterio que el ERP).
//  - el orden por defecto es el número de entradas actuales (la nueva va al final).
//
// Las funciones NO abren transacciones: quien llama decide la transacción.
import { count, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { generarSlugPortafolioBase } from '@/lib/utils/portafolio-slug'
import { sanitizarUrlIndividual } from '@/lib/r2/sanitize'
import { galeriaAGuardar } from '@/lib/imagen/galerias'

export type FilaPortafolio = typeof s.portafolio.$inferSelect

export interface AltaPortafolio {
  titulo: string
  categoriaEspacio: string
  proyectoId?: string | null
  descripcionComercial?: string | null
  espacioVarianteId?: string | null
  materialesDestacados?: unknown[]
  precioReferencial?: string | null
  imagenPortafolioUrl?: string | null
  galeriaPortafolioUrl?: unknown
  barrio?: string | null
  tipoProyecto?: string | null
  publicado?: boolean
  destacado?: boolean
  orden?: number
}

/** Cambios de una entrada existente. El slug no aparece: no se edita, aunque lo traiga el llamador. */
export type CambiosPortafolio = Partial<Omit<AltaPortafolio, 'categoriaEspacio'>> & { categoriaEspacio?: string }

/** Slug libre a partir de la categoría y el barrio: base, o base-2, base-3… si la base ya está tomada. */
export async function slugPortafolioLibre(ex: Ejecutor, categoriaEspacio: string, barrio: string | null): Promise<string> {
  const base = generarSlugPortafolioBase(categoriaEspacio, barrio)
  let slug = base
  let sufijo = 2
  while ((await ex.select({ id: s.portafolio.id }).from(s.portafolio).where(eq(s.portafolio.slug, slug))).length > 0) {
    slug = `${base}-${sufijo}`
    sufijo++
  }
  return slug
}

export async function crearPortafolio(ex: Ejecutor, datos: AltaPortafolio): Promise<FilaPortafolio> {
  let orden = datos.orden
  if (orden === undefined) {
    const [{ valor }] = await ex.select({ valor: count() }).from(s.portafolio)
    orden = valor
  }
  const slug = await slugPortafolioLibre(ex, datos.categoriaEspacio, datos.barrio ?? null)
  const [nuevo] = await ex
    .insert(s.portafolio)
    .values({
      proyectoId: datos.proyectoId ?? null,
      titulo: datos.titulo,
      descripcionComercial: datos.descripcionComercial ?? null,
      categoriaEspacio: datos.categoriaEspacio,
      espacioVarianteId: datos.espacioVarianteId ?? null,
      materialesDestacados: datos.materialesDestacados ?? [],
      precioReferencial: datos.precioReferencial ?? null,
      imagenPortafolioUrl: datos.imagenPortafolioUrl ? sanitizarUrlIndividual(datos.imagenPortafolioUrl) : null,
      galeriaPortafolioUrl: galeriaAGuardar(datos.galeriaPortafolioUrl),
      barrio: datos.barrio ?? null,
      tipoProyecto: datos.tipoProyecto ?? null,
      publicado: datos.publicado ?? false,
      destacado: datos.destacado ?? false,
      orden,
      slug,
    })
    .returning()
  return nuevo
}

/** Edita una entrada. Devuelve null si no existe. El slug nunca cambia. */
export async function actualizarPortafolio(ex: Ejecutor, id: string, cambios: CambiosPortafolio): Promise<FilaPortafolio | null> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { slug: _slugIgnorado, ...seguro } = cambios as CambiosPortafolio & { slug?: string }
  const cambiosSaneados: Record<string, unknown> = { ...seguro }
  if (seguro.imagenPortafolioUrl !== undefined) cambiosSaneados.imagenPortafolioUrl = sanitizarUrlIndividual(seguro.imagenPortafolioUrl)
  if (seguro.galeriaPortafolioUrl !== undefined) cambiosSaneados.galeriaPortafolioUrl = galeriaAGuardar(seguro.galeriaPortafolioUrl)
  const [actualizada] = await ex
    .update(s.portafolio)
    .set({ ...cambiosSaneados, updatedAt: new Date().toISOString() })
    .where(eq(s.portafolio.id, id))
    .returning()
  return actualizada ?? null
}

/** Publica (publicado=true) o despublica una entrada. Devuelve null si no existe. */
export async function fijarPublicadoPortafolio(ex: Ejecutor, id: string, publicado: boolean): Promise<FilaPortafolio | null> {
  const [actualizada] = await ex
    .update(s.portafolio)
    .set({ publicado, updatedAt: new Date().toISOString() })
    .where(eq(s.portafolio.id, id))
    .returning()
  return actualizada ?? null
}

/** Elimina una entrada. No toca el proyecto, la variante ni los demás espacios relacionados. */
export async function eliminarPortafolio(ex: Ejecutor, id: string): Promise<boolean> {
  const eliminadas = await ex.delete(s.portafolio).where(eq(s.portafolio.id, id)).returning({ id: s.portafolio.id })
  return eliminadas.length > 0
}
