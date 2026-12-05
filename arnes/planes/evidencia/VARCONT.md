# VARCONT — partición de VarianteContenido.tsx (línea "cero deuda", WS-F -> varcont)

Rama: `feat/cero-deuda-varcont` (clon `/home/airhon/Proyectos/clones/varcont`, base `feat/cero-deuda-ws-f` @ cf6aaa1c).
Archivo: `app/erp/(modern)/cotizador/components/VarianteContenido.tsx`.
Criterio aprobado: ningún archivo de componente del cotizador > 800 líneas. Sin cambio de comportamiento ni de texto visible.

## Etapa 0 — Línea base (antes de tocar nada)

| Comando | Resultado |
|---|---|
| `wc -l VarianteContenido.tsx` | 1621 |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint "app/erp/(modern)/cotizador/components/VarianteContenido.tsx"` | exit 0 |

Consumidores de exportaciones (verificado con `grep -rn`):
- `VarianteContenido` -> solo `app/erp/(modern)/cotizador/components/EspacioGroup.tsx:426` (la página no lo importa directo).
- `extensionArchivoUrl` (export, l.1613) -> solo uso interno en l.352.
- `FUENTE_REFERENCIAL_LABEL` (l.36) -> solo uso interno en l.1158.

Nota: `components/cotizador/Estancia*.tsx` (EstanciaItemFila, EstanciaGrupoNodo, EstanciaModalesItem, EstanciaPresupuesto, EstanciaModalesAlta) son copias marcadas "Extraído de VarianteContenido" que ya existen para el editor de catálogo. `tests/regresion/release-cero-deuda.md` (lote 6) deja abierta la unificación como decisión de producto. Esta partición NO unifica nada: los nuevos archivos viven en el directorio del cotizador y no importan de `components/cotizador/`.

## Etapa 1 — Inventario (archivo original, líneas de la versión 1621)

### Imports / constantes
- Imports: l.3–34. Constante `FUENTE_REFERENCIAL_LABEL`: l.36–41.
- Componente exportado `VarianteContenido`: l.46–1611. Props: `espacio`, `catalogo`, `jornadas`, `onUpdateJornadas`, `tarifas`, `proyectoId`.
- Función exportada `extensionArchivoUrl`: l.1613–1621.

### Hooks y derivados
| Línea | Hook / derivado |
|---|---|
| 61 | `useCotizadorCompat()` -> `store` |
| 62 | `useIsMobile()` |
| 64–85 | derivados de store: `items`, `productMap`(65), `itemsContractuales`, `itemsReferenciales`, `subtotalItems`, `totalReferencial`, acabados (73–77), `grupos`, `gruposRaiz`, `hijosDe`, `itemsDelGrupo`, `itemsSinGrupo` |
| 126 | `useToast()` -> `mostrarInfo` |
| 131 | `useItemSelection()` -> `itemsSeleccionados`, `toggleItemSelection`, `clearItemSelection` |
| 137–146 | `artefactosList`, `tieneContexto`, `mostrarContexto`, `modalItem`, `modalProd`, `moSubtotal` (`montosManoObra`) |
| 157 | `useRef` `dropdownAñadirRef` |
| 158–167 | `useEffect` click-outside del dropdown "Añadir item" |

### Estados (useState) — 22 + 1 bloque de `useItemSelection`
| Línea | Estado | Usado en |
|---|---|---|
| 87 | `mostrarFormArtefacto` | contexto (solo) |
| 88 | `editarArtefactoId` | contexto (solo) |
| 89 | `zoomFotosArtefacto` | contexto (set) + `GalleryOverlay` (l.1602) |
| 96 | `modoBusquedaItem` | toolbar, búsqueda, grupo, referenciales, modal item libre |
| 97 | `busquedaEsReferencial` | toolbar, búsqueda, grupo, referenciales |
| 109 | `contextoForzado` | contexto + `mostrarContexto` |
| 110 | `creandoItemLibre` | dropdown toolbar + modal item libre |
| 111 | `modalItemId` | filas, referenciales, `ItemEditorModal` |
| 112 | `contenedorModal` | grupo "Detalles" + modal detalles |
| 118–121 | `itemLibreNombre`, `itemLibreCantidad`, `itemLibrePrecio`, `itemLibreEsRef` | modal item libre (solo) |
| 124 | `crearProducto` | búsqueda (onCreateNew), dropdown, grupo "Convertir", `ProductoFormModal` crear |
| 125 | `productoAEditar` | `ItemEditorModal` (onEditarProducto), `ProductoFormModal` editar |
| 128 | `creandoGrupoPadreId` | toolbar (raíz), grupo (sub) |
| 129 | `nombreNuevoGrupo` | toolbar (raíz), grupo (sub), menú "Editar nombre" |
| 132 | `menuAñadirAbierto` | dropdown toolbar |
| 133 | `itemDropdownAbierto` | filas contrato, referenciales |
| 134 | `grupoAñadiendo` | búsqueda, grupo "+ Item", modal item libre |
| 135 | `itemAnidando` | filas (acción anidar), modal anidar |

### Handlers y funciones de render
- `actualizarItem` l.148–150; `actualizarComentario` l.152–154.
- `renderItemRow(item)` l.639–899 (fila de contrato, móvil+escritorio, con ⋮ y action sheet).
- `renderGrupoNodo(grupo, nivel)` l.903–1052 (recursivo; el parámetro `nivel` no se usa más que para la recursión).
- IIFE de lista l.638–1091.

### Bloques JSX (líneas del original)
| Bloque | Líneas | Tamaño |
|---|---|---|
| A. Contexto del espacio (fotos, artefactos, FormDetallesEspacio) | 170–370 | ~200 |
| B. Toolbar "Ítems" + dropdown "Añadir item" | 373–443 | ~70 |
| B2. Form crear grupo raíz | 445–469 | ~25 |
| B3. Mensaje "Sin ítems" | 471–473 | 3 |
| C. Búsqueda de catálogo (móvil bottom-sheet 477–571 / escritorio 573–634) | 475–636 | ~160 |
| D. Lista de ítems (renderItemRow + renderGrupoNodo + "Sin grupo" + BulkActionsBar) | 638–1091 | ~455 |
| E. Presupuesto Adicional (referenciales) con fila propia y dropdown | 1094–1285 | ~190 |
| F. Subtotal Espacio | 1287–1302 | ~16 |
| G. Jornadas de mano de obra | 1304–1339 | ~36 |
| H. Modales: ItemEditorModal 1341–1366; detalles de grupo 1369–1415; anidar 1418–1460; ProductoFormModal crear 1462–1490 y editar 1492–1504; item libre 1506–1600; GalleryOverlay 1602–1608 | 1341–1608 | ~270 |

### Estimación de la partición (ver sección de Etapa final con líneas reales)
Reparto por bloque y estado: el bloque de contexto mueve sus propios estados (`mostrarFormArtefacto`, `editarArtefactoId`) con él, porque solo se usan ahí. El resto del estado queda en el orquestador y se pasa por props explícitas.

## Verificación de la línea base (salida real)
- `npx tsc --noEmit` -> exit 0 (33,9 s).
- `npx eslint <archivo>` -> exit 0.

## Etapas y commits (rama `feat/cero-deuda-varcont`)

| Sha | Etapa |
|---|---|
| 2221bd4b | docs: inventario y línea base (etapa 0-1) |
| 334a137d | extrae `BloqueContextoEspacio` (contexto del espacio, l.171–370 original) |
| c0f10d5b | extrae `PresupuestoReferencial` (referenciales, l.1094–1285 original) |
| e9a04bfb | extrae `ModalesItemVariante` (modales, l.1341–1608 original) + hook `useItemLibreVariante` |
| 21a7451c | extrae `BuscadorCatalogoItem` (búsqueda de catálogo, l.475–636 original) |
| e752325f | extrae `FilaItemContrato` (`renderItemRow`, l.639–898 original) |
| 47850c5d | extrae `GrupoItemNodo` (`renderGrupoNodo`, recursivo, l.903–1052 original) |

Tras cada etapa: `npx tsc --noEmit` exit 0 y `npx eslint` exit 0 sobre los archivos tocados.
Verificación de movimiento: en las etapas con JSX movido se comparó el texto de cada bloque contra HEAD (`git show HEAD:... | sed`, espacios eliminados, `diff`). Las únicas diferencias son renombres de setters a props o de `espacio.id` a `espacioId`, más un comentario de cabecera de código.

## Partición final y líneas por archivo

| Archivo | Líneas | Contenido |
|---|---|---|
| `VarianteContenido.tsx` (orquestador, firma pública intacta) | 446 | estado, derivados, handlers y composición |
| `BloqueContextoEspacio.tsx` | 238 | contexto del espacio, artefactos (estados propios), `extensionArchivoUrl` |
| `PresupuestoReferencial.tsx` | 246 | referenciales, fila y dropdown propios |
| `ModalesItemVariante.tsx` | 343 | ItemEditorModal, detalles de grupo, anidar, ProductoFormModal crear/editar, ítem a medida, GalleryOverlay; exporta `ContenedorModalEstado` |
| `BuscadorCatalogoItem.tsx` | 195 | búsqueda de catálogo (móvil bottom sheet / escritorio) |
| `FilaItemContrato.tsx` | 303 | fila de ítem de contrato |
| `GrupoItemNodo.tsx` | 216 | nodo de grupo/subgrupo recursivo |
| `useItemLibreVariante.ts` | 15 | hook: estado del formulario de ítem a medida |

Máximo: 446 líneas. Todos ≤ 800. `EspacioGroup.tsx` (ajeno a esta tarea) mide 447.

Consumidores: `VarianteContenido` se importa solo desde `EspacioGroup.tsx:14`. Se mantiene la firma de props. `extensionArchivoUrl` se reexporta desde `VarianteContenido.tsx`.

## Desviaciones respecto a la tarea (declaradas)

1. **Hooks de estado.** Solo se extrajo a hook `useItemLibreVariante` (el estado del formulario de ítem a medida). El resto del estado (≈18 `useState`, `useItemSelection`, `useRef`/`useEffect` del dropdown de añadir) sigue en el orquestador y llega a los bloques por props explícitas. No se creó un hook por dominio (ítems / modales / referenciales): requiere mover estado compartido entre bloques y el criterio de tamaño ya se cumple sin ello. Es un incumplimiento parcial del paso 2 de la tarea.
2. **Duplicación con `components/cotizador/Estancia*`.** No se unificó nada. `tests/regresion/release-cero-deuda.md` (lote 6) deja la unificación como decisión de producto abierta. Los archivos nuevos no importan de `components/cotizador/`.
3. **Comentarios de cabecera.** Se eliminó el comentario JSX de cabecera del bloque de contexto y del de referenciales (no es texto visible).

## Verificación (salida real)

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` (final) | `TSC_EXIT=0` |
| `npx eslint` sobre los 8 archivos tocados (final) | `ESLINT_EXIT=0`, sin avisos |
| `npx tsx` sobre `lib/cotizador/*.test.ts` (5) y `lib/propuesta/*.test.ts` (4), con `DATABASE_URL=postgres://test:test@localhost:5432/no_connect_placeholder` y `SESSION_SECRET` placeholder | 9/9 exit 0 (`numeros`, `plantilla-estancia`, `plantilla-items`, `plantilla-nombre`, `tarifas`, `comparar-variantes`, `mano-obra`, `publicar-espacio`, `tarifas-publicas`: todos `OK`) |
| `npx next build` (versión después) | exit 0 |
| `npx playwright test --project=humo` (`E2E_SERVIDOR=produccion`, `next start`) | exit 0, **43 passed** |
| `npx playwright test --project=diseno` (después) | exit 0, **4 passed** |
| `npx playwright test --project=plantillas` (DB `localhost:55432/muebles_test`) | exit 1, **9 passed, 1 failed** (caso `d. nombre duplicado`) |
| Misma prueba `plantillas` sobre la versión "antes" (`cf6aaa1c`) | exit 1, **9 passed, 1 failed**, el mismo caso `d` |

Notas sobre `plantillas`:
- Primer intento con `127.0.0.1` falló por el guard del helper (`contarEspaciosEnBase`), que exige el texto `localhost:55432/muebles_test`. Era error de mi entorno, no del código. Se repitió con `localhost` y los resultados de arriba son de esa corrida.
- El caso `d` espera el texto "Ya existe otra plantilla" en la alerta. En build de producción Next oculta el mensaje del servidor ("An error occurred in the Server Components render…"). Falla igual antes y después: es preexistente y no lo causa esta partición. No se corrigió (fuera de alcance; decisión del Supervisor si el test debe correr solo en dev).
- Las corridas de `plantillas` escriben en la base local desechable (crean espacios "Plantilla F …" en el proyecto sembrado). No se tocó producción. Antes de la comparación visual no hubo más escrituras.

### Comparación visual (captura fullPage del spec `cotizador.diseno.spec.ts`)

- **1280 px:** capturas "antes" (`cf6aaa1c`, build de `git archive`) y "después" **byte a byte idénticas** (`cmp`).
- **768 px:** idénticas (`cmp`, en la corrida final consecutiva).
- **360 px:** en la corrida final consecutiva de ambas versiones, 4 capturas (2 antes, 2 después) con **el mismo sha256** (`e84fe3…`) y alto 5.716 px. Sin diferencia de píxeles.
- **Incidencia de estado:** en una corrida anterior el 360 px dio contenido distinto (alto 158.403 px en ambas, con una flecha ▲/▼ distinta en la primera tarjeta). Ocurrió con el mismo código de cada versión y la base compartida con cambios entre corridas. Como no pude aislar la causa, no lo presento como evidencia de equivalencia; la comparación válida es la de la corrida final (4 hashes iguales).

## NO verificado

- Interacciones de los modales, dropdowns, bottom sheet móvil, anidar, crear/editar producto y deshacer: no hay E2E que los recorra. Solo se verificó la carga de la página y las capturas de carga.
- Pruebas unitarias de componentes: no existen (el runner de la línea solo cubre `lib/`). La equivalencia se apoya en la comparación de texto contra HEAD, tsc, eslint y las capturas.
- `npx eslint .` del repositorio completo: solo se corrió sobre los archivos tocados, como pide la tarea.
- El caso `plantillas d` falla de forma preexistente (ver arriba).
- Se encontró un `next dev` en el puerto 50298 (`pnpm exec next dev --port 50298`) que no es de esta corrida. No se tocó. Mis procesos (`next start -p 3100`) ya no están.
- Copia temporal de la versión "antes" en `/home/airhon/Proyectos/clones/varcont-antes` (de `git archive cf6aaa1c`): se borró al terminar. Se reproduce con el mismo comando.
- No se hizo push. Commits solo en `feat/cero-deuda-varcont`.
