'use server'

import { db } from '@/lib/db/client'
import { protegerAccion } from '@/lib/auth/accion'
import { leerSnapshotProyecto } from '@/lib/modules/lecturas/pantallas'
import type { ProyectoSnapshot } from '../queries/proyecto-types'

// La lectura vive en lib/modules/lecturas/pantallas.ts; la misma la usa la operación MCP lecturas.proyecto.
export const obtenerSnapshotProyectoAction = protegerAccion({ permiso: "proyectos:leer" }, async function obtenerSnapshotProyectoAction(proyectoId: string): Promise<ProyectoSnapshot> {
  return leerSnapshotProyecto(db, proyectoId)
});
