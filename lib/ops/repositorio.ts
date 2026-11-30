// lib/ops/repositorio.ts
// Implementación Drizzle de los repositorios del núcleo: propuestas (tabla propuestas_asistente, que ya
// existe) y procedencia (tabla procedencia_asistente, migración 0041). Sin conexión propia: cada método
// recibe el ejecutor (base o transacción), así el mismo código sirve dentro y fuera de una transacción.
import { and, eq, gt } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import * as s from '@/lib/db/schema'
import type { EstadoPropuesta, NuevaPropuesta, PropuestaOps, RepositorioPropuestasOps } from './escrituras'
import type { FilaProcedenciaNueva, RepositorioProcedenciaOps } from './procedencia'

/** Ejecutor de consultas: la base o una transacción (PgTransaction extiende PgDatabase). */
export type Ejecutor = PgDatabase<PostgresJsQueryResultHKT, typeof s>

const t = s.propuestasAsistente

function aPropuesta(f: typeof t.$inferSelect): PropuestaOps {
  return {
    id: f.id,
    conversacionId: f.conversacionId,
    usuarioId: f.usuarioId,
    operacion: f.herramienta,
    payload: f.entrada,
    resumen: f.resumen,
    estado: f.estado as EstadoPropuesta,
    venceEn: new Date(f.venceEn),
  }
}

export const repositorioPropuestasDrizzle: RepositorioPropuestasOps = {
  async insertar(ex: Ejecutor, p: NuevaPropuesta): Promise<string> {
    const [f] = await ex
      .insert(t)
      .values({
        conversacionId: p.conversacionId,
        usuarioId: p.usuarioId,
        herramienta: p.operacion,
        entrada: p.payload,
        resumen: p.resumen,
        venceEn: p.venceEn.toISOString(),
      })
      .returning({ id: t.id })
    return f.id
  },
  async obtener(ex: Ejecutor, id: string): Promise<PropuestaOps | null> {
    const [f] = await ex.select().from(t).where(eq(t.id, id))
    return f ? aPropuesta(f) : null
  },
  async cambiarEstado(ex: Ejecutor, id, desde, nuevo, cuando): Promise<boolean> {
    // Transición condicionada: solo cambia si la fila sigue en `desde`. Es lo que vuelve idempotente la confirmación.
    const filas = await ex
      .update(t)
      .set({ estado: nuevo, resueltaEn: cuando.toISOString() })
      .where(and(eq(t.id, id), eq(t.estado, desde)))
      .returning({ id: t.id })
    return filas.length > 0
  },
  async reabrir(ex: Ejecutor, id, payload, resumen): Promise<boolean> {
    // Revalidación: la fila sigue pendiente (la transacción de confirmación ya revirtió). Datos y resumen nuevos.
    const filas = await ex
      .update(t)
      .set({ entrada: payload as object, resumen, resueltaEn: null })
      .where(and(eq(t.id, id), eq(t.estado, 'pendiente')))
      .returning({ id: t.id })
    return filas.length > 0
  },
}

const p = s.procedenciaAsistente

export const repositorioProcedenciaDrizzle: RepositorioProcedenciaOps = {
  async insertar(ex: Ejecutor, filas: readonly FilaProcedenciaNueva[]): Promise<void> {
    if (filas.length === 0) return
    await ex.insert(p).values(
      filas.map((f) => ({
        usuarioId: f.usuarioId,
        tipo: f.tipo,
        valor: f.valor,
        creadoEn: f.creadoEn.toISOString(),
        venceEn: f.venceEn.toISOString(),
      })),
    )
  },
  async vigente(ex: Ejecutor, usuarioId, tipo, valor, ahora): Promise<boolean> {
    const [f] = await ex
      .select({ id: p.id })
      .from(p)
      .where(and(eq(p.usuarioId, usuarioId), eq(p.tipo, tipo), eq(p.valor, valor), gt(p.venceEn, ahora.toISOString())))
      .limit(1)
    return f !== undefined
  },
}
