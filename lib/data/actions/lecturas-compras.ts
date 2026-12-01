'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import { masRecientePrimero } from '../orden'
import type { ComprasSnapshot } from '../queries/compras-types'

// Lectura de las pantallas ERP de compras y proveedores (órdenes, ítems, proveedores y sus cuentas,
// bancos, cuentas de cobro, obligaciones, registros de gate de caja, proyectos, catálogo, verificaciones,
// esquemas y BOM). El orden de proyectos, órdenes, proveedores y catálogo es el mismo de la fachada
// anterior (más reciente primero). Solo select: se invalida desde useComprasQueries.ts.
export const obtenerSnapshotComprasAction = protegerAccion({ permiso: "compras:leer" }, async function obtenerSnapshotComprasAction(): Promise<ComprasSnapshot> {
  const [
    ordenesCompra, itemsOrdenCompra, proveedores, proveedoresCuentasBancarias, bancos, cuentasCobroProveedor,
    obligacionesPendientes, registrosGateCaja, proyectos, productos, verificaciones, schemas, bom, recepcionesMaterial,
  ] = await Promise.all([
    db.select().from(s.ordenesCompra),
    db.select().from(s.itemsOrdenCompra),
    db.select().from(s.proveedores),
    db.select().from(s.proveedorCuentasBancarias),
    db.select().from(s.bancos),
    db.select().from(s.cuentasCobroProveedor),
    db.select().from(s.obligacionesPendientes),
    db.select().from(s.registrosGateCaja),
    db.select().from(s.proyectos),
    db.select().from(s.productosCatalogo),
    db.select().from(s.verificaciones),
    db.select().from(s.schemasProyecto),
    db.select().from(s.bomMaterial),
    db.select().from(s.recepcionesMaterial),
  ])

  return {
    ordenesCompra: masRecientePrimero(ordenesCompra) as unknown as ComprasSnapshot['ordenesCompra'],
    itemsOrdenCompra: itemsOrdenCompra as unknown as ComprasSnapshot['itemsOrdenCompra'],
    proveedores: masRecientePrimero(proveedores) as unknown as ComprasSnapshot['proveedores'],
    proveedoresCuentasBancarias: proveedoresCuentasBancarias as unknown as ComprasSnapshot['proveedoresCuentasBancarias'],
    bancos: bancos as unknown as ComprasSnapshot['bancos'],
    cuentasCobroProveedor: cuentasCobroProveedor as unknown as ComprasSnapshot['cuentasCobroProveedor'],
    obligacionesPendientes: obligacionesPendientes as unknown as ComprasSnapshot['obligacionesPendientes'],
    registrosGateCaja: registrosGateCaja as unknown as ComprasSnapshot['registrosGateCaja'],
    proyectos: masRecientePrimero(proyectos) as unknown as ComprasSnapshot['proyectos'],
    productos: masRecientePrimero(productos) as unknown as ComprasSnapshot['productos'],
    verificaciones: verificaciones as unknown as ComprasSnapshot['verificaciones'],
    schemas: schemas as unknown as ComprasSnapshot['schemas'],
    bom: bom as unknown as ComprasSnapshot['bom'],
    recepcionesMaterial: recepcionesMaterial as unknown as ComprasSnapshot['recepcionesMaterial'],
  }
});
