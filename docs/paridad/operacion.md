# Paridad: área operación (garantía, pedidos web, compras, taller, tienda)

Orden del Supervisor (2026-12-19): la IA opera el ERP como lo hace una persona. Este documento compara cada acción de negocio del área con su operación MCP. Las operaciones están en `lib/ops/entidades/operacion-ia.ts`; la prueba es `lib/ops/__pruebas__/operacion-ia.integracion.ts` (27 comprobaciones, `EXIT=0`).

Las acciones del ERP se citan como `archivo:función`, con los archivos en `lib/data/actions/`.

## Resumen

| Concepto | Cantidad |
|---|---|
| Operaciones nuevas | 23: 15 escrituras y 8 lecturas |
| Escrituras del ERP del área cubiertas por operación nueva | 15 de 15: pedidos 3, garantía 7, órdenes de compra 2, acabados 3 |
| Escritura del ERP cubierta antes (`proveedores.crear`) | 1 |
| Pendientes del área (proveedores y cuentas bancarias) | 4 |
| Pendientes de otras áreas | 9: finanzas 7 (pago de caja, bancos, cuentas de cobro), ficha de proyecto 2 (documentos) |
| No existe en el ERP | herramientas (tabla sin acción ni pantalla), escritura de recepciones de material, cambio de estado de orden de trabajo |
| Fuera de producto (directiva) | gates de cronograma, calidad, instalación y entrega |

## Pedidos web

| Acción ERP | Operación MCP | Estado y reglas |
|---|---|---|
| `f5.ts:crearPedidoWebAction` | `pedidos.crear` | Cubierta. MCP: total mayor que cero. El pedido nace en `nuevo`. |
| `f5.ts:actualizarEstadoPedidoWebAction` | `pedidos.cambiar_estado` | Cubierta con límite. El ERP acepta cualquier texto; el MCP acepta solo `nuevo` o `pendiente`, y no cambia un pedido enganchado. |
| `f5.ts:engancharPedidoWebAction` | `pedidos.enganchar` | Cubierta. Repetir el mismo enganche no crea otra orden. Enganchar a otro proyecto se rechaza. |
| `lecturas-clientes.ts:obtenerSnapshotClientesAction` (lee `pedidosWeb`) | `pedidos.listar` | Lectura cubierta. Permiso MCP `comercial:leer`; el ERP usa `clientes:leer`. |

## Garantía

| Acción ERP | Operación MCP | Estado y reglas |
|---|---|---|
| `f5.ts:reportarCasoGarantiaAction` | `garantia.caso_reportar` | Cubierta. El ERP exige proyecto entregado y hasta 5 fotos. El MCP exige proyecto entregado y descripción no vacía (el ERP no valida la descripción), acepta hasta 5 fotos sin repetir (cada una de `archivos.subir` con destino `garantia_foto`) y calcula la garantía contractual con la misma regla. La pantalla de garantía todavía no sube fotos (TODO de R2 en `reportar-garantia-modal.tsx`, que envía una lista vacía): por la pantalla las fotos no llegan, y por el MCP sí. `garantia.caso_consultar` las devuelve. |
| `f5.ts:diagnosticarCasoGarantiaAction` | `garantia.caso_diagnosticar` | Cubierta. MCP: diagnóstico no vacío. Un caso cerrado no admite cambios. |
| `f5.ts:crearOrdenReparacionAction` | `garantia.orden_reparacion_crear` | Cubierta. Crea la orden de trabajo de garantía y pasa el caso a `en_reparacion`. MCP: no abre una segunda reparación. |
| `f5.ts:dispararReprocesoGarantiaAction` | `garantia.reproceso_disparar` | Cubierta. Fuera de garantía contractual se rechaza, como en el ERP. MCP: no dispara si el caso ya está en reparación. |
| `f5.ts:resolverCasoGarantiaAction` | `garantia.caso_resolver` | Cubierta. MCP: exige diagnóstico previo (estado `diagnosticado` o `en_reparacion`). |
| `f5.ts:cerrarCasoGarantiaAction` | `garantia.caso_cerrar` | Cubierta. MCP: solo cierra un caso resuelto; cerrado es final. |
| `f5.ts:agendarCitaGarantiaAction` | `garantia.cita_agendar` | Cubierta. El ERP recibe `proyectoId` y `fecha` como datos independientes. El MCP toma el proyecto del caso y exige fecha `AAAA-MM-DD`. |
| `lecturas-garantia.ts:obtenerSnapshotGarantiaAction` | `garantia.casos_listar`, `garantia.caso_consultar` | Lectura parcial: casos. Las citas se crean con `garantia.cita_agendar`; no tienen lectura propia por MCP. |

## Compras y gates de caja

| Acción ERP | Operación MCP | Estado y reglas |
|---|---|---|
| `f6.ts:crearOrdenCompraAction` | `compras.oc_crear` | Cubierta. Crea la orden en `solicitada` y su obligación de pago en la misma transacción. MCP: monto mayor que cero, anticipo no mayor que el total, mecánica de pago válida. |
| `f6.ts:actualizarEstadoOrdenCompraAction` | `compras.oc_cambiar_estado` | Cubierta con límite. El ERP acepta cualquier valor del enum, incluido `pagada`. El MCP no fija `pagada` (lo marca el pago de caja) y una orden pagada no cambia. |
| `lecturas-compras.ts:obtenerSnapshotComprasAction` | `compras.oc_listar`, `compras.oc_consultar`, `compras.gates_caja_listar` | Lectura parcial: órdenes, obligación, ítems, recepciones y gates de caja. |
| `f6.ts:crearProveedorAction` | `proveedores.crear` (existente) | Cubierta antes de esta ronda. |
| `f6.ts:actualizarProveedorAction` | `proveedores.editar` | Cubierta (ver catalogo-clientes.md). |
| `f6.ts:crearProveedorCuentaBancariaAction`, `f6.ts:actualizarProveedorCuentaBancariaAction`, `f6.ts:eliminarProveedorCuentaBancariaAction` | — | Pendientes (compras): las cuentas bancarias del proveedor no están expuestas por MCP todavía. |
| `f6.ts:autorizarPagoCajaAction` | — | Fuera del área (finanzas): mueve saldo y obligaciones. El gate bloqueado sí se lee con `compras.gates_caja_listar`. |
| `f6.ts:crearBancoAction` | — | Fuera del área (finanzas). |

## Tienda: catálogo de acabados

| Acción ERP | Operación MCP | Estado y reglas |
|---|---|---|
| `f7-tienda.ts:crearCatalogoAcabadoAction` | `tienda.acabado_crear` | Cubierta. MCP: nombre no vacío y color `#RRGGBB`. |
| `f7-tienda.ts:actualizarCatalogoAcabadoAction` | `tienda.acabado_actualizar` | Cubierta. MCP: cambia solo los campos indicados; sin campos, rechaza. |
| `f7-tienda.ts:eliminarCatalogoAcabadoAction` | `tienda.acabado_eliminar` | Cubierta. El ERP devuelve `false` si el acabado está en uso. El MCP rechaza con `ConflictoEstado` y revisa productos, muestras y espacios. |
| `lecturas-catalogo.ts:obtenerAcabadosCatalogoAction` | `tienda.acabados_listar` | Lectura cubierta. Permiso MCP `tienda:leer`; el ERP usa `catalogo:leer`. |
| `f7-tienda.ts:crearDocumentoProyectoAction`, `f7-tienda.ts:eliminarDocumentoProyectoAction` | — | Fuera del área (ficha de proyecto). |
| `f7-tienda.ts:crearCuentaCobroProveedorAction`, `f7-tienda.ts:vincularOcCuentaCobroAction`, `f7-tienda.ts:adjuntarFacturaCuentaCobroAction`, `f7-tienda.ts:marcarPagadaCuentaCobroAction`, `f7-tienda.ts:anularCuentaCobroAction` | — | Fuera del área (finanzas: cobros). |

Otras acciones de finanzas (movimientos manuales, cuentas financieras, pago de obligaciones) no son del área y no se listan aquí.

## Taller, herramientas y recepciones

| Elemento | Operación MCP | Estado |
|---|---|---|
| Órdenes de trabajo (`ordenes_trabajo`) | `taller.ordenes_listar` | Lectura cubierta. Se crean al enganchar un pedido (`f5.ts:engancharPedidoWebAction`) y al abrir una reparación de garantía (`f5.ts:crearOrdenReparacionAction`). Ninguna acción del ERP cambia su estado. |
| Herramientas (`herramientas`) | — | Ninguna acción ni pantalla del ERP usa la tabla. Pendiente de definición con el Supervisor. |
| Recepciones de material (`recepciones_material`) | Se leen dentro de `compras.oc_consultar` | No hay escritura en el ERP. |

## Reglas que agrega el MCP

El ERP no valida algunas transiciones. Donde la operación las agrega, su descripción lo dice con "MCP:".

1. **Garantía.** Un caso cerrado es final. Resolver exige diagnóstico y cerrar exige resuelto. Solo una reparación activa por caso (orden o reproceso). Descripción y diagnóstico no vacíos.
2. **Cita.** Fecha `AAAA-MM-DD`; el proyecto sale del caso.
3. **Pedido web.** Total mayor que cero. `enganchado` solo lo pone `pedidos.enganchar`, y un pedido enganchado no cambia de estado. Enganchar dos veces al mismo proyecto no duplica la orden.
4. **Orden de compra.** Monto mayor que cero y anticipo no mayor que el total. `pagada` solo la marca el pago de caja, y una orden pagada no cambia.
5. **Acabado.** Nombre no vacío, color `#RRGGBB`, y no se elimina uno en uso.
6. **Códigos.** El ERP genera `OC-${Date.now()}` y `OT-${Date.now()}`. El MCP añade un sufijo aleatorio, para que dos órdenes creadas en el mismo milisegundo no colisionen.

## Preguntas abiertas para el Supervisor

- ¿El ERP debe adoptar las mismas reglas de transición? Hoy el MCP tiene más reglas que la pantalla.
- Estados válidos de pedido web: el ERP acepta texto libre; el MCP acepta `nuevo` y `pendiente`.
- Fotos de garantía: el ERP acepta hasta 5; el MCP todavía no las recibe. Canal decidido: `archivos.subir`. Falta el destino de garantía y el campo de fotos en `garantia.caso_reportar`.
- Herramientas: sin pantalla ni acción. ¿Deben existir?
- Permisos: el MCP usa `comercial:leer` (pedidos) y `tienda:leer` (acabados); el ERP usa `clientes:leer` y `catalogo:leer`. ¿Cuál es el permiso correcto?

## Integración pendiente (orquestador)

- `lib/ops/registro.ts`: agregar `import { OPERACIONES_OPERACION_IA } from './entidades/operacion-ia'` y `...OPERACIONES_OPERACION_IA,` dentro de `Object.freeze([...])` (línea 24).
- `lib/ops/dominios.ts`: agregar `import { DOMINIO_OPERACION_IA } from './entidades/operacion-ia'` y `...DOMINIO_OPERACION_IA,` dentro de `DESCRIPCION_DOMINIOS` (línea 7).
- `lib/ops/procedencia.ts`: ya están añadidas las claves `proyectos`, `casos_garantia`, `pedidos_web`, `ordenes_trabajo`, `acabados` y el extractor `campoOpcional`. `ordenes_compra` la declara finanzas y se reutiliza.
- Prueba HTTP del MCP: pendiente. El adaptador HTTP lee el registro, así que solo es posible después de integrar `registro.ts`. La prueba actual ejerce el núcleo (`ejecutar`) con las operaciones inyectadas.
