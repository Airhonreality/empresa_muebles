'use server'
// Server Actions de Atributos Técnicos (2026-08-25) — tarjetas del slider "Validación Técnica"
// de cada landing de espacio. Solo escritura desde el ERP (gateado por middleware.ts); la lectura
// pública vive en lib/data/actions/public.ts (obtenerAtributosTecnicosAction).
// Las reglas (orden al final, imagen saneada) viven en lib/modules/marketing/atributos.ts y las comparten las operaciones MCP.
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { AtributoTecnico } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { actualizarAtributo, crearAtributo, eliminarAtributo } from '@/lib/modules/marketing/atributos'

export const crearAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function crearAtributoTecnicoAction(data: { tipoEspacio: string; titulo: string; cuerpo: string; badge?: string | null; imagenUrl?: string | null }): Promise<AtributoTecnico> {
  // Solo los campos del formulario: el orden lo asigna el módulo y `visible` arranca en true.
  const nuevo = await crearAtributo(db, { tipoEspacio: data.tipoEspacio, titulo: data.titulo, cuerpo: data.cuerpo, badge: data.badge, imagenUrl: data.imagenUrl })
  return nuevo as unknown as AtributoTecnico
});

export const actualizarAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function actualizarAtributoTecnicoAction(
  id: string,
  partial: Partial<Pick<AtributoTecnico, 'tipoEspacio' | 'titulo' | 'cuerpo' | 'badge' | 'imagenUrl' | 'visible' | 'orden'>>
): Promise<AtributoTecnico | null> {
  const actualizado = await actualizarAtributo(db, id, partial)
  return (actualizado as unknown as AtributoTecnico) ?? null
});

export const eliminarAtributoTecnicoAction = protegerAccion({ permiso: "marketing:escribir" }, async function eliminarAtributoTecnicoAction(id: string): Promise<boolean> {
  return eliminarAtributo(db, id)
});

// Lectura de la pantalla ERP de atributos técnicos (todos los tipos de espacio). Solo select.
export const obtenerAtributosTecnicosAdminAction = protegerAccion({ permiso: "marketing:leer" }, async function obtenerAtributosTecnicosAdminAction(): Promise<AtributoTecnico[]> {
  const filas = await db.select().from(s.atributosTecnicos)
  return filas as unknown as AtributoTecnico[]
});
