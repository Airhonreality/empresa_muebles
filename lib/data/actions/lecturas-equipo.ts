'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import type { EquipoSnapshot } from '../queries/equipo-types'

// Lectura de las pantallas ERP de equipo (personas, roles, proyectos para verificador y obligaciones
// por persona). Solo select: se invalida desde useEquipoQueries.ts.
export const obtenerSnapshotEquipoAction = protegerAccion({ permiso: "equipo:leer" }, async function obtenerSnapshotEquipoAction(): Promise<EquipoSnapshot> {
  const [personas, personasRoles, proyectos, obligacionesPendientes] = await Promise.all([
    db.select().from(s.personas),
    db.select().from(s.personasRoles),
    db.select().from(s.proyectos),
    db.select().from(s.obligacionesPendientes),
  ])
  return {
    personas: personas as unknown as EquipoSnapshot['personas'],
    personasRoles: personasRoles as unknown as EquipoSnapshot['personasRoles'],
    proyectos: proyectos as unknown as EquipoSnapshot['proyectos'],
    obligacionesPendientes: obligacionesPendientes as unknown as EquipoSnapshot['obligacionesPendientes'],
  }
});
