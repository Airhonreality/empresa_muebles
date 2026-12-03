# Clasificación del lote 6 (cierre de deuda: plantillas, editor duplicado, long-poll)

Autorización: Supervisor (Javier) aprobó la operación TOTAL en `release/cero-deuda`. Objetivo: que no quede
deuda técnica registrada. Este lote cierra DEUDA-R (14 acciones de plantillas sin hook TanStack).

## 1. Acciones de plantilla (14 en el manifiesto)

Regla aplicada: si la acción tiene llamador de UI, se migra a hook TanStack con su clave e invalidación. Si no
tiene llamador ni flujo planeado en `arnes/tareas` o `arnes/planes`, se elimina con su wrapper, firma,
inventario y manifiesto.

| Acción | Llamador de UI (antes) | Decisión | Hook / clave | Invalidación |
|---|---|---|---|---|
| `listarVariantesPlantillaAction` | `usePlantillaEstanciaModal` (carga y refresco) | CON_HOOK | `useVariantesPlantillaQuery` / `plantillasKeys.variantes` | `plantillasKeys.all` |
| `listarContenidoPlantillaAction` | `EstanciaPlantillaFuente` (carga y recarga) | CON_HOOK | `useContenidoPlantillaQuery` / `plantillasKeys.contenido` | `plantillasKeys.all` |
| `crearPlantillaEspacioAction` | `usePlantillaEstanciaModal` (guardar cabecera, alta) | CON_HOOK | `useCrearPlantillaEspacioMutation` | `plantillasKeys.all` |
| `actualizarCabeceraPlantillaAction` | `usePlantillaEstanciaModal` | CON_HOOK | `useActualizarCabeceraPlantillaMutation` | `plantillasKeys.all` |
| `crearVariantePlantillaAction` | `usePlantillaEstanciaModal` (nueva variante) | CON_HOOK | `useCrearVariantePlantillaMutation` | `plantillasKeys.all` |
| `actualizarPlantillaEspacioAction` | `usePlantillaEstanciaModal` (renombrar variante) | CON_HOOK | `useActualizarPlantillaEspacioMutation` | `plantillasKeys.all` |
| `eliminarPlantillaVarianteAction` | `usePlantillaEstanciaModal` | CON_HOOK | `useEliminarPlantillaVarianteMutation` | `plantillasKeys.all` |
| `crearPlantillaGrupoAction` | `EstanciaPlantillaFuente` (store de estancia) | CON_HOOK | `useCrearPlantillaGrupoMutation` | `plantillasKeys.all` |
| `actualizarPlantillaGrupoAction` | `EstanciaPlantillaFuente` | CON_HOOK | `useActualizarPlantillaGrupoMutation` | `plantillasKeys.all` |
| `eliminarPlantillaGrupoAction` | `EstanciaPlantillaFuente` | CON_HOOK | `useEliminarPlantillaGrupoMutation` | `plantillasKeys.all` |
| `crearPlantillaItemAction` | `EstanciaPlantillaFuente` | CON_HOOK | `useCrearPlantillaItemMutation` | `plantillasKeys.all` |
| `actualizarPlantillaItemAction` | `EstanciaPlantillaFuente` | CON_HOOK | `useActualizarPlantillaItemMutation` | `plantillasKeys.all` |
| `eliminarPlantillaItemAction` | `EstanciaPlantillaFuente` | CON_HOOK | `useEliminarPlantillaItemMutation` | `plantillasKeys.all` |
| `guardarEspacioComoPlantillaAction` | botón "Guardar como plantilla" del cotizador (`EspacioGroup`) | CON_HOOK (**restaurada**, ver abajo) | `useGuardarEspacioComoPlantillaMutation` | `plantillasKeys.all` |

**Restauración de `guardarEspacioComoPlantillaAction` (release_final2).** La lista anterior la eliminó por no tener
llamador en HEAD, pero el flujo sí existía: el control "Guardar como plantilla" del cotizador estaba en `3f2cc5f`
y la integración de la fase 3 conservó la página de HEAD sin él. El caso E2E `e` de `tests/e2e/plantillas.spec.ts`
lo espera. Se restauró así:
- `lib/data/actions/core.ts`: la acción de `46e18fd` (`protegerAccion({ permiso: "catalogo:escribir" })`), sin cambios de
  lógica; se reimporta `normalizarItemParaPlantilla`.
- `lib/data/queries/usePlantillasQueries.ts`: `useGuardarEspacioComoPlantillaMutation`, con `onSettled` que invalida
  `plantillasKeys.all`. El catálogo carga sus plantillas al entrar y el cotizador al abrir el selector, así que no hay
  caché de lista que refrescar aparte.
- `app/erp/(modern)/cotizador/[proyectoId]/page.tsx`: botón por espacio (`aria-label="Guardar {espacio} como
  plantilla"`) junto a "Eliminar", y el diálogo "Guardar como plantilla" con su nombre. Copia la variante activa.
- `lib/auth/inventario-acciones.json` y `coverage-manifest.ts` (`ACCIONES_CON_HOOK`) vuelven a registrar la acción.

Resultado del manifiesto de plantillas: `ACCIONES_PENDIENTE_MIGRACION` queda vacía. Las 14 acciones de plantillas
están en `ACCIONES_CON_HOOK`.

Criterio de escritura: `plantillasKeys.all` se invalida al asentar cada mutación (éxito o error). Las listas
se refrescan con `mutateAsync`, que espera esa invalidación. Mismo mecanismo que `lib/data/queries/useCatalogoAcabadosQueries.ts`.

Cambio de comportamiento a notar: `usePlantillaEstanciaModal` ahora usa la variante guardada si sigue
existiendo y si no la primera (antes se resolvía igual, pero con estado copiado en un efecto). El aviso
"La plantilla ya no existe." se deriva de la consulta.

## 2. Editor de estancia duplicado (pendiente 3)

Hay dos caminos. Ninguno es código muerto entero, y los dos quedan vivos:

- **Catálogo:** `app/erp/(modern)/catalogo/page.tsx` → `PlantillaEstanciaModal` → `EstanciaEditor` (y sus
  `Estancia*`, `BulkActionsBar`, `estancia-tipos.ts`, `EstanciaPlantillaFuente`). **Queda vivo.** Es el editor
  de estancia que usa el editor de plantilla.
- **Cotizador:** `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` → `VarianteContenido` (inline en la página),
  con `GrupoDescripcionEditor` y `BulkActionsBar`. **Queda vivo.** Incluye fotos, acabados, artefactos,
  contexto y jornadas, que `EstanciaEditor` no tiene (su cabecera dice "No incluye fotos, acabados,
  artefactos, contexto ni jornadas").

Código muerto eliminado en este lote (sin importadores, solo referencias en documentación):
- `components/cotizador/index.ts` (barrel sin consumidores)
- `components/cotizador/GrupoNodo.tsx` e `ItemRow.tsx` (solo los alcanzaba el barrel)
- `components/cotizador/GrupoFotosUpload.tsx` (solo lo exportaba el barrel; ya figuraba como muerto en el lote 0)
- `app/erp/(modern)/cotizador/components/ConvertirGrupoAProductoModal.tsx` (ya figuraba como muerto en el lote 0)
- `app/erp/(modern)/cotizador/components/GrupoItemEditor.tsx` (ya figuraba como muerto en el lote 0)

**Duplicación que queda (no es código muerto):** la lógica de edición de estancia existe en dos
implementaciones. Unificarlas cambia qué puede hacer el cotizador (fotos, acabados, artefactos, jornadas), así
que es una decisión de producto, no de limpieza. Queda registrada como pregunta al Supervisor.

**`convertirGrupoAProductoAction` retirada (release_final2, lote 3.2).** No tenía UI (su único llamador,
`ConvertirGrupoAProductoModal`, ya estaba muerto) y no tenía flujo planeado en `arnes/tareas`, `arnes/planes` ni
`arnes/lineas`, que es el alcance de la regla del lote 3.2. Se retiró con la misma regla: wrapper y firma en
`lib/data/actions/core.ts`, hook `useConvertirGrupoAProductoMutation` en `useCotizadorQueries.ts`, método
`convertirAProducto` del store de compatibilidad (`cotizador-compat.tsx`), entradas en `outbox-cotizador.ts`,
`lib/auth/inventario-acciones.json` y `coverage-manifest.ts`.

**Hallazgo a revisar por el Supervisor:** `arnes/FASE_3_1_TODO.md` y `arnes/FASE_3_1_PLAN_DETALLADO.md` describen
un botón "Archivar Grupo → Crear Producto" y un modal para esta conversión. Son documentos de la Fase 3.1 marcados
"Documentado para implementación (tokens insuficientes)". No están en `arnes/estado.md` ni en
`arnes/decisiones_cerradas.md` y no caen en el alcance de la regla del lote 3.2. Si siguen vigentes, esta
retirada habría que revertirla desde el commit de este lote.

## 3. Long-poll (pendiente 1)

`longPollVersionAction` y `fetchVersionTokenAction` en `lib/data/actions/longpoll.ts` ya estaban envueltas con
`protegerAccion({ permiso: "erp:acceso" })` desde `d108edf` (ya integrado en la release). Este lote solo agrega
la prueba `lib/auth/longpoll-permiso.test.ts`, que ejerce las exportaciones reales:
- sin cookie de sesión: `NoAutenticadoError`;
- con sesión de un rol sin `erp:acceso`: `NoAutorizadoError`, antes de tocar la base.

Riesgo 2 (el long-poll como server action bloquea las escrituras del mismo navegador) queda cerrado con una
ruta propia, `app/api/reactividad/longpoll/route.ts` (GET). Llama a la misma `longPollVersionAction` protegida,
así que el permiso `erp:acceso` se exige en un solo lugar. Sin sesión responde 401 y sin permiso 403.
`StoreChangeProvider` la consume por `fetch`. Verificado: E2E de plantillas 3/10 antes, 9/10 después.
La ruta de la rama `ab4bdc3` solo exigía sesión; no se portó tal cual.

## 4. Conteo final del manifiesto (tras este lote)

`npx tsx lib/data/queries/coverage.test.ts`:
CON_HOOK=153 · SOLO_LECTURA=33 · PENDIENTE=0 · total_reales=186.
