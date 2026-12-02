'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { CatalogoSnapshot } from '../queries/catalogo-types'
import type { CatalogoAcabado } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'

export const obtenerSnapshotCatalogoAction = protegerAccion({ permiso: "catalogo:leer" }, async function obtenerSnapshotCatalogoAction(): Promise<CatalogoSnapshot> {
  const [catalogo, productosTienda, productosTiendaComponentes, proveedores] = await Promise.all([
    db.select().from(s.productosCatalogo),
    db.select().from(s.productosTienda),
    db.select().from(s.productosTiendaComponentes),
    db.select().from(s.proveedores),
  ])

  return {
    catalogo: catalogo as unknown as CatalogoSnapshot['catalogo'],
    productosTienda: productosTienda as unknown as CatalogoSnapshot['productosTienda'],
    productosTiendaComponentes: productosTiendaComponentes as unknown as CatalogoSnapshot['productosTiendaComponentes'],
    proveedores: proveedores as unknown as CatalogoSnapshot['proveedores'],
  }
});

// Lectura de la pantalla de administración de acabados (t-174). Solo select.
export const obtenerAcabadosCatalogoAction = protegerAccion({ permiso: "catalogo:leer" }, async function obtenerAcabadosCatalogoAction(): Promise<CatalogoAcabado[]> {
  const filas = await db.select().from(s.catalogoAcabados)
  return filas as unknown as CatalogoAcabado[]
});
