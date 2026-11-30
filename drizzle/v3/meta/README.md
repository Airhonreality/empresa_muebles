# Estado de las migraciones de drizzle/v3

- **Fuente de verdad desde M0:** `drizzle/v3/baseline/0001_linea_base_produccion.sql`. Es el esquema real de producción (volcado `pg_dump --schema-only` en solo lectura, convertido a SQL idempotente con `scripts/convertir-linea-base.ts`). Una base nueva se crea aplicando SOLO la línea base y, después, las migraciones de `drizzle/v3/nuevas/` (si existe).
- **Superados:** `drizzle/v3/0000_*.sql` a `drizzle/v3/0040_*.sql` quedan como historia. NO se aplican a una base nueva: la cadena no crea una base desde cero (p. ej. `0035` referencia `leads.proyecto_id`, que solo existe en producción por un cambio manual, y `0033` referencia `eventos_conversion_offline`, que no tiene `CREATE` en la cadena). No se editan.
- **Ejecutor:** `scripts/migrar.ts` (registro en la tabla `schema_migrations`, ver `lib/db/migrador.ts`). Modos: `listar` (default), `marcar`, `ejecutar`.
- **Journal de Drizzle** (`_journal.json`): congelado en la entrada 0033. Ya no se usa para aplicar migraciones.
