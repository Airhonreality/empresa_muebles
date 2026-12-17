'use server'

import { desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { CotizadorListaSnapshot } from '../queries/cotizador-lista-types'
import { protegerAccion } from '@/lib/auth/accion'
import { resumirUltimasVersiones } from '@/lib/propuesta/ultima-version-lista'
import { normalizarMatrizTransicionesProyecto } from '../transiciones-proyecto'

export const obtenerSnapshotCotizadorListaAction = protegerAccion({ permiso: "cotizador:leer" }, async function obtenerSnapshotCotizadorListaAction(): Promise<CotizadorListaSnapshot> {
  // Una sola consulta agregada para todas las filas: la versión más alta por proyecto (DISTINCT ON).
  // No se hace una consulta por fila. El snapshot se lee solo para calcular el total y no sale del servidor.
  const [proyectos, clientes, ultimasFilas, [paramTransiciones]] = await Promise.all([
    db.select().from(s.proyectos),
    db.select().from(s.clientes),
    db.selectDistinctOn([s.propuestasVersiones.proyectoId], {
      proyectoId: s.propuestasVersiones.proyectoId,
      version: s.propuestasVersiones.version,
      publicadaEn: s.propuestasVersiones.publicadaEn,
      snapshotJson: s.propuestasVersiones.snapshotJson,
    })
      .from(s.propuestasVersiones)
      .orderBy(s.propuestasVersiones.proyectoId, desc(s.propuestasVersiones.version)),
    db.select({ valorTexto: s.parametros.valorTexto }).from(s.parametros).where(eq(s.parametros.clave, 'transiciones_proyecto')),
  ])

  const matrizTransiciones = normalizarMatrizTransicionesProyecto(paramTransiciones?.valorTexto)

  return {
    proyectos: proyectos as unknown as CotizadorListaSnapshot['proyectos'],
    clientes: clientes as unknown as CotizadorListaSnapshot['clientes'],
    ultimasVersiones: resumirUltimasVersiones(ultimasFilas),
    // Matriz normalizada (D6): el cliente recibe JSON válido o null (y cae al default).
    transicionesProyecto: matrizTransiciones ? JSON.stringify(matrizTransiciones) : null,
  }
});
