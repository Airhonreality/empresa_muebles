# WS-F: cotizador `[proyectoId]/page.tsx` <= 800 lineas y desbordamiento a 768 px

Rama: `feat/cero-deuda-ws-f` (clon `/home/airhon/Proyectos/clones/ws-f`, base `integracion/cero-deuda` @ 95622daf).

## Commits

| Etapa | SHA | Contenido |
|-------|-----|-----------|
| E1 | (sin commit, ver inventario abajo) | Inventario de secciones de la pagina original |
| E2 | 3f30fee9 | Extrae `VistaSoloLectura`, `EspacioGroup` (+`EspacioGroupMemo`), `VarianteContenido` (+`extensionArchivoUrl`) y `GrupoReferencialInput` a `components/`. Movimiento literal. |
| E3 | e327824e | Extrae `ResumenFinancieroCotizador` (barra de resumen + desglose, con su toggle local) y `ContratoResumen`. Movimiento literal. |
| E4 | c6e49c5c | Fix del desbordamiento a 768 px (causa y correccion abajo). |

## Inventario inicial (pagina original, 3199 lineas)

| Bloque | Lineas originales | Dependencias principales |
|--------|-------------------|--------------------------|
| Imports | 1-51 | - |
| `GrupoReferencialInput` | 52-69 | `useDebouncedInput` |
| `CotizadorPage` (wrapper) | 75-84 | `CotizadorCompatProvider` |
| `CotizadorPageInner`: estado, derivados, jornadas, plantillas, acciones, header | 85-563 | store (compat), `useToast`, `usePendingGuard`, `useIsMobile` |
| Resumen financiero + desglose | 457-561 (dentro del header sticky) | store, `MoneyInput`, toggle de desglose |
| Espacios (crear espacio, catalogo, lista) | 618-777 | store, `TIPOS_ESPACIO`, `Modal` |
| Contrato | 778-825 | `contrato`, `hitosList` |
| Modales (contrato, cuenta de cobro, editar proyecto, parametros, versiones, presentador) | 826-912 | varios estados booleanos |
| Dock movil | 913-946 | `isMobile`, `crearEspacio` |
| `VistaSoloLectura` (`?readonly=true`) | 974-1177 | props calculadas en la pagina |
| `EspacioGroup` + `EspacioGroupMemo` | 1179-1617 | store, `useToast`, `GrupoReferencialInput` no; `VarianteContenido` si |
| `VarianteContenido`: contexto del espacio | 1749-1947 | `artefactosList`, `contextoForzado`, `FormArtefacto*`, `GalleryOverlay` |
| `VarianteContenido`: tabla de items | 1949-2670 | ~40 estados locales (seleccion, dropdowns, edicion inline) |
| `VarianteContenido`: presupuesto adicional (referenciales) | 2671-2863 | `actualizarItem`, `GrupoReferencialInput` |
| `VarianteContenido`: subtotal espacio | 2864-2917 | `subtotalItems`, `moSubtotal` |
| `VarianteContenido`: modales (item, grupo, anidar, producto, item libre, zoom) | 2918-3188 | estados locales compartidos con la tabla |
| `extensionArchivoUrl` | 3190-3198 | - |

## Inventario final

| Archivo | Lineas | Contenido |
|---------|--------|-----------|
| `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` | **794** (antes 3199) | Estado y derivados de la pagina, acciones del header, bloque de espacios, modales, dock movil |
| `components/ResumenFinancieroCotizador.tsx` | 143 | Barra de resumen financiero y desglose |
| `components/ContratoResumen.tsx` | 68 | Resumen del contrato y plan de pagos |
| `components/VistaSoloLectura.tsx` | 216 | Vista de solo lectura |
| `components/EspacioGroup.tsx` | 447 | Contenedor de espacio (variantes, encabezado) |
| `components/VarianteContenido.tsx` | 1621 | Contenido de una variante (contexto, items, referenciales, subtotal, modales) |
| `components/GrupoReferencialInput.tsx` | 21 | Input debounced de grupo referencial |

**Deuda que queda abierta (honesta):** `VarianteContenido.tsx` (1621 lineas) se movio de la pagina
de forma literal, pero no se descompuso. La pagina cumple el criterio (<= 800); el componente no
tiene limite declarado y sigue siendo grande. La particion propuesta es: contexto del espacio
(1749-1947), tabla de items (1949-2670), presupuesto referencial + subtotal (2671-2917) y modales
(2918-3188), pero comparten ~40 estados locales (seleccion, dropdowns, edicion inline) que hay que
pasar como props o mover a un hook. No se hizo en esta tanda.

## Lineas antes y despues

| Medida | Antes | Despues |
|--------|-------|---------|
| `wc -l` pagina `[proyectoId]/page.tsx` | 3199 | 794 |

## Desbordamiento a 768 px

**Causa.** En `md` (>=768 px) el sidebar del ERP ocupa 224 px, asi que el contenido queda en 544 px.
Tres filas sin `flex-wrap` desbordaban esos 544 px, medidas con `getBoundingClientRect` en el build base:

1. Formulario de "Añadir espacio" de escritorio (`hidden sm:flex`): 605 px, nowrap, anchos fijos. Era el elemento que definia `scrollWidth` = 944.
2. Encabezado de cada grupo de espacio (`EspacioGroup`): nombre + tipo + acciones, 519 px, sin wrap ni `min-w-0`. Sobresalia 27 px y su bloque derecho (total + flecha) quedaba fuera.

**Correccion** (en la causa, sin umbral ni skip):
- `page.tsx`: fila de cabecera de "Espacios" y formulario de escritorio con `sm:flex-wrap`.
- `EspacioGroup.tsx`: encabezado con `flex-wrap`; bloque izquierdo con `min-w-0 flex-wrap`.

Tras el fix, 0 elementos fuera del viewport a 768 px y `scrollWidth` = 768 (antes 944 y 123 elementos).

## Escritorio (1280 px): sin cambio visual

Captura de pagina completa a 1280 px, misma base de datos y mismo build de referencia vs candidato:

- `compare -metric AE` (pixeles distintos): **0**; `md5sum` de ambos PNG identico: `9490732f...`.
- Capturas: `/tmp/wsf/cap_base_1280.png` (base 95622daf) y `/tmp/wsf/cap_cand2_1280.png` (c6e49c5c).

## Verificacion: salida real y exit codes

Todos sobre el estado final (c6e49c5c), salvo indicacion.

| Comando | Exit | Salida relevante |
|---------|------|------------------|
| `npx tsc --noEmit` | **0** | sin errores (antes y despues) |
| `npx eslint "app/erp/(modern)/cotizador/[proyectoId]/page.tsx" "app/erp/(modern)/cotizador/components"` | **0** | sin warnings ni errores |
| `DATABASE_URL=...no_connect_placeholder SESSION_SECRET=... npx tsx lib/cotizador/tarifas.test.ts` | **0** | `tarifas.test.ts: OK` |
| idem `lib/cotizador/numeros.test.ts` | **0** | `numeros.test.ts: OK` |
| idem `lib/cotizador/plantilla-items.test.ts` | **0** | `plantilla-items: OK` |
| idem `lib/cotizador/plantilla-estancia.test.ts` | **0** | `plantilla-estancia: OK` |
| idem `lib/cotizador/plantilla-nombre.test.ts` | **0** | `plantilla-nombre: OK` |
| idem `lib/propuesta/mano-obra.test.ts` | **0** | `mano-obra: fórmula, selección contractual y snapshot legado` |
| idem `lib/propuesta/tarifas-publicas.test.ts` | **0** | `tarifas-publicas precedencia: ok` |
| idem `lib/propuesta/comparar-variantes.test.ts` | **0** | `comparar-variantes.test.ts OK` |
| idem `lib/propuesta/publicar-espacio.test.ts` | **0** | `casos OK` |
| idem `lib/data/queries/cotizador-reactividad.test.ts` | **0** | `OK cotizador-reactividad` |
| `next build` (con DB de prueba) | **0** | build completo |
| Playwright `diseno` (`cotizador.diseno.spec.ts`, movil-360, tablet-768, escritorio-1280) | **0** | 4 passed (setup + 3). Base: exit 1, tablet-768 `scrollWidth 944 > 768` |
| Playwright `humo` | **0** | 43 passed |
| Playwright `plantillas` | **1** | 9 passed, 1 failed: `d. nombre duplicado`. **Identico en el build base (95622daf)**: `Ya existe otra plantilla` no llega a la UI; Next en produccion enmascara el mensaje del server action ("An error occurred in the Server Components render"). Pre-existente, no es WS-F. |

Notas sobre el harness:
- `npm run test:e2e:diseno|humo` hace `node --env-file=.env.test.local`, y ese archivo no existe en el clon. Se ejecutaron los mismos proyectos Playwright con las variables en el entorno (`DATA_IMPL=drizzle`, `DATABASE_URL` de `localhost:55432/muebles_test`, `SESSION_SECRET` aleatorio, `E2E_SERVIDOR=produccion`). Sin leer ningun `.env*`.
- Base de prueba: contenedor existente `muebles_test_pg` (postgres:16, 127.0.0.1:55432, la base `muebles_test` con 86 tablas y el proyecto sembrado `...0201`). Se arranco con `docker start`; no se creo nada nuevo. El contenedor `cdd_e2e_pg18_351261` (ajeno) no se toco.
- No quedan procesos de Next ni de Playwright al terminar (puerto 3100 libre).
- Nada de esto se escribio en Git: el symlink `node_modules` no esta commiteado.

## Cambios fuera de la pagina

- `lib/data/actions/*`: sin cambios (verificado con `git diff --name-only`).
- Firmas de componentes usados fuera del archivo: sin cambios. Solo se exportan ahora `EspacioGroup`, `EspacioGroupMemo`, `VarianteContenido`, `VistaSoloLectura`, `GrupoReferencialInput`, `ResumenFinancieroCotizador`, `ContratoResumen` y `extensionArchivoUrl` desde sus nuevos archivos.
- Schema, migraciones y `tarifas.errores` no se tocaron. El bloque de `tarifas.errores` sigue en la pagina (linea ~478 del archivo actual), intacto.

## NO verificado

- **Visualizacion de `tarifas.errores` en pantalla**: el bloque se conserva tal cual y `lib/cotizador/tarifas.test.ts` pasa, pero no se disparo un parametro invalido en la base de prueba para verlo renderizado. Pendiente.
- **Comparacion a 1280 px fuera del caso de prueba**: solo se comparo la pagina de proyecto sembrado con datos de la base de prueba. No se comparo con otros estados (espacio en modo edicion, modales abiertos, desglose abierto).
- **Modo tablet 768 px visual completo**: se verifico que no hay desbordamiento y que el test pasa; no se reviso la captura de 768 a ojo.
- **`VarianteContenido.tsx` (1621 lineas)**: sigue siendo un componente grande. Ver deuda arriba.
- **Flujo de produccion**: no se probo contra la base real ni contra Vercel. Todo fue en `localhost:3100` con la base de prueba.
- **Prueba `plantillas` caso d**: fallo pre-existente, no se corrigio (fuera de alcance).
