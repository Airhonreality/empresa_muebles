// Topes de movimiento y lote para las pruebas de integración (base efímera). La operación lee la clave
// topes_movimientos de configuracion_asistente; estas pruebas la siembran en la base de prueba, sin variables de entorno.
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import type postgres from 'postgres'
import * as schema from '../schema'
import * as s from '../schema'
import { CLAVE_TOPES_MOVIMIENTOS } from '../../validacion/topes-movimientos'

export const TOPES_PRUEBA = { movimientoPesos: 5_000_000, lotePesos: 10_000_000 }

/** Reemplaza la clave topes_movimientos de la base de prueba. Con `valor` null, la retira (para probar el fallo cerrado). */
export async function fijarTopes(raw: postgres.Sql, valor: unknown | null): Promise<void> {
  const db = drizzle(raw, { schema })
  await db.delete(s.configuracionAsistente).where(eq(s.configuracionAsistente.clave, CLAVE_TOPES_MOVIMIENTOS))
  if (valor !== null) await db.insert(s.configuracionAsistente).values({ clave: CLAVE_TOPES_MOVIMIENTOS, valor: valor as object })
}
