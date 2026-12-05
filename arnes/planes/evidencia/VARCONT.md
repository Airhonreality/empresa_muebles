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
