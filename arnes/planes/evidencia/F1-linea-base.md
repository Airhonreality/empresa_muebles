# F1 — Línea base de migraciones contra producción (2026-11-29)

Verificador: `lib/db/verificador-migraciones.ts` (análisis del SQL) + `scripts/verificar-linea-base.ts` (introspección en transacción `READ ONLY`, host `ep-muddy-cherry-at5j2mz7-pooler.c-9.us-east-1.aws.neon.tech`).

Corrida de verificación (salida real guardada en el informe de F1): **38 completo, 0 parcial, 4 no_verificable, de 42 archivos** (incluye los dos `0014_*`).

Criterios:
- `completo`: todos los objetos vigentes del archivo existen en producción (tipos, tablas, columnas, restricciones, índices, funciones, triggers, nulabilidad) y el archivo no tiene sentencias de datos.
- `parcial`: falta algún objeto vigente. Ninguno en esta corrida.
- `no_verificable`: los objetos están, pero el archivo tiene `INSERT`/`UPDATE` (datos que no se comprueban por existencia). Por política conservadora no se registran como aplicados.
- "Vigente" = no reemplazado por un archivo posterior (o por una sentencia posterior del mismo archivo). Ej.: `0002` quita y vuelve a crear `personas_roles.rol_id`; el estado final es el vigente.

## Tabla

| # | archivo | veredicto | razón / detalle |
|---|---|---|---|
| 1 | `0000_wealthy_vermin` | **completo** | 834 objetos vigentes presentes |
| 2 | `0001_good_earthquake` | **completo** | 4 objetos vigentes presentes |
| 3 | `0002_black_stardust` | **completo** | 3 objetos vigentes presentes |
| 4 | `0003_youthful_stephen_strange` | **completo** | 3 objetos vigentes presentes |
| 5 | `0004_veta_notify_trigger` | **completo** | 65 objetos vigentes presentes |
| 6 | `0005_open_crystal` | **completo** | 4 objetos vigentes presentes |
| 7 | `0006_add_galeria_catalogo` | **completo** | 1 objetos vigentes presentes |
| 8 | `0007_curvy_trish_tilby` | **completo** | 7 objetos vigentes presentes |
| 9 | `0008_talented_magus` | **completo** | 11 objetos vigentes presentes |
| 10 | `0009_redundant_veda` | **completo** | 1 objetos vigentes presentes |
| 11 | `0010_fresh_vision` | **completo** | 1 objetos vigentes presentes |
| 12 | `0011_kanban_bidireccional` | **no_verificable** | objetos presentes (0); con sentencias no verificables por existencia (1) — sentencia de datos: INSERT INTO "parametros" ("clave", "grupo", "tipo", "valor_numeric", "valor_text |
| 13 | `0012_atributos_tecnicos` | **completo** | 10 objetos vigentes presentes |
| 14 | `0013_portafolio_nullable_y_catalogo_espacios` | **completo** | 13 objetos vigentes presentes |
| 15 | `0014_notas_reunion_presentacion_comercial` | **completo** | 11 objetos vigentes presentes |
| 16 | `0014_propuestas_versiones_item_comentario` | **completo** | 11 objetos vigentes presentes |
| 17 | `0015_grupos_item` | **completo** | 11 objetos vigentes presentes |
| 18 | `0016_costos_logisticos` | **completo** | 1 objetos vigentes presentes |
| 19 | `0017_propuestas_versiones_nombre` | **completo** | 1 objetos vigentes presentes |
| 20 | `0018_artefactos_fotos_archivos_descripcion` | **no_verificable** | objetos presentes (3); con sentencias no verificables por existencia (1) — sentencia de datos: UPDATE "espacios_artefactos" SET "foto_urls" = ARRAY[foto_url] WHERE "foto_url" |
| 21 | `0019_catalogo_campos_ficha_tecnica` | **completo** | 2 objetos vigentes presentes |
| 22 | `0020_items_variante_foto` | **completo** | 1 objetos vigentes presentes |
| 23 | `0021_items_variante_ficha_tecnica` | **completo** | 7 objetos vigentes presentes |
| 24 | `0022_contrato_plazo_alcance_anexo` | **completo** | 3 objetos vigentes presentes |
| 25 | `0023_contrato_clausula_penalidad` | **completo** | 1 objetos vigentes presentes |
| 26 | `0024_fecha_entrega_manual` | **completo** | 1 objetos vigentes presentes |
| 27 | `0025_penalidad_definitiva` | **completo** | 1 objetos vigentes presentes |
| 28 | `0026_declara_iva_incluido` | **completo** | 1 objetos vigentes presentes |
| 29 | `0027_catalogo_acabados_marca_espacio_variante_acabados` | **completo** | 10 objetos vigentes presentes |
| 30 | `0028_drop_espacio_variantes_colores` | **completo** | 1 objetos vigentes presentes |
| 31 | `0029_proveedores_descripcion` | **completo** | 1 objetos vigentes presentes |
| 32 | `0030_proveedor_cuentas_bancarias` | **no_verificable** | objetos presentes (28); con sentencias no verificables por existencia (1) — sentencia de datos: INSERT INTO "bancos" ("nombre") VALUES ('Bancolombia'), ('Banco de Bogotá'), ('D |
| 33 | `0031_proveedores_contacto` | **completo** | 5 objetos vigentes presentes |
| 34 | `0032_movimientos_financieros_proveedor` | **completo** | 2 objetos vigentes presentes |
| 35 | `0033_notify_triggers_faltantes` | **completo** | 8 objetos vigentes presentes |
| 36 | `0034_grupos_contenedores` | **no_verificable** | objetos presentes (36); con sentencias no verificables por existencia (1) — sentencia de datos: INSERT INTO "contenedores_descriptivos" ("espacio_variante_id", "descripcion", " |
| 37 | `0035_item_jornadas_leads_fks` | **completo** | 3 objetos vigentes presentes |
| 38 | `0036_notify_contenedores` | **completo** | 1 objetos vigentes presentes |
| 39 | `0037_plantillas_espacio` | **completo** | 43 objetos vigentes presentes |
| 40 | `0038_asistente_chat` | **completo** | 76 objetos vigentes presentes |
| 41 | `0039_tokens_mcp` | **completo** | 10 objetos vigentes presentes |
| 42 | `0040_baseline_tablas_huerfanas` | **completo** | 16 objetos vigentes presentes |

## Filas registradas como aplicadas en producción (solo `completo`)

Escritura única: `npx tsx scripts/migrar.ts --url-var DATABASE_URL_V3_PREVIEW --aplicar --marcar-como-aplicadas <38 versiones>`. Salida completa en el informe de F1. Se insertaron 38 filas en `schema_migrations` (tabla nueva); no se ejecutó SQL de ningún archivo en esa operación.

## No registrados (decisión pendiente del Supervisor)

- `0011_kanban_bidireccional`: **ver incidente en F1.md.** Su SQL se ejecutó por error y quedó registrado. No es parte de la línea base.
- `0018_artefactos_fotos_archivos_descripcion`: contiene `UPDATE` de datos y su primer `ADD COLUMN "descripcion"` ya existe en producción (el intento de aplicarlo falló y se revirtió, sin cambios).
- `0030_proveedor_cuentas_bancarias`: objetos presentes; contiene `INSERT` de 15 bancos en `bancos` (en producción `bancos` tiene 15 filas).
- `0034_grupos_contenedores`: objetos presentes; contiene `INSERT ... SELECT` sobre `contenedores_descriptivos`.

## Hallazgos de la línea base

- `bancos` **sí tiene migración**: la crea `0030_proveedor_cuentas_bancarias.sql` (`CREATE TABLE IF NOT EXISTS`). El plan la listaba como huérfana. No se creó nada para ella.
- `eventos_conversion_offline` no tenía `CREATE TABLE` en ningún archivo. Se creó `0040_baseline_tablas_huerfanas.sql` con la definición de producción. Diferencias contra `lib/db/schema.ts` (no se tocó schema.ts, requiere checkpoint):
  - `lead_id`: en producción es FK a `leads(id)` ON DELETE CASCADE; en `schema.ts` la FK apunta a la propia tabla (`foreignColumns: [table.id]`), lo que parece un error de `schema.ts`.
  - `estado_envio_google` (enum) no se creaba en ninguna migración; el `0040` la crea con un bloque DO que ignora `duplicate_object`. Es una dependencia necesaria para que la tabla exista en una base nueva.
  - Las FK usan los nombres de producción (`*_fkey`), no los de Drizzle (`*_fk`).
- `__drizzle_migrations` existe en producción (3 columnas). Rastro de una ejecución previa de `drizzle-kit migrate`. No se modificó.
- Los verificadores `scripts/verify-0038-asistente-chat.ts` y `scripts/verify-0039-tokens-mcp.ts` pasan contra producción (salida en el informe).
