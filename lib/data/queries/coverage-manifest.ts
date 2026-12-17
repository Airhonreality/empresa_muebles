// Manifest de cobertura de reactividad (Fase 1 de la migración sistemática TanStack Query,
// aprobada por Supervisor 2026-09-11 — plan en la conversación que cerró Fase 0,
// lib/data/queries/factory.ts). Objetivo: que ninguna Server Action del ERP quede "invisible"
// sin que alguien decida deliberadamente si necesita un hook reactivo o no. `coverage.test.ts`
// falla si aparece una action que no está en NINGUNA de las listas de abajo (acción nueva sin
// registrar) o si una entrada de alguna lista ya no corresponde a ninguna action real (nombre
// obsoleto tras un rename/eliminación).
//
// Tres listas. Cada action real está en exactamente una:
//   - ACCIONES_CON_HOOK: mutaciones con hook TanStack real de invalidación.
//   - ACCIONES_SOLO_LECTURA (WS-G2-0): consultas sin efecto de escritura. Criterio: el cuerpo de
//     la action solo lee (select), nunca insert/update/delete ni transacción de escritura. Lo
//     verifica coverage.test.ts leyendo el código fuente, no por el nombre. No necesitan hook de
//     invalidación porque no cambian nada que el cache deba reflejar.
//   - ACCIONES_PENDIENTE_MIGRACION: deuda explícita. Cada entrada debe tener razón técnica escrita.
// No adivinamos desde el nombre si una action es de solo lectura (ej. "obtener*"): se clasifica
// leyendo su cuerpo, con evidencia en tests/regresion/hooks/clasificacion-lote-0.md.

/** Actions que ya tienen un hook TanStack Query real (con o sin optimismo) en
 * lib/data/queries/useCotizadorQueries.ts. Fase 0 (2026-09-11): cotizador completo + versiones
 * de propuesta pública. */
export const ACCIONES_CON_HOOK: readonly string[] = [
  'actualizarArtefactoAction',
  'actualizarCatalogoEspacioAction',
  'actualizarEspacioAction',
  'actualizarGrupoItemAction',
  'actualizarItemAction',
  'actualizarJornadasAction',
  'actualizarParametrosFinancierosAction',
  'actualizarRenderConceptualAction',
  'actualizarTestimonioAction',
  'asociarLeadAClienteAction',
  'convertirLeadEnClienteAction',
  'crearArtefactoAction',
  'crearCatalogoEspacioAction',
  'crearEspacioAction',
  'crearGrupoItemAction',
  'crearItemAction',
  'crearRenderConceptualAction',
  'crearTestimonioAction',
  'despublicarTestimonioAction',
  'duplicarEspacioAction',
  'eliminarCatalogoEspacioAction',
  'eliminarEspacioAction',
  'eliminarGrupoItemAction',
  'eliminarItemAction',
  'eliminarRenderConceptualAction',
  'eliminarVersionPropuestaAction',
  'listarCatalogoEspaciosAction',
  'listarRendersConceptualesAction',
  'listarTestimoniosAction',
  'listarVersionesPropuestaAction',
  'marcarActivaEspacioAction',
  'obtenerEstadoPublicacionPropuestaAction',
  'obtenerSnapshotCotizadorAction',
  'publicarPropuestaAction',
  'publicarTestimonioAction',
  'obtenerSnapshotFinanzasAction',
  'obtenerSnapshotProyectoAction',
  'obtenerSnapshotClientesAction',
  'obtenerSnapshotCatalogoAction',
  'obtenerSnapshotCotizadorListaAction',
  'actualizarClienteAction',
  'actualizarProyectoAction',
  'eliminarProyectoAction',
  'crearClienteAction',
  'crearProductoCatalogoAction',
  'actualizarProductoCatalogoAction',
  'eliminarProductoCatalogoAction',
  'actualizarMovimientoManualAction',
  'anularMovimientoManualAction',
  'autorizarPagoCajaAction',
  'crearCuentaFinancieraAction',
  'crearMovimientoManualAction',
  'crearProveedorAction',
  'crearProyectoAction',
  // WS-G2-0: mutaciones de grupo/contenedor (cotizador) y contrato, cableadas con hook en
  // useCotizadorQueries.ts (encolarCotizador + invalidación de cotizadorKeys.detalle).
  'actualizarContratoAction',
  'duplicarGrupoAction',
  'actualizarContenedorDescriptivoGrupoAction',
  'materializarPlantillaAction',
  // WS-G2-1: hooks ya existentes en useCotizadorQueries.ts (useActualizarEstadoProyectoMutation,
  // useCrearAcabadoCatalogoMutation) consumidos por cotizador-compat.tsx. Sin cambio de código.
  'actualizarEstadoProyectoAction',
  'crearCatalogoAcabadoAction',
  // WS-G2-2: cuentas de cobro de proveedor (pantalla finanzas/cuentas-cobro) con hooks de
  // useFinanzasQueries.ts sobre finanzasKeys.snapshot, invalidarSiempre.
  'crearCuentaCobroProveedorAction',
  'vincularOcCuentaCobroAction',
  'adjuntarFacturaCuentaCobroAction',
  'marcarPagadaCuentaCobroAction',
  'anularCuentaCobroAction',
  // WS-G2-2 lote 2.2 (proveedores): actualizarProveedor con hook de catalogo-compat.tsx
  // (invalidarSiempre sobre catalogoKeys.all); cuenta bancaria y banco con useMutation sin clave
  // (ninguna lectura TanStack los contiene; el DataStore se refresca por NOTIFY).
  'actualizarProveedorAction',
  'actualizarProveedorCuentaBancariaAction',
  'crearBancoAction',
  // WS-G2-2 lote 2.3 (cronograma): aplicarDesfase con hook sobre proyectoKeys.detalle (invalidarSiempre);
  // check de producción con useMutation sin clave (no está en ProyectoSnapshot; DataStore por NOTIFY).
  'aplicarDesfaseAction',
  'confirmarCheckAction',
  'crearCheckAction',
  // WS-G2-2 lote 2.4 (desarrollo): esquema y BOM con useMutation sin clave (ninguno en ProyectoSnapshot).
  'actualizarEstadoSchemaAction',
  'crearBomAction',
  // WS-G2-2 lote 2.5 (equipo): verificador con hook que invalida proyectoKeys.detalle del proyecto
  // afectado (onSettled); persona y rol con useMutation sin clave (ninguno en un snapshot).
  'actualizarPersonaAction',
  'asignarRolAction',
  'actualizarVerificadorAction',
  // WS-G2-2 lote 2.6: parámetros (useMutation sin clave; cotizador se refresca por NOTIFY) y
  // atributo técnico (useMutation sin clave; atributos_tecnicos no está en un snapshot).
  'actualizarParametroAction',
  'crearAtributoTecnicoAction',
  // WS-G2-2 lote 2.7 (portafolio): useMutation sin clave (portafolio no está en un snapshot).
  'actualizarPortafolioAction',
  // WS-G2-2 lote 3 (garantía): pantalla ERP de garantía sin store de datos (retirado). Escrituras con hooks de
  // useGarantiaQueries.ts (sin optimismo, invalidan garantiaKeys.all al asentar). Lectura del
  // snapshot escopado (obtenerSnapshotGarantiaAction, clave garantiaKeys.snapshot).
  'obtenerSnapshotGarantiaAction',
  'reportarCasoGarantiaAction',
  'diagnosticarCasoGarantiaAction',
  'crearOrdenReparacionAction',
  'dispararReprocesoGarantiaAction',
  'resolverCasoGarantiaAction',
  'cerrarCasoGarantiaAction',
  'agendarCitaGarantiaAction',
  // WS-G2-2 lote 3.2 (acciones sin pantalla, hook sin pantalla todavía; ver clasificacion-lote-3.md):
  // flujo planeado en arnes/ pero sin UI que las llame. Hooks en useSinPantallaQueries.ts.
  'crearCambioContratoAction',
  'crearCitacionCalidadAction',
  'crearBitacoraArticuloAction',
  // WS-G2-2 lote 4.1 (plantillas, atributos y acabados admin): hooks en usePlantillasQueries.ts, usePortafolioQueries.ts y useCatalogoAcabadosQueries.ts, sin snapshot (NOTIFY). Ver clasificacion-lote-4.md.
  'eliminarPlantillaEspacioAction',
  'actualizarAtributoTecnicoAction',
  'eliminarAtributoTecnicoAction',
  'actualizarCatalogoAcabadoAction',
  'eliminarCatalogoAcabadoAction',
  // WS-G2-2 lote 4.2 (compras): hooks en useComprasQueries.ts, sin snapshot (NOTIFY). Pantallas compras/ y compras/[ordenCompraId]/ siguen leyendo el DataStore. Ver clasificacion-lote-4.md.
  'crearOrdenCompraAction',
  'actualizarEstadoOrdenCompraAction',
  'crearItemOrdenCompraAction',
  'crearItemsOrdenCompraDesdeSugeridosAction',
  // WS-G2-2 lote 4.3 (recepción de material y reproceso): hooks en useComprasQueries.ts, sin snapshot (NOTIFY). Ver clasificacion-lote-4.md.
  'crearRecepcionMaterialAction',
  'actualizarChecksRecepcionAction',
  'crearReprocesoAction',
  // WS-G2-2 lote 4.4 (herramientas y avance de taller): hooks en useHerramientasQueries.ts y useTallerQueries.ts, sin snapshot (NOTIFY). Ver clasificacion-lote-4.md.
  'crearHerramientaAction',
  'actualizarEstadoHerramientaAction',
  'reponerHerramientaAction',
  'actualizarEstadoModuloAction',
  // WS-G2-2 lote 4.5 (control de cronograma): hooks en useCronogramaQueries.ts, sin clave (novedades, comunicaciones y desfases no están en ProyectoSnapshot; DataStore por NOTIFY). Ver clasificacion-lote-4.md.
  'crearNovedadAction',
  'actualizarEstadoNovedadAction',
  'crearComunicacionAction',
  'decisionManualDesfaseAction',
  // WS-G2-2 lote 4.6 (pedidos web y documentos de proyecto): hooks en usePedidosWebQueries.ts y useDocumentosQueries.ts, sin clave (DataStore por NOTIFY). Ver clasificacion-lote-4.md.
  'engancharPedidoWebAction',
  'actualizarEstadoPedidoWebAction',
  'crearDocumentoProyectoAction',
  'eliminarDocumentoProyectoAction',
  // WS-G2-2 lote 4.7 (equipo: personas y roles): hooks en useEquipoQueries.ts, sin clave (personas y personas_roles no están en un snapshot). Ver clasificacion-lote-4.md.
  'crearPersonaAction',
  'desactivarPersonaAction',
  'reactivarPersonaAction',
  'desasignarRolAction',
  // WS-G2-2 lote 4.8 (portafolio): hooks en usePortafolioQueries.ts, sin clave (portafolio no está en un snapshot; DataStore por NOTIFY). Ver clasificacion-lote-4.md.
  'crearPortafolioAction',
  'publicarPortafolioAction',
  'despublicarPortafolioAction',
  'eliminarPortafolioAction',
  // WS-G2-2 lote 4.9 (cuentas bancarias de proveedor, gates de desarrollo/calidad, pago de obligación): hooks en catalogo-compat.tsx, proyecto-compat.tsx y useFinanzasQueries.ts. Sin clave: schemas y cuentas bancarias. Con invalidación: verificaciones (detalle del proyecto) y obligaciones (snapshot de finanzas). Ver clasificacion-lote-4.md.
  'crearProveedorCuentaBancariaAction',
  'eliminarProveedorCuentaBancariaAction',
  'crearSchemaAction',
  'emitirVeredictoAction',
  'registrarPagoObligacionAction',
  // WS-G2-2 lote 4.10-4.11 (entrega e instalación): hooks en useEntregaQueries.ts y useInstalacionQueries.ts. Instalaciones invalidan el detalle del proyecto (ProyectoSnapshot); actas de entrega sin clave. Ver clasificacion-lote-4.md.
  'generarActaEntregaAction',
  'enviarActaEntregaAction',
  'firmarActaEntregaAction',
  'programarInstalacionAction',
  'iniciarInstalacionAction',
  'marcarInstaladaAction',
  'marcarFallidaInstalacionAction',
  // WS-G2-2 lote 4.12 (cotizador): crearNotaReunionAction con hook nuevo en useCotizadorQueries.ts (sin clave, presentación). crearContratoAction y reemplazarAcabadosEspacioAction ya tenían hook (useCrearContratoMutation y useReemplazarAcabadosEspacioMutation, vía outbox y cotizador-compat); se reclasifican. Ver clasificacion-lote-4.md.
  'crearNotaReunionAction',
  'crearContratoAction',
  'reemplazarAcabadosEspacioAction',
  // WS-G2-2 lote 4.12 categoría e (flujo planeado sin pantalla): crearPedidoWebAction (checkout de cliente, t-015) en usePedidosWebQueries.ts; guardarRetomaAction (retoma de medidas, logica_de_negocio.md) en useDesarrolloQueries.ts. Hooks sin pantalla, documentados en clasificacion-lote-4.md.
  'crearPedidoWebAction',
  'guardarRetomaAction',
  // DEUDA-R cerrada (lote 6): plantillas de espacio. Lecturas y escrituras con hook en usePlantillasQueries.ts.
  'actualizarCabeceraPlantillaAction',
  'actualizarPlantillaEspacioAction',
  'actualizarPlantillaGrupoAction',
  'actualizarPlantillaItemAction',
  'crearPlantillaEspacioAction',
  'crearPlantillaGrupoAction',
  'crearPlantillaItemAction',
  'crearVariantePlantillaAction',
  'guardarEspacioComoPlantillaAction',
  'eliminarPlantillaGrupoAction',
  'eliminarPlantillaItemAction',
  'eliminarPlantillaVarianteAction',
  'listarContenidoPlantillaAction',
  'listarVariantesPlantillaAction',
] as const

/** WS-G2-0: consultas sin efecto de escritura (ver criterio arriba). Sin hook de invalidación. */
export const ACCIONES_SOLO_LECTURA: readonly string[] = [
  // WS-G2-2 lote 5: snapshots de lectura de pantallas del ERP (sin escritura).
  // Condiciones comerciales (b97f199a): solo un select sobre parámetros.
  'obtenerParametrosCondicionesAction',
  'obtenerSnapshotComprasAction',
  'obtenerUsuarioActualAction',
  'obtenerSnapshotEquipoAction',
  'obtenerSnapshotPortafolioAction',
  'obtenerSnapshotPedidosWebAction',
  'obtenerSnapshotComercialAction',
  'obtenerSnapshotCalidadAction',
  'obtenerSnapshotDesarrolloAction',
  'obtenerAcabadosCatalogoAction',
  'obtenerSnapshotHerramientasAction',
  'obtenerSnapshotTallerAction',
  'obtenerAtributosTecnicosAdminAction',
  'obtenerContenedorDescriptivoGrupoAction',
  'listarPlantillasEspacioAction',
  // Lote 4 categoría d (infraestructura): hidratación y long-poll del DataStore (store de datos (retirado), hydrate.ts, longpoll.ts). Solo lectura verificada (sin insert/update/delete). Se retira con el DataStore. Ver clasificacion-lote-4.md.
  'fetchVersionTokenAction',
  'longPollVersionAction',
  // Lote 4 categoría d (lectura pública): Server Components de app/(publico) (portafolio, bitácora, home, testimonios, espacios). Ya sin store de datos (retirado) (auditoría 2026-08-15, A3). Solo lectura verificada. Ver clasificacion-lote-4.md.
  'listarPortafolioPublicadosAction',
  'obtenerPortafolioPorSlugAction',
  'listarBitacoraAction',
  'obtenerBitacoraPorSlugAction',
  'listarTestimoniosPublicadosAction',
  'obtenerAtributosTecnicosAction',
  'obtenerHeroCarouselImagesAction',
  // Lote 4 categoría d (lectura pública): colecciones y galería de espacios, Server Components de app/(publico). Ya sin store de datos (retirado). Solo lectura verificada. Ver clasificacion-lote-4.md.
  'listarProductosTiendaVisiblesAction',
  'obtenerProductoTiendaConDetalleAction',
  'obtenerGaleriaEspacioAction',
  // Lote 4 categoría d (lectura de cuenta de cliente, propuesta pública y precio de asesoría): Server Components de app/(publico) y app/erp/vista-previa-propuesta (A4/A5, datos escopados por servidor). Ya sin store de datos (retirado). Solo lectura verificada. Ver clasificacion-lote-4.md.
  'obtenerPrecioAsesoria3dAction',
  'obtenerProyectosClienteAction',
  'obtenerProyectoClienteAction',
  'obtenerGarantiasClienteAction',
  'obtenerPropuestaPublicaAction',
  'obtenerVersionPropuestaPorNumeroAction',
  'previsualizarPropuestaPublicaAction',

] as const

/** Deuda explícita de acciones pendientes del DataStore. Vacía desde el lote WS-G2-2 4.13 (ver
 * tests/regresion/hooks/clasificacion-lote-4.md): cada acción quedó con hook, como solo lectura o eliminada.
 * Si aparece una acción nueva sin hook, se registra aquí con razón técnica escrita y el criterio de
 * clasificación de clasificacion-lote-4.md. */
/** Todo lo demás (deuda explícita). WS-G2-0 dejó 16 entradas aquí, todas sin hook por razón
 * técnica escrita en tests/regresion/hooks/clasificacion-lote-0.md: o bien son mutaciones cuyo
 * único llamador vivo es el adaptador legacy store de datos (retirado) (lib/data/drizzle-impl.ts) o pantallas
 * con estado local sin query TanStack del dominio (plantillas), o bien requieren decisión de
 * dominio antes de cablear la invalidación. Mover una entrada de acá a ACCIONES_CON_HOOK cuando
 * su pantalla se migre a TanStack en Fase 2+. */
export const ACCIONES_PENDIENTE_MIGRACION: readonly string[] = [
  // Condiciones comerciales por proyecto (b97f199a). Es escritura, pero hoy la llaman directo
  // CondicionesComercialesCard.tsx y ContratoModal.tsx sin hook TanStack. Mover a ACCIONES_CON_HOOK
  // cuando esas pantallas se migren a TanStack (Fase 2+). Deuda explícita, no invisible.
  'guardarCondicionesComercialesAction',
] as const
