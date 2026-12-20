// Artefactos de un espacio (electrodomésticos, determinantes, bloqueantes, obra civil, servicios de tercero).
// Reglas de escritura extraídas de lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP
// (crearArtefactoAction, actualizarArtefactoAction) y las operaciones del MCP (ficha.artefacto_*) llaman a estas
// mismas funciones. `tx` es la base o una transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { EspacioArtefacto } from '@/lib/data/contracts'
import { fotosInternas } from '@/lib/imagen/interno'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import type { Conexion } from './conexion'

export type DatosArtefactoCrear = Partial<EspacioArtefacto> & {
  espacioVarianteId: string
  categoria: EspacioArtefacto['categoria']
}

export type CambiosArtefacto = Partial<Pick<EspacioArtefacto, 'dimensionesMm' | 'tipoSpecifique' | 'ubicacion' | 'descripcion' | 'fotoUrls' | 'archivosUrls'>>

export async function crearArtefactoEn(tx: Conexion, data: DatosArtefactoCrear): Promise<EspacioArtefacto> {
  // DEC-8 (plan_cotizador_tanstack_query.md): mismo contrato idempotente que crearItemAction/crearEspacioAction —
  // id opcional cliente-generado + onConflictDoNothing ante reintentos.
  const [nuevo] = await tx.insert(s.espaciosArtefactos).values({
    id: data.id,
    espacioVarianteId: data.espacioVarianteId,
    categoria: data.categoria,
    dimensionesMm: data.dimensionesMm ?? null,
    tipoSpecifique: data.tipoSpecifique ?? null,
    ubicacion: data.ubicacion ?? null,
    descripcion: data.descripcion ?? null,
    fotoUrls: fotosInternas(data.fotoUrls),
    archivosUrls: sanitizarUrlsFotos(data.archivosUrls, { permitirExternas: false }) ?? [],
    requiereVerificacion: data.requiereVerificacion ?? true,
    validadoPor: data.validadoPor ?? null,
    validadoEn: data.validadoEn ?? null,
  }).onConflictDoNothing({ target: s.espaciosArtefactos.id }).returning()

  if (!nuevo) {
    if (!data.id) throw new Error('crearArtefactoAction: conflicto de id sin id de entrada')
    const [existente] = await tx.select().from(s.espaciosArtefactos).where(eq(s.espaciosArtefactos.id, data.id))
    if (existente) return existente as unknown as EspacioArtefacto
    throw new Error('crearArtefactoAction: conflicto de id sin fila existente')
  }
  return nuevo as unknown as EspacioArtefacto
}

export async function actualizarArtefactoEn(tx: Conexion, id: string, partial: CambiosArtefacto): Promise<EspacioArtefacto | null> {
  const sanitizado = { ...partial }
  if (sanitizado.fotoUrls !== undefined) sanitizado.fotoUrls = fotosInternas(sanitizado.fotoUrls)
  if (sanitizado.archivosUrls !== undefined) sanitizado.archivosUrls = sanitizarUrlsFotos(sanitizado.archivosUrls, { permitirExternas: false }) ?? []
  const [actualizado] = await tx.update(s.espaciosArtefactos).set({ ...sanitizado, updatedAt: new Date().toISOString() }).where(eq(s.espaciosArtefactos.id, id)).returning()
  return (actualizado as unknown as EspacioArtefacto) ?? null
}
