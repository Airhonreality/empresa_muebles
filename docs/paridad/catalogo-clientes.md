# Paridad ERP ↔ MCP: catálogo, clientes, proveedores y parámetros

Área: `lib/ops/entidades/catalogo-ia.ts` (operaciones nuevas) y las ya existentes en `clientes.ts`, `proveedores.ts`,
`productos.ts`, `catalogo.ts`. Prueba: `lib/ops/__pruebas__/catalogo-ia.integracion.ts` (27 comprobaciones por MCP real,
base efímera con migraciones reales).

Leyenda: **cubierta** = la IA hace lo mismo que la pantalla, con las mismas reglas · **parcial** = hace una parte ·
**pendiente** = no está en el MCP, con el motivo · **no aplica** = el ERP no tiene esa acción.

## Clientes

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/core.ts:crearClienteAction` | `clientes.crear` (existente) | cubierta | Documento único (regla compartida `clientes-reglas.ts`). |
| `lib/data/actions/core.ts:actualizarClienteAction` | `clientes.editar` (nuevo) | cubierta | Mismas reglas: documento no repetido (bloqueo de transacción, el propio cliente excluido), nombre no vacío. Vacío borra el dato. Correo validado. |
| `lib/data/actions/lecturas-clientes.ts:obtenerSnapshotClientesAction` (lista de clientes) | `clientes.buscar` · `clientes.consultar` (existentes) | cubierta | Sin texto, clientes.buscar lista todos en orden estable y pagina con desde (total indica cuántos hay). El resto del snapshot (proyectos, pedidos, contratos) lo cubren sus operaciones. |
| `lib/data/actions/lecturas-clientes.ts` (proyectos del cliente, pantalla de detalle) | `clientes.proyectos` (nuevo) | cubierta | Devuelve sus cotizaciones y las deja disponibles para `cotizacion.consultar`. |
| `lib/data/actions/lecturas-clientes.ts` (pedidos, obligaciones, contratos, leads, eventos del cliente) | — | pendiente | Son de otras áreas (pedidos-web, finanzas, contratos, comercial). |
| Eliminar cliente | — | no aplica | El ERP no tiene esa acción. Solo existe `qa.cliente_borrar` para datos de prueba. |

## Catálogo de productos

| Acción ERP | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `core.ts:crearProductoCatalogoAction` | `catalogo.producto_crear` (existente, solo admin) | parcial | Cubre descripción, unidad, categoría, tipo, precios, stock, publicación (exige imagen), imágenes (la primera es la principal), ficha técnica y campos personalizados. No cubre el proveedor en el alta: se asigna con `catalogo.producto_proveedor`, un paso más que exige haber buscado el proveedor antes. |
| `core.ts:actualizarProductoCatalogoAction` (precios, datos, stock, publicación, tipo, imágenes, ficha técnica, campos personalizados) | `catalogo.producto_editar` (nuevo, solo admin) | cubierta | Reglas de `productos-reglas.ts`: precio público > 0, precio directo ≤ público, stock ≥ 0, la imagen principal sin texto alternativo ni pie, ninguna imagen repetida, y publicar exige precio e imagen. Valida el estado final, no solo el parche. Imágenes, ficha técnica y campos personalizados reemplazan la lista completa; omitirlos no cambia nada. SKU inmutable. Cotizaciones hechas no cambian (comprobado). El proveedor se cambia con `catalogo.producto_proveedor` y `catalogo.producto_quitar_proveedor`. |
| `core.ts:actualizarProductoCatalogoAction` (modelo 3D) | — | no aplica | La pantalla no tiene campo para el modelo 3D y ninguna pantalla lo envía: ninguna persona puede editarlo, así que la IA tampoco. Decisión pendiente de confirmar por el Supervisor. Si se agrega el campo a la pantalla, esta fila pasa a pendiente. |
| `core.ts:eliminarProductoCatalogoAction` (anulación lógica) | `catalogo.producto_anular` (nuevo, solo admin) | cubierta | Anular dos veces se rechaza. No bloquea si el producto está en cotizaciones (igual que la UI). |
| Reactivar un producto anulado | — | pendiente | No está expuesto en el MCP. |
| Asignar proveedor a un producto (campo `proveedorId`) | `catalogo.producto_proveedor` y `catalogo.producto_quitar_proveedor` (nuevos, solo admin) | cubierta | Cada id viene de su búsqueda reciente (procedencia de `productos` y `proveedores`). |
| `obtenerSnapshotCatalogoAction` (lista del catálogo) | `catalogo.productos_buscar` · `catalogo.producto_consultar` (nuevo) | parcial | Sin texto, lista en orden estable y pagina con desde, pero solo los vigentes con precio público: los productos sin precio no aparecen en el listado (no se pueden cotizar) y se consultan por id. Consultar devuelve precio, stock, proveedor, publicación, imagen y anulación. |
| `obtenerSnapshotCatalogoAction` (`productosTienda`, `productosTiendaComponentes`) | — | pendiente | Es el área de tienda / pedidos-web. |
| `core.ts:crearPlantillaEspacioAction` | `catalogo.plantilla_crear` | cubierta | Catálogo arquitectónico: el detalle de todas las plantillas está en `equipo-catalogos.md`. |
| `lecturas-catalogo.ts:obtenerAcabadosCatalogoAction` | `tienda.acabados_listar` | cubierta | Lectura con permiso MCP `tienda:leer` (el ERP usa `catalogo:leer`; ver operacion.md). |
| `atributos-tecnicos.ts` | — | pendiente | Área equipo-catálogos. |

## Proveedores

| Acción ERP (`lib/data/actions/f6.ts`) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `crearProveedorAction` | `proveedores.crear` (existente) | parcial | Cubre nombre, NIT, categoría, contacto, correo, teléfono comercial y ciudad. El resto se completa con `proveedores.editar`. |
| `actualizarProveedorAction` | `proveedores.editar` (nuevo) | cubierta | Todos los campos de la acción. Nombre no vacío, días de entrega entre 0 y 365, flete con precio válido. Vacío borra el dato. |
| `crearProveedorCuentaBancariaAction` (`f6.ts`) | `proveedores.cuenta_banco_crear` (nuevo, `compras:escribir`) | cubierta | Misma regla que la pantalla, en `lib/modules/compras/cuentas-bancarias-proveedor.ts`, que usan la pantalla y el MCP: una sola cuenta principal por proveedor. El MCP valida además lo que pide cada tipo (banco, Nequi, Daviplata, Bre-B, otro) con los mensajes del modal, y que el banco exista y esté activo. La pantalla sigue validando eso solo en el modal. |
| `actualizarProveedorCuentaBancariaAction` | `proveedores.cuenta_banco_actualizar` (nuevo, `compras:escribir`) | cubierta | Cambia solo los campos indicados; vacío borra el dato. Valida la cuenta resultante, no solo el parche. Su id viene de `proveedores.cuentas_listar`. |
| `eliminarProveedorCuentaBancariaAction` | `proveedores.cuenta_banco_eliminar` (nuevo, `compras:escribir`) | cubierta | Borrado definitivo, igual que la pantalla. No impide borrar la principal; la propuesta lo avisa. |
| Cuentas del proveedor en su pantalla (lectura) | `proveedores.cuentas_listar` (nuevo, `compras:leer`) | cubierta | Principal primero, con el banco por nombre. Números, llaves y documento del titular salen enmascarados (últimos 4 caracteres), como en el listado de la pantalla. |
| Lectura de proveedor (`proveedores.buscar`, `proveedores.consultar`) | existentes | cubierta | No incluyen sus cuentas: se leen con `proveedores.cuentas_listar`. |

## Parámetros del sistema

| Acción ERP | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `core.ts:actualizarParametroAction`, usada desde `finanzas/parametros` | `parametros.fijar` (nuevo, `sistema:escribir`) | cubierta | Solo las 13 claves que la pantalla cambia: tarifas por hora por rol y arriendo (pesos enteros, misma regla que la pantalla), días hábiles por mes (1–31), tipo de costo, y los porcentajes de diseño 3D, hora extra, umbrales y comisiones. Sin cambio se rechaza. Clave no editable se rechaza. |
| Historial de cambios de parámetros (tabla `parametros_historial`) | `parametros.fijar` lo escribe en la misma transacción | cubierta (MCP) | **Diferencia a corregir:** la acción de la UI no escribe historial. Propuesta: que `actualizarParametroAction` llame a `fijarParametro` de `catalogo-ia.ts` para que ambas vías dejen historial. No se tocó `core.ts` por ser de otra área. |
| `actualizarParametroAction`, rama que crea una clave nueva | — | no expuesto | Decisión: el asistente no crea claves del sistema. |
| Lectura de parámetros (`obtenerSnapshot` de finanzas) | `parametros.buscar` · `parametros.consultar` (nuevos, `sistema:leer`) | cubierta | Indica si cada parámetro es editable desde el asistente. |
| Parámetros fuera de la pantalla (transiciones de proyecto, SLA, leads, condiciones, alertas) | — | no expuesto | Los gobiernan sus propias pantallas. Se pueden leer con `parametros.buscar`, no cambiar. |

## Permisos y reglas transversales

- Solo administración: `catalogo.producto_crear`, `catalogo.producto_editar`, `catalogo.producto_anular`,
  `catalogo.producto_proveedor`, `catalogo.producto_quitar_proveedor`. Es la misma decisión del director que ya regía
  para el alta de productos, extendida a cualquier cambio que afecte precios.
- Parámetros: `sistema:leer` y `sistema:escribir` (admin y desarrollador), como en la acción de la UI.
- Proveedores y sus cuentas bancarias: `compras:leer` y `compras:escribir`, como en la pantalla.
- Toda escritura pasa por propuesta y confirmación. Cada id usado en una escritura debe venir de una búsqueda reciente
  del mismo usuario (60 minutos).

## Pendientes de esta área, en orden de impacto

1. Imagen, galería, ficha técnica y modelo 3D de producto: la subida ya la hace `archivos.subir`; falta la operación que guarda esas URLs en el producto.
2. Usar `fijarParametro` desde `actualizarParametroAction` para que la UI también deje historial (cambio en `core.ts`, otra área).
3. Reactivar producto anulado y tipo de producto.
