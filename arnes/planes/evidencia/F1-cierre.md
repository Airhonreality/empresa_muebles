# F1 — Cierre (migrador en modos seguros, resolución de 0018/0030/0034)

Rama: `feat/plan-total` (desde `feat/plan-maestro-F1`, bd80c61). Sin push.

## 1. Modos del migrador

| Modo | Cómo se invoca | Qué escribe | Confirmación |
|---|---|---|---|
| `listar` (DEFAULT) | `npx tsx scripts/migrar.ts [--dir …]` | nada (lectura en transacción READ ONLY) | ninguna |
| `marcar` | `--marcar --version v1[,v2] --confirmar <hash>` | solo `schema_migrations`, sin SQL de los archivos | imprime lista + hash; exige `--confirmar <hash>`; cada versión debe tener veredicto `completo` y no estar en la lista de no marcables (0034) |
| `ejecutar` | `--ejecutar-sql --confirmar <hash>` | SQL pendiente, cada archivo en su transacción | imprime lista y sentencias + hash; rechaza producción sin `--permitir-produccion` (antes de conectar) |

Ambos modos de escritura imprimen el host (sin credenciales) antes de actuar. Una discrepancia de sha256 bloquea cualquier escritura.

Cambios de código: `lib/db/migrador.ts`, `lib/db/migrador-cli.ts`, `lib/db/introspeccion.ts`, `lib/db/conexion-postgres.ts`, `scripts/migrar.ts`, `scripts/verificar-linea-base.ts`.

## 2. Resolución de 0018, 0030, 0034 (verificador contra producción, solo lectura)

Corrida real: `completo=38 parcial=0 no_verificable=4 total=42` (0011 ya estaba registrada por el incidente de F1; 0018, 0030, 0034 son las pendientes).

| Versión | Veredicto | Objetos | Efecto de datos en producción (lectura) | Resolución |
|---|---|---|---|---|
| 0018 | no_verificable | 3 presentes | `UPDATE espacios_artefactos SET foto_urls = ARRAY[foto_url]`: 0 artefactos con `foto_url` sin backfill (de 4) | **No registrada.** El verificador no da `completo`. Pendiente de decisión del director. |
| 0030 | no_verificable | 28 presentes | `INSERT INTO bancos` de 15 nombres: producción tiene exactamente esos 15 | **No registrada.** Pendiente de decisión del director. |
| 0034 | no_verificable | 36 presentes | `INSERT ... SELECT` a `contenedores_descriptivos`: sin variantes pendientes | **No registrada.** Detalle en `F1-0034-sentencias-datos.md`. |

Nota de decisión: `decisiones_ejecucion_total.md` §3 dice que 0018 y 0030 se registran si todos sus objetos existen. La instrucción de esta tarea dice registrar solo lo que el verificador marque `completo`. Se siguió la segunda (la más restrictiva). El efecto de datos de 0018 y 0030 está presente, así que la decisión pendiente es de una línea. Además, la línea base (`0001_linea_base_produccion`) ya cubre el esquema de los tres archivos como estado de producción, ver `M0-baseline.md`.

## 3. Registro en producción

- Antes del trabajo de M0 se registraron 38 filas (`completo`) y quedó 0011 por el incidente (`F1.md`).
- En esta tarea: **1 fila nueva**, la línea base `0001_linea_base_produccion`, con `marcar`. Salida de la escritura: lista impresa, hash `a51cd9efa15e514e08cb431c4382330e33062262636bb4cf3615a112fd1504ea`, y `Registro escrito en una transacción.`
- Total en `schema_migrations` después: 40 filas (39 anteriores + la línea base).
- Ninguna fila de prueba se creó en producción.

## 4. Salida final de `listar` contra producción (default, carpeta `drizzle/v3`)

```
🔗 DATABASE_URL_V3_PREVIEW → ep-muddy-cherry-at5j2mz7-pooler.c-9.us-east-1.aws.neon.tech
🔒 modo: listar (no escribe)
Archivos en …/drizzle/v3: 42
Pendientes (3):
  0018_artefactos_fotos_archivos_descripcion  sha256=2a2cefef…
  0030_proveedor_cuentas_bancarias  sha256=2f9c7314…
  0034_grupos_contenedores  sha256=006ec6bd…
```

Los pendientes son exactamente 0018, 0030 y 0034, como queda documentado. Con la carpeta de la línea base (`--dir drizzle/v3/baseline`) el resultado es `Pendientes (0)`.

## 5. Verificación (salida real)

- `npx tsx lib/db/migrador.test.ts` → `17/17 pruebas pasaron`
- `npx tsx lib/db/migrador-cli.test.ts` → `5/5 pruebas pasaron` (incluye `--ejecutar-sql` contra host de producción: sale con 1 antes de conectar, sin imprimir la URL)
- `npx tsx lib/db/verificador-migraciones.test.ts` → `15/15 pruebas pasaron`
- `npx tsc --noEmit` → exit 0, sin errores (el preexistente `tests/componentes/imagen.ct.spec.tsx` no aparece en esta copia del repo)
- `npx eslint` sobre los archivos tocados (`lib/db/*.ts`, `lib/db/__pruebas__`, `scripts/migrar.ts`, `scripts/verificar-linea-base.ts`, `scripts/convertir-linea-base.ts`, `scripts/test-integracion.ts`) → sin problemas.
- `npx eslint lib/db scripts` (directorios completos) → **falla por código preexistente** en scripts no tocados (`seed-notion.ts`, `ultimate-fix.ts`, `transcode-home-images.js`, `test-middleware.ts`, etc.). No se corrigieron porque están fuera de alcance. Se reporta como deuda.

## 6. Lo que NO se verificó

- Que `marcar` del CLI pase por el camino de `--confirmar` contra una base real distinta de producción. Se verificó con conexión falsa y con producción en las dos fases (sin confirmación, y con confirmación).
- La rama de discrepancias de sha256 contra producción (no hay discrepancias; solo se probó con conexión falsa).
- Push a `dev`: no se hizo.
