# Verificación del proyecto en un solo comando (WS-B)

Implementación: `scripts/verify.mjs` (Node puro, sin dependencias nuevas). Scripts en `package.json`:

| Comando | Qué hace |
|---------|----------|
| `npm run verify` | Tipos + lint + pruebas unitarias. Exit 0 solo si todo pasa. |
| `npm run verify:unit` | Solo pruebas unitarias (`--solo-unit`). |
| `npm run verify -- --build` | Lo de arriba + `next build`. Opcional: no entra en el verify por defecto. |

## Pasos

1. **Tipos:** `tsc --noEmit`.
2. **Lint:** `eslint .` (0 errores hoy; los warnings no hacen fallar el paso).
3. **Pruebas unitarias:** cada `lib/**/*.test.ts` (78 archivos) se ejecuta por separado con `tsx`. Si una falla, el script sigue con las demás y al final lista TODAS las fallidas con su error literal. El código de salida es distinto de 0 si cualquier paso falla.
4. **Construcción (solo con `--build`):** `next build`. Necesita `.env.local` real; sin él, las páginas que consultan la base de datos fallan con `ECONNREFUSED`. Eso es esperado (ver `AGENTS.md` §Comandos de verificación), no un defecto nuevo.

Todos los pasos corren aunque uno falle, para que el reporte sea completo.

## Variables de entorno de las pruebas

- `SESSION_SECRET`: valor efímero generado en memoria con `crypto.randomBytes(32)` en cada ejecución. No se escribe en archivos ni se imprime.
- `DATABASE_URL`: `postgres://test:test@localhost:5432/no_connect_placeholder`. Solo sirve para construir el cliente; las pruebas no abren conexión real. No usar valores reales de Neon acá.

Ambas se pasan explícitamente a cada prueba, sobrescribiendo lo que haya en el shell. Cualquier aparición de estos valores en la salida se reemplaza por `[REDACTADO]`.

## Salida

Una línea por paso con `✓` o `✗`, y al final un resumen con pasos OK y casos de prueba OK. Solo se muestra salida larga cuando algo falla (últimas líneas del paso o de la prueba).

Los casos se cuentan según el formato de cada prueba del repo (`N/M pruebas pasaron`, `N casos ok` o líneas `ok`). Las pruebas sin ninguno de esos formatos cuentan como archivo aprobado, no como casos.

## Si falla

- **Tipos:** el reporte muestra `archivo(línea,col): error TSxxxx`. Corregir el archivo indicado y volver a correr.
- **Lint:** correr `npx eslint <archivo>` para ver la regla.
- **Pruebas unitarias:** la lista final da el archivo y el primer error. Para depurar una sola: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='<cualquier valor de 32+ bytes en base64>' npx tsx lib/<ruta>.test.ts`.
- **Falta `node_modules`:** correr `npm ci`.

## Pruebas que fallan hoy

Ninguna. En la prueba de referencia (WS-B, rama `deuda/ws-b`, Linux, Node 26.13) los 78 archivos pasan y `tsc` y `eslint` terminan en 0.

Nota: `scripts/audit-schema-drift.test.ts` existe fuera de `lib/` y no entra en el verify, porque el alcance pedido es `lib/**`.

## Cómo se comprobó que detecta fallos

- Error de tipos inyectado en `lib/auth/permisos.test.ts`: `verify` salió con 1 y mostró `✗ Tipos`. Archivo restaurado.
- Fallos en tiempo de ejecución inyectados en `lib/auth/permisos.test.ts` y `lib/utils/format.test.ts`: `verify:unit` salió con 1 y listó las dos. Archivos restaurados.

## No verificado

- Ejecución en Windows real (el script usa `process.execPath` y `spawn` sin shell, pero no se probó).
- `npm run verify -- --build` no se corrió en esta prueba (requiere `.env.local`).
