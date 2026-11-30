# Clasificación del lote WS-G2-0 (24 acciones)

Criterio (ver `lib/data/queries/coverage-manifest.ts`):
- **MUTACIÓN**: el cuerpo de la action escribe en la base (insert/update/delete o llama a otra escritura).
- **LECTURA**: el cuerpo solo hace select. Va a `ACCIONES_SOLO_LECTURA` y `coverage.test.ts` verifica que no contenga `.insert(`, `.update(` ni `.delete(`.
- **Llamador vivo**: archivo con importación o llamada que se renderiza en el árbol. "Muerto" = el archivo no tiene importador.

Conteos (`npx tsx lib/data/queries/coverage.test.ts`):

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 54 | 59 (+5) |
| ACCIONES_SOLO_LECTURA | 0 (no existía) | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 130 | 122 (-8) |
| Total de actions reales | 184 | 184 |

Del lote: 5 pasan a CON_HOOK, 3 a SOLO_LECTURA, 16 quedan en PENDIENTE con razón escrita (abajo).

## Tabla

| # | Acción | Clase | Evidencia (escritura o select) | Llamador vivo | Decisión |
|---|---|---|---|---|---|
| 1 | convertirGrupoAProductoAction | MUTACIÓN | core.ts:732 insert productosCatalogo; core.ts:747 update gruposItem | Solo `ConvertirGrupoAProductoModal.tsx` (muerto, sin importador) | CON_HOOK: `useConvertirGrupoAProductoMutation` + `store.gruposItem.convertirAProducto`. El modal muerto no se reconectó. |
| 2 | duplicarGrupoAction | MUTACIÓN | core.ts:775 insert gruposItem | `[proyectoId]/page.tsx` (vivo); `GrupoItemEditor.tsx:45` (muerto) | CON_HOOK: `useDuplicarGrupoMutation`. La página usa `store.gruposItem.duplicar`. |
| 3 | obtenerContenedorDescriptivoGrupoAction | LECTURA | core.ts:1196-1201 select | `GrupoDescripcionEditor.tsx:77` (vivo) | SOLO_LECTURA |
| 4 | actualizarContenedorDescriptivoGrupoAction | MUTACIÓN | core.ts:1226 insert / 1239 update contenedoresDescriptivos | `GrupoDescripcionEditor.tsx` (vivo, migrado a store); `GrupoFotosUpload.tsx:27` (muerto) | CON_HOOK: `useActualizarContenedorDescriptivoGrupoMutation` |
| 5 | materializarPlantillaAction | MUTACIÓN | core.ts:1382 insert espacioVariantes; core.ts:1411 insert gruposItem; core.ts:1426 insert itemsVariante | `[proyectoId]/page.tsx:200` (vivo) | CON_HOOK: `useMaterializarPlantillaMutation` + `store.espacios.materializarPlantilla`. Antes dependía solo del polling. |
| 6 | actualizarContratoAction | MUTACIÓN | core.ts:1139 update contratos; core.ts:1148-1154 hitos | `contrato/` vía `useActualizarContratoMutation` (useCotizadorQueries.ts:434, ya cableado) | CON_HOOK. Sin cambio de código: el hook existía sin registrar. |
| 7 | crearPlantillaEspacioAction | MUTACIÓN | core.ts:1261 insert plantillasEspacio | Sin llamador de UI; `drizzle-impl.ts:425` (adaptador DataStore legacy) | PENDIENTE: razón 1 |
| 8 | actualizarPlantillaEspacioAction | MUTACIÓN | core.ts:1278 update plantillasEspacio | `drizzle-impl.ts:431` (legacy) | PENDIENTE: razón 1 |
| 9 | eliminarPlantillaEspacioAction | MUTACIÓN | core.ts:1286 delete plantillasEspacio | `catalogo/page.tsx:116` (estado local, sin query) | PENDIENTE: razón 1 |
| 10 | listarPlantillasEspacioAction | LECTURA | core.ts:1291 select | `catalogo/page.tsx:91`; `[proyectoId]/page.tsx:181` | SOLO_LECTURA |
| 11 | obtenerPlantillaEspacioAction | LECTURA | core.ts:1296-1299 select (plantilla, grupos, items) | `PlantillaEditorModal.tsx:125, 291` | SOLO_LECTURA |
| 12 | crearPlantillaGrupoAction | MUTACIÓN | core.ts:1330 insert plantillaGrupos (tx) | Sin llamador de UI; solo mencionada en comentarios de `lib/data/plantillas/guardado-completo.ts` | PENDIENTE: razón 1 y 2 |
| 13 | crearPlantillaItemAction | MUTACIÓN | core.ts:1357 insert plantillaItems (tx) | Sin llamador de UI; solo comentarios de `guardado-completo.ts` | PENDIENTE: razón 1 y 2 |
| 14 | guardarEspacioComoPlantillaAction | MUTACIÓN | core.ts:1462 insert plantillasEspacio; core.ts:1489 insert plantillaGrupos; core.ts:1502 insert plantillaItems | `drizzle-impl.ts:450` (legacy) | PENDIENTE: razón 1 |
| 15 | eliminarPlantillaGrupoAction | MUTACIÓN | core.ts:1527 update plantillaItems; core.ts:1529 delete plantillaGrupos | Sin llamador en el árbol | PENDIENTE: razón 3 (candidata a eliminar, ver nota) |
| 16 | resetearContenidoPlantillaAction | MUTACIÓN | core.ts:1536-1537 delete plantillaItems / plantillaGrupos | Sin llamador de UI; reemplazada por guardado transaccional | PENDIENTE: razón 1 y 2 |
| 17 | guardarPlantillaCompletaAction | MUTACIÓN | core.ts:1608-1609 transacción vía repoPlantillasDrizzle (guardado-completo.ts) | `PlantillaEditorModal.tsx:263` (vivo, estado local) | PENDIENTE: razón 1 |
| 18 | actualizarAtributoTecnicoAction | MUTACIÓN | atributos-tecnicos.ts:32 update atributosTecnicos | `drizzle-impl.ts:1446` (legacy) | PENDIENTE: razón 1 |
| 19 | actualizarCatalogoAcabadoAction | MUTACIÓN | f7-tienda.ts:123 update catalogoAcabados | `drizzle-impl.ts:1330` (legacy) | PENDIENTE: razón 1 |
| 20 | actualizarChecksRecepcionAction | MUTACIÓN | f4.ts:47 update recepcionesMaterial; f4.ts:53 update ordenesCompra; f4.ts:56 update itemsOrdenCompra | `drizzle-impl.ts:1207` (legacy) | PENDIENTE: razón 1 |
| 21 | actualizarEstadoHerramientaAction | MUTACIÓN | f4.ts:72 update herramientas | `drizzle-impl.ts:1221` (legacy) | PENDIENTE: razón 1 |
| 22 | actualizarEstadoModuloAction | MUTACIÓN | f3.ts:348 update modulos | `drizzle-impl.ts:740` (legacy) | PENDIENTE: razón 1 |
| 23 | actualizarEstadoNovedadAction | MUTACIÓN | f3.ts:136 update novedadesCriticas | `drizzle-impl.ts:619` (legacy) | PENDIENTE: razón 1 |
| 24 | actualizarEstadoOrdenCompraAction | MUTACIÓN | f6.ts:232 update ordenesCompra | `drizzle-impl.ts:1071` (legacy) | PENDIENTE: razón 1 |

## Razones de las excepciones (PENDIENTE)

1. **Dominio sin query TanStack.** El consumidor vivo es el adaptador legacy `useDataStore` (`lib/data/drizzle-impl.ts`) o una pantalla con estado local (`catalogo/page.tsx`, `PlantillaEditorModal.tsx`). No existe `queryKey` del dominio que invalidar. Cablear un hook sin query que lo lea no cambiaría nada visible y sería inventar infraestructura. Migrar el dominio a TanStack implica reescribir esas pantallas, así que es trabajo de Fase 2+, fuera de este lote.
2. **Superada por guardado transaccional.** `guardarPlantillaCompletaAction` (fila 17) reemplazó la secuencia de estas acciones. Siguen exportadas, pero el modal ya no las llama. Hay que decidir si se borran o se conservan para otra pantalla.
3. **Sin llamador en el árbol.** No tiene ningún importador ni referencia en `app/`, `components/` ni `lib/` (salvo el registro de inventario). Candidata a eliminar. Requiere decisión del Supervisor, no se borra aquí.

## Hallazgos fuera de alcance (para decisión)

- `ConvertirGrupoAProductoModal.tsx`, `GrupoItemEditor.tsx` y `GrupoFotosUpload.tsx` (en `app/erp/(modern)/cotizador/components/` y `components/cotizador/`) no tienen ningún importador. Siguen llamando directo a sus acciones, sin pasar por el hook. Es código muerto. Decidir si se borra.
- El cotizador usa polling/bridge para ver espacios nuevos de otros usuarios. Lo mismo aplica a materializar. Tras este cambio, el propio usuario también invalida por hook.
