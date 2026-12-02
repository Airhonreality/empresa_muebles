'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import type { TallerSnapshot } from '../queries/taller-types'

// Lectura de la pantalla ERP de taller: proyectos, clientes, módulos, instalaciones y casos de
// garantía (el resumen por proyecto se calcula en la pantalla). Solo select.
export const obtenerSnapshotTallerAction = protegerAccion({ permiso: "taller:leer" }, async function obtenerSnapshotTallerAction(): Promise<TallerSnapshot> {
  const [proyectos, clientes, modulos, instalaciones, casosGarantia] = await Promise.all([
    db.select().from(s.proyectos),
    db.select().from(s.clientes),
    db.select().from(s.modulos),
    db.select().from(s.instalaciones),
    db.select().from(s.casosGarantia),
  ])
  return {
    proyectos: proyectos as unknown as TallerSnapshot['proyectos'],
    clientes: clientes as unknown as TallerSnapshot['clientes'],
    modulos: modulos as unknown as TallerSnapshot['modulos'],
    instalaciones: instalaciones as unknown as TallerSnapshot['instalaciones'],
    casosGarantia: casosGarantia as unknown as TallerSnapshot['casosGarantia'],
  }
});
