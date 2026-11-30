// Introspección de objetos de la base para el verificador de línea base (plan maestro F1).
// Toda la lectura corre dentro de una transacción READ ONLY, a través de la misma
// abstracción de conexión que usa el migrador. No escribe nada.

import type { ConexionMigracion } from './migrador';
import type { Introspeccion } from './verificador-migraciones';

const SQL_TIPOS = `SELECT t.typname AS n FROM pg_type t JOIN pg_namespace ns ON ns.oid = t.typnamespace
  WHERE ns.nspname = 'public' AND t.typtype = 'e'`;
const SQL_TABLAS = `SELECT table_name AS t FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
const SQL_COLUMNAS = `SELECT table_name AS t, column_name AS c, is_nullable AS nulable FROM information_schema.columns
  WHERE table_schema = 'public'`;
const SQL_RESTRICCIONES = `SELECT c.conname AS n FROM pg_constraint c JOIN pg_namespace ns ON ns.oid = c.connamespace
  WHERE ns.nspname = 'public'`;
const SQL_INDICES = `SELECT indexname AS n FROM pg_indexes WHERE schemaname = 'public'`;
const SQL_FUNCIONES = `SELECT p.proname AS n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
  WHERE ns.nspname = 'public'`;
const SQL_SECUENCIAS = `SELECT c.relname AS n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
  WHERE ns.nspname = 'public' AND c.relkind = 'S'`;
const SQL_TRIGGERS = `SELECT c.relname AS t, g.tgname AS n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
  JOIN pg_namespace ns ON ns.oid = c.relnamespace
  WHERE ns.nspname = 'public' AND NOT g.tgisinternal`;

/** Lee los objetos de `public` en una sola transacción READ ONLY. */
export async function leerIntrospeccion(c: ConexionMigracion): Promise<Introspeccion> {
  return c.transaccion(
    async (tx) => {
      const tipos = await tx.consultar(SQL_TIPOS);
      const tablas = await tx.consultar(SQL_TABLAS);
      const columnas = await tx.consultar(SQL_COLUMNAS);
      const restricciones = await tx.consultar(SQL_RESTRICCIONES);
      const indices = await tx.consultar(SQL_INDICES);
      const funciones = await tx.consultar(SQL_FUNCIONES);
      const triggers = await tx.consultar(SQL_TRIGGERS);
      const secuencias = await tx.consultar(SQL_SECUENCIAS);

      const mapaColumnas = new Map<string, Map<string, boolean>>();
      for (const r of columnas) {
        const t = String(r.t);
        if (!mapaColumnas.has(t)) mapaColumnas.set(t, new Map());
        mapaColumnas.get(t)!.set(String(r.c), r.nulable === 'YES');
      }
      return {
        tipos: new Set(tipos.map((r) => String(r.n))),
        tablas: new Set(tablas.map((r) => String(r.t))),
        columnas: mapaColumnas,
        restricciones: new Set(restricciones.map((r) => String(r.n))),
        indices: new Set(indices.map((r) => String(r.n))),
        funciones: new Set(funciones.map((r) => String(r.n))),
        triggers: new Set(triggers.map((r) => `${r.t}.${r.n}`)),
        secuencias: new Set(secuencias.map((r) => String(r.n))),
      };
    },
    { soloLectura: true },
  );
}
