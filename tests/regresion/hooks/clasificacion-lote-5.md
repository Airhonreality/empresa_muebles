# Lote 5: retiro de `useDataStore` como capa de lectura (WS-G2-3)

Autorización: Supervisor (Javier) aprobó la operación TOTAL y delegó las decisiones. Objetivo: que
ninguna pantalla, componente ni página de `app/`, `components/` o `lib/` importe `useDataStore`.

Patrón (igual a garantía lote 3 y finanzas): por pantalla o grupo, un Server Action de solo lectura
(`protegerAccion`, `select` únicamente) con su permiso, registrado en `lib/auth/inventario-acciones.json`
y en `ACCIONES_SOLO_LECTURA` de `coverage-manifest.ts`; un hook TanStack con clave de `queryKeys.ts`;
y la pantalla invalida esa clave por NOTIFY con `useInvalidarAlCambiarTablas` (debounce 300 ms, mismo
mecanismo que los `*SnapBridge`). Las escrituras ya tenían hook; donde no, invalidan su clave al asentar.

## Lote 5.1 (ERP, 4 pantallas + 1 componente)

| Pantalla / componente | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `catalogo/acabados/page.tsx` | catalogoAcabados | `obtenerAcabadosCatalogoAction` / `catalogoAcabadosKeys.listado` | catalogo_acabados |
| `components/veta/acabado-admin-row.tsx` | catalogoAcabados.crear (escritura) | alta por `useCrearCatalogoAcabadoListadoMutation` (usa `crearCatalogoAcabadoAction`, ya en CON_HOOK) | — |
| `herramientas/page.tsx` | herramientas, proveedores, ordenesCompra | `obtenerSnapshotHerramientasAction` / `herramientasKeys.snapshot` | herramientas, proveedores, ordenes_compra |
| `taller/page.tsx` | proyectos, clientes, modulos, instalaciones, casosGarantia | `obtenerSnapshotTallerAction` / `tallerKeys.snapshot` | proyectos, clientes, modulos, instalaciones, casos_garantia |
| `portafolio/atributos-tecnicos/page.tsx` | atributosTecnicos | `obtenerAtributosTecnicosAdminAction` / `atributosTecnicosKeys.listado` | atributos_tecnicos |

Cambios de comportamiento:
1. Sin optimismo en las altas/ediciones de estas pantallas: la fila aparece cuando el servidor responde
   (antes el DataStore actualizaba localmente al instante).
2. Taller: el resumen por proyecto se calcula sobre el snapshot con los mismos filtros (módulos,
   instalaciones y casos por `proyectoId`; cliente por `id`). Sin cambio de reglas.
3. Primera carga: la pantalla muestra vacío hasta que llega el snapshot (antes llegaba hidratado desde el layout).

## Lote 5.2 (ERP, 4 pantallas)

| Pantalla | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `proveedores/page.tsx` | proveedores, catalogo (productos), proveedoresCuentasBancarias | `obtenerSnapshotComprasAction` / `comprasKeys.snapshot` | proveedores, productos_catalogo, proveedor_cuentas_bancarias (y el resto de `TABLAS_COMPRAS`) |
| `compras/proveedores/[proveedorId]/page.tsx` | proveedores, ordenesCompra, obligacionesPendientes, cuentasCobroProveedor, proveedoresCuentasBancarias, bancos | mismo snapshot | mismo conjunto |
| `compras/page.tsx` | ordenesCompra, proveedores, proyectos, registrosGateCaja, verificaciones, auth.usuarioActual | mismo snapshot + `obtenerUsuarioActualAction` / `sesionKeys.usuario` (staleTime infinito) | mismo conjunto |
| `compras/[ordenCompraId]/page.tsx` | ordenesCompra, proveedores, proyectos, itemsOrdenCompra, catalogo, schemas, bom | mismo snapshot | mismo conjunto |

Cambios de comportamiento:
1. `compras/page.tsx`: el botón de flujo de aprobación depende del usuario en sesión, que ahora llega
   por una consulta. Mientras llega, el botón queda oculto (antes estaba disponible en el primer render).
2. El snapshot ordena proyectos, órdenes, proveedores y catálogo "más reciente primero" en el servidor
   (mismo criterio de `masRecientePrimero` que la fachada anterior).
3. Los modales que aún escriben por el DataStore (`ProveedorFormModal`, `CuentasBancariasProveedorModal`)
   se migran en la fase de componentes; sus cambios se reflejan por NOTIFY en estas pantallas.

## Lote 5.3 (ERP, 4 pantallas, equipo y finanzas)

| Pantalla | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `equipo/page.tsx` | personas, personasRoles (activos), proyectos | `obtenerSnapshotEquipoAction` / `equipoKeys.snapshot` | personas, personas_roles, proyectos, obligaciones_pendientes |
| `equipo/[personaId]/page.tsx` | personas, personasRoles, obligacionesPendientes | mismo snapshot | mismo conjunto |
| `finanzas/obligaciones/page.tsx` | obligacionesPendientes, cuentasFinancieras, proveedores, clientes, proyectos, personas | `obtenerSnapshotFinanzasAction` / `finanzasKeys.snapshot` (ampliado con clientes y personas solo id/nombre, y parámetros) | tablas de `TABLAS_FINANZAS_SNAPSHOT` |
| `finanzas/parametros/page.tsx` | parametros | mismo snapshot de finanzas | parametros y resto de finanzas |

Cambios de comportamiento:
1. `equipo/[personaId]`: la ficha se monta cuando llega el snapshot (muestra "Cargando persona…"
   antes). Antes el primer render ya tenía la persona. Sin cambio de datos ni de formulario.
2. `finanzas/parametros`: el formulario se monta cuando llega el snapshot (muestra "Cargando
   parámetros…" antes). Los valores iniciales de los campos vienen de la base, igual que antes.
3. El snapshot de finanzas ahora también trae `clientes` y `personas` (solo id y nombre), y
   `parametros` completos. Los consumidores existentes ignoran los campos nuevos.

## Lote 5.4 (ERP, portafolio y pedidos web)

| Pantalla | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `portafolio/page.tsx` | portafolio, proyectos | `obtenerSnapshotPortafolioAction` / `portafolioKeys.snapshot` | `TABLAS_PORTAFOLIO` |
| `portafolio/nuevo/page.tsx` | proyectos, catalogosEspaciosArquitectonicos, portafolio | mismo snapshot | mismo conjunto |
| `proyectos/[proyectoId]/portafolio/page.tsx` | proyectos, portafolio, espacios (por proyecto) | mismo snapshot (espacios = `espacio_variantes` sin contenedores) | mismo conjunto |
| `pedidos-web/page.tsx` | pedidosWeb, clientes, proyectos; escritura `proyectos.crear` | `obtenerSnapshotPedidosWebAction` / `pedidosWebKeys.snapshot`; alta de proyecto por `useCrearProyectoDesdePedidoMutation` (usa `crearProyectoAction`) | `TABLAS_PEDIDOS_WEB` |

Cambios de comportamiento:
1. `portafolio/nuevo`: el formulario se monta cuando llega el snapshot ("Cargando entrada…" antes).
   Los valores iniciales de la edición vienen de la base, igual que antes.
2. `proyectos/[id]/portafolio`: los espacios del proyecto se toman de `espacio_variantes` directamente.
   La fachada anterior aplicaba contenedores descriptivos sobre esos espacios, pero esta pantalla solo
   usa id, nombre, tipo y activa, así que no hay cambio visible.
3. `pedidos-web`: el alta de proyecto al enganchar un pedido ya no pasa por el DataStore: se invalida el
   snapshot de pedidos web y el de proyectos llega por NOTIFY.

## Lote 5.5 (ERP, tablero comercial, recepción, calidad y desarrollo)

| Pantalla | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `comercial/page.tsx` | proyectos, clientes, espacios, items (conteos), parametros (transiciones); escritura `proyectos.actualizarEstado` | `obtenerSnapshotComercialAction` / `comercialKeys.snapshot`; cambio de estado por `useActualizarEstadoComercialMutation` (usa `actualizarEstadoProyectoAction`) | `TABLAS_COMERCIAL` |
| `compras/[ordenCompraId]/recepcion/page.tsx` | ordenesCompra, recepcionesMaterial, itemsOrdenCompra, catalogo | snapshot de compras (`comprasKeys.snapshot`, ahora con `recepcionesMaterial`) | `TABLAS_COMPRAS` |
| `proyectos/[proyectoId]/calidad/page.tsx` | proyectos, citacionesCalidad, modulos, verificaciones, reprocesos, auth.usuarioActual | `obtenerSnapshotCalidadAction(proyectoId)` / `calidadKeys.detalle(proyectoId)`; usuario por `useUsuarioActual` | `TABLAS_CALIDAD` |
| `proyectos/[proyectoId]/desarrollo/page.tsx` | proyectos, schemas, verificaciones, bom, auth.usuarioActual | `obtenerSnapshotDesarrolloAction(proyectoId)` / `desarrolloKeys.detalle(proyectoId)` | `TABLAS_DESARROLLO` |

Cambios de comportamiento:
1. `comercial`: el cambio de estado desde el kanban ya no pasa por el DataStore. Tras confirmar, el
   tablero se refresca al llegar la respuesta del servidor (antes, el DataStore lo reflejaba al instante).
2. `comercial`: los conteos de ítems (sin anulados) y espacios por tarjeta salen del snapshot con un
   índice por variante. El resultado es el mismo.
3. `calidad` y `desarrollo`: muestran "Cargando…" antes del snapshot del proyecto. Las acciones que usan
   el id del usuario (veredicto, verificador) quedan deshabilitadas mientras `useUsuarioActual` no
   responde (antes el id estaba disponible en el primer render).
4. `compras/[ordenCompraId]` y `recepcion`: muestran "Cargando orden de compra…" antes del snapshot,
   en vez de "orden no encontrada".

## Lote 5.6 (ERP, ciclo de producción por proyecto)

Estas cuatro pantallas usan la ficha de proyecto (`proyectoKeys.detalle`, `obtenerSnapshotProyectoAction`),
que se amplió con `checks`, `novedades`, `comunicaciones` y `documentos` del proyecto. Las pantallas
no montan `ProyectoSnapBridge` (solo lo monta el layout de la ficha), así que invalidan con
`useInvalidarAlCambiarTablas` y la lista `TABLAS_PROYECTO_SNAPSHOT` (exportada desde ese bridge).

| Pantalla | Entidades que leía del DataStore | Lectura (clave) |
|---|---|---|
| `proyectos/[id]/cronograma/page.tsx` | proyectos, cronogramas, cronogramaEtapas, desfases, checks, novedades, comunicaciones | `proyectoKeys.detalle(id)` |
| `proyectos/[id]/instalacion/page.tsx` | proyectos, instalaciones, citacionesCalidad, verificaciones | `proyectoKeys.detalle(id)` |
| `proyectos/[id]/entrega/page.tsx` | proyectos, instalaciones, actasEntrega | `proyectoKeys.detalle(id)` |
| `proyectos/[id]/documentos/page.tsx` | proyectos, documentosProyecto | `proyectoKeys.detalle(id)` |

Cambios de comportamiento:
1. Las cuatro muestran "Cargando proyecto…" antes del snapshot, en vez de "Proyecto no encontrado".
2. Cronograma, instalación, entrega y documentos cargan más datos que antes: la ficha completa del
   proyecto (la misma lectura que usa `/erp/proyectos/[id]`). Sin cambio de reglas.
3. Los checks del snapshot pasan por `num()` / `numOrNull()` (mismo mapeo que la hidratación anterior).

## Lote 5.7 (componentes de negocio)

| Componente | Lectura / escritura que hacía por el DataStore | Ahora |
|---|---|---|
| `cuenta-financiera-modal.tsx` | alta por `store.cuentasFinancieras.crear` | `useCrearCuentaMutation` (finanzas) |
| `editar-cliente-modal.tsx` | `store.clientes.actualizar` | `useActualizarClienteMutation` (clientes-compat) |
| `editar-proyecto-modal.tsx` | `store.proyectos.actualizar` | `useActualizarProyectoListaMutation` (cotizador-lista-compat) |
| `proyecto-rapido-modal.tsx` | `store.proyectos.crear` | `useCrearProyectoFinanzasMutation` |
| `proveedor-form-modal.tsx` | `store.proveedores.crear` | `useCrearProveedorCatalogoMutation` (catalogo-compat) |
| `cuentas-bancarias-proveedor-modal.tsx` | lectura de cuentas y bancos | snapshot de compras (`comprasKeys.snapshot`) + invalidación por `TABLAS_COMPRAS` |
| `producto-form-modal.tsx` | catálogo y proveedores (lectura); alta, edición y baja | `useCatalogoSnapshot` (`catalogoKeys.all`) + hooks de catalogo-compat; los props siguen teniendo prioridad |
| `reportar-garantia-modal.tsx` | proyectos y módulos (lectura); `casosGarantia.reportar` | solo props (`proyectos`, `modulos`) + `useReportarCasoGarantiaMutation` |
| `parametros-financieros-modal.tsx` | (solo comentario) | sin cambio de código |

Cambios de comportamiento:
1. `reportar-garantia-modal`: ya no busca proyectos ni módulos por su cuenta. Los llamadores los pasan:
   - Historial de garantías (`cuenta/garantia`): `obtenerGarantiasClienteAction` ahora devuelve también
     `modulos` de los proyectos del cliente (solo select). Sin esto el modal no ofrecería módulos.
   - Detalle de proyecto del cliente: pasa `proyectos={[proyecto]}` y los `modulos` que ya recibía.
2. Los modales que escribían con el DataStore ahora invalidan por sus hooks; las listas se refrescan
   al asentar o por NOTIFY.

## Lote 5.8 (infraestructura del DataStore y páginas públicas)

- Acciones públicas (`lib/data/actions/public.ts`, `portafolio.ts`): se eliminaron las ramas mock
  (`getDataStore()`). Solo queda la consulta Drizzle, que era la rama de producción. Ninguna acción
  cambia de firma ni de permiso. `obtenerProyectosCliente`, `obtenerProyectoCliente` y
  `obtenerGarantiasClienteAction` usan la misma consulta que antes.
- Sesión del portal cliente (`lib/auth/session.ts`): `login()` consulta `clientes` directo con Drizzle.
  Antes usaba el DataStore en modo mock. Efecto: con `DATA_IMPL` distinto de `drizzle` el login ya no usa
  datos de prueba en memoria.
- Cotizador (`CotizadorSnapBridge`): ya no siembra la caché desde el DataStore; el layout del cotizador ya
  hace el prefetch SSR (`HydrationBoundary`). Se mantiene la invalidación por NOTIFY.
- Bus de cambios: `DataStoreProvider` se reemplaza por `lib/data/StoreChangeProvider.tsx`, que solo
  emite las tablas que cambiaron (long-poll + pestaña líder + BroadcastChannel). Ya no hidrata
  ni aplica snapshots ni deltas. Los layouts de `app/erp/(modern)` y `app/erp/(datastore)` solo lo montan.
- Se eliminan: `DataStoreProvider.tsx`, `store.ts` (`getDataStore`), `drizzle-impl.ts` (adaptador
  legacy), `mock-store.ts` y `mock-store.test.ts`, `snapshot.ts`, `snapshot-tables.ts` y su prueba,
  `actions/hydrate.ts` (snapshot completo, `fetchSnapshotAction`, `fetchSnapshotTablesAction`),
  `portafolio-publicado.test.ts` (probaba la rama mock de `portafolio.ts`), y la interfaz `DataStore` de
  `contracts.ts`. `fetchVersionTokenAction` se mueve a `actions/longpoll.ts` (con su inventario).
- Tipos de compat (`catalogo-compat`, `cotizador-lista-compat`): firmas explícitas en vez de
  `DataStore[...]`.
- `lib/data/index.ts` ya no exporta `useDataStore` ni `getDataStore`. Exporta `StoreChangeProvider` y
  `useStoreChange` más los tipos de dominio.
- Línea base de `verify:unit`: 85/85 archivos y 439 casos antes; 82/82 archivos y 434 casos ahora. La
  diferencia son las pruebas de los módulos eliminados (`snapshot-tables.test.ts`,
  `portafolio-publicado.test.ts`, y `mock-store.test.ts`, que vive en `lib/data` y no cuenta en el total
  de casos de `verify:unit`).
- Lo que queda con `DATA_IMPL`: `lib/auth/session.ts` (usuarios de prueba en memoria para sesiones
  de empleado con `DATA_IMPL` distinto de drizzle), `lib/auth/audit.ts` y `lib/auth/verificadores.ts`.
  No leen el DataStore; son otra rama de desarrollo sin base de datos y quedan fuera de este lote.
