'use server'
// Server Actions del cluster F-03 (portafolio de proyectos) + testimonios + módulos-artefactos + F-15 (bitácora).
// Porta 1:1 la lógica de lib/data/mock-store.ts. Ver plan_f10_migracion.md §3.1d.
import { and, eq, count, desc } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type {
  Portafolio, Testimonio, ModuloArtefacto, TipoModuloArtefacto, FuenteModuloArtefacto, BitacoraArticulo,
} from '../contracts'
import { generarSlugPortafolioBase } from '@/lib/utils/portafolio-slug'
import { sanitizarUrlIndividual } from '@/lib/r2/sanitize'
import { galeriaAGuardar } from '@/lib/imagen/galerias'
import { protegerAccion } from '@/lib/auth/accion'

// Lectura server-side para páginas públicas (SSR/generateMetadata) que corren fuera de
// <DataStoreProvider> (no hay React ni useDataStore() disponible ahí). Réplica del patrón
// dual DATA_IMPL de lib/auth/session.ts: drizzle consulta directo, mock usa el singleton
// getDataStore() (server-only, no el hook de React) — t-133/t-134.
// Solo devuelve entradas publicado = true: un slug de borrador no se sirve en la página pública.
export const obtenerPortafolioPorSlugAction = protegerAccion({ publica: true, motivo: "Página pública /portafolio/[slug] (generateMetadata). Solo publicado=true." }, async function obtenerPortafolioPorSlugAction(slug: string): Promise<Portafolio | null> {
  if ((process.env.DATA_IMPL ?? 'mock') === 'drizzle') {
    const [row] = await db.select().from(s.portafolio).where(and(eq(s.portafolio.slug, slug), eq(s.portafolio.publicado, true))).limit(1)
    return (row as unknown as Portafolio) ?? null
  }
  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  return store.portafolio.listar().find((p) => p.slug === slug && p.publicado === true) ?? null
});

// El slug ya NO lo escribe el humano (hallazgo 2026-08-21: un slug tipeado a mano rompió la
// URL pública de un proyecto real) — se genera siempre server-side desde categoriaEspacio +
// barrio, y queda fijo después de crear (nunca lo toca actualizarPortafolioAction, para no
// romper una URL ya compartida/indexada si alguien cambia el barrio más tarde).
// t-146 (2026-08-31): proyectoId ahora es opcional — es NULL para entradas de portafolio libres
// (independientes del proyecto pero relacionables).
export const crearPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearPortafolioAction(data: Partial<Portafolio> & { titulo: string; categoriaEspacio: string }): Promise<Portafolio> {
  return db.transaction(async (tx) => {
    let orden = data.orden
    if (orden === undefined) {
      const [{ value }] = await tx.select({ value: count() }).from(s.portafolio)
      orden = value
    }
    const base = generarSlugPortafolioBase(data.categoriaEspacio, data.barrio ?? null)
    let slug = base
    let sufijo = 2
    while ((await tx.select({ id: s.portafolio.id }).from(s.portafolio).where(eq(s.portafolio.slug, slug))).length > 0) {
      slug = `${base}-${sufijo}`
      sufijo++
    }
    const [nuevo] = await tx.insert(s.portafolio).values({
      proyectoId: data.proyectoId, titulo: data.titulo, descripcionComercial: data.descripcionComercial ?? null,
      categoriaEspacio: data.categoriaEspacio, espacioVarianteId: data.espacioVarianteId ?? null, materialesDestacados: data.materialesDestacados ?? [],
      precioReferencial: data.precioReferencial ?? null, imagenPortafolioUrl: data.imagenPortafolioUrl ? sanitizarUrlIndividual(data.imagenPortafolioUrl) : null,
      galeriaPortafolioUrl: galeriaAGuardar(data.galeriaPortafolioUrl), barrio: data.barrio ?? null, tipoProyecto: data.tipoProyecto ?? null,
      publicado: data.publicado ?? false, destacado: data.destacado ?? false, orden, slug,
    }).returning()
    return nuevo as unknown as Portafolio
  })
});

export const actualizarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarPortafolioAction(
  id: string,
  partial: Partial<Pick<Portafolio, 'titulo' | 'descripcionComercial' | 'categoriaEspacio' | 'espacioVarianteId' | 'materialesDestacados' | 'precioReferencial' | 'imagenPortafolioUrl' | 'galeriaPortafolioUrl' | 'barrio' | 'tipoProyecto' | 'destacado' | 'orden'>>
): Promise<Portafolio | null> {
  // Guard en runtime, no solo de tipos: si algún caller todavía manda `slug` en el objeto
  // (el spread de un Partial no lo bloquea TypeScript en tiempo de ejecución), se descarta acá.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { slug: _slugIgnorado, ...seguro } = partial as typeof partial & { slug?: string }
  if (seguro.imagenPortafolioUrl !== undefined) seguro.imagenPortafolioUrl = sanitizarUrlIndividual(seguro.imagenPortafolioUrl)
  if (seguro.galeriaPortafolioUrl !== undefined) seguro.galeriaPortafolioUrl = galeriaAGuardar(seguro.galeriaPortafolioUrl)
  const [actualizado] = await db.update(s.portafolio).set({ ...seguro, updatedAt: new Date().toISOString() }).where(eq(s.portafolio.id, id)).returning()
  return (actualizado as unknown as Portafolio) ?? null
});

export const publicarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function publicarPortafolioAction(id: string): Promise<Portafolio | null> {
  const [actualizado] = await db.update(s.portafolio).set({ publicado: true, updatedAt: new Date().toISOString() }).where(eq(s.portafolio.id, id)).returning()
  return (actualizado as unknown as Portafolio) ?? null
});

export const despublicarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function despublicarPortafolioAction(id: string): Promise<Portafolio | null> {
  const [actualizado] = await db.update(s.portafolio).set({ publicado: false, updatedAt: new Date().toISOString() }).where(eq(s.portafolio.id, id)).returning()
  return (actualizado as unknown as Portafolio) ?? null
});

// Elimina UNA entrada de portafolio. No toca el proyecto padre, los cotizados (espacioVariante)
// ni los otros espacios del mismo proyecto — son independientes pero relacionables.
export const eliminarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function eliminarPortafolioAction(id: string): Promise<boolean> {
  await db.delete(s.portafolio).where(eq(s.portafolio.id, id))
  return true
});

// Lectura completa para el admin de testimonios (migración TanStack Query, Fase 2): a diferencia
// de listarTestimoniosPublicadosAction (solo publicados, para el sitio público), esta trae TODOS
// — publicados y sin publicar — porque la pantalla de gestión necesita verlos todos para curarlos.
export const listarTestimoniosAction = protegerAccion({ permiso: "marketing:leer" }, async function listarTestimoniosAction(): Promise<Testimonio[]> {
  const rows = await db.select().from(s.testimonios).orderBy(desc(s.testimonios.createdAt))
  return rows as unknown as Testimonio[]
});

export const crearTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearTestimonioAction(data: Partial<Testimonio> & { contenido: string }): Promise<Testimonio> {
  const [nuevo] = await db.insert(s.testimonios).values({
    contenido: data.contenido, nombreAutor: data.nombreAutor ?? null, rating: data.rating ?? null, curado: data.curado ?? false, aprobado: data.aprobado ?? false,
    publicado: data.publicado ?? false, fuente: data.fuente ?? 'GBP', barrio: data.barrio ?? null,
    tipoProyecto: data.tipoProyecto ?? null, urlFuente: data.urlFuente ?? null, fechaPublicacion: data.fechaPublicacion ?? null,
    clienteId: data.clienteId ?? null, proyectoId: data.proyectoId ?? null,
  }).returning()
  return nuevo as unknown as Testimonio
});

export const actualizarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarTestimonioAction(id: string, partial: Partial<Testimonio>): Promise<Testimonio | null> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _omit, createdAt: _c, ...rest } = partial as Partial<Testimonio> & { id?: string; createdAt?: string }
  const [actualizado] = await db.update(s.testimonios).set({ ...rest, updatedAt: new Date().toISOString() }).where(eq(s.testimonios.id, id)).returning()
  return (actualizado as unknown as Testimonio) ?? null
});

export const publicarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function publicarTestimonioAction(id: string): Promise<Testimonio | null> {
  const [actualizado] = await db.update(s.testimonios).set({ publicado: true, aprobado: true, curado: true, updatedAt: new Date().toISOString() }).where(eq(s.testimonios.id, id)).returning()
  return (actualizado as unknown as Testimonio) ?? null
});

export const despublicarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function despublicarTestimonioAction(id: string): Promise<Testimonio | null> {
  const [actualizado] = await db.update(s.testimonios).set({ publicado: false, updatedAt: new Date().toISOString() }).where(eq(s.testimonios.id, id)).returning()
  return (actualizado as unknown as Testimonio) ?? null
});

export const crearModuloArtefactoAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearModuloArtefactoAction(data: { moduloId: string; tipo: TipoModuloArtefacto; fuente: FuenteModuloArtefacto; url: string }): Promise<ModuloArtefacto> {
  const [nuevo] = await db.insert(s.modulosArtefactos).values(data).returning()
  return nuevo as unknown as ModuloArtefacto
});

export const crearBitacoraArticuloAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearBitacoraArticuloAction(data: Partial<BitacoraArticulo> & { slug: string; titulo: string; contenidoLargo: string }): Promise<BitacoraArticulo> {
  const now = new Date().toISOString()
  const [nuevo] = await db.insert(s.bitacoraArticulos).values({
    slug: data.slug, titulo: data.titulo, extracto: data.extracto ?? '', contenidoLargo: data.contenidoLargo,
    categoria: data.categoria ?? 'casos_estudio', imagenPortada: data.imagenPortada ? sanitizarUrlIndividual(data.imagenPortada) : null,
    fechaPublicacion: data.fechaPublicacion ?? now, autorId: data.autorId ?? null,
    proyectoRelacionadoId: data.proyectoRelacionadoId ?? null, publicado: data.publicado ?? false,
  }).returning()
  return nuevo as unknown as BitacoraArticulo
});

// Solo artículos publicado = true (mismo criterio en la página, el sitemap y llms.txt).
export const obtenerBitacoraPorSlugAction = protegerAccion({ publica: true, motivo: "Página pública /bitacora/[slug]. Solo publicado=true." }, async function obtenerBitacoraPorSlugAction(slug: string): Promise<BitacoraArticulo | null> {
  if ((process.env.DATA_IMPL ?? 'mock') === 'drizzle') {
    const [row] = await db.select().from(s.bitacoraArticulos).where(and(eq(s.bitacoraArticulos.slug, slug), eq(s.bitacoraArticulos.publicado, true))).limit(1)
    return (row as unknown as BitacoraArticulo) ?? null
  }
  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  // Asumiendo que el store tiene la colección de bitacora (si no, fallará de forma limpia)
  if (!store.bitacoraArticulos) return null
  return store.bitacoraArticulos.listar().find((p) => p.slug === slug && p.publicado === true) ?? null
});

export const listarBitacoraAction = protegerAccion({ publica: true, motivo: "Sitemap/llms/bitacora públicos. Solo publicado=true." }, async function listarBitacoraAction(): Promise<BitacoraArticulo[]> {
  if ((process.env.DATA_IMPL ?? 'mock') === 'drizzle') {
    const rows = await db.select().from(s.bitacoraArticulos).where(eq(s.bitacoraArticulos.publicado, true)).orderBy(s.bitacoraArticulos.fechaPublicacion)
    return rows as unknown as BitacoraArticulo[]
  }
  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  if (!store.bitacoraArticulos) return []
  return store.bitacoraArticulos.listar().filter((a) => a.publicado === true)
});

