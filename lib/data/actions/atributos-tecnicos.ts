'use server'
// Server Actions de Atributos Técnicos (2026-08-25) — tarjetas del slider "Validación Técnica"
// de cada landing de espacio. Solo escritura desde el ERP (gateado por middleware.ts); la lectura
// pública vive en lib/data/actions/public.ts (obtenerAtributosTecnicosAction).
import { eq, count } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { sanitizarUrlIndividual } from '@/lib/r2/sanitize'
import type { AtributoTecnico } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'

export const crearAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearAtributoTecnicoAction(data: { tipoEspacio: string; titulo: string; cuerpo: string; badge?: string | null; imagenUrl?: string | null }): Promise<AtributoTecnico> {
  const [{ value }] = await db.select({ value: count() }).from(s.atributosTecnicos)
  const [nuevo] = await db.insert(s.atributosTecnicos).values({
    tipoEspacio: data.tipoEspacio,
    titulo: data.titulo,
    cuerpo: data.cuerpo,
    badge: data.badge ?? null,
    imagenUrl: data.imagenUrl ? sanitizarUrlIndividual(data.imagenUrl) : null,
    visible: true,
    orden: value,
  }).returning()
  return nuevo as unknown as AtributoTecnico
});

export const actualizarAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarAtributoTecnicoAction(
  id: string,
  partial: Partial<Pick<AtributoTecnico, 'tipoEspacio' | 'titulo' | 'cuerpo' | 'badge' | 'imagenUrl' | 'visible' | 'orden'>>
): Promise<AtributoTecnico | null> {
  const sanitized = { ...partial };
  if (partial.imagenUrl !== undefined) sanitized.imagenUrl = sanitizarUrlIndividual(partial.imagenUrl);
  const [actualizado] = await db.update(s.atributosTecnicos).set(sanitized).where(eq(s.atributosTecnicos.id, id)).returning()
  return (actualizado as unknown as AtributoTecnico) ?? null
});

export const eliminarAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function eliminarAtributoTecnicoAction(id: string): Promise<boolean> {
  const eliminados = await db.delete(s.atributosTecnicos).where(eq(s.atributosTecnicos.id, id)).returning({ id: s.atributosTecnicos.id })
  return eliminados.length > 0
});

// Lectura de la pantalla ERP de atributos técnicos (todos los tipos de espacio). Solo select.
export const obtenerAtributosTecnicosAdminAction = protegerAccion({ permiso: "marketing:leer" }, async function obtenerAtributosTecnicosAdminAction(): Promise<AtributoTecnico[]> {
  const filas = await db.select().from(s.atributosTecnicos)
  return filas as unknown as AtributoTecnico[]
});
