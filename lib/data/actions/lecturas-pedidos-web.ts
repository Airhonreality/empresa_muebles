'use server'

import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { protegerAccion } from '@/lib/auth/accion'
import { masRecientePrimero } from '../orden'
import type { PedidosWebSnapshot } from '../queries/pedidos-web-types'

// Lectura de la pantalla ERP de pedidos web: pedidos, clientes (para nombres y el alta de proyecto)
// y proyectos (para enganchar). Más reciente primero, como la fachada anterior. Solo select.
export const obtenerSnapshotPedidosWebAction = protegerAccion({ permiso: "comercial:leer" }, async function obtenerSnapshotPedidosWebAction(): Promise<PedidosWebSnapshot> {
  const [pedidos, clientes, proyectos] = await Promise.all([
    db.select().from(s.pedidosWeb),
    db.select().from(s.clientes),
    db.select().from(s.proyectos),
  ])
  return {
    pedidos: masRecientePrimero(pedidos) as unknown as PedidosWebSnapshot['pedidos'],
    clientes: masRecientePrimero(clientes) as unknown as PedidosWebSnapshot['clientes'],
    proyectos: masRecientePrimero(proyectos) as unknown as PedidosWebSnapshot['proyectos'],
  }
});
