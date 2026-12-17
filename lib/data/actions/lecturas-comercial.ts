'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import { masRecientePrimero } from '../orden'
import type { ComercialSnapshot } from '../queries/comercial-types'
import { normalizarMatrizTransicionesProyecto } from '../transiciones-proyecto'

// Lectura del tablero comercial (kanban de proyectos): proyectos, clientes, espacios activos e ítems
// vigentes (para los conteos de cada tarjeta) y las transiciones de estado configuradas. Solo select.
export const obtenerSnapshotComercialAction = protegerAccion({ permiso: "comercial:leer" }, async function obtenerSnapshotComercialAction(): Promise<ComercialSnapshot> {
  const [proyectos, clientes, espacios, items, parametros] = await Promise.all([
    db.select().from(s.proyectos),
    db.select().from(s.clientes),
    db.select({ id: s.espacioVariantes.id, proyectoId: s.espacioVariantes.proyectoId, activa: s.espacioVariantes.activa }).from(s.espacioVariantes),
    db.select({ varianteId: s.itemsVariante.varianteId, anulado: s.itemsVariante.anulado }).from(s.itemsVariante),
    db.select({ clave: s.parametros.clave, valorTexto: s.parametros.valorTexto }).from(s.parametros),
  ])

  // Parseo único de la matriz (D6, lib/data/transiciones-proyecto.ts): parámetro válido o vacío.
  const param = parametros.find((p) => p.clave === 'transiciones_proyecto')
  const transicionesProyecto: ComercialSnapshot['transicionesProyecto'] = normalizarMatrizTransicionesProyecto(param?.valorTexto) ?? {}

  return {
    proyectos: masRecientePrimero(proyectos) as unknown as ComercialSnapshot['proyectos'],
    clientes: masRecientePrimero(clientes) as unknown as ComercialSnapshot['clientes'],
    espacios,
    items,
    transicionesProyecto,
  }
});
