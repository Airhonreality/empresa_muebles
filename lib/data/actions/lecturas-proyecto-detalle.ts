'use server'

import { eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import type { CalidadSnapshot, DesarrolloSnapshot } from '../queries/proyecto-detalle-types'

// Lecturas escopadas a un proyecto para las pantallas de calidad y desarrollo. Solo select: se invalidan
// desde useProyectoDetalleQueries.ts (clave por proyecto).

export const obtenerSnapshotCalidadAction = protegerAccion({ permiso: "produccion:leer" }, async function obtenerSnapshotCalidadAction(proyectoId: string): Promise<CalidadSnapshot> {
  const [proyecto, citaciones, modulos, verificaciones, reprocesos] = await Promise.all([
    db.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)),
    db.select().from(s.citacionesCalidad).where(eq(s.citacionesCalidad.proyectoId, proyectoId)),
    db.select().from(s.modulos).where(eq(s.modulos.proyectoId, proyectoId)),
    db.select().from(s.verificaciones).where(eq(s.verificaciones.proyectoId, proyectoId)),
    db.select().from(s.reprocesos).where(eq(s.reprocesos.proyectoId, proyectoId)),
  ])
  return {
    proyecto: (proyecto[0] ?? null) as unknown as CalidadSnapshot['proyecto'],
    citaciones: citaciones as unknown as CalidadSnapshot['citaciones'],
    modulos: modulos as unknown as CalidadSnapshot['modulos'],
    verificaciones: verificaciones as unknown as CalidadSnapshot['verificaciones'],
    reprocesos: reprocesos as unknown as CalidadSnapshot['reprocesos'],
  }
});

export const obtenerSnapshotDesarrolloAction = protegerAccion({ permiso: "produccion:leer" }, async function obtenerSnapshotDesarrolloAction(proyectoId: string): Promise<DesarrolloSnapshot> {
  const [proyecto, schemas, verificaciones] = await Promise.all([
    db.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)),
    db.select().from(s.schemasProyecto).where(eq(s.schemasProyecto.proyectoId, proyectoId)),
    db.select().from(s.verificaciones).where(eq(s.verificaciones.proyectoId, proyectoId)),
  ])
  const schemaIds = schemas.map((sc) => sc.id)
  const bom = schemaIds.length
    ? await db.select().from(s.bomMaterial).where(inArray(s.bomMaterial.schemaId, schemaIds))
    : []
  return {
    proyecto: (proyecto[0] ?? null) as unknown as DesarrolloSnapshot['proyecto'],
    schemas: schemas as unknown as DesarrolloSnapshot['schemas'],
    verificaciones: verificaciones as unknown as DesarrolloSnapshot['verificaciones'],
    bom: bom as unknown as DesarrolloSnapshot['bom'],
  }
});
