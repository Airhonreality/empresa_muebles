'use server'
// A5 (plan_cotizador_tanstack_query.md): ÚNICA read action del cotizador. Escopa la
// lectura a las 10 colecciones que consume la pantalla `[proyectoId]` — sin el
// fetchSnapshotAction() de ~64 tablas (hydrate.ts) que hacía cada mutación local
// re-hidratar TODO el ERP. CotizadorSnapBridge (A6) la invalida por queryKey.
// La lectura vive en lib/modules/lecturas/pantallas.ts; la misma usa la operación MCP lecturas.cotizador.
import { db } from '@/lib/db/client'
import type { CotizadorSnapshot } from '../queries/types'
import { protegerAccion } from '@/lib/auth/accion'
import { leerSnapshotCotizador } from '@/lib/modules/lecturas/pantallas'

export const obtenerSnapshotCotizadorAction = protegerAccion({ permiso: "cotizador:leer" }, async function obtenerSnapshotCotizadorAction(proyectoId: string): Promise<CotizadorSnapshot> {
  // Defensa en profundidad: middleware.ts ya bloquea /erp/** sin sesión, pero esta
  // action lee datos de negocio reales — no cede a visitantes sin cookie de empleado.
  return leerSnapshotCotizador(db, proyectoId)
});
