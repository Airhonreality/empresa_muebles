# Auditoría de monstruos de código — 2026-11-27 (solo lectura)

Alcance: 423 archivos `.ts`/`.tsx` en `app/`, `components/`, `lib/`. Excluidos: `node_modules`, `.next`, `tests/`, `playwright*`, `tools/`, `scripts/`, `drizzle/`, `arnes/`, `poc_screenshots/`, `backups`.

## Top por tamaño (líneas)

| Archivo | Líneas | Funciones top-level | Importadores | Veredicto |
|---|---|---|---|---|
| `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` | 3629 | 17 | (ruta) | dividir |
| `lib/data/mock-store.ts` | 3185 | 3 (closure de ~3100 líneas) | 3 | dividir |
| `lib/db/schema.ts` | 2134 | 0 (86 tablas) | 24 | dividir por dominio |
| `lib/data/contracts.ts` | 1909 | 4 (+ ~60 tipos) | 27 | dividir tipos por dominio |
| `lib/data/actions/core.ts` | 1630 | 52 | 15 | dividir |
| `lib/data/drizzle-impl.ts` | 1570 | 1 (closure ~1530 líneas) | 1 | dividir |
| `lib/data/mock-store.test.ts` | 1547 | — | — | dividir por suite si se desea |
| `app/(publico)/propuesta/[proyectoId]/PropuestaPrintDocument.tsx` | 1451 | 16 | 1 | dividir |
| `app/erp/(modern)/proyectos/[proyectoId]/page.tsx` | 1345 | 14 | (ruta) | mover lógica a lib/ + dividir |
| `.../cotizador/[proyectoId]/contrato/page.tsx` | 1019 | 7 | (ruta) | mover lógica a lib/ |
| `app/erp/(modern)/cotizador/ContratoModal.tsx` | 983 | — | — | revisar |
| `lib/data/actions/public.ts` | 867 | — | — | revisar |
| `.../proyectos/[proyectoId]/cronograma/page.tsx` | 844 | — | — | revisar |
| `app/erp/(modern)/clientes/page.tsx` | 784 | — | — | revisar |
| `app/erp/(modern)/finanzas/page.tsx` | 682 | — | — | revisar (foco núcleo) |
| `components/veta/item-editor-modal.tsx` | 669 | — | — | revisar |
| `lib/pdf/cotizacion.ts` | 650 | — | — | revisar |
| `components/veta/PlantillaEditorModal.tsx` | 646 | — | — | se elimina en fase 2 de plantillas |

## Propuestas de submódulos (top 8)

1. **Cotizador:** `cotizador/hooks/useCotizadorEstado` (15 `useState` del componente principal); `cotizador/espacios/VarianteContenido` (~1570 líneas, 21 `useState`); `cotizador/espacios/EspacioGroup`; `cotizador/artefactos/` (formularios de artefacto); `cotizador/VistaSoloLectura`; `cotizador/formularios/FormDetallesEspacio`. Mover `derivarTarifas`, `buildJornadasMap`, `obtenerParametrosJornadas` a `lib/`, y `formatCOP`/`parseNum` a `lib/utils`.
2. **mock-store.ts:** `lib/data/mock/{proyectos,catalogo,contratos,cronograma,helpers}.ts`.
3. **schema.ts:** `lib/db/schema/{proyectos,catalogo,finanzas,produccion,compras}.ts` con barrel `index.ts`. Verificar la ruta de schema en la config de drizzle antes de mover.
4. **contracts.ts:** `lib/data/types/{proyecto,espacio,contrato,cronograma,produccion,plantilla}.ts`.
5. **core.ts:** `lib/data/actions/{proyectos,espacios,items,plantillas,contratos,catalogo}.ts` con barrel.
6. **drizzle-impl.ts:** un repositorio por entidad y un factory que los compone.
7. **PropuestaPrintDocument.tsx:** `propuesta/print/` (imagen+fotos, tabla de ítems, comparación de espacio, fila de total) y `lib/propuesta/format.ts`.
8. **proyectos/[proyectoId]/page.tsx:** `derivarNodos` (lógica de gates, líneas 107–347) a `lib/modules/gates/derivar-nodos.ts`; `EspacioDetalle` a componente propio.

## Hallazgos transversales

- **`any`:** 0 en `app/`, `components/`, `lib/` (verificado).
- **`formatCOP` duplicado en 24 archivos**; `parseNum`/`numDe`/`fmtCOP` en unos 20 más. Existe `lib/utils/dinero.ts` sin uso uniforme. Cifras aproximadas.
- **`numeroALetras` duplicado:** `contrato/page.tsx` tiene su propia versión mientras existe `numeroALetrasPesos` en `lib/utils/numero-a-letras.ts`. Comportamiento no comparado.
- **Lógica de dominio replicada entre mock y drizzle:** los encabezados `// --- F5 ...` aparecen en `mock-store.ts`, `contracts.ts` y `drizzle-impl.ts`. No verificado más allá del encabezado.
- **Acoplamiento:** `schema.ts` (24 importadores) y `contracts.ts` (27) son los nodos más acoplados. Cualquier división debe conservar barrels.

## Límites de la auditoría

- Los importadores cuentan imports por ruta de módulo; los relativos pueden estar subcontados.
- El conteo de funciones usa regex de nivel superior.
- `useState`/`useEffect` son ocurrencias de texto, no llamadas.
- No se midió complejidad ciclomática ni se ejecutaron tests o TypeScript sobre las propuestas; no están validadas contra dependencias circulares.
