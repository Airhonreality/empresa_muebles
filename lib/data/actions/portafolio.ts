'use server'
// Server Actions del cluster F-03 (portafolio de proyectos) + testimonios + módulos-artefactos + F-15 (bitácora).
// Porta 1:1 la lógica de lib/data/mock-store.ts. Ver plan_f10_migracion.md §3.1d.
// Las reglas de escritura (slug, saneado de URLs, publicar un testimonio, slug de la bitácora) viven en
// lib/modules/marketing/ y las comparten las operaciones MCP. Aquí solo se protege cada acción y se hacen las lecturas.
import { and, eq, desc } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { Portafolio, Testimonio, BitacoraArticulo } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { actualizarPortafolio, crearPortafolio, eliminarPortafolio, fijarPublicadoPortafolio } from '@/lib/modules/marketing/portafolio'
import { actualizarTestimonio, crearArticuloBitacora, crearTestimonio, despublicarTestimonio, publicarTestimonio } from '@/lib/modules/marketing/contenido'

// Lectura server-side para páginas públicas (SSR/generateMetadata) que corren fuera de
// <store de datos (retirado)> (no hay React ni store de datos (retirado) disponible ahí). Réplica del patrón
// dual DATA_IMPL de lib/auth/session.ts: drizzle consulta directo, mock usa el singleton
// store de datos (retirado) (server-only, no el hook de React) — t-133/t-134.
// Solo devuelve entradas publicado = true: un slug de borrador no se sirve en la página pública.
export const obtenerPortafolioPorSlugAction = protegerAccion({ publica: true, motivo: "Página pública /portafolio/[slug] (generateMetadata). Solo publicado=true." }, async function obtenerPortafolioPorSlugAction(slug: string): Promise<Portafolio | null> {
  const [row] = await db.select().from(s.portafolio).where(and(eq(s.portafolio.slug, slug), eq(s.portafolio.publicado, true))).limit(1)
  return (row as unknown as Portafolio) ?? null
});

// El slug ya NO lo escribe el humano (hallazgo 2026-08-21: un slug tipeado a mano rompió la
// URL pública de un proyecto real) — se genera siempre server-side desde categoriaEspacio +
// barrio, y queda fijo después de crear (nunca lo toca actualizarPortafolioAction, para no
// romper una URL ya compartida/indexada si alguien cambia el barrio más tarde).
// t-146 (2026-08-31): proyectoId ahora es opcional — es NULL para entradas de portafolio libres
// (independientes del proyecto pero relacionables).
export const crearPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearPortafolioAction(data: Partial<Portafolio> & { titulo: string; categoriaEspacio: string }): Promise<Portafolio> {
  const nuevo = await db.transaction((tx) => crearPortafolio(tx, data))
  return nuevo as unknown as Portafolio
});

export const actualizarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarPortafolioAction(
  id: string,
  partial: Partial<Pick<Portafolio, 'titulo' | 'descripcionComercial' | 'categoriaEspacio' | 'espacioVarianteId' | 'materialesDestacados' | 'precioReferencial' | 'imagenPortafolioUrl' | 'galeriaPortafolioUrl' | 'barrio' | 'tipoProyecto' | 'destacado' | 'orden'>>
): Promise<Portafolio | null> {
  // El módulo descarta cualquier `slug` que llegue (el slug no se edita) y sanea las URLs de imagen y galería.
  const actualizado = await actualizarPortafolio(db, id, partial)
  return (actualizado as unknown as Portafolio) ?? null
});

export const publicarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function publicarPortafolioAction(id: string): Promise<Portafolio | null> {
  const actualizado = await fijarPublicadoPortafolio(db, id, true)
  return (actualizado as unknown as Portafolio) ?? null
});

export const despublicarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function despublicarPortafolioAction(id: string): Promise<Portafolio | null> {
  const actualizado = await fijarPublicadoPortafolio(db, id, false)
  return (actualizado as unknown as Portafolio) ?? null
});

// Elimina UNA entrada de portafolio. No toca el proyecto padre, los cotizados (espacioVariante)
// ni los otros espacios del mismo proyecto — son independientes pero relacionables.
// Devuelve true aunque la entrada ya no existiera: es el contrato que espera la pantalla.
export const eliminarPortafolioAction = protegerAccion({ permiso: "marketing:escribir" }, async function eliminarPortafolioAction(id: string): Promise<boolean> {
  await eliminarPortafolio(db, id)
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
  const nuevo = await crearTestimonio(db, data)
  return nuevo as unknown as Testimonio
});

export const actualizarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarTestimonioAction(id: string, partial: Partial<Testimonio>): Promise<Testimonio | null> {
  const actualizado = await actualizarTestimonio(db, id, partial)
  return (actualizado as unknown as Testimonio) ?? null
});

export const publicarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function publicarTestimonioAction(id: string): Promise<Testimonio | null> {
  const actualizado = await publicarTestimonio(db, id)
  return (actualizado as unknown as Testimonio) ?? null
});

export const despublicarTestimonioAction = protegerAccion({ permiso: "marketing:escribir" }, async function despublicarTestimonioAction(id: string): Promise<Testimonio | null> {
  const actualizado = await despublicarTestimonio(db, id)
  return (actualizado as unknown as Testimonio) ?? null
});

export const crearBitacoraArticuloAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearBitacoraArticuloAction(data: Partial<BitacoraArticulo> & { slug: string; titulo: string; contenidoLargo: string }): Promise<BitacoraArticulo> {
  const nuevo = await crearArticuloBitacora(db, data)
  return nuevo as unknown as BitacoraArticulo
});

// Solo artículos publicado = true (mismo criterio en la página, el sitemap y llms.txt).
export const obtenerBitacoraPorSlugAction = protegerAccion({ publica: true, motivo: "Página pública /bitacora/[slug]. Solo publicado=true." }, async function obtenerBitacoraPorSlugAction(slug: string): Promise<BitacoraArticulo | null> {
  const [row] = await db.select().from(s.bitacoraArticulos).where(and(eq(s.bitacoraArticulos.slug, slug), eq(s.bitacoraArticulos.publicado, true))).limit(1)
  return (row as unknown as BitacoraArticulo) ?? null
});

export const listarBitacoraAction = protegerAccion({ publica: true, motivo: "Sitemap/llms/bitacora públicos. Solo publicado=true." }, async function listarBitacoraAction(): Promise<BitacoraArticulo[]> {
  const rows = await db.select().from(s.bitacoraArticulos).where(eq(s.bitacoraArticulos.publicado, true)).orderBy(s.bitacoraArticulos.fechaPublicacion)
  return rows as unknown as BitacoraArticulo[]
});
