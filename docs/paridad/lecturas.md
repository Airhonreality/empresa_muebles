# Paridad: lecturas de pantalla (área LECTURAS)

Orden del Supervisor (2026-12-19): todo lo que una pantalla lee, la IA lo puede leer por MCP con las mismas reglas del ERP. Este documento dice qué operación MCP cubre cada lectura del ERP y, cuando no aplica, por qué.

Código: `lib/modules/lecturas/pantallas.ts` (las lecturas, como funciones que reciben el ejecutor), `lib/ops/entidades/lecturas-ia.ts` (operaciones MCP, dominio `lecturas`). Prueba: `lib/ops/__pruebas__/lecturas-ia.integracion.ts`.

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/lecturas-proyecto.ts:obtenerSnapshotProyectoAction` | `lecturas.proyecto` | cubierta | Mismo snapshot que la pantalla de proyecto (función compartida `leerSnapshotProyecto`). Permiso `proyectos:leer`. Id inexistente: NO_ENCONTRADO en el MCP; la pantalla lo muestra vacío. Registra proyecto, cliente, espacios, obligaciones del proyecto y órdenes de compra. |
| `lib/data/actions/lecturas-proyecto-detalle.ts:obtenerSnapshotCalidadAction` | `lecturas.calidad` | cubierta | Proyecto, módulos, citaciones de calidad, verificaciones y reprocesos. Permiso `produccion:leer`. Id inexistente: NO_ENCONTRADO. |
| `lib/data/actions/lecturas-proyecto-detalle.ts:obtenerSnapshotDesarrolloAction` | `lecturas.desarrollo` | cubierta | Proyecto, esquemas, verificaciones y lista de materiales (BOM). Permiso `produccion:leer`. Id inexistente: NO_ENCONTRADO. |
| `lib/data/actions/lecturas-cotizador.ts:obtenerSnapshotCotizadorAction` | `lecturas.cotizador` (parámetro `cotizacionId`, que es el id del proyecto, igual que en `ficha.consultar`) | cubierta | Mismo snapshot del cotizador. Incluye los catálogos completos (clientes, parámetros, productos, acabados, proveedores) que carga la pantalla; para consultas pequeñas, usar `ficha.consultar` y las búsquedas. Permiso `cotizador:leer`. Id inexistente: NO_ENCONTRADO. |
| `lib/data/actions/lecturas-sesion.ts:obtenerUsuarioActualAction` | `lecturas.usuario_actual` | cubierta | Id, email, nombre y rol de la sesión con la que actúa la IA; no consulta la base. Permiso `erp:acceso`. |
| `lib/data/actions/public.ts:obtenerProyectosClienteAction` | `clientes.proyectos` (cotizaciones del cliente), `lecturas.proyecto` (espacios y obligaciones), `contrato.consultar` (contrato) | no aplica | Portal de cliente: la acción exige sesión de cliente (`cliente: true`), no un permiso de empleado. El empleado obtiene los mismos datos con esas tres operaciones. |
| `lib/data/actions/public.ts:obtenerProyectoClienteAction` | `lecturas.proyecto` (espacios, instalaciones, acta, módulos, obligaciones, comunicaciones), `contrato.consultar`, `finanzas.movimientos` (filtro de proyecto), `garantia.casos_listar` (filtro `proyectoId`), `propuesta_publica.versiones` | no aplica | Detalle del proyecto para el cliente, con sesión de cliente (`cliente: true`). El portal solo muestra las comunicaciones marcadas como visibles al cliente; el empleado ve todas. Cada parte tiene su lectura de empleado. |
| `lib/data/actions/public.ts:obtenerGarantiasClienteAction` | `clientes.proyectos` y, por cada cotización, `garantia.casos_listar` (filtro `proyectoId`) | no aplica | Garantías del cliente, con sesión de cliente (`cliente: true`). El empleado las lista por proyecto. |
| `lib/data/actions/longpoll.ts:longPollVersionAction` | ninguna (mecanismo de la UI) | no aplica | Espera en vivo con LISTEN/NOTIFY de Postgres para refrescar la pantalla cuando cambian los datos. El MCP responde bajo demanda: cada lectura ya devuelve el estado vigente. |
| `lib/data/actions/longpoll.ts:fetchVersionTokenAction` | ninguna (mecanismo de la UI) | no aplica | Token de versión que usa el long-poll de la UI para detectar cambios. El MCP lee el estado vigente en cada llamada, así que no lo necesita. |

## Decisiones

1. **Una sola lectura, dos caras.** Las consultas de los snapshots están en `lib/modules/lecturas/pantallas.ts`. Las acciones del ERP y las operaciones MCP llaman a esas mismas funciones. Comprobado contra el original (HEAD): 48 consultas `db.select` antes y 48 `ex.select` ahora, y ninguna tabla referenciada se perdió.
2. **`lecturas.cotizador` recibe `cotizacionId`.** Es el mismo vocabulario que `ficha.consultar`: el id de la cotización es el id del proyecto.
3. **Id inexistente: NO_ENCONTRADO.** Es una diferencia deliberada con la pantalla, que muestra vacío. La IA necesita distinguir "no existe" de "no tiene datos".
4. **Qué registra cada lectura** (para usar esos ids después): `lecturas.proyecto` registra proyecto, cliente, espacios, obligaciones del proyecto y órdenes de compra; `lecturas.cotizador` registra cotización, espacios, ítems y grupos; calidad y desarrollo registran el proyecto.
5. **Salida de los snapshots.** El esquema de salida es `unknown`: la forma la fija la función compartida, tipada por `ProyectoSnapshot`, `CotizadorSnapshot`, etc.

## Lo que hay que saber al usarlas

- Los snapshots son grandes, igual que en la pantalla. `lecturas.proyecto` trae las obligaciones pendientes de todos los proyectos y el catálogo completo de productos y cuentas, porque la pantalla también los carga. Solo se registran como ids usables las obligaciones del proyecto.
- Para consultas pequeñas, usar `ficha.consultar`, `contrato.consultar` o las búsquedas (`clientes.buscar`, `catalogo.productos_buscar`).

## Prueba

`lib/ops/__pruebas__/lecturas-ia.integracion.ts`: 9 casos ok, EXIT=0, sobre base efímera. Cubre los datos de la semilla, NO_ENCONTRADO, entrada estricta, procedencia (un id leído se acepta en `clientes.editar` y uno no leído se rechaza), permisos por operación, `lecturas.usuario_actual` y que ninguna lectura cambia datos de negocio.

No cubre las acciones del ERP por sí mismas (los envoltorios `protegerAccion`), porque no tienen prueba propia; su cambio es solo la delegación en el módulo compartido.

## Registro pendiente

Las operaciones no están todavía en `lib/ops/registro.ts` ni en `lib/ops/dominios.ts`. Lo registra el orquestador.
