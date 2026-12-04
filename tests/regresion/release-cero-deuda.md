# Release cero-deuda: integración, verificación y riesgos

Rama de integración: `release/cero-deuda` (desde `origin/dev` bd68007). **No mergeada a `dev`.**
`dev` sigue siendo la Production Branch de Vercel: cualquier push ahí despliega. Este documento no autoriza ese merge.

## 1. Ramas integradas y commits

| Fase | Origen | Commit en release | Notas |
|------|--------|-------------------|-------|
| 0 | `origin/dev` (base) | bd68007 | Dev tenía 4 commits que deuda/cero no tenía: bd68007, 3f0918c, 3ea4217, 6a58f39. Quedan incluidos desde la base. |
| 1 | `origin/deuda/cero` (2e8a1dc) | 7b58931 (merge) | Merge limpio. |
| 2 | `origin/backup/feat-moneyinput-20261201` (1406f57) | 560984c (merge) | 7 conflictos, resueltos (ver §2). |
| 3 | `origin/backup/modularizacion-base-20261201` (5dac2aa) | ab866fc (merge) | 16 conflictos, resueltos (ver §2). |
| 4 | WIP de `/home/airhon/respaldo_main_20261201` | (sin commit) | No había piezas que portar. |
| 6 | WIP t-201 (fuera de alcance; antes llamado t-200) | rama `feat/t200-capa-semantica-wip` (0bad446) | No integrado en release. |
| 7 | Cierre de deuda (lote 6, ver §8) | 46e18fd..ac6ee29 | 7 commits locales, ver §8. |

Ramas remotas publicadas: `release/cero-deuda` y `feat/t200-capa-semantica-wip`. Nada se empujó a `dev`.

## 2. Conflictos resueltos y criterio

**Fase 2 (moneyinput)**
- `equipo/page.tsx`, `equipo/[personaId]/page.tsx`: imports TanStack de HEAD más `esDocumentoDuplicado` (DT-09). Los catch ya habían fusionado.
- `eslint.config.mjs`: se conserva el bloque de `scripts/` y `tools/` de HEAD, que es superconjunto del de moneyinput.
- `lib/data/actions/public.ts`: se portan H-1 (portafolio público sin `proyectoId`), H-2 (testimonios con `slugPortafolio`) y H-4 (hidratación por `proyectoId`) en versión solo drizzle. Se retira la rama DataStore.
- `coverage-manifest.ts`: lista pendiente vacía de HEAD (acciones ya con hook).
- `mock-store.ts` y `mock-store.test.ts`: eliminados. `errors.test.ts` conserva las pruebas puras del error tipado. Se quitó su bloque de mock.

**Fase 3 (modularizacion)**
- Cotizador (`app/erp/(modern)/cotizador/[proyectoId]/page.tsx`): se conserva la página de HEAD. Tiene los fixes DT-01 y los hooks TanStack, y la extracción de la rama reescribe el mismo bloque sin esos fixes. Se porta `d28548b` (expandir el grupo materializado desde catálogo). `060a47d` ya lo cubre la mutación TanStack de HEAD. **Efecto colateral:** se perdió el control "Guardar como plantilla" del cotizador (restaurado en el lote 7, §9).
- Catálogo (`app/erp/(modern)/catalogo/page.tsx`): editor de plantillas = `PlantillaEstanciaModal` (EstanciaEditor), como decidió la rama en `12179a4`. Se retira `PlantillaEditorModal` (negocio y veta). `ubicacion-modales.test.ts` actualizado. El borrado de un grupo recorre sus variantes con la mutación TanStack.
- `lib/data/actions/core.ts`: se toman las acciones de plantillas de la rama (H1–H11). **Todas** van envueltas con `protegerAccion`, con los permisos de HEAD. Se quitan `guardarPlantillaCompletaAction` y su cadena (`guardado-completo.ts`, su test y `useGuardarPlantillaCompletaMutation`). Se reinsertan `actualizarPlantillaEspacioAction` y `eliminarPlantillaGrupoAction`, que la rama usa y que faltaban tras la resolución.
- `lib/auth/inventario-acciones.json` y `coverage-manifest.ts`: 14 acciones de plantillas registradas como deuda pendiente. Se quitan `obtenerPlantillaEspacioAction` y `guardarPlantillaCompletaAction`, que ya no existen. **Resuelto en el lote 6 (§8).**
- `components/veta/money-input.tsx`: HEAD (coma decimal de moneyinput) más el aria-label condicional al `label` visible (886d7de).
- `lib/data/longpoll.ts` de la rama: no integrado. `app/api/reactividad/longpoll/route.ts` se reescribió en el lote 6 (ver §8).
- `lib/data/queries/queryKeys.ts`: se unen las claves de HEAD con catálogo, clientes y cotizador-lista. Los compat las importan y re-exportan.
- `lib/data/DataStoreProvider.tsx`, `hydrate.ts`, `drizzle-impl.ts`, `mock-store.ts`, `version-token.ts`: eliminados. Confirmado con búsqueda: sin consumidores de código.
- `package.json`: se suma `test:e2e:plantillas`.

## 3. Migraciones (aplicadas en orden a base efímera vacía)

1. `drizzle/v3/baseline/0001_linea_base_produccion.sql`
2. `drizzle/v3/nuevas/0041_control_mcp.sql`
3. `0042_personas_foto_jsonb.sql`
4. `0043_herramientas_foto_jsonb.sql`
5. `0044_documentos_proyecto_url_jsonb.sql`
6. `0045_espacios_artefactos_fotos_jsonb.sql`
7. `0046_contenedores_artefactos_fotos_jsonb.sql`
8. `0047_galerias_publicas_jsonb.sql`
9. `0048_tokens_mcp_timestamptz.sql`
10. `0049_plantillas_variantes_catalogo.sql` (movida desde la raíz `drizzle/v3/0039_plantillas_variantes_catalogo.sql`)

Todas con `psql -v ON_ERROR_STOP=1`, exit 0, sobre `postgres:18` efímero. 90 tablas. Se aplicaron en las dos bases efímeras de esta verificación (build y E2E), con el mismo resultado: 10 de 10 migraciones, exit 0. `0039_tokens_mcp.sql` y `0040` no se tocaron.

## 4. Verificación del estado final (ac6ee29)

Salidas en `/home/airhon/tools_resolucion/release_final/`.

| Comando | Resultado | Log |
|---------|-----------|-----|
| `npx tsc --noEmit` | exit 0 | `a_tsc.log` |
| `npx eslint .` | exit 0, **0 errores, 19 warnings** | `b_eslint.log` |
| `npm run verify:unit` | exit 0, **91/91 archivos, 443 casos** | `c_verify_unit.log` |
| `npm run test:integracion` (corrida 1) | exit 0 | `d_integracion_1.log` |
| `npm run test:integracion` (corrida 2) | exit 0 | `d_integracion_2.log` |
| `next build` con `DATABASE_URL` a `postgres:18` efímero migrado (baseline + 0041..0049), `SESSION_SECRET=placeholder` | exit 0 | `e_build.log` |
| E2E `plantillas` (Playwright) contra base local efímera `muebles_test`, sembrada con `scripts/seed-test-local.ts` | **9 pasan, 1 falla** (ver §5, riesgo 5) | `e2e_plantillas_2_tras_ruta_longpoll.log` |

Notas de la tabla:
- **Eslint:** 0 errores. Los 19 avisos están en `scripts/` (16) y en tres componentes ajenos a este lote (`EstanciaItemFila`, `EstanciaPresupuesto`, `dropdown-menu`). La base `46e18fd` tenía 20 avisos; no se introdujo ninguno nuevo.
- **Integración:** en la primera pasada, la segunda corrida terminó con SIGSEGV (exit 139) en `m3-lote-concurrencia.integracion.ts`, sin mensaje de aserción. El reintento pasó. Log de la caída: `intentos_previos/d_integracion_2_intento_caido_SIGSEGV.log`. Es un fallo intermitente que queda registrado (riesgo 10).
- **Verify unit:** durante el lote, `longpoll.test.ts` estaba dentro de `lib/data/actions/` y `cobertura-acciones.test.ts` lo cargaba como acción. Se movió a `lib/auth/longpoll-permiso.test.ts` (commit 1c5c6ac).
- **Contenedores:** todos los Postgres efímeros de esta verificación se crearon y destruyeron. Quedó intacto el contenedor ajeno `multi_chat_gateway-postgres-1`.

## 5. Riesgos y estado

1. **Migración 0049 contra datos reales.** Tiene un CHECK (`plantilla_items_catalogo_o_referencial_check`) que puede fallar en producción si hay ítems de plantilla sin `catalogo_id` y no referenciales. La propia migración trae la query de diagnóstico. En base vacía aplica bien. **Antes de aplicarla a Neon, correr el diagnóstico.** **Abierto:** no se aplicó a ninguna base real.
2. **Long-poll bloquea escrituras.** **Cerrado (lote 6).** El long-poll pasó de server action a `GET /api/reactividad/longpoll`, con `erp:acceso` vía `longPollVersionAction`. Antes de este cambio, 3 de 10 casos del E2E pasaban; después, 9 de 10. Ver §8.
3. **Dos caminos de editor de estancia.** **Documentado (lote 6).** Ambos caminos siguen vivos: catálogo → `EstanciaEditor`, cotizador → `VarianteContenido` inline. Se eliminó el código muerto (barrel `components/cotizador/index.ts`, `GrupoNodo`, `ItemRow`, `GrupoFotosUpload`, `ConvertirGrupoAProductoModal`, `GrupoItemEditor`). **Abierto:** la duplicación de lógica sigue. Unificarla cambia lo que hace el cotizador (fotos, acabados, artefactos, jornadas), así que es decisión de producto (pregunta 3).
4. **Pruebas perdidas.** **Abierto.** El camino de DT-09 con base real (`esViolacionDocumentoDuplicado` al crear o actualizar persona) no tiene test directo tras quitar el mock. Este lote no lo tocó.
5. **E2E de plantillas.** **Ejecutado (lote 6): 9 de 10 pasan.** El caso fallido es `e. guardar como plantilla desde el cotizador`, que busca el control "Guardar como plantilla" que la fase 3 perdió. El control se restauró en el lote 7 (§9), pero el E2E no se volvió a ejecutar. Antes del lote 6 el E2E tenía 7 fallos, y el baseline `46e18fd` tenía los mismos 7. Causa: el long-poll (riesgo 2), no los hooks de plantillas.
6. **Build sin navegador.** **Parcial.** El build compila contra base vacía. El E2E cubre solo el proyecto `plantillas`; no hay smoke test del resto de pantallas.
7. **Deuda registrada de plantillas.** **Cerrado (lote 6).** 13 acciones de plantillas con hook TanStack; `guardarEspacioComoPlantillaAction` eliminada con pregunta abierta (ver §8). `ACCIONES_PENDIENTE_MIGRACION` vacía.
8. **Despliegue.** **Abierto.** `dev` despliega a producción. La release usa `nombre_variante` y `catalogo_id` (migración 0049). Hay que aplicar 0049 en Neon, con su diagnóstico, antes de mergear a `dev`.
9. **Archivos sin versionar del WIP de la carpeta principal.** **Abierto.** `.infisical.json` y `runs/` (incluye datos de leads) no se versionaron. Siguen solo en la carpeta principal.
10. **Caída intermitente en integración.** **Abierto.** `m3-lote-concurrencia.integracion.ts` se cayó con SIGSEGV en 1 de las 5 corridas completas de este lote (exit 139). Las otras cuatro pasaron. Hay que investigar el worker (Node/`postgres` bajo concurrencia) antes de confiar en la suite como gate.

## 6. Fuera de alcance: t-201 (WIP capa semántica)

Respaldado en `feat/t200-capa-semantica-wip` (0bad446), no integrado en release:
- `arnes/tareas/t-201.json` (versión de trabajo, renombrada desde t-200 por decisión del director; reconstruida desde su blob base).
- `arnes/planes/plan_t-201_capa_semantica.md` y `arnes/planes/plan_mcp_axiomatico.md`.
- `arnes/respaldo_t200/wip_carpeta_principal_tracked.patch` (diff completo del WIP tracked, incluidos hunks de plantillas ya integrados o retirados).

## 8. Cierre de deuda (lote 6)

Commits locales sobre `46e18fd`, uno por tema:

| Commit | Tema |
|--------|------|
| `9b501ad` | test(seguridad): prueba de `erp:acceso` en las exportaciones reales de long-poll |
| `19e0900` | refactor(plantillas): editor de plantilla y editor de estancia sobre hooks TanStack |
| `84c5b9e` | chore(plantillas): retirar `guardarEspacioComoPlantillaAction`; manifiesto con 0 pendientes |
| `e4734a7` | chore(cotizador): quitar componentes muertos del camino de editor duplicado |
| `1c5c6ac` | test(seguridad): mover la prueba de long-poll fuera de `lib/data/actions/` |
| `76073b3` | fix(reactividad): long-poll por GET fuera de la cola de server actions |
| `ac6ee29` | chore(lint): ignorar salidas generadas por Playwright |

Detalle por acción y por decisión en `tests/regresion/hooks/clasificacion-lote-6.md`.

**Pendiente 1 (long-poll):** `longPollVersionAction` y `fetchVersionTokenAction` exigen `erp:acceso` (ya en HEAD, desde `d108edf`). La prueba `lib/auth/longpoll-permiso.test.ts` ejerce las exportaciones reales: sin sesión, `NoAutenticadoError`; con sesión de un rol sin el permiso, `NoAutorizadoError`. Además, la ruta GET nueva responde 401 sin cookie y 200 con sesión (verificado contra `next dev`). El 403 de la ruta no se probó por HTTP.

**Pendiente 2 (plantillas):** 13 acciones migradas a hooks TanStack en `lib/data/queries/usePlantillasQueries.ts`, con claves `plantillasKeys` (`variantes`, `contenido`) e invalidación de `plantillasKeys.all` al asentar. Una acción eliminada (`guardarEspacioComoPlantillaAction`). Manifiesto: `CON_HOOK=153 · SOLO_LECTURA=33 · PENDIENTE=0 · total_reales=186`.

**Pendiente 3 (editor duplicado):** ambos caminos siguen vivos y se documentó cada uno. Se eliminaron 5 archivos muertos. Ver §2 y §5.

**Pendiente 4 (verificación):** ver §4.

**Pendiente 5 (este documento):** actualizado. Push a `origin/release/cero-deuda` es fast-forward desde `46e18fd`.

### Preguntas abiertas al Supervisor

1. **Riesgo 8 y merge a `dev`.** Sin respuesta, la release no se mergea. Es el checkpoint existente, no decisión nueva.
2. **"Guardar como plantilla" en el cotizador.** El control existía en `3f2cc5f` y se perdió en la integración de la fase 3. El E2E (caso e) lo espera. ¿Se restaura (botón en el cotizador + `guardarEspacioComoPlantillaAction` desde `46e18fd`) o se retira el caso e?
   **Resuelta en el lote 7 (§9):** restaurada, por aprobación TOTAL de Javier.
3. **Duplicación del editor de estancia.** ¿Se unifica el cotizador con `EstanciaEditor` (perdiendo o portando fotos, acabados, artefactos y jornadas), o se mantienen dos caminos?
4. **`convertirGrupoAProductoAction`.** Quedó sin UI tras eliminar `ConvertirGrupoAProductoModal` (que ya no se importaba). ¿Se vuelve a cablear en el cotizador o se retira la capacidad?
   **Resuelta en el lote 7 (§9):** retirada, por aprobación TOTAL de Javier.

## 9. Lote 7: restauración, retiro y verificación

Aprobado por Javier (TOTAL). Código en `589e569`.

- **"Guardar como plantilla" restaurado.** `guardarEspacioComoPlantillaAction` (de `46e18fd`, `protegerAccion` con `catalogo:escribir`), `useGuardarEspacioComoPlantillaMutation` con invalidación de `plantillasKeys.all`, botón y diálogo en el cotizador. Detalle en `tests/regresion/hooks/clasificacion-lote-6.md`.
- **`convertirGrupoAProductoAction` retirada** (lote 3.2): wrapper, firma, hook, método del store, outbox, inventario y manifiesto.
- **Hallazgo:** `arnes/FASE_3_1_TODO.md` y `arnes/FASE_3_1_PLAN_DETALLADO.md` describen esa conversión como botón de Fase 3.1. Si siguen vigentes, la retirada debe revisarse.
- **Editores de estancia:** no unificados (sin cambios).
- **Config temporal:** `playwright.release-tmp.config.ts` eliminado, no versionado.

Verificación (salidas en `/home/airhon/tools_resolucion/release_final3/`):

| Comando | Resultado | Log |
|---------|-----------|-----|
| `npx tsc --noEmit` | exit 0 | `a_tsc.log` |
| `npx eslint .` | exit 0, 0 errores, 19 warnings (preexistentes) | `b_eslint.log` |
| `npm run verify:unit` | exit 0, 91/91 archivos, 443 casos | `c_verify_unit.log` |
| `npm run test:integracion` (corrida 1) | exit 0, 157 comprobaciones ok | `d1_test_integracion.log` |
| `npm run test:integracion` (corrida 2) | exit 0, 157 comprobaciones ok, sin SIGSEGV | `d2_test_integracion.log` |
| `next build` contra `postgres:18` efímero (baseline + 0041 a 0049), `DATA_IMPL=drizzle`, `SESSION_SECRET=placeholder` | exit 0, sin SIGSEGV | `e1_build.log` |
| E2E `plantillas` | **no ejecutado** (ver abajo) | — |

Contenedores: el de build se destruyó; el orquestador de integración destruye el suyo. No quedó ningún `veta-m0-*` ni `release-build-*`.

Manifiesto: `CON_HOOK=153 · SOLO_LECTURA=33 · PENDIENTE=0`. Sin cambio neto: sale `convertirGrupoAProductoAction` y entra `guardarEspacioComoPlantillaAction`.

**Por qué no se ejecutó el E2E.** El proyecto `plantillas` del `playwright.config.ts` del repo exige, en su guard (`tests/e2e/plantillas-guard.setup.ts`), `DATABASE_URL` apuntando a `localhost:55432/muebles_test`. El puerto 55432 lo ocupa el contenedor ajeno `cdd_e2e_pg18_351261`, que no es de este trabajo: no lo usé ni lo toqué. Cambiar el puerto del guard sería modificar una protección de la base local, fuera de alcance. Además, el proyecto `setup` inicia sesión con `admin@dev.local` (credencial demo de `lib/auth/session.ts`), y no comprobé que ese usuario exista en la base migrada sin sembrar. El puerto 3100 del `webServer` estaba libre.

Consecuencia: el caso e (que espera `Guardar {espacio} como plantilla` y el diálogo "Guardar como plantilla") coincide con la implementación, pero **no hay evidencia de que pase**. El estado del E2E queda como pendiente. *(Superado por §11: E2E `plantillas` 10/10.)*

## 11. Cierre final (2026-12-04)

Lo que estaba abierto y cómo quedó. Estado vivo por ítem: `arnes/planes/deuda_tecnica.md` (en la consolidación de 2026-12-04 se retiraron §7 y §10 de este documento; su contenido está en ese archivo y en el historial, commit `316e97c7`). Cada ítem cerrado tiene evidencia de esta pasada.

| Ítem | Estado final | Evidencia |
|---|---|---|
| DX-02 navegador: topes y propuesta | **CERRADO** (código) | `tests/dx02/run.sh`: 3 de 3. El guardado de topes ya no depende de red: el catálogo de modelos sale de `tests/dx02/catalogo-falso.mjs` (variable de prueba `OPENROUTER_CATALOGO_URL_PRUEBA`). La prueba además confirma en base que el valor guardado llegó. Falta solo la revisión visual de Javier, que es aprobación de pantalla, no deuda de código. |
| DT-10 · H-3 propuesta sin versión publicada | **CERRADO** | Decisión del director registrada el 2026-11-30 (`arnes/planes/evidencia/DEUDA-Q.md` §H-3, riesgo aceptado). Sin cambio de código. |
| DT-10 · H-4 `hidratarClientePropuesta` pública | **CERRADO** | Dejó de ser acción pública. Ahora vive en `lib/propuesta/hidratacion-cliente.ts` (sin `"use server"`) y solo la llaman Server Components (propuesta pública y vista previa). Motivo: devolvía datos de contacto del cliente (documento, teléfono, email) a quien enviara un `proyectoId`. Inventario actualizado (190 → 189). `cobertura-acciones` pasa. |
| DT-13 · dueño de `eventos_conversion_offline` | **CERRADO** | Dueño funcional: Supervisor (Javier), por la zona `arnes/lineas/` que `AGENTS.md` le asigna. Documentado en `arnes/planes/evidencia/DT13-origen-tablas.md`. |
| DT-08 · pantallas sobre el registro antiguo | **DEUDA ACEPTADA** | Decisión del Supervisor (2026-12-04): se migra cada pantalla al tocarla, con prueba de equivalencia. No bloquea el release. |
| Dos caminos de editor de estancia (riesgo 3) | **DEUDA ACEPTADA** | Decisión del Supervisor (2026-12-04): unificar en un ciclo propio, con E2E antes y después. No bloquea el release. |
| SIGSEGV intermitente en `m3-lote-concurrencia` (riesgo 10) | **RIESGO ACEPTADO** | No se reprodujo en las corridas de esta pasada (integración 2 de 2 en verde tras los cambios; build + E2E en verde). Sin causa raíz identificada. |
| Lint | **CERRADO** | `npx eslint .`: 0 errores y 0 avisos (antes: 19 avisos, en `scripts/` y en el código movido). |
| Migraciones 0041–0049 en la base real (riesgos 1 y 8) | **CERRADO** | Verificado en solo lectura: `schema_migrations` tiene 0041–0049 y las columnas `foto_url`/`foto_urls` son `jsonb`. Aplicadas con una transacción por archivo y su registro. |
| Migrador no leía `drizzle/v3/nuevas/` | **CERRADO** | `scripts/migrar.ts` y `lib/db/migrador.ts` leen `baseline/` y `nuevas/` en orden (commit `03226b93`). |

**Pendiente que sigue abierto** (no es deuda de código, sino verificación que no se hizo):
- Smoke test de las pantallas que no están en el E2E de plantillas ni en DX-02 (riesgo 6).
- `.infisical.json` y `runs/` siguen sin versionar en la carpeta principal del Supervisor. No se commitean (contienen datos locales y de leads).

**Verificación de esta pasada** (`/home/airhon/tools_resolucion/final3/`):
- `tsc --noEmit`: exit 0.
- `eslint .`: 0 errores, 0 avisos.
- `verify:unit`: 91/91 archivos, 449 casos.
- `test:integracion`: dos corridas en verde (la primera de esta pasada falló por orden de carga de un import, ya corregido).
- `next build` contra Postgres 18 efímero migrado con baseline + nuevas: exit 0.
- E2E `plantillas`: 10/10.
- DX-02: 3/3.
