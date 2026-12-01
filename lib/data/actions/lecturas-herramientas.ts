'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import type { HerramientasSnapshot } from '../queries/herramientas-types'

// Lectura de la pantalla ERP de herramientas: herramientas, proveedores (para el alta) y órdenes de
// compra (para el vínculo de reposición). Solo select: se invalida desde useHerramientasQueries.ts.
export const obtenerSnapshotHerramientasAction = protegerAccion({ permiso: "taller:leer" }, async function obtenerSnapshotHerramientasAction(): Promise<HerramientasSnapshot> {
  const [herramientas, proveedores, ordenesCompra] = await Promise.all([
    db.select().from(s.herramientas),
    db.select().from(s.proveedores),
    db.select().from(s.ordenesCompra),
  ])
  return {
    herramientas: herramientas as unknown as HerramientasSnapshot['herramientas'],
    proveedores: proveedores as unknown as HerramientasSnapshot['proveedores'],
    ordenesCompra: ordenesCompra as unknown as HerramientasSnapshot['ordenesCompra'],
  }
});
