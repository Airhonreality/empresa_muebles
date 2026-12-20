'use server'

import { db } from '@/lib/db/client'
import { protegerAccion } from '@/lib/auth/accion'
import { leerSnapshotCalidad, leerSnapshotDesarrollo } from '@/lib/modules/lecturas/pantallas'
import type { CalidadSnapshot, DesarrolloSnapshot } from '../queries/proyecto-detalle-types'

// Lecturas escopadas a un proyecto para las pantallas de calidad y desarrollo. Solo select: se invalidan
// desde useProyectoDetalleQueries.ts (clave por proyecto). Las lecturas viven en lib/modules/lecturas/pantallas.ts
// y las usan también las operaciones MCP lecturas.calidad y lecturas.desarrollo.

export const obtenerSnapshotCalidadAction = protegerAccion({ permiso: "produccion:leer" }, async function obtenerSnapshotCalidadAction(proyectoId: string): Promise<CalidadSnapshot> {
  return leerSnapshotCalidad(db, proyectoId)
});

export const obtenerSnapshotDesarrolloAction = protegerAccion({ permiso: "produccion:leer" }, async function obtenerSnapshotDesarrolloAction(proyectoId: string): Promise<DesarrolloSnapshot> {
  return leerSnapshotDesarrollo(db, proyectoId)
});
