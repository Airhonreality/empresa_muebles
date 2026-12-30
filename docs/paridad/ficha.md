# Paridad: ficha del proyecto y cotizador (área FICHA)

Orden del Supervisor (2026-12-19): todo lo que un humano hace en la ficha de una cotización lo puede hacer la IA por MCP, con las mismas reglas del ERP. Este documento dice qué operación MCP cubre cada acción del ERP, qué queda fuera y por qué.

Código: `lib/ops/entidades/ficha.ts` (`OPERACIONES_FICHA`, `DOMINIO_FICHA`). Reglas compartidas con el ERP: `lib/cotizador/*`. Prueba: `lib/ops/__pruebas__/ficha.integracion.ts`.

**Estado (2026-12-29):** 32 operaciones (se añadió `ficha.item_libre_agregar`; `ficha.item_actualizar` cambia precio y producto; `ficha.grupo_actualizar` cambia el estado del grupo). Queda fuera de la ficha una sola acción: `eliminarProyectoAction` (borrar una cotización real es una decisión del Supervisor; ver la tabla "Estado de las acciones que la matriz lee"). El hallazgo del adaptador MCP que recortaba las lecturas en silencio quedó corregido en esta entrega (ver "Hallazgos fuera de esta área", punto 1).

## Cómo la IA usa el área

1. `ficha.consultar` con el `cotizacionId` devuelve la ficha (datos, cliente, parámetros, condiciones, espacios con jornadas, artefactos y acabados, grupos, ítems (en cada uno, los campos vacíos no aparecen), documentos y totales con mano de obra). Si la respuesta trae `_recortes.items`, sigue con `itemsDesde` (ítems ya recibidos) hasta llegar a `itemsTotal`. Sus ids quedan vigentes 60 minutos para las escrituras. **Atención:** en cotizaciones grandes el adaptador MCP recorta las listas (ver Hallazgos, punto 1).
2. Cada escritura se propone con `ejecutar` y se aplica con `propuestas.confirmar`. La propuesta valida todo lo que puede validar sin escribir (reglas del ERP, existencia, procedencia) y devuelve un resumen legible.
3. Los ids nuevos (un espacio recién creado, un ítem nuevo) no se usan directamente: se vuelve a leer la ficha con `ficha.consultar`, que los deja vigentes.

## Operaciones (32)

Todas en el dominio `ficha`, disponibles en `mcp` y `chat`.

| Operación | Tipo | Permiso | Consume | Produce |
|---|---|---|---|---|
| `ficha.consultar` | lectura | `cotizador:leer` | — | cotizaciones, clientes, espacios, grupos, items, productos, artefactos, acabados, documentos |
| `ficha.crear` | escritura | `proyectos:escribir` | — | — |
| `ficha.datos_actualizar` | escritura | `proyectos:escribir` | cotizaciones | — |
| `ficha.cliente_asignar` | escritura | `proyectos:escribir` | cotizaciones, clientes | — |
| `ficha.verificador_fijar` | escritura | `proyectos:escribir` | cotizaciones, personas | solo un comercial activo |
| `ficha.parametros_financieros_actualizar` | escritura | `finanzas:escribir` | cotizaciones | — |
| `ficha.condiciones_guardar` | escritura | `cotizador:escribir` | cotizaciones | — |
| `ficha.jornadas_fijar` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.espacio_crear` | escritura | `proyectos:escribir` | cotizaciones | — |
| `ficha.espacio_actualizar` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.variante_activar` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.espacio_eliminar` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.espacio_duplicar` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.espacio_acabados_fijar` | escritura | `proyectos:escribir` | espacios, acabados | — |
| `ficha.espacio_desde_plantilla` | escritura | `cotizador:escribir` | plantillas, cotizaciones | — |
| `ficha.espacio_guardar_plantilla` | escritura | `catalogo:escribir` | espacios | — |
| `ficha.artefacto_crear` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.artefacto_actualizar` | escritura | `proyectos:escribir` | artefactos | — |
| `ficha.item_agregar` | escritura | `proyectos:escribir` | espacios, productos | — |
| `ficha.item_libre_agregar` | escritura | `proyectos:escribir` | espacios, grupos | — |
| `ficha.item_actualizar` | escritura | `proyectos:escribir` | items, productos | — |
| `ficha.item_eliminar` | escritura | `proyectos:escribir` | items | — |
| `ficha.item_mover_a_grupo` | escritura | `proyectos:escribir` | items, grupos | — |
| `ficha.grupo_crear` | escritura | `proyectos:escribir` | espacios | — |
| `ficha.subgrupo_crear` | escritura | `proyectos:escribir` | grupos | — |
| `ficha.grupo_actualizar` | escritura | `proyectos:escribir` | grupos | — |
| `ficha.grupo_eliminar` | escritura | `proyectos:escribir` | grupos | — |
| `ficha.grupo_duplicar` | escritura | `proyectos:escribir` | grupos | — |
| `ficha.grupo_descripcion_consultar` | lectura | `proyectos:leer` | — | — |
| `ficha.grupo_descripcion_actualizar` | escritura | `proyectos:escribir` | grupos | — |
| `ficha.documento_crear` | escritura | `proyectos:escribir` | cotizaciones | — |
| `ficha.documento_eliminar` | escritura | `proyectos:escribir` | documentos | — |

`ficha.crear` tiene `reintentaCodigoRepetido: true`: si al aplicar choca el código único (error `23505`), la escritura vuelve a intentarlo con el siguiente número, así dos altas seguidas no fallan (`lib/ops/escrituras.ts`).

## Reglas compartidas (una sola ruta para ERP y MCP)

Las Server Actions de `lib/data/actions/core.ts`, `condiciones-comerciales.ts` y `f7-tienda.ts` delegan en estas funciones, sin cambiar su lógica:

| Módulo | Qué contiene |
|---|---|
| `lib/cotizador/espacios.ts` | crear, editar, jornadas, activar variante, duplicar y eliminar espacio (con la regla de BOM y módulos) |
| `lib/cotizador/items.ts` | crear, editar y eliminar ítem (anulado si hay contrato o BOM, borrado en borrador) |
| `lib/cotizador/grupos.ts` | crear, editar, eliminar y duplicar grupo (la copia lleva "(copia)", ítems nuevos y la descripción) |
| `lib/cotizador/acabados.ts` | acabados de un espacio: reemplazo completo, en orden |
| `lib/cotizador/artefactos.ts` | crear y editar artefacto del espacio, con sus fotos y archivos (lista completa; los archivos se filtran con `archivosAceptadosDelBucket`, lib/r2/bucket.ts) |
| `lib/cotizador/descripcion-grupo.ts` | descripción de un grupo: leer y escribir (sin fotos) |
| `lib/cotizador/documentos.ts` | documento del proyecto con enlaces ya subidos, y su borrado |
| `lib/cotizador/plantillas-espacio.ts` | guardar un espacio como plantilla y materializar una plantilla en la cotización |
| `lib/cotizador/plantilla-items.ts`, `plantilla-nombre.ts` | reglas de ítems de plantilla y de nombre único (existentes; las usa el área de catálogos) |
| `lib/cotizador/proyectos.ts` | valores de una cotización nueva y edición de datos maestros (lista blanca de campos) |
| `lib/cotizador/parametros-financieros.ts` | IVA, garantía, costos, imprevistos, descuento (no supera el subtotal) y ajuste, con auditoría |
| `lib/cotizador/condiciones.ts` | condiciones comerciales (la regla de abonos que suman 100 es la de `lib/propuesta`) |
| `lib/cotizador/subtotal-conceptos.ts` | subtotal de conceptos para validar el descuento (incluye mano de obra) |
| `lib/cotizador/fotos.ts` | normalización de fotos guardadas |
| `lib/cotizador/conexion.ts` | tipo de conexión (base o transacción) |

## Paridad ERP → MCP

Referencias: líneas de `lib/data/actions/core.ts` (y `condiciones-comerciales.ts`, `f7-tienda.ts`) a 2026-12-19; pueden moverse si otras áreas editan esos archivos.

| Acción del ERP | Qué hace | Cobertura por MCP |
|---|---|---|
| `crearProyectoAction` (core.ts:191) | crea una cotización vacía | `ficha.crear` |
| `actualizarProyectoAction` (core.ts:184) | datos maestros y cliente | `ficha.datos_actualizar`, `ficha.cliente_asignar` |
| `actualizarParametrosFinancierosAction` (core.ts:158) | IVA, garantía, costos, imprevistos, descuento, ajuste | `ficha.parametros_financieros_actualizar` |
| `guardarCondicionesComercialesAction` (condiciones-comerciales.ts:22) | garantía, entrega y abonos | `ficha.condiciones_guardar` |
| `obtenerParametrosCondicionesAction` (condiciones-comerciales.ts:33) | lectura de condiciones | `ficha.consultar` (incluye `condicionesComerciales`) |
| `crearEspacioAction` (core.ts:278) | agrega un espacio | `ficha.espacio_crear` |
| `actualizarJornadasAction` (core.ts:282) | jornadas de mano de obra por espacio | `ficha.jornadas_fijar` |
| `actualizarEspacioAction` (core.ts:289) | nombre, variante, tipo, descripción, visibilidad, fotos del espacio, diseño y referencia | `ficha.espacio_actualizar` (fotos con url, alt, pie y valores; la variante activa se cambia con `ficha.variante_activar`, que es lo que hace la pantalla) |
| `duplicarEspacioAction` (core.ts:296) | duplica espacio o variante | `ficha.espacio_duplicar` |
| `marcarActivaEspacioAction` (core.ts:300) | activa la variante del espacio | `ficha.variante_activar` |
| `eliminarEspacioAction` (core.ts:386) | elimina espacio con sus ítems | `ficha.espacio_eliminar` |
| `crearItemAction` (core.ts:304) | agrega un producto a un espacio, con foto propia opcional | `ficha.item_agregar` (precio del catálogo). Ítem libre, con nombre y precio propios y sin producto de catálogo: `ficha.item_libre_agregar` |
| `actualizarItemAction` (core.ts:308) | cantidad, comentario, nombre, foto propia, ficha técnica (marca, referencia, color, dimensiones, acabado, espesor), campos personalizados, jornadas (desarrollo técnico, ensamblaje en taller, instalación en obra), referencial (con su fuente y su grupo), precio y producto de catálogo | `ficha.item_actualizar` (precio y producto; al cambiar de producto, nombre vacío y precio del catálogo salvo que se envíe precio) |
| `eliminarItemAction` (core.ts:315) | quita un ítem | `ficha.item_eliminar` |
| `crearGrupoItemAction` (core.ts:323) | grupo de ítems | `ficha.grupo_crear`, `ficha.subgrupo_crear` |
| `actualizarGrupoItemAction` (core.ts:327) | nombre, orden, jornadas del grupo y estado (temporal o permanente) | `ficha.grupo_actualizar`. El cambio de padre no se expone: no hay pantalla para ello y no hay validación de ciclos |
| `eliminarGrupoItemAction` (core.ts:340) | elimina grupo (no si tiene subgrupos) | `ficha.grupo_eliminar` |
| mover un ítem a un grupo (en la ficha) | cambia el grupo del ítem | `ficha.item_mover_a_grupo` |
| `duplicarGrupoAction` (core.ts:349) | copia un grupo con sus ítems y su descripción | `ficha.grupo_duplicar` |
| `reemplazarAcabadosEspacioAction` (core.ts:364) | acabados del espacio, con su uso | `ficha.espacio_acabados_fijar` (solo acabados que devolvió `tienda.acabados_listar`; lista vacía quita todos) |
| `crearArtefactoAction` (core.ts:390) | artefacto del espacio (determinante, electrodoméstico, bloqueante, obra civil, servicio de tercero) | `ficha.artefacto_crear` con fotos y archivos (PDF, DWG, DXF, Word, Excel, ZIP e imágenes: los formatos del selector del ERP) |
| `actualizarArtefactoAction` (core.ts:395) | edita un artefacto | `ficha.artefacto_actualizar` con fotos y archivos (PDF, DWG, DXF, Word, Excel, ZIP e imágenes: los formatos del selector del ERP) |
| `obtenerContenedorDescriptivoGrupoAction` (core.ts:544) | descripción de un grupo | `ficha.grupo_descripcion_consultar` — parcial: sin fotos |
| `actualizarContenedorDescriptivoGrupoAction` (core.ts:551) | descripción y fotos de un grupo | `ficha.grupo_descripcion_actualizar` — parcial: sin fotos |
| `crearDocumentoProyectoAction` (f7-tienda.ts:13) | documento del proyecto (enlace) | `ficha.documento_crear` — parcial: solo enlaces ya subidos, no archivos |
| `eliminarDocumentoProyectoAction` (f7-tienda.ts:18) | quita un documento del proyecto | `ficha.documento_eliminar` |
| `materializarPlantillaAction` (core.ts:846) | crea espacios desde una plantilla en la cotización | `ficha.espacio_desde_plantilla` |
| `guardarEspacioComoPlantillaAction` (core.ts:836) | espacio → plantilla | `ficha.espacio_guardar_plantilla` |
| `actualizarVerificadorAction` (core.ts:170) | verificador de la cotización (comercial activo) | `ficha.verificador_fijar` (personaId de `equipo.personas_buscar`); regla en `fijarVerificadorEn` |
| `eliminarProyectoAction` (core.ts:58) | borra una cotización | **pendiente**: destructiva; decisión del Supervisor (`qa.cotizacion_borrar` solo borra datos `QA-IA-`) |
| Subida de fotos (R2) en espacios, artefactos e ítems | imágenes | **espacios: guardado hecho** (`ficha.espacio_actualizar`). **Artefactos: guardado hecho** (`ficha.artefacto_crear` y `ficha.artefacto_actualizar`, con fotos y archivos en los formatos del selector del ERP). **Ítems: guardado hecho** (`ficha.item_agregar` y `ficha.item_actualizar`, una sola foto, destino `item_imagen`, como en el ERP; `null` la quita). Se eligió subida directa y validada en lugar de URL firmada. Grupos y documentos no tienen destino todavía. |
| Jornadas por ítem (`items_variante.jornadas*`) | jornadas por línea | **expuesto en `ficha.item_actualizar`, pero no suman al total**: la mano de obra del total (`lib/cotizador/totales-servidor.ts`, `calcularResumenCostos`) solo cuenta las jornadas de espacio y de grupo, no las de ítem. Cambiar eso es una decisión pendiente del Supervisor; no se cambió en esta entrega |

Acciones de la ficha que cubren otras áreas (no se duplican aquí):

| Acción | Operación MCP |
|---|---|
| `actualizarEstadoProyectoAction` (core.ts:51) | `seguimiento.estado_cambiar` |
| `crearNotaReunionAction` (core.ts:517) | `seguimiento.nota_crear` |
| `crearClienteAction` / `actualizarClienteAction` (core.ts:239, 260) | `clientes.crear`, `clientes.editar` |
| `actualizarParametroAction` (core.ts:478) | `parametros.fijar` |
| plantillas de espacio, grupo e ítem | área de equipo y catálogos (`equipo-catalogos.md`) |

## Decisiones tomadas (para el Supervisor)

- **Eliminar un espacio con contrato:** el ERP no lo bloquea (ni la acción ni la mutación de la pantalla). La operación MCP replica esa paridad. Recomendación: que el resumen advierta y que el servidor lo bloquee; es un cambio de regla de negocio, así que no lo cambié.
- **IVA fuera de 0–100:** el ERP lo recortaba en silencio. La operación MCP lo rechaza al proponer, para que la IA no crea que aplicó un valor distinto.
- **Abonos que no suman 100:** se rechazan al proponer (la regla está en `lib/propuesta/condiciones-comerciales.ts`), no al confirmar.
- **Precio y producto de un ítem (decisión del dueño del proyecto, 2026-12-29):** el MCP puede cambiarlos como un administrador, con las mismas reglas del ERP. Esto revierte la decisión anterior ("precio siempre del catálogo"). `ficha.item_actualizar` acepta `precioUnitario` (pesos enteros, no negativo) en cualquier ítem, de catálogo o libre. Al cambiar de producto (`catalogoId`), el producto debe estar vigente y tener precio; el nombre personalizado queda vacío (si no llega otro) y el precio es el del catálogo, salvo que se envíe `precioUnitario`. `ficha.item_agregar` sigue sin aceptar precio: el alta de catálogo toma el precio del catálogo.
- **Ítem libre:** `ficha.item_libre_agregar` replica el alta libre del ERP (sin `catalogoId`, con nombre, cantidad y precio propios). Si lleva grupo, el grupo tiene que ser del mismo espacio.
- **Procedencia de los ids nuevos en las operaciones:** `productos` verifica también `catalogoId` (cambio de producto), y `grupos` verifica `grupoId` solo si viene (ítem libre). Las demás operaciones no cambian: el grupo que es obligatorio ya lo exige su esquema.
- **Ids nuevos:** no se usan sin volver a leer la ficha (la procedencia solo la da una lectura).
- **Fotos y archivos:** la IA sube con `archivos.subir` (los permisos son los de la acción del ERP que guarda cada archivo). Las fotos de **espacio** y de **artefacto** (con sus archivos) ya se guardan con `ficha.espacio_actualizar` y `ficha.artefacto_*`. Falta que `ficha.*` reciba las URLs de la **descripción de grupo**, y que los **documentos** tengan destino en `archivos.subir`. Se descartó la URL firmada: la subida directa valida el contenido y acota el tamaño a 3 MB.
- **Fotos de espacio por MCP (más estrictas que el ERP a propósito):** cada URL debe ser https de nuestro bucket (`lib/r2/bucket.ts`: el origen público configurado, que es el que usa la subida, o el dominio r2.dev histórico) y ser un archivo directo de la carpeta de su campo (`cotizador/espacio`, `cotizador/disenio`, `cotizador/referencia`). Cada valor debe estar declarado en el slot (hoy `descripcion`: texto de hasta 600 caracteres que sale a la propuesta pública).
- **Fotos y archivos de artefacto por MCP (más estrictas que el ERP a propósito):** las fotos van en `cotizador/artefactos` y los archivos en `cotizador/artefactos/archivos`, cada uno como archivo directo de su carpeta en nuestro bucket. La foto no declara valores (su slot solo tiene `alt` y `pie`). Los archivos admiten los formatos del selector del ERP (PDF, DWG, DXF, DOC, DOCX, XLS, XLSX y ZIP) y las imágenes. La detección es por contenido. ZIP, DOC y XLS comparten firma, así que la extensión declarada tiene que coincidir con el contenido. El servidor del ERP no valida tipos al guardar (ver hallazgo 31 de la misión). Máximo 30 por lista, sin repetidos. Un reemplazo de lista acepta lo que la lectura devuelve, incluido el dominio r2.dev histórico. Tope de 30 fotos por campo. El ERP acepta cualquier https en las fotos y no tiene tope. La lista reemplaza la anterior: `ficha.consultar` devuelve las fotos actuales para leerlas antes de cambiarlas.
- **Verificación de artefactos:** `validadoPor` y `validadoEn` no se exponen. Un artefacto nuevo nace con `requiereVerificacion: true` (el ERP usa el mismo valor por defecto) y lo valida una persona en el ERP.
- **Documentos en R2:** el MCP acepta solo URLs del bucket de la tienda (`esUrlPermitida`). Es más estricto que el ERP a propósito; ver hallazgo 2.
- **Documentos en Drive:** exactamente un enlace por documento.
- **Acabados:** `descripcionUso` es obligatorio. El mismo acabado puede aparecer dos veces en un espacio: la base no lo impide y es el comportamiento del ERP.
- **Descripción de grupo:** un texto vacío se guarda como vacío (null), como en el ERP.
- **Plantillas:** guardar un espacio como plantilla exige `catalogo:escribir` (permiso del ERP); materializar exige `cotizador:escribir`. El nombre de la plantilla es único, como en el ERP. Materializar crea una variante por cada una de la plantilla y deja activa la de referencia.

## Estado de las acciones que la matriz lee

Esta tabla es la que `scripts/paridad-matriz.ts` lee para el estado de cada acción (ver `MATRIZ.md`).

| Acción ERP | Archivo | Estado | Equivalente MCP | Motivo |
|---|---|---|---|---|
| `actualizarVerificadorAction` | core.ts | cubierta | `ficha.verificador_fijar` | Regla D3/I-035 en un solo lugar (`fijarVerificadorEn`, `lib/cotizador/proyectos.ts`). Prueba: bloque 16 de `ficha.integracion.ts`. |
| `eliminarProyectoAction` | core.ts | pendiente | `qa.cotizacion_borrar` (solo datos `QA-IA-`) | Borra cualquier cotización; la IA no lo hace hasta que el Supervisor decida la regla. |

## Hallazgos fuera de esta área

1. **El adaptador MCP recortaba las lecturas en silencio (resuelto en esta entrega).** `lib/ops/adaptadores/comun.ts` usa ahora `acotarSalida` (`lib/ops/limites.ts`) con un presupuesto por superficie:
   - MCP: 60.000 caracteres y 500 elementos por lista (≈20.000 tokens, por debajo del tope por defecto de 25.000 tokens por respuesta de herramienta del cliente de Claude Code; ese tope es mi conocimiento del cliente, no lo comprobé aquí).
   - Chat: 8.000 caracteres y 20 elementos por lista (el mismo límite; cambia la forma del recorte).
   - Siempre JSON válido. Lo que no cabe queda anotado en `_recortes` con `total` y `mostrados`; nada se corta en silencio. Si ni recortando cabe, devuelve `_truncado` con el motivo.
   - Medido: 25 ítems de ficha ocupan 8.913 caracteres por MCP (≈356 por ítem), así que caben unos 165 ítems por respuesta. Una cotización mayor llega con `_recortes`, pero **no hay paginación**: la IA no puede pedir la página siguiente. Pendiente.
   - Pruebas: `lib/ops/__pruebas__/limites-salida.test.ts` (9 bloques) y la sección 15 de `ficha.integracion.ts` (25 ítems completos por MCP; el chat recibe 20 anotados con total 25).
2. **`fotosInternas` no aplica la lista blanca de R2** (`lib/imagen/interno.ts`). Llama a `sanitizarUrlsFotos` con `permitirExternas: true` (el valor por defecto), así que el ERP acepta URLs externas en fotos de espacios, ítems y grupos, aunque el comentario diga lo contrario. Es anterior a esta entrega. El MCP de documentos sí exige el bucket.
3. **Código de cotización:** `AGENTS.md` dice `COT-AAAA-MM-DD-NN`; el generador real (`lib/data/codigos-cotizacion.ts`) produce tres dígitos (`COT-2026-12-19-001`). La prueba y la operación usan el formato real. Corregir `AGENTS.md` es decisión del Supervisor.
4. **Mano de obra al crear la cotización (resuelto el 2026-12-19):** `cotizacion.crear_completa` acepta `jornadas` por espacio (commit `2705146c`) y su total incluye la mano de obra, igual que `consultar`. Sin jornadas, la mano de obra queda en cero. `ficha.jornadas_fijar` sigue sirviendo para corregirlas después de crear la cotización.
5. **Procedencia `productos`:** el extractor sirve también para `ficha.item_agregar` (una sola línea), además de la cotización completa.
6. **Imports sin uso en `core.ts`:** al delegar, quedaron importaciones huérfanas (`leerImagenes`, `sanitizarGuardadas`, `urlsDe`, esquemas de espacio, ítem, jornadas y parámetros, entre otras). Se retiraron en esta entrega; no cambió ninguna acción. La acción de cambio de estado usa `cambiarEstadoProyectoEn` (`lib/data/cambio-estado-proyecto.ts`), que es de otra área.

## Verificación (2026-12-29: precio y producto de ítem, ítem libre, estado de grupo)

| Qué | Resultado |
|---|---|
| Prueba de la ficha (`ficha.integracion.ts`), contrato de 32 operaciones | `EXIT=0`, todos los bloques `ok` (incluye 7: precio y producto; 7b: ítem libre; estado del grupo). Postgres 18 efímero, contenedor eliminado |
| `item-ficha.integracion.ts`, `item-foto.integracion.ts`, `ficha-paginacion.integracion.ts` | `EXIT=0` cada una |
| Unitarias `definir.test.ts`, `escrituras.test.ts`, `procedencia.test.ts`, `mcp.test.ts` | `EXIT=0` cada una (`mcp` 15/15) |
| ESLint de los archivos tocados | 0 errores |
| `npx tsc --noEmit` | 0 errores en el código fuente. El comando completo devuelve 2 solo por `.next/types` (caché de build, ignorada por git) con referencias a páginas que ya no existen; sin esa carpeta, 0 errores |

## Verificación (2026-12-19)

| Qué | Resultado |
|---|---|
| Prueba de la ficha (`lib/ops/__pruebas__/ficha.integracion.ts`) | 19 líneas `ok` (contrato de 31 operaciones; salida grande por MCP y verificador de la cotización; lectura; mano de obra; parámetros; datos y cliente; condiciones; espacios; BOM; ítems; grupos; crear; grupos duplicar y descripción; acabados; artefactos; documentos; plantillas). `EXIT=0` sobre el código final. Postgres 18 efímero, contenedor eliminado |
| Pruebas de integración que ejercitan las acciones delegadas | `materializar-plantilla` (EXIT=0), `reglas-cotizador` (41 reglas, EXIT=0), `n1-redondeo` (EXIT=0), `reglas-catalogo-publico` (12 reglas, EXIT=0), `paridad-clientes-productos` (16 casos, EXIT=0). Cada una en su contenedor efímero |
| `npx tsc --noEmit` (árbol completo, después de la última edición) | EXIT=0, 0 errores |
| ESLint de los 11 archivos tocados (incluido `core.ts`) | 0 errores, 0 avisos |
| Batería completa del repo (2026-12-19): integración y unitarias | 50 de 50 integración y 81 de 81 unitarias con EXIT=0; la prueba de totales volvió a correr sola tras añadir la sección de tarifas (6 líneas `ok`, EXIT=0). Los cuatro de `lib/auth` necesitan `SESSION_SECRET` en el entorno: se les pasó un valor de prueba solo en la orden, no en ningún archivo |

No verificado:

- La pantalla de la ficha en el ERP (navegador): no se tocó la interfaz; las pruebas son por MCP contra Postgres efímero.
- Cotizaciones de más de unos 165 ítems por MCP: superan el presupuesto y llegan con `_recortes`. No hay paginación todavía (hallazgo 1).
- Producción: las pruebas de integración de la ficha no escriben en producción (Postgres efímero). Las escrituras de producción conocidas de hoy son el lote QA `QA-IA-20261219`, hecho con el MCP (ver `docs/mision_agencia_ia.md`).
