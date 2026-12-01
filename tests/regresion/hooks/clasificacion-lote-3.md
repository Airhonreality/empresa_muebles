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

(Se completa en el commit del lote 3.2, abajo.)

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
