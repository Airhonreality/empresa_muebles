'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import { masRecientePrimero } from '../orden'
import type { PortafolioSnapshot } from '../queries/portafolio-types'

// Lectura de las pantallas ERP de portafolio (entradas, proyectos, espacios de cada proyecto y la
// taxonomía orgánica). El orden de entradas, proyectos y taxonomía es el de la fachada anterior
// (más reciente primero). Solo select: se invalida desde usePortafolioQueries.ts.
export const obtenerSnapshotPortafolioAction = protegerAccion({ permiso: "marketing:leer" }, async function obtenerSnapshotPortafolioAction(): Promise<PortafolioSnapshot> {
  const [portafolio, proyectos, espacios, catalogoEspacios] = await Promise.all([
    db.select().from(s.portafolio),
    db.select().from(s.proyectos),
    db.select().from(s.espacioVariantes),
    db.select().from(s.catalogoEspaciosArquitectonicos),
  ])
  return {
    portafolio: masRecientePrimero(portafolio) as unknown as PortafolioSnapshot['portafolio'],
    proyectos: masRecientePrimero(proyectos) as unknown as PortafolioSnapshot['proyectos'],
    espacios: espacios as unknown as PortafolioSnapshot['espacios'],
    catalogosEspacios: masRecientePrimero(catalogoEspacios) as unknown as PortafolioSnapshot['catalogosEspacios'],
  }
});
