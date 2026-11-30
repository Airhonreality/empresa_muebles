# DEUDA-R · evidencia (2026-11-30)

Rama `feat/deuda-r` (desde `feat/deuda-q`, commit c62bfbb). Clon `/home/airhon/Proyectos/empresa_muebles_seguridad_acciones`. Sin push. Sin tocar producción.

## Commits

| Hash | Ítem | Contenido |
|------|------|-----------|
| 288f319 | H-4 | `fix(publico): hidratación de propuesta por proyectoId` |
| eaca597 | DT-06b | `feat(db): tokens_mcp con zona horaria (0048)` |
| 0dd04b9 | ítem 3 | `test(deuda): manifest de cobertura y prueba de portafolio determinista` |
| 4c2ff35 | DX-02 | `test(dx02): pruebas de navegador` |

## Estado por ítem

| Ítem | Estado | Resumen |
|------|--------|---------|
| 1 · H-4 | Hecho (local) | Ver detalle abajo. |
| 2 · DT-06b | Parcial: pasos 1 a 4 hechos; paso 5 NO ejecutado | Producción sin escrituras (instrucción de coordinación). |
| 3 · Pruebas preexistentes | Hecho | `coverage.test.ts` y `mock-store.test.ts` pasan. |
| 4 · DX-02 | Hecho con una salvedad | 2 pasados, 1 omitido (guardado de topes, requiere catálogo externo). |

### 1 · H-4 (opción 1 del director)

- `hidratarClientePropuesta` (`lib/data/actions/public.ts`): entrada `{ proyectoId }` validada con Zod estricto (`.strict()`, uuid). La validación ocurre antes de cualquier consulta. Lee de la base: cliente (G2), acabados y contenedores descriptivos.
- `leerVersionPublica(proyectoId, version?)`: nueva acción pública, separada de la hidratación. Caso `?version=N` incluido.
- `lib/propuesta/componer-propuesta-publica.ts`: función pura que une snapshot e hidratación y aplica `filtrarSnapshotPublico`. El cliente siempre sale de la base, no del snapshot.
- Páginas actualizadas: `app/(publico)/propuesta/[proyectoId]/page.tsx` y `app/erp/vista-previa-propuesta/[proyectoId]/page.tsx`.
- Pruebas de integración actualizadas: `n1`, `g2`, `dt01`, `dt02`. Nueva: `lib/db/__pruebas__/h4-hidratacion-propuesta.integracion.ts` (entrada estricta, hidratación por id, forma de primer nivel, versión antigua con clave heredada, versión inexistente).
- Inventario (`lib/auth/inventario-acciones.json`): entrada nueva para `leerVersionPublica`; `hidratarClientePropuesta` actualizada (revisión H-4 cerrada).

Desviaciones respecto al texto de la tarea (decisión que conviene confirmar):

1. La forma de respuesta de `hidratarClientePropuesta` cambió. Ya no devuelve la propuesta completa sino la hidratación `{ cliente, acabadosPorEspacio, contenedoresEspacios, contenedoresGrupos }`. Motivo: con solo `{ proyectoId }` no se puede reconstruir el snapshot de `?version=N`. La propuesta completa a la vista sí tiene la misma forma (verificado en la prueba H-4).
2. `leerVersionPublica` no devuelve el snapshot "tal cual": aplica el filtro G2 (`quitarCamposInternos`). Motivo: es una acción pública y no puede exponer campos internos (por ejemplo, tarifas en snapshots antiguos). La validación es laxa, como pidió el director.
3. Por convención, el coverage gate solo detecta exports que terminan en `Action`. `leerVersionPublica` y `hidratarClientePropuesta` quedan fuera del gate (igual que antes con `hidratarClientePropuesta`). Su registro está en el inventario de acciones públicas.

### 2 · DT-06b (tokens_mcp sin zona horaria)

Paso 1 · lectura de producción, SELECT READ ONLY (`DATABASE_URL_V3_PREVIEW`, sin imprimir valores):

- Filas de `tokens_mcp` ANTES: **0**. La migración es segura según el criterio.
- Tipos ANTES:
  - `creado_en`: `timestamp without time zone`
  - `ultimo_uso_en`: `timestamp without time zone`
  - `revocado_en`: `timestamp without time zone`
  - `expira_en`: `timestamp with time zone` (aplicada con 0041)
- `schema_migrations` ANTES: **44** filas.

Pasos 2 a 4 (local):

- `drizzle/v3/nuevas/0048_tokens_mcp_timestamptz.sql`: bloque `DO` idempotente. Convierte cada columna solo si hoy es `timestamp without time zone`, con `USING ... AT TIME ZONE 'UTC'`.
- `lib/db/schema.ts`: `withTimezone: true` en las tres columnas.
- Base efímera M0 (postgres:18, `npm run test:integracion`): 0048 aplica sobre línea base + nuevas. La prueba `dt06b-tokens-timestamptz.integracion.ts` verifica tipos `timestamp with time zone` y reejecución idempotente. Las pruebas de tokens (`ops`, `m3-mcp`, `dx05`) pasan.

Paso 5 · **NO EJECUTADO.** Instrucción de coordinación: no aplicar 0048 ni ninguna escritura en producción. Pendiente de orden explícita. Cuando se ejecute, verificar con SELECT READ ONLY que las tres columnas quedan `timestamp with time zone` y que `schema_migrations` tiene la fila `0048`.

### 3 · Pruebas preexistentes

- `lib/data/queries/coverage.test.ts`: faltaban 15 acciones reales en el manifest. Se añadieron a `ACCIONES_PENDIENTE_MIGRACION` (bloque marcado DEUDA-R). Motivo: ninguna tiene hook TanStack en `lib/data/queries/`; se llaman directo desde componentes. Lista: `convertirGrupoAProductoAction`, `duplicarGrupoAction`, `obtenerContenedorDescriptivoGrupoAction`, `actualizarContenedorDescriptivoGrupoAction`, `crearPlantillaEspacioAction`, `actualizarPlantillaEspacioAction`, `eliminarPlantillaEspacioAction`, `listarPlantillasEspacioAction`, `obtenerPlantillaEspacioAction`, `crearPlantillaGrupoAction`, `crearPlantillaItemAction`, `materializarPlantillaAction`, `guardarEspacioComoPlantillaAction`, `eliminarPlantillaGrupoAction`, `resetearContenidoPlantillaAction`. Resultado: `coverage.test.ts: todas las pruebas pasaron`.
- `lib/data/mock-store.test.ts` (~línea 1199): el test buscaba el slug fijo `biblioteca-vargas`, pero el mock genera el slug al crear y no toma el del caller. Ahora busca por `nuevo.slug`. El comportamiento del mock no cambió. Resultado: `103 pruebas OK`.

### 4 · DX-02 (pruebas de navegador)

- Specs en `tests/dx02/`:
  - `propuesta-publica.dx02.spec.ts`: marca el proyecto sembrado con `PRUEBA-DX02-20261130` (restaura el código al final); comprueba carga 200, rótulo y monto de mano de obra, ausencia de `tarifa` en el texto, y ausencia de ids internos de cliente y usuario en el DOM renderizado.
  - `topes-asistente.dx02.spec.ts`: login, abre Configuración, verifica que los dos selectores tienen exactamente los valores predefinidos. El guardado y la recarga están tras `DX02_CON_CATALOGO=1`.
- Runner: `tests/dx02/run.sh` levanta postgres:18 efímero, aplica línea base + nuevas y siembra con `preparar-m0.ts`, arranca `next dev -p 3101` con `DATA_IMPL=drizzle`, corre Playwright y destruye el contenedor y el servidor al salir. Config: `playwright.dx02.config.ts`.
- Resultado real: `2 passed (11.6s)`, `1 skipped` (guardado), exit 0.

Salvedades:

- El guardado de topes no es verificable en M0 sin red: el botón exige elegir un modelo de la lista de OpenRouter. Hay que correrlo con red y `DX02_CON_CATALOGO=1`.
- Hallazgo (solo `next dev`): la carga RSC de desarrollo contiene el id interno del cliente (`aaaaaaaa-…-c1`) como valor de depuración de React. No aparece en el DOM renderizado ni en `innerText`, así que la aserción mide el DOM sin `<script>`. No se verificó en producción (`next build` + `next start`); conviene confirmarlo ahí.
- El spec no borra filas creadas por él: marca y restaura, y el preparador siembra M0, que se destruye al terminar.

## Salida de verificación (resumen real)

- `npx tsc --noEmit`: **exit 0**.
- `npx eslint lib app components`: **0 errores**, 36 advertencias preexistentes.
- Pruebas unitarias de `lib/ops`, `lib/asistente`, `lib/mcp`, `lib/auth`, `lib/db`, `lib/propuesta`, `lib/data` (62 archivos `*.test.ts`): **62 exit 0, 0 fallos**. Incluye `coverage.test.ts`, `mock-store.test.ts` y `cobertura-acciones.test.ts` (tras añadir la entrada de `leerVersionPublica`: `187 acciones marcadas, 0 pendientes de decisión`).
- `npm run test:integracion`: **✅ pruebas de integración en verde, exit 0** (incluye `h4-hidratacion-propuesta` y `dt06b-tokens-timestamptz`).
- `npx next build` con placeholders (`DATABASE_URL` de prueba, `SESSION_SECRET` de prueba): **exit 0**.
- `grep -rln "sk-or-\|sk-ant-\|AIza" app lib components conocimiento scripts`: **sin coincidencias**.

## Lo que no se verificó

- Paso 5 de DT-06b (aplicación a producción). Bloqueado por instrucción de coordinación.
- Comportamiento de `hidratarClientePropuesta` con datos reales de producción (solo con base efímera).
- Ausencia del id interno del cliente en la carga RSC de producción (hallazgo de DX-02).
- Guardado de topes en navegador (requiere catálogo de modelos con red).
- Vista previa `/erp/vista-previa-propuesta` en navegador (no cubierta por los specs).
- No hubo push. Las ramas y commits son locales.
