// Conexión de consultas para las reglas del cotizador: la base o una transacción (PgTransaction extiende PgDatabase).
// Mismo tipo que Ejecutor de lib/ops/repositorio.ts, sin depender de la capa de operaciones.
import type { PgDatabase } from 'drizzle-orm/pg-core'
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import type * as s from '@/lib/db/schema'

export type Conexion = PgDatabase<PostgresJsQueryResultHKT, typeof s>
