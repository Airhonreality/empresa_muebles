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
| 4 | WIP de `/home/airhon/respaldo_main_20261201` | (sin commit) | No había piezas que portar: el WIP de plantillas ya está en la release en una versión más completa o fue retirado. |
| 6 | WIP t-200 (fuera de alcance) | rama `feat/t200-capa-semantica-wip` (0bad446) | No integrado en release. |

Ramas remotas publicadas: `release/cero-deuda` y `feat/t200-capa-semantica-wip`. Nada se empujó a `dev`.

## 2. Conflictos resueltos y criterio

**Fase 2 (moneyinput)**
- `equipo/page.tsx`, `equipo/[personaId]/page.tsx`: imports TanStack de HEAD más `esDocumentoDuplicado` (DT-09). Los catch ya habían fusionado.
- `eslint.config.mjs`: se conserva el bloque de `scripts/` y `tools/` de HEAD, que es superconjunto del de moneyinput.
- `lib/data/actions/public.ts`: se portan H-1 (portafolio público sin `proyectoId`), H-2 (testimonios con `slugPortafolio`) y H-4 (hidratación por `proyectoId`) en versión solo drizzle. Se retira la rama DataStore.
- `coverage-manifest.ts`: lista pendiente vacía de HEAD (acciones ya con hook).
- `mock-store.ts` y `mock-store.test.ts`: eliminados. `errors.test.ts` conserva las pruebas puras del error tipado. Se quitó su bloque de mock.

**Fase 3 (modularizacion)**
- Cotizador (`app/erp/(modern)/cotizador/[proyectoId]/page.tsx`): se conserva la página de HEAD. Tiene los fixes DT-01 y los hooks TanStack, y la extracción de la rama reescribe el mismo bloque sin esos fixes. Se porta `d28548b` (expandir el grupo materializado desde catálogo). `060a47d` ya lo cubre la mutación TanStack de HEAD.
- Catálogo (`app/erp/(modern)/catalogo/page.tsx`): editor de plantillas = `PlantillaEstanciaModal` (EstanciaEditor), como decidió la rama en `12179a4`. Se retira `PlantillaEditorModal` (negocio y veta). `ubicacion-modales.test.ts` actualizado. El borrado de un grupo recorre sus variantes con la mutación TanStack.
- `lib/data/actions/core.ts`: se toman las acciones de plantillas de la rama (H1–H11). **Todas** van envueltas con `protegerAccion`, con los permisos de HEAD. Se quitan `guardarPlantillaCompletaAction` y su cadena (`guardado-completo.ts`, su test y `useGuardarPlantillaCompletaMutation`). Se reinsertan `actualizarPlantillaEspacioAction` y `eliminarPlantillaGrupoAction`, que la rama usa y que faltaban tras la resolución.
- `lib/auth/inventario-acciones.json` y `coverage-manifest.ts`: 14 acciones de plantillas registradas como deuda pendiente (sin hook TanStack, llamadas directo por el editor). Se quitan `obtenerPlantillaEspacioAction` y `guardarPlantillaCompletaAction`, que ya no existen.
- `components/veta/money-input.tsx`: HEAD (coma decimal de moneyinput) más el aria-label condicional al `label` visible (886d7de).
- `lib/data/longpoll.ts` y `app/api/reactividad/longpoll/route.ts` de la rama: no integrados (ver riesgo 2). Se conserva `lib/data/actions/longpoll.ts` de HEAD, protegido con `erp:acceso`.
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

Todas con `psql -v ON_ERROR_STOP=1`, exit 0, sobre `postgres:18` efímero (`veta-release-20261202105326`, destruido al final). 90 tablas. `0039_tokens_mcp.sql` y `0040` no se tocaron. `cadena-migraciones.test.ts` ok (66 archivos revisados).

## 4. Resultados de verificación (estado final ab866fc)

| Comando | Resultado | Log |
|---------|-----------|-----|
| `npx tsc --noEmit` | exit 0 | `/home/airhon/tools_resolucion/release/final_b_tsc.log` |
| `npx eslint .` | exit 0, 0 errores, 5 warnings | `final_c_eslint.log` |
| `npm run verify:unit` | 90/90 archivos, 436 casos OK | `final_d_verify_unit.log` |
| `npm run test:integracion` (x2) | exit 0 ambas corridas | `final_e_integracion_1.log`, `final_e_integracion_2.log` |
| `next build` con `DATABASE_URL` a base efímera migrada, `SESSION_SECRET=placeholder` | exit 0, solo warnings de lint | `final_f_build_1.log` |
| `lib/auth/cobertura-acciones.test.ts` | ok, 191 acciones clasificadas | `f3_cobertura.log` |
| `lib/data/queries/coverage.test.ts` | ok | `f3_coverage.log` |

Eslint sobre los archivos tocados por cada fase: 0 errores en todas (fase 1: 228 archivos; fase 2: 6 warnings; fase 3: 50 archivos).

Los casos de unit bajaron de 443 a 436 porque se eliminaron `guardado-completo.test.ts` y el bloque de mock de `errors.test.ts`.

## 5. Riesgos abiertos

1. **Migración 0049 contra datos reales.** Tiene un CHECK (`plantilla_items_catalogo_o_referencial_check`) que puede fallar en producción si hay ítems de plantilla sin `catalogo_id` y no referenciales. La propia migración trae la query de diagnóstico. En base vacía aplica bien. **Antes de aplicarla a Neon, correr el diagnóstico.** No se aplicó a ninguna base real.
2. **Long-poll bloquea escrituras.** HEAD mantiene el long-poll como server action protegida. Next encola las acciones en serie, así que mientras la espera de hasta 20 s está abierta, las escrituras del mismo navegador quedan detrás. La rama lo corrige (`ab4bdc3` y la ruta `app/api/reactividad/longpoll`), pero su ruta solo exige sesión, no `erp:acceso`. No la adopté para no perder la protección. Falta portar la ruta con el chequeo de permiso.
3. **Dos caminos de editor de estancia.** El catálogo usa `EstanciaEditor` (rama). El cotizador conserva su `VarianteContenido` inline de HEAD. La extracción del cotizador de la rama (`2d54772`) no se adoptó, así que los componentes `Estancia*` del cotizador sobrantes no se usan ahí. Es duplicación, no regresión conocida.
4. **Pruebas perdidas.** El camino de DT-09 con base real (`esViolacionDocumentoDuplicado` al crear o actualizar persona) no tiene test directo tras quitar el mock. `guardado-completo.test.ts` se eliminó con su cadena.
5. **E2E de plantillas no ejecutado.** Quedaron `tests/e2e/plantillas.spec.ts` y el proyecto `plantillas` de Playwright. Requieren navegador y base Drizzle local, y no se corrieron.
6. **Build sin navegador.** El build compila contra base vacía. No hay smoke test de pantallas.
7. **Deuda registrada.** 14 acciones de plantillas sin hook TanStack (`ACCIONES_PENDIENTE_MIGRACION`, marcadas DEUDA-R).
8. **Despliegue.** `dev` despliega a producción. La release usa `nombre_variante` y `catalogo_id` (migración 0049). Hay que aplicar 0049 en Neon, con su diagnóstico, antes de mergear a `dev`.
9. **Archivos sin versionar del WIP de la carpeta principal.** `.infisical.json` y `runs/` (incluye datos de leads) no se versionaron. Siguen solo en la carpeta principal.

## 6. Fuera de alcance: t-200

Respaldado en `feat/t200-capa-semantica-wip` (0bad446), no integrado en release:
- `arnes/tareas/t-200.json` (versión de trabajo, reconstruida desde su blob base).
- `arnes/planes/plan_t-200_capa_semantica.md` y `arnes/planes/plan_mcp_axiomatico.md`.
- `arnes/respaldo_t200/wip_carpeta_principal_tracked.patch` (diff completo del WIP tracked, incluidos hunks de plantillas ya integrados o retirados).

## 7. Estado para merge a dev

Técnicamente verificada en base efímera: tsc, eslint, unit, integración x2 y build. **No recomiendo mergear a `dev` todavía.** Antes falta:
- Checkpoint del Supervisor (el merge a `dev` despliega a producción).
- Diagnóstico de la migración 0049 contra datos reales (riesgo 1).
- Decisión sobre el long-poll con chequeo de permiso (riesgo 2).
- Ejecución del E2E de plantillas (riesgo 5).
