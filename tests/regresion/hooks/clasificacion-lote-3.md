# Clasificación del lote WS-G2-2 lote 3 (garantía y acciones sin pantalla)

Autorización: Supervisor (Javier) aprobó el cierre total de WS-G2 y delegó las decisiones de
este lote. Mismo patrón que lotes 1 y 2: las pantallas se reescriben, no se mezclan mitad
DataStore y mitad TanStack.

## Lote 3.1 — garantía (pantalla `app/erp/(datastore)/garantia/page.tsx`)

La pantalla deja de usar `useDataStore`. Lectura y escrituras pasan por TanStack.

Alcance: el encargo nombraba 2 acciones (`agendarCitaGarantiaAction`, `cerrarCasoGarantiaAction`).
Se migran además las 5 escrituras restantes de la MISMA pantalla (`reportar`, `diagnosticar`,
`crearOrdenReparacion`, `dispararReproceso`, `resolver`). Razón: sin ellas la pantalla seguiría
usando `useDataStore` y el objetivo del encargo no se cumple. Las 5 también estaban en
`ACCIONES_PENDIENTE_MIGRACION` del bloque WS-G2-1.

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| reportarCasoGarantiaAction | useReportarCasoGarantiaMutation | garantiaKeys.all | al asentar |
| diagnosticarCasoGarantiaAction | useDiagnosticarCasoGarantiaMutation | garantiaKeys.all | al asentar |
| crearOrdenReparacionAction | useCrearOrdenReparacionMutation | garantiaKeys.all | al asentar |
| dispararReprocesoGarantiaAction | useDispararReprocesoGarantiaMutation | garantiaKeys.all | al asentar |
| resolverCasoGarantiaAction | useResolverCasoGarantiaMutation | garantiaKeys.all | al asentar |
| cerrarCasoGarantiaAction | useCerrarCasoGarantiaMutation | garantiaKeys.all | al asentar |
| agendarCitaGarantiaAction | useAgendarCitaGarantiaMutation | garantiaKeys.all | al asentar |
| obtenerSnapshotGarantiaAction (lectura nueva) | useGarantiaSnapshot | garantiaKeys.snapshot | staleTime 30 s |

Piezas nuevas:
- `lib/data/actions/lecturas-garantia.ts`: snapshot de solo lectura. Trae proyectos, casos,
  citas, módulos, OT de tipo garantía (solo id y proyecto) y los clientes referenciados por casos.
- `lib/data/queries/garantia-types.ts`, `garantiaKeys` en `queryKeys.ts`.
- `lib/data/queries/GarantiaSnapBridge.tsx`: invalidación con debounce de 300 ms cuando el NOTIFY
  toca `casos_garantia`, `citas_garantia`, `modulos`, `ordenes_trabajo`, `proyectos` o `clientes`
  (o cuando llega un NOTIFY sin tablas, igual que `FinanzasSnapBridge`). Se monta en la pantalla.

Cambios de comportamiento (documentados):
1. Sin optimismo. Antes, el DataStore actualizaba la fila local al instante (`notify()`). Ahora
   la fila nueva o cambiada aparece cuando el servidor responde y el snapshot se vuelve a leer.
   Un caso reportado o avanzado tarda un ida y vuelta más en verse.
2. El snapshot de garantía ya no depende del DataStore: las tarjetas se calculan con los mismos
   filtros (casos de proyectos listados, citas por caso, conteo de OT de garantía por proyecto).
3. Corrección menor: el mapa de módulos guardaba `proyectoId = m.id` (dato sin uso en la pantalla).
   Ahora guarda solo `nombre`. Sin efecto visible.
4. `proyectos` y `casos` del snapshot son el universo completo (igual que `store.proyectos.listar()`).

## Lote 3.2 — acciones sin pantalla (7)

Regla del encargo: buscar referencias en `arnes/tareas/`, `arnes/planes/` y `arnes/lineas/`. Sin flujo
planeado y sin llamador de UI, se elimina. Con flujo planeado, se conserva con hook.

Llamadores de UI revisados: ninguno de las 7 acciones tiene llamador directo en `app/` ni `components/`.
Los wrappers del DataStore solo los usaban `lib/data/drizzle-impl.ts` y las pruebas de `mock-store.test.ts`.
Donde hay pantalla que lee el dominio (calidad, contratos, bitácora), la pantalla sigue en solo lectura.

| Acción | Decisión | Evidencia |
|---|---|---|
| actualizarProductoTiendaAction | ELIMINADA | Sin UI. Tienda web (F-02) fuera de foco (estado.md, 2026-09-30). Sin flujo de escritura en arnes. |
| crearAcabadoMuestraAction | ELIMINADA | Sin UI. Sin flujo planeado de muestras en arnes (las menciones de "muestras" son sobre no enviar muestras a domicilio). |
| crearCatalogoProductoAcabadoAction | ELIMINADA | Sin UI. Puente producto-acabado de tienda sin flujo planeado en arnes. |
| crearCategoriaAction | ELIMINADA | Sin UI ni llamador. Categorías de tienda sin flujo planeado en arnes. |
| crearCambioContratoAction | CONSERVADA + hook | Flujo planeado: I-027 "cambio de contrato" (inventario) y t-080 (F3, planificada, E-33: desfase con causa "cambio de contrato"). Pantalla que falta: registrar cambio desde contrato/ficha. |
| crearCitacionCalidadAction | CONSERVADA + hook | Flujo planeado: E-23 citación de calidad (t-099, P-17 Calidad; inventario). Pantalla que falta: botón citar en `proyectos/[proyectoId]/calidad` (hoy solo lee). |
| crearBitacoraArticuloAction | CONSERVADA + hook (juicio, ver nota) | F-15 Bitácora de Diseño planeada (plan_diseno_web_publica §2.2, contenido_F15_bitacora.md) con artículos "pendientes de redacción". Pantalla que falta: editor de bitácora en el ERP. |

Nota de juicio (bitácora): el arnes planea el contenido de F-15 pero no describe explícitamente un
flujo de alta de artículos en el ERP. Se conserva porque el artículo se crea por esta acción y F-15 está
planeada. Si el Supervisor la considera sin flujo, se elimina en un lote posterior (solo acción, hook,
entrada del manifiesto y `bitacoraArticulos.crear` del store).

Hooks (`lib/data/queries/useSinPantallaQueries.ts`):
- useCrearCambioContratoMutation: sin clave (cambios_contrato no está en snapshot).
- useCrearCitacionCalidadMutation: onSettled invalida `proyectoKeys.detalle(vars.proyectoId)` (citaciones
  están en ProyectoSnapshot; mismo criterio que lote 2.5).
- useCrearBitacoraArticuloMutation: sin clave (bitacora_articulos no está en snapshot).

Eliminaciones en código (cada una con su entrada de manifiesto, wrapper y pruebas):
- `lib/data/actions/f7-tienda.ts`: 4 exports, y los imports de tipos que quedaron sin uso.
- `lib/data/drizzle-impl.ts`: wrappers `categorias.crear`, `productosTienda.actualizar`,
  `catalogoProductoAcabados.crear`, `acabadosMuestras.crear`.
- `lib/data/contracts.ts`: las 4 firmas correspondientes.
- `lib/data/mock-store.ts`: las 4 implementaciones correspondientes.
- `lib/auth/inventario-acciones.json`: 4 entradas quitadas.
- `lib/data/mock-store.test.ts`: la prueba de visibilidad R1 se reescribió para no usar `actualizar`
  (ahora crea un producto oculto y uno visible). Se eliminó la prueba de round-trip de
  `catalogoProductoAcabados` y `acabadosMuestras` (solo probaba escrituras borradas).
  Pruebas de `mock-store.test.ts`: 103 -> 102 (`test()` declarados). Este archivo no entra en el conteo
  de `verify:unit` (su salida no tiene el formato que parsea `contarCasos`), por eso el total de 439 no cambia.

## Conteos (tras lote 3.1)

| Lista | Antes del lote 3 | Después 3.1 |
|---|---|---|
| ACCIONES_CON_HOOK | 80 | 88 (+8: 7 escrituras + 1 lectura) |
| ACCIONES_SOLO_LECTURA | 3 | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 101 | 94 (-7) |
| Total de actions reales | 184 | 185 (+1: lectura nueva) |

Verificación: `npx tsc --noEmit` exit 0; `npx eslint` sobre archivos tocados exit 0;
`npm run verify:unit` 85/85 archivos, 439 casos; `coverage.test.ts` pasa.
Cambio requerido por el test de autorización: entrada de `lib/auth/inventario-acciones.json`
para `obtenerSnapshotGarantiaAction` (permiso `garantia:leer`).

## Conteos (tras lote 3.2)

| Lista | Tras 3.1 | Después 3.2 |
|---|---|---|
| ACCIONES_CON_HOOK | 88 | 91 (+3 conservadas con hook) |
| ACCIONES_SOLO_LECTURA | 3 | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 94 | 87 (-7: 4 eliminadas + 3 pasan a CON_HOOK) |
| Total de actions reales | 185 | 181 (-4 eliminadas) |
