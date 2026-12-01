# Clasificación del lote WS-G2-2 lote 4 (triage total de ACCIONES_PENDIENTE_MIGRACION)

Autorización: Supervisor (Javier) aprobó la operación TOTAL y delegó todas las decisiones de este
lote. Objetivo: dejar `ACCIONES_PENDIENTE_MIGRACION` en cero, sin razón técnica aceptada.

Punto de partida: `ACCIONES_PENDIENTE_MIGRACION` tiene 87 entradas (HEAD 8d11be0). Se
clasificó cada una leyendo su llamador (`app/`, `components/`, `lib/`), el wrapper del DataStore
(`lib/data/drizzle-impl.ts`), el cuerpo de la acción y las referencias en `arnes/tareas`,
`arnes/planes`, `arnes/lineas` y `arnes/nucleo`.

## Criterios

- a) Escritura con llamador de UI: hook TanStack (mismo patrón que lotes previos). Si el llamador
  era el wrapper del DataStore, se reemplaza la llamada por el hook. La pantalla conserva sus
  lecturas en el DataStore (se refrescan por NOTIFY: casi todas las tablas de negocio tienen el
  trigger `veta_notify_trigger`, ver `drizzle/v3/0004_veta_notify_trigger.sql`).
- b) Lectura con pantalla que depende del DataStore: ninguna. Verificado: todas las lecturas
  pendientes son consumidas por Server Components o por código de infraestructura, no por una
  pantalla que lea del DataStore.
- c) Sin llamador de UI ni flujo planeado en arnes: se elimina la acción con su wrapper, firma en
  `contracts.ts`, implementación en `mock-store.ts`, entrada de inventario y del manifiesto.
- d) Infraestructura o lectura pública: se verificó que NO dependen del DataStore (ver tabla de
  d). Son consultas de solo lectura. Se reclasifican a `ACCIONES_SOLO_LECTURA`, que es la categoría
  que el propio manifiesto define para "consultas sin efecto de escritura" (criterio verificado
  mecánicamente por `coverage.test.ts`).
- e) Flujo planeado sin pantalla: hook de escritura y documentación de la pantalla que falta.

## Reclasificación previa: ya tenían hook

| Acción | Dónde está el hook | Decisión |
|---|---|---|
| crearContratoAction | `useCrearContratoMutation` (useCotizadorQueries.ts, vía outbox) | CON_HOOK. El `ContratoModal` todavía llama `store.contratos.crear`: se migra su llamada al hook existente. |
| reemplazarAcabadosEspacioAction | `useReemplazarAcabadosEspacioMutation` (useCotizadorQueries.ts, vía outbox) | CON_HOOK. `FormDetallesEspacio` todavía llama `store.espacioVarianteAcabados.reemplazarTodos`: se migra al hook existente. |

## Categoría a (escritura con llamador de UI): 46 acciones

| Pantalla / componente | Acciones | Hook (archivo) |
|---|---|---|
| `catalogo/page.tsx` + `PlantillaEditorModal.tsx` | guardarPlantillaCompletaAction, eliminarPlantillaEspacioAction | useSinPantallaQueries / plantillas |
| `portafolio/atributos-tecnicos` | actualizarAtributoTecnicoAction, eliminarAtributoTecnicoAction | usePortafolioQueries.ts |
| `components/veta/acabado-admin-row.tsx` | actualizarCatalogoAcabadoAction, eliminarCatalogoAcabadoAction | useCotizadorQueries.ts (junto a crearAcabado) |
| `compras/page.tsx` | crearOrdenCompraAction, actualizarEstadoOrdenCompraAction | useComprasQueries.ts (nuevo) |
| `compras/[ordenCompraId]/page.tsx` | crearItemOrdenCompraAction, crearItemsOrdenCompraDesdeSugeridosAction | useComprasQueries.ts |
| `compras/[ordenCompraId]/recepcion/page.tsx` | crearRecepcionMaterialAction, actualizarChecksRecepcionAction, crearReprocesoAction | useComprasQueries.ts |
| `herramientas/page.tsx` | crearHerramientaAction, actualizarEstadoHerramientaAction, reponerHerramientaAction | useHerramientasQueries.ts (nuevo) |
| `taller/page.tsx` | actualizarEstadoModuloAction | useTallerQueries.ts (nuevo) |
| `proyectos/[id]/cronograma/page.tsx` | crearNovedadAction, actualizarEstadoNovedadAction, crearComunicacionAction, decisionManualDesfaseAction | useCronogramaQueries.ts (nuevo) |
| `pedidos-web/page.tsx` | actualizarEstadoPedidoWebAction, engancharPedidoWebAction | usePedidosWebQueries.ts (nuevo) |
| `proyectos/[id]/documentos/page.tsx` | crearDocumentoProyectoAction, eliminarDocumentoProyectoAction | useDocumentosQueries.ts (nuevo) |
| `equipo/page.tsx` | crearPersonaAction, desactivarPersonaAction, reactivarPersonaAction, desasignarRolAction | useEquipoQueries.ts |
| `portafolio/page.tsx` + `proyectos/[id]/portafolio/page.tsx` | crearPortafolioAction, publicarPortafolioAction, despublicarPortafolioAction, eliminarPortafolioAction | usePortafolioQueries.ts |
| `components/negocio/cuentas-bancarias-proveedor-modal.tsx` | crearProveedorCuentaBancariaAction, eliminarProveedorCuentaBancariaAction | useFinanzasQueries.ts / proveedores |
| `proyectos/[id]/desarrollo/page.tsx` + `calidad/page.tsx` | crearSchemaAction, emitirVeredictoAction | useDesarrolloQueries.ts (nuevo) |
| `proyectos/[id]/entrega/page.tsx` | generarActaEntregaAction, enviarActaEntregaAction, firmarActaEntregaAction | useEntregaQueries.ts (nuevo) |
| `proyectos/[id]/instalacion/page.tsx` | programarInstalacionAction, iniciarInstalacionAction, marcarInstaladaAction, marcarFallidaInstalacionAction | useInstalacionQueries.ts (nuevo) |
| `finanzas/obligaciones/page.tsx` | registrarPagoObligacionAction | useFinanzasQueries.ts |
| `cotizador/[proyectoId]/page.tsx` | crearNotaReunionAction (llamada directa) | useCotizadorQueries.ts |
| `cotizador/ContratoModal.tsx` | (reclasificada, ver arriba) crearContratoAction | useCrearContratoMutation existente |
| `cotizador/components/FormDetallesEspacio.tsx` | (reclasificada, ver arriba) reemplazarAcabadosEspacioAction | hook existente |

Nota: `components/veta/acabado-admin-row.tsx` y el modal de proveedor usan `useDataStore` para
otras escrituras y lecturas. Esas no son pendientes del manifiesto y no se tocan en este lote.

## Categoría c (eliminar: sin UI ni flujo planeado): 16 acciones

| Acción | Wrapper / motivo | Evidencia |
|---|---|---|
| historialEstadoAction | sin wrapper; sin llamador en ningún archivo | `grep` en `app/`, `components/`, `lib/` |
| crearCronogramaAction, crearCronogramaEtapaAction | `cronogramas.crear`, `cronogramaEtapas.crear` (sin llamador) | sin pantalla de alta de cronograma; sin flujo en arnes/tareas|planes|lineas |
| crearModuloArtefactoAction | `modulosArtefactos.crear` (sin llamador) | sin flujo planeado |
| crearObligacionAction | `obligacionesPendientes.crear` (sin llamador) | t-017 planea registrar pago/cobro contra obligación EXISTENTE, no su alta |
| crearOrdenTrabajoAction | `ordenesTrabajo.crear` (sin llamador) | t-098/t-016 leen OT; ninguna tarea planea su alta desde UI |
| crearProductoTiendaAction, crearProductoTiendaComponenteAction, eliminarProductoTiendaComponenteAction | `productosTienda.crear`, `productosTiendaComponentes.crear/eliminar` (sin llamador) | Tienda web fuera de foco (estado.md 2026-09-30); mismo criterio que lote 3.2 |
| crearPlantillaEspacioAction, actualizarPlantillaEspacioAction, crearPlantillaGrupoAction, crearPlantillaItemAction, eliminarPlantillaGrupoAction, resetearContenidoPlantillaAction, guardarEspacioComoPlantillaAction | solo wrappers `plantillas.*` sin llamador; el modal usa `guardarPlantillaCompletaAction` (repositorio transaccional propio, no estas acciones) | `guardado-completo.ts` las menciona solo en comentarios históricos; no hay flujo planeado de "guardar como plantilla" |

Nota para el Supervisor: en la categoría c hay tres eliminaciones de capacidades de dominio
(cronograma, obligación, OT) que no tienen pantalla de alta. Si alguna es necesaria, se restaura
con su hook en un lote posterior. Se eliminan porque la regla del encargo es explícita.

## Categoría e (flujo planeado sin pantalla): 2 acciones

| Acción | Hook | Pantalla que falta |
|---|---|---|
| crearPedidoWebAction | useCrearPedidoWebMutation (usePedidosWebQueries.ts) | Checkout de cliente (t-015, esperando_humano): cliente autenticado crea pedido web desde el catálogo público. |
| guardarRetomaAction | useGuardarRetomaMutation (useDesarrolloQueries.ts) | Retoma de medidas en desarrollo (logica_de_negocio.md, Desarrollo "retoma de medidas, se construye"; plan_t-172). Sin botón en `proyectos/[id]/desarrollo`. |

## Categoría d (lectura pública / infraestructura): 21 acciones

Verificación de dependencia del DataStore: cada acción tiene un llamador server-side directo
(Server Component) o es infraestructura del propio DataStore. Ninguna la consume una pantalla
que lea del DataStore. Las auditorías del 2026-08-15 (A3/A4/A5) ya sacaron esas páginas de
`useDataStore`.

| Grupo | Acciones | Motivo técnico y ruta |
|---|---|---|
| Infraestructura del DataStore (4) | fetchSnapshotAction, fetchSnapshotTablesAction, fetchVersionTokenAction, longPollVersionAction | Hidratación y long-poll del propio DataStore (`lib/data/DataStoreProvider.tsx`, `lib/data/actions/hydrate.ts`, `longpoll.ts`). No son pendientes de escritura. Se retiran con el DataStore. |
| Portafolio, bitácora y testimonios públicos (7) | listarPortafolioPublicadosAction, obtenerPortafolioPorSlugAction, listarBitacoraAction, obtenerBitacoraPorSlugAction, listarTestimoniosPublicadosAction, obtenerAtributosTecnicosAction, obtenerHeroCarouselImagesAction | Server Components en `app/(publico)/` (`page.tsx`, `portafolio/`, `bitacora/`). Ya sin `useDataStore` (A3). |
| Tienda y espacios públicos (3) | listarProductosTiendaVisiblesAction, obtenerProductoTiendaConDetalleAction, obtenerGaleriaEspacioAction | Server Components en `app/(publico)/colecciones/` y `espacios/`. |
| Precio y landing (1) | obtenerPrecioAsesoria3dAction | Server Component en `app/(publico)/layout.tsx` y `page.tsx`. |
| Cuenta de cliente (3) | obtenerProyectosClienteAction, obtenerProyectoClienteAction, obtenerGarantiasClienteAction | Server Components en `app/(publico)/cuenta/` (A5: datos escopados por servidor). |
| Propuesta pública (3) | obtenerPropuestaPublicaAction, obtenerVersionPropuestaPorNumeroAction, previsualizarPropuestaPublicaAction | Server Components en `app/(publico)/propuesta/` y `app/erp/vista-previa-propuesta/` (A4). |

Ninguna de las 21 escribe (verificado: el cuerpo no contiene `.insert/.update/.delete`).

## Conteo previsto

| Categoría | Acciones | Destino |
|---|---|---|
| a | 46 (+2 reclasificadas a CON_HOOK) | ACCIONES_CON_HOOK |
| c | 16 | eliminadas del código y del manifiesto |
| e | 2 | ACCIONES_CON_HOOK (hooks sin pantalla, documentados) |
| d | 21 | ACCIONES_SOLO_LECTURA |
| Total | 87 | 0 en PENDIENTE |

Los conteos definitivos se anotan al final de este documento tras la ejecución.
