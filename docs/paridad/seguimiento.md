# Paridad ERP ↔ MCP — área seguimiento

Fecha: 2026-12-19. Rama: `mcp-agencia-ia`. Orden del Supervisor: la IA debe llevar el proyecto de punta a punta, como lo lleva una persona en el ERP.

## Operaciones (lib/ops/entidades/seguimiento.ts)

| Operación | Tipo | Permiso | produce / consume | Qué hace |
|---|---|---|---|---|
| `seguimiento.pipeline` | lectura | `cotizador:leer` | produce cotizaciones, clientes | Lista el pipeline de la lista del cotizador (por defecto Lead, Propuesta, En negociación, En contrato, Retoma, Pre-producción, Producción; con `estado`, cualquiera). Total = última versión publicada (el que ve el cliente). |
| `seguimiento.consultar` | lectura | `proyectos:leer` | produce cotizaciones, clientes | Ficha: estado, destinos permitidos según la matriz del ERP, historial (cuándo, quién, razón), número de notas, última versión. |
| `seguimiento.estado_cambiar` | escritura | `proyectos:escribir` | consume cotizaciones | Cambia el estado solo a un destino permitido. Requiere confirmación. Guarda quién lo cambió y la razón. |
| `seguimiento.nota_crear` | escritura | `proyectos:escribir` | consume cotizaciones | Nota de reunión general o de un espacio de la misma cotización. Requiere confirmación. Las notas son inmutables. |
| `seguimiento.notas_listar` | lectura | `proyectos:leer` | — | Notas de una cotización, la más reciente primero; filtro opcional por espacio. |

## Regla compartida (lib/data/cambio-estado-proyecto.ts)

`cambiarEstadoProyectoEn` es la única escritura de `proyectos.estado` y de `proyectos_estados_historial`. La usan dos caminos:

- la pantalla del ERP: `actualizarEstadoProyectoAction` (lib/data/actions/core.ts), con su control de acceso `protegerAccion`;
- el MCP: `seguimiento.estado_cambiar`, con los permisos del núcleo.

Valida con `validarCambioEstadoProyecto` (lib/data/transiciones-proyecto.ts) y la matriz configurada (parámetro `transiciones_proyecto`, que en la base sembrada coincide con la de por defecto). La validación se repite dentro de la transacción de confirmación: si el estado cambió entre proponer y confirmar, nada se escribe.

## Cobertura del ERP

| Acción o pantalla del ERP | Archivo:función | Operación MCP | Estado |
|---|---|---|---|
| Selector de estado en la lista del cotizador | app/erp/(modern)/cotizador/(lista)/page.tsx → lib/data/actions/core.ts:actualizarEstadoProyectoAction | `seguimiento.estado_cambiar` | Cubierta (regla compartida) |
| Pipeline de la lista (filtro PIPELINE_ESTADOS, total de la última versión) | lib/data/actions/lecturas-cotizador-lista.ts:obtenerSnapshotCotizadorListaAction | `seguimiento.pipeline` | Cubierta. Usa `resumirUltimasVersiones`, la misma regla de la lista |
| Destinos válidos del selector | lib/data/transiciones-proyecto.ts:destinosProyectoValidos; lib/cotizador/tarifas.ts:destinosEstadoValidos | `seguimiento.consultar` (`destinosPermitidos`) | Cubierta |
| Historial de estados | lib/db/schema.ts:proyectosEstadosHistorial | `seguimiento.consultar` (`historial`) | Cubierta (solo lectura) |
| Crear nota de reunión | lib/data/actions/core.ts:crearNotaReunionAction | `seguimiento.nota_crear` | Cubierta. Valida que el espacio pertenezca a la cotización (la pantalla no lo validaba) |
| Leer notas de reunión | lib/data/actions/lecturas-proyecto.ts (`notasReunion`) | `seguimiento.notas_listar`; conteo en `seguimiento.consultar` | Cubierta |
| Ficha del proyecto: estado y notas | app/erp/(modern)/proyectos/[proyectoId]/page.tsx | `seguimiento.consultar`, `seguimiento.notas_listar` | Parcial: estado y notas cubiertos. Espacios e ítems → área ficha/cotizador |
| Eliminar cotización en Lead | lib/data/actions/core.ts:eliminarProyectoAction | — | Pendiente. Destructiva: solo `activa`, sin contratos, movimientos, obligaciones ni órdenes de compra. Debe asignarla el orquestador (cotizador/ficha) |
| Lectura del tablero comercial (kanban) | lib/data/actions/lecturas-comercial.ts:obtenerSnapshotComercialAction | — | Sin consumidor: ninguna pantalla la usa (solo figura en lib/auth/inventario-acciones.json). No hay pantalla que cubrir; si se reactiva, su cambio de estado debe usar `seguimiento.estado_cambiar` |
| Macro-fases de transición | lib/data/transiciones-proyecto.ts:esTransicionValidaMacroFase | — | No aplica: no la usa ninguna pantalla ni acción |
| Evento de cambio de estado | lib/db/schema.ts:eventos | — | No aplica: el ERP no escribe `eventos` al cambiar de estado |
| Cronograma, gates de desarrollo y calidad | lib/data/actions/f3.ts (cabecera) | — | Fuera de producto (decisión del director) |
| Calidad, instalación y entrega | lib/data/actions/f5.ts (cabecera) | — | Fuera de producto (decisión del director). El historial de `entregado` que lee f5.ts:52 para garantía queda accesible con `seguimiento.consultar` |
| Artículos de bitácora | lib/db/schema.ts:bitacoraArticulos | — | No es seguimiento de proyecto (artículos públicos). Pendiente, asignar a portafolio/sitio |
| Tareas de producción | lib/db/schema.ts:tareasProduccion | — | Fuera de foco (taller) |

## Hallazgos del framework (para el orquestador)

1. **La confirmación traga los `ConflictoEstado` de `aplicar`.** `lib/ops/entidades/propuestas.ts` (`propuestasConfirmar`) atrapa `ConflictoEstado` y devuelve éxito con `sinCambios: true` y sin motivo. Un `aplicar` que rechaza por regla de negocio parece una confirmación sin efecto. Afecta a `qa.cotizacion_borrar` y `qa.cliente_borrar` (lib/ops/entidades/qa.ts, `aplicar`). Mitigación aplicada aquí: `seguimiento.estado_cambiar` lanza `EntradaInvalida` en `aplicar`, y el empleado recibe el motivo. Corrección de fondo pendiente de decisión (distinguir los errores de `aplicar` de los de estado de la propuesta).
2. **El adaptador buscaba la operación en el registro global.** `lib/ops/adaptadores/comun.ts` decidía si crear conversación con `OPERACIONES` global, mientras el ejecutor usa `nucleo.operaciones`. Una operación que el núcleo conoce y el registro global no lista recibía `conversacionId` vacío y su escritura fallaba. **Corregido** (una línea: usa `p.nucleo.operaciones ?? OPERACIONES`).
3. **Columnas del historial con nombre camelCase.** La migración 0000 crea `"estadoAnterior"` y `"estadoNuevo"` sin snake_case, mientras el resto de columnas sí lo usa. Las consultas SQL directas deben citarlas. No se cambió el esquema (zona del Supervisor).

## Verificación

- `lib/ops/__pruebas__/seguimiento-ia.integracion.ts`: 12 comprobaciones ok, `EXIT=0`, contenedor Postgres 18 propio, destruido al final.
- `lib/db/__pruebas__/reglas-cotizador.integracion.ts` (ejercita `actualizarEstadoProyectoAction`, que ahora usa la regla compartida): 41 comprobaciones ok, `EXIT=0`.
- Unitarias: `lib/data/transiciones-proyecto.test.ts` 9/9; `lib/data/proyecto-edicion.test.ts` 10 casos; `lib/cotizador/tarifas.test.ts` OK; `lib/ops/__pruebas__/mcp.test.ts` (adaptador) 15/15.
- `tsc` acotado a los archivos tocados y sus dependencias directas: sin errores. `eslint` sobre los archivos tocados: sin errores; los avisos de `core.ts` (imports sin uso ya existentes) no son de este cambio.
- No verificado: el cambio de estado desde la lista del cotizador en el navegador (no se desplegó ni se levantó la app para esta área).

## Pendiente de registro

- `lib/ops/registro.ts`: importar `OPERACIONES_SEGUIMIENTO` de `./entidades/seguimiento` y añadir `...OPERACIONES_SEGUIMIENTO` al array `OPERACIONES`.
- `lib/ops/dominios.ts`: importar `DOMINIO_SEGUIMIENTO` y añadir `seguimiento: DOMINIO_SEGUIMIENTO,` en el mismo objeto que `qa:`.
