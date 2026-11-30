// lib/mcp/repositorio-limite.ts
// Contador de peticiones por token y minuto (límite de 60, D-G). Implementación Drizzle sin conexión propia:
// recibe el ejecutor, así la prueba de integración la usa contra la base efímera y producción contra Neon.
import { sql } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import * as s from '@/lib/db/schema'
import type { RepositorioLimiteMcp } from './limites'

/**
 * Una sola sentencia atómica: INSERT ... ON CONFLICT (token_id, ventana) DO UPDATE SET cuenta = cuenta + 1
 * RETURNING cuenta. Devuelve el conteo resultante, incluida la petición actual.
 */
export function crearRepositorioLimiteMcp(ex: PgDatabase<PostgresJsQueryResultHKT, typeof s>): RepositorioLimiteMcp {
  return {
    async incrementar(tokenId, ventana) {
      const [fila] = await ex
        .insert(s.limiteUsoMcp)
        .values({ tokenId, ventana: ventana.toISOString(), cuenta: 1 })
        .onConflictDoUpdate({
          target: [s.limiteUsoMcp.tokenId, s.limiteUsoMcp.ventana],
          set: { cuenta: sql`${s.limiteUsoMcp.cuenta} + 1` },
        })
        .returning({ cuenta: s.limiteUsoMcp.cuenta })
      return fila.cuenta
    },
  }
}
