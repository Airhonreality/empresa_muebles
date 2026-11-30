# M0 — Línea base de producción (catálogo) y comparación contra una base efímera

Fecha: 2026-11-30. Rama `feat/plan-total`. Sin push.

## 1. Captura (solo lectura)

- Servidor de producción: PostgreSQL 18.7 (`SELECT version()`, transacción READ ONLY).
- Volcado: `pg_dump` 18.7 (imagen `postgres:18`, misma versión que el servidor), con `--schema-only --no-owner --no-privileges --no-comments --exclude-table=schema_migrations --exclude-table=__drizzle_migrations --exclude-schema=drizzle`. La URL se pasó por entorno al contenedor, no en la línea de comandos. pg_dump abre su propia transacción de solo lectura.
- Volcado bruto: 4801 líneas, 88 `CREATE TABLE`, 46 tipos/funciones/secuencias, 75 triggers `veta_notify_trigger`, 255 `ALTER TABLE ONLY`, 2 `UNIQUE INDEX`. Fuera del alcance: esquema `drizzle` (metadatos de drizzle-kit) y las dos tablas del registro.
- Conversión a SQL idempotente: `scripts/convertir-linea-base.ts` (lógica pura en `lib/db/baseline.ts`, probada en `lib/db/baseline.test.ts`, 6/6). Resultado: `drizzle/v3/baseline/0001_linea_base_produccion.sql`, 3610 líneas, sha256 `9d0df68a953e710a2482bace225bc0a4ed67469f7df7bc9e348f979cac0740c7`. Reproducible: regenerarlo desde el volcado da el mismo archivo (`cmp` idéntico).
- Lo que hace idempotente: `CREATE TABLE/SEQUENCE/INDEX IF NOT EXISTS`; `CREATE OR REPLACE FUNCTION/TRIGGER`; `CREATE TYPE` y `ADD CONSTRAINT` dentro de un DO que ignora `duplicate_object`, `duplicate_table` e `invalid_table_definition` (segunda clave primaria).

## 2. Base efímera: aplicar dos veces

Contenedor `postgres:18` (efímero, puerto aleatorio en 127.0.0.1), base vacía `prueba_int_linea_base`:

```
pasada 1 exit=0
pasada 2 exit=0
```

Pasada 2 sobre la misma base: exit 0 (sin error); solo NOTICE de "already exists, skipping". Esto confirma la idempotencia.

## 3. Comparación de catálogo: producción contra efímera

Mismo `pg_dump` (mismas banderas) sobre la base de producción y sobre la efímera con la línea base aplicada. Salida real de `diff`:

```
5c5
< \restrict KesQXc3l4Wu6aUdfiqG59yNImYoqklF8YPeOmAPg6UGoJVS2DaK7e7cMohVgJU4
---
> \restrict 8XlhBeWYY8IjEksJCOgOHw6y4wrywPVQ5xyA0CEKWPX0mxXlbVeGU0EpOcrB4MC
7c7
< -- Dumped from database version 18.7 (3190d2f)
---
> -- Dumped from database version 18.7 (Debian 18.7-1.pgdg13+5)
4800c4800
< \unrestrict KesQXc3l4Wu6aUdfiqG59yNImYoqklF8YPeOmAPg6UGoJVS2DaK7e7cMohVgJU4
---
> \unrestrict 8XlhBeWYY8IjEksJCOgOHw6y4wrywPVQ5xyA0CEKWPX0mxXlbVeGU0EpOcrB4MC
```

Diferencias de contenido: **cero**. Las tres diferencias son ruido del volcado: el token aleatorio de `\restrict`/`\unrestrict` que pg_dump genera en cada corrida, y la cadena de versión de la cabecera (build de la imagen frente al del servidor). Tablas, columnas, tipos, restricciones, índices, funciones, triggers, secuencias y defaults son idénticos.

Diferencia conocida, no es de contenido: `public.__drizzle_migrations_id_seq` existe en producción (secuencia sobrante de una ejecución previa de drizzle-kit). Se incluyó en la línea base para que el catálogo coincida. Se puede quitar en una migración posterior, con decisión del director.

## 4. Verificador de línea base contra producción (solo lectura)

Para que la línea base pudiera registrarse con `marcar` hubo que ampliar el verificador (`lib/db/verificador-migraciones.ts`) con las formas idempotentes: `CREATE OR REPLACE TRIGGER`, `CREATE SEQUENCE`, secuencias en la introspección (`pg_class.relkind = 'S'`). Los defaults (`ALTER COLUMN ... SET DEFAULT`) y la propiedad de secuencias (`OWNED BY`) no son objetos de existencia: el verificador no los cuenta. Su igualdad la cubre la comparación de pg_dump de la sección 3. Pruebas: `verificador-migraciones.test.ts` 15/15.

Salida real contra producción:

```
completo       0001_linea_base_produccion  (1367 objetos vigentes presentes)
completo=1 parcial=0 no_verificable=0 total=1
```

## 5. Registro en producción

Una fila nueva en `schema_migrations`, con `marcar`, sin ejecutar el SQL de la línea base:

- Dry run (sin `--confirmar`): lista impresa y hash `a51cd9efa15e514e08cb431c4382330e33062262636bb4cf3615a112fd1504ea`, y salida `Falta --confirmar …  No se escribió nada.` (exit 1).
- Escritura con `--confirmar a51cd9ef…`: `Registro escrito en una transacción.` La única sentencia de la tabla de registro es el `CREATE TABLE IF NOT EXISTS schema_migrations` (ya existía; NOTICE `already exists, skipping`) y el INSERT de la línea base.
- Después: `listar --dir drizzle/v3/baseline` → `Pendientes (0):`.

## 6. Lo que esto NO demuestra

- Que la línea base reproduzca datos de producción. Es solo esquema. Los datos no están en el volcado.
- Que 0000–0040 no sirvan para nada: quedan como historia y no se aplican a una base nueva, según la instrucción.
- Que el catálogo sea idéntico en privilegios, propietarios y comentarios: se excluyeron con `--no-owner --no-privileges --no-comments`.
- Que la línea base se aplique en Neon (solo se probó en un Postgres 18 local efímero).
