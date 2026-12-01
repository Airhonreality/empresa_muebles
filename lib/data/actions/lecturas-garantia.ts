'use server'

import { eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import type { GarantiaSnapshot } from '../queries/garantia-types'

// Lectura de la pantalla ERP de garantía (casos, citas, módulos, proyectos, OTs de garantía y
// clientes referenciados por algún caso). Solo select: se invalida desde useGarantiaQueries.ts.
export const obtenerSnapshotGarantiaAction = protegerAccion({ permiso: "garantia:leer" }, async function obtenerSnapshotGarantiaAction(): Promise<GarantiaSnapshot> {
  const [proyectos, casos, citas, modulos, ordenesGarantia] = await Promise.all([
    db.select().from(s.proyectos),
    db.select().from(s.casosGarantia),
    db.select().from(s.citasGarantia),
    db.select({ id: s.modulos.id, nombre: s.modulos.nombre, proyectoId: s.modulos.proyectoId }).from(s.modulos),
    db.select({ id: s.ordenesTrabajo.id, proyectoId: s.ordenesTrabajo.proyectoId })
      .from(s.ordenesTrabajo)
      .where(eq(s.ordenesTrabajo.tipo, 'garantia')),
  ])

  const clienteIds = [...new Set(casos.map((c) => c.clienteId).filter((id): id is string => !!id))]
  const clientes = clienteIds.length
    ? await db.select({ id: s.clientes.id, nombre: s.clientes.nombre }).from(s.clientes).where(inArray(s.clientes.id, clienteIds))
    : []

  return {
    proyectos: proyectos as unknown as GarantiaSnapshot['proyectos'],
    casos: casos as unknown as GarantiaSnapshot['casos'],
    citas: citas as unknown as GarantiaSnapshot['citas'],
    modulos,
    ordenesGarantia,
    clientes,
  }
});
