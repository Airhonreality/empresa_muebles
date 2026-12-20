// Reglas de testimonios y de la bitácora (artículos). Única fuente: la usan las server actions del ERP
// (lib/data/actions/portafolio.ts) y las operaciones MCP (lib/ops/entidades/equipo-catalogos.ts).
//
// Reglas:
//  - publicar un testimonio lo deja publicado, aprobado y curado a la vez; despublicar solo lo quita del sitio.
//  - el slug de un artículo de bitácora es único: slugBitacoraOcupado permite validarlo antes de escribir.
//  - la imagen de portada se sanea antes de guardarse.
//
// Las funciones NO abren transacciones: quien llama decide la transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { sanitizarUrlIndividual } from '@/lib/r2/sanitize'

export type FilaTestimonio = typeof s.testimonios.$inferSelect
export type FilaArticulo = typeof s.bitacoraArticulos.$inferSelect

/** `fuente` es opcional aunque la columna no lo sea: si no llega, crearTestimonio pone 'GBP' (valor por defecto del ERP). */
export type AltaTestimonio = Omit<typeof s.testimonios.$inferInsert, 'id' | 'createdAt' | 'updatedAt' | 'fuente'> & {
  contenido: string
  fuente?: (typeof s.testimonios.$inferInsert)['fuente']
}
export type CambiosTestimonio = Partial<Omit<AltaTestimonio, 'contenido'>> & { contenido?: string }

export interface AltaArticulo {
  slug: string
  titulo: string
  extracto?: string
  contenidoLargo: string
  categoria?: FilaArticulo['categoria']
  imagenPortada?: string | null
  fechaPublicacion?: string
  autorId?: string | null
  proyectoRelacionadoId?: string | null
  publicado?: boolean
}

/** Alta de testimonio. Los valores por defecto son los del ERP (fuente GBP, no curado, no publicado). */
export async function crearTestimonio(ex: Ejecutor, datos: AltaTestimonio): Promise<FilaTestimonio> {
  const [nuevo] = await ex
    .insert(s.testimonios)
    .values({
      contenido: datos.contenido,
      nombreAutor: datos.nombreAutor ?? null,
      rating: datos.rating ?? null,
      curado: datos.curado ?? false,
      aprobado: datos.aprobado ?? false,
      publicado: datos.publicado ?? false,
      fuente: datos.fuente ?? 'GBP',
      barrio: datos.barrio ?? null,
      tipoProyecto: datos.tipoProyecto ?? null,
      urlFuente: datos.urlFuente ?? null,
      fechaPublicacion: datos.fechaPublicacion ?? null,
      clienteId: datos.clienteId ?? null,
      proyectoId: datos.proyectoId ?? null,
    })
    .returning()
  return nuevo
}

/** Edita un testimonio. Devuelve null si no existe. Nunca cambia id ni createdAt, aunque el llamador los traiga. */
export async function actualizarTestimonio(ex: Ejecutor, id: string, cambios: CambiosTestimonio): Promise<FilaTestimonio | null> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, createdAt: _creado, ...seguro } = cambios as CambiosTestimonio & { id?: string; createdAt?: string }
  const [actualizado] = await ex
    .update(s.testimonios)
    .set({ ...seguro, updatedAt: new Date().toISOString() })
    .where(eq(s.testimonios.id, id))
    .returning()
  return actualizado ?? null
}

/** Publica: publicado, aprobado y curado a la vez (regla del ERP). */
export async function publicarTestimonio(ex: Ejecutor, id: string): Promise<FilaTestimonio | null> {
  const [actualizado] = await ex
    .update(s.testimonios)
    .set({ publicado: true, aprobado: true, curado: true, updatedAt: new Date().toISOString() })
    .where(eq(s.testimonios.id, id))
    .returning()
  return actualizado ?? null
}

/** Quita del sitio (solo publicado=false; aprobado y curado se quedan como estaban). */
export async function despublicarTestimonio(ex: Ejecutor, id: string): Promise<FilaTestimonio | null> {
  const [actualizado] = await ex
    .update(s.testimonios)
    .set({ publicado: false, updatedAt: new Date().toISOString() })
    .where(eq(s.testimonios.id, id))
    .returning()
  return actualizado ?? null
}

/** Id del artículo que ya usa ese slug, o null si está libre. */
export async function slugBitacoraOcupado(ex: Ejecutor, slug: string): Promise<string | null> {
  const [fila] = await ex.select({ id: s.bitacoraArticulos.id }).from(s.bitacoraArticulos).where(eq(s.bitacoraArticulos.slug, slug))
  return fila?.id ?? null
}

/** Alta de artículo de bitácora. El slug debe estar libre (validarlo antes con slugBitacoraOcupado). */
export async function crearArticuloBitacora(ex: Ejecutor, datos: AltaArticulo): Promise<FilaArticulo> {
  const ahora = new Date().toISOString()
  const [nuevo] = await ex
    .insert(s.bitacoraArticulos)
    .values({
      slug: datos.slug,
      titulo: datos.titulo,
      extracto: datos.extracto ?? '',
      contenidoLargo: datos.contenidoLargo,
      categoria: datos.categoria ?? 'casos_estudio',
      imagenPortada: datos.imagenPortada ? sanitizarUrlIndividual(datos.imagenPortada) : null,
      fechaPublicacion: datos.fechaPublicacion ?? ahora,
      autorId: datos.autorId ?? null,
      proyectoRelacionadoId: datos.proyectoRelacionadoId ?? null,
      publicado: datos.publicado ?? false,
    })
    .returning()
  return nuevo
}
