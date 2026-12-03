# Integración del WIP de la carpeta principal en release/final

Base: `origin/dev` (08a5dcd4). Rama de integración: `release/final`. No se hizo push a `dev`.

Origen del WIP: `git diff HEAD` de `/home/airhon/Proyectos/empresa_muebles` (rama `dev` local, HEAD bd68007f, en `origin/dev`), más los archivos sin trackear (excepto `.infisical.json` y `runs/`).

Hallazgo previo: el WIP es una foto **anterior** a dev. Le faltan las migraciones WS-C/WS-D (fotos jsonb, `0042`–`0047`) y la zona horaria de `0048`. Aplicarlo con `git apply -3` revertiría trabajo ya en dev, y la prueba de `--check` con 3-way marcó conflictos en `catalogo/page.tsx`, `cotizador/[proyectoId]/page.tsx`, `core.ts` y `contracts.ts`. Por eso no se aplicó el parche completo. Se comparó archivo por archivo contra dev, y solo se portó lo que dev no tenía.

## Portado

| Elemento | Destino en release/final | Nota |
|---|---|---|
| `arnes/planes/decisiones_ejecucion_total.md` | nuevo | Documento del plan. |
| `arnes/planes/deuda_tecnica_plan_2026-11-30.md` | nuevo | Dev tiene `deuda_tecnica_2026-11-30.md`, otro documento; no se reemplaza. |
| `arnes/planes/plan_maestro_resolucion_conflictos.md` | nuevo | Documento del plan. |
| `arnes/planes/plan_mcp_axiomatico.md` | nuevo | Intención MCP. El código MCP ya existe en dev (`app/api/mcp/route.ts`, `app/api/asistente/tokens-mcp/route.ts`). |
| `arnes/planes/plan_t-200_capa_semantica.md` | nuevo | Plan de la capa semántica. Ver conflicto de ID abajo. |

## Ya presente en dev (idéntico, sin cambio)

| Elemento | Verificación |
|---|---|
| `arnes/lineas/modularizacion/` (4 archivos) | `cmp` idéntico. |
| `arnes/lineas/REGISTRO_LINEAS.md` | Idéntico. La fila `modularizacion` ya está en dev, después de la sección de reglas, fuera de la tabla. Formato no tocado. |
| `drizzle/v3/0039_plantillas_variantes_catalogo.sql` | Idéntica a `drizzle/v3/nuevas/0049_plantillas_variantes_catalogo.sql`. No se copió (instrucción). |

## Descartado y por qué

| Hunk del WIP | Decisión | Motivo |
|---|---|---|
| `arnes/tareas/t-200.json` | **No sobrescrito. Requiere decisión del Supervisor.** | Colisión de ID. Dev tiene `t-200` = "Desacoplar cargador de imágenes" (`en_ejecucion`, checkpoint aprobado, P5 pendiente). El WIP reutiliza `t-200` para "Capa semántica del asistente" (`aprobado_por_delegacion`). El REGISTRO dice que los IDs son un pool secuencial compartido. Sobrescribir borraría el registro de un checkpoint aprobado. |
| `lib/db/schema.ts` | Descartado | Los hunks de variantes (`nombreVariante`) y de `catalogoId` con su FK y check ya están en dev (mismas líneas). El resto del WIP (fotos jsonb, `timestamp withTimezone`) es anterior a `0042`–`0048`. |
| `lib/validacion/cotizador.ts` | Descartado (ya en dev) | `nombreVariante` y `catalogoId` ya están en los esquemas de plantilla. |
| `lib/data/contracts.ts` | Descartado | Las interfaces `DataStore.plantillas.listarVariantes` y el resto son del DataStore retirado. Los tipos de plantilla de dev derivan del schema. |
| `lib/data/drizzle-impl.ts`, `lib/data/mock-store.ts` | Descartado | DataStore retirado en dev (archivos inexistentes). Prohibido reintroducirlo. |
| `components/veta/PlantillaEditorModal.tsx` | Descartado | Reemplazado en dev por `components/cotizador/PlantillaEstanciaModal.tsx`. |
| `lib/data/actions/core.ts` | Descartado (funcionalidad ya en dev) | Dev tiene variantes en versión endurecida: `listarVariantesPlantillaAction`, `actualizarCabeceraPlantillaAction`, `crearVariantePlantillaAction`, `materializarPlantillaAction` que materializa todas las variantes, `guardarEspacioComoPlantillaAction` que guarda todas, `catalogoId` con lectura viva del producto, validación de ítems `exigirItemPlantillaValido`. El WIP no aporta nada de eso que dev no tenga. Lo exclusivo del WIP es `convertirGrupoAProductoAction`, que dev retiró a propósito (commit 589e5698), y la sanitización de fotos anterior a WS-C. No se reintroducen. |
| `app/erp/(modern)/catalogo/page.tsx` | Descartado (funcionalidad ya en dev) | Dev tiene la vista Productos/Plantillas, la agrupación por nombre (`agruparPlantillas`) y el alta/edición/eliminación de variantes, usando `PlantillaEstanciaModal` y `useEliminarPlantillaEspacioMutation`. |
| `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` | Descartado (funcionalidad ya en dev) | Dev tiene "Guardar como plantilla" en el encabezado del espacio (`useGuardarEspacioComoPlantillaMutation`). El WIP usaba `guardarEspacioComoPlantillaAction` directo, sin la capa de cola. |
| `.infisical.json` | Excluido | Configuración local de Infisical (instrucción). |
| `runs/` | Excluido | Datos de leads (instrucción). |

## Funcionalidades del WIP y dónde quedan accesibles en release/final

| Funcionalidad | Acceso |
|---|---|
| Variantes de plantilla | Catálogo, pestaña Plantillas: `app/erp/(modern)/catalogo/page.tsx`. Acciones en `lib/data/actions/core.ts`. |
| Materializar plantilla con todas sus variantes | `materializarPlantillaAction`, desde el cotizador (`useCotizadorQueries`). |
| Guardar espacio como plantilla | Botón del encabezado de espacio en `app/erp/(modern)/cotizador/[proyectoId]/page.tsx`. |
| Ítems de plantilla vinculados a catálogo | `catalogoId` en `lib/db/schema.ts`, `lib/validacion/cotizador.ts`, editor `components/cotizador/PlantillaEstanciaModal.tsx`. |
| Migración de variantes y catálogo | `drizzle/v3/nuevas/0049_plantillas_variantes_catalogo.sql`. |
| MCP | `app/api/mcp/route.ts`, `app/api/asistente/tokens-mcp/route.ts`. |
| t-200 capa semántica | Plan `arnes/planes/plan_t-200_capa_semantica.md`. Ledger pendiente de decisión (ver arriba). |

## Migraciones

No hace falta ninguna migración nueva. El WIP no trae SQL distinto de `0049`.
