# Restauración de reglas de negocio (lote 5.8)

Origen: `lib/data/mock-store.test.ts` en el commit `8d11be0` (102 pruebas, 1537 líneas). Se ejecutaban contra el
almacén en memoria (rama mock) y se retiraron en el lote 5.8, cuando se eliminó el DataStore. Cada prueba antigua
tiene una fila: **conservada** (dónde quedó la regla como prueba contra Postgres real o como unidad) o
**descartada** (motivo).

Criterio: se conserva una regla de negocio real (montos, topes, estados, validaciones, transiciones, permisos,
efectos en saldos y obligaciones). Se descarta el comportamiento propio del almacén en memoria (CRUD sin regla,
IDs generados, orden de arreglos internos, observadores, contadores de versión, fixtures del mock).

Las pruebas de integración corren con `npm run test:integracion` contra un Postgres 18 efímero. Las acciones se
ejercitan con las Server Actions reales (`lib/data/actions/*.ts`) mediante `lib/db/__pruebas__/acciones-prueba.ts`.

Archivos de integración nuevos (en `lib/db/__pruebas__/`):

- `reglas-cotizador.integracion.ts` (23 casos)
- `reglas-produccion.integracion.ts` (23 casos)
- `reglas-finanzas.integracion.ts` (16 casos)
- `reglas-compras.integracion.ts` (6 casos)
- `reglas-catalogo-publico.integracion.ts` (13 casos)

## Resumen

- Pruebas antiguas: 102
- Conservadas: 79 (algunas se cubren en varias filas o en una prueba unitaria existente)
- Descartadas: 23 (todas con motivo; ninguna regla de negocio se descarta sin equivalente)

## Tabla por prueba antigua

Las líneas son las de `8d11be0:lib/data/mock-store.test.ts`. "Caso" es el texto de `caso(...)` en el archivo indicado.

| # | Línea | Prueba antigua | Decisión | Dónde / motivo |
|---|---|---|---|---|
| 1 | 21 | proyectos: crear -> listar lo incluye | Descartada | CRUD del almacén en memoria; sin regla de negocio. |
| 2 | 29 | proyectos: actualizarEstado refleja estado y deja historial | Conservada | `reglas-cotizador`: "transición válida activa -> enviada: cambia el estado y deja una fila de historial". |
| 3 | 40 | transición válida según la matriz | Conservada | `reglas-cotizador`: mismo caso que #2. |
| 4 | 52 | transición inválida devuelve null sin cambiar estado ni historial | Conservada | `reglas-cotizador`: "transición inválida activa -> entregado". |
| 5 | 63 | retroceso bidireccional del kanban | Conservada | `reglas-cotizador`: "retrocesos de columna del kanban son válidos". |
| 6 | 81 | eliminar lead (activa) borra con dependencias | Conservada | `reglas-cotizador`: "eliminar un lead (activa) sin compromisos...". |
| 7 | 99 | eliminar proyecto que ya no es activa se rechaza | Conservada | `reglas-cotizador`: "eliminar un proyecto que ya no es activa...". |
| 8 | 107 | eliminar proyecto activa con contrato se rechaza | Conservada | `reglas-cotizador`: "eliminar un proyecto activa con contrato...". |
| 9 | 116 | eliminar proyecto inexistente devuelve false | Conservada | `reglas-cotizador`: "eliminar un proyecto inexistente devuelve false". |
| 10 | 122 | actualizarParametrosFinancieros refleja IVA | Conservada | `reglas-cotizador`: "parámetros financieros: IVA persiste y el porcentaje se acota a [0, 100]". |
| 11 | 133 | actualizar (t-143) renombra y no toca el estado | Conservada | `reglas-cotizador`: "editar datos maestros (actualizarProyectoAction) no toca el estado". |
| 12 | 159 | parámetros financieros consolidados | Conservada (parcial) | `reglas-cotizador`: IVA y auditoría de montos. Las asignaciones de los demás campos no tienen regla propia. |
| 13 | 183 | clientes: crear -> listar | Descartada | CRUD del almacén. |
| 14 | 191 | clientes: actualizar edita campos | Descartada | CRUD del almacén; sin regla. |
| 15 | 210 | espacios: crear -> porProyecto | Descartada | CRUD. La creación se ejercita en los casos de duplicar y marcar activa. |
| 16 | 219 | espacios: renombrar refleja en la lectura (regresión de caché) | Descartada | Regresión de la caché del almacén en memoria; Postgres no tiene ese camino. |
| 17 | 228 | espacios: actualizarJornadas se refleja | Descartada | Round-trip de campos sin regla en la prueba. |
| 18 | 239 | catalogoAcabados: crear con marca | Descartada | CRUD. |
| 19 | 247 | catalogoAcabados: actualizar refleja cambios | Descartada | CRUD. |
| 20 | 256 | catalogoAcabados: eliminar bloquea si está en uso | Conservada | `reglas-catalogo-publico`: "un acabado en uso en un espacio no se puede eliminar; uno libre sí". |
| 21 | 270 | t-173 reemplazarTodos crea acabados en orden | Conservada | `reglas-cotizador`: "reemplazarAcabadosEspacio: crea los acabados en orden...". |
| 22 | 291 | t-173 segunda llamada reemplaza, no acumula | Conservada | `reglas-cotizador`: mismo caso que #21. |
| 23 | 310 | items: crear/actualizar/eliminar | Conservada | `reglas-cotizador`: "eliminar ítem en borrador lo borra; con contrato emitido queda anulado". La creación se ejercita en totalLinea. |
| 24 | 327 | DEC-1: items.crear con id repetido es idempotente | Conservada | `reglas-cotizador`: "crear ítem con el mismo id dos veces (DEC-1)...". |
| 25 | 340 | DEC-7: espacios.crear con id repetido es idempotente | Conservada | `reglas-cotizador`: "crear espacio con el mismo id dos veces (DEC-7)...". |
| 26 | 352 | artefactos: crear/actualizar round-trip | Descartada | CRUD. El código actual copia contenedores descriptivos, no artefactos (ver "no cubierto"). |
| 27 | 363 | parametros: actualizar crea o actualiza la clave | Descartada | Configuración genérica sin regla propia. La matriz de transiciones tiene prueba de parámetro roto. |
| 28 | 374 | contratos: crear -> porProyecto e hitos | Descartada | CRUD. |
| 29 | 390 | t-166 actualizar edita encabezado y reemplaza plan de pagos en la misma fila | Conservada | `reglas-cotizador`: "actualizar contrato: edita el encabezado y reemplaza el plan de pagos...". |
| 30 | 425 | t-166 quitar hito del medio renumera sin huecos | Conservada | `reglas-cotizador`: "quitar un hito del medio del plan de pagos renumera...". |
| 31 | 450 | t-166 actualizar sin hitos no toca el plan | Conservada | `reglas-cotizador`: "actualizar contrato sin `hitos` no toca el plan de pagos...". |
| 32 | 464 | t-166 actualizar id inexistente devuelve null | Conservada | `reglas-cotizador`: mismo caso que #31. |
| 33 | 470 | subscribe notifica y deja de notificar | Descartada | Observador del almacén en memoria. La reactividad es de React Query, no una regla de negocio. |
| 34 | 486 | duplicar en blanco: variante nueva no activa, original intacta | Conservada | `reglas-cotizador`: "duplicar en blanco dentro del mismo espacio...". |
| 35 | 501 | duplicar clonado copia campos, ítems y artefactos | Conservada (parcial) | `reglas-cotizador`: "duplicar clonado copia los ítems...". Los artefactos no se prueban (ver "no cubierto"). |
| 36 | 519 | duplicar como grupo nuevo nace activo | Conservada | `reglas-cotizador`: "duplicar como grupo nuevo...". |
| 37 | 530 | marcarActiva desactiva a las demás del grupo | Conservada | `reglas-cotizador`: "marcarActiva: activa la variante objetivo...". |
| 38 | 544 | items: campos referenciales round-trip y totalLinea | Conservada (parcial) | `reglas-cotizador`: "totalLinea = cantidad x precio...". El round-trip de campos referenciales no tiene regla propia. |
| 39 | 563 | getVersion cambia con mutaciones | Descartada | Contador de versión del almacén en memoria; no existe en Postgres. |
| 40 | 576 | f3 cronogramas: crear -> porProyecto | Descartada | CRUD. |
| 41 | 584 | f3 cronograma etapas: crear -> porCronograma | Descartada | CRUD. El recálculo de etapas se prueba en #43. |
| 42 | 591 | f3 desfase: P33 inválido no crea el desfase | Conservada | `reglas-produccion`: "desfase sin motivo (P33) no se crea". Unidad: `lib/modules/f3/gates.test.ts` (P33). |
| 43 | 597 | f3 desfase recalcula solo línea interna (I-034) | Conservada | `reglas-produccion`: "desfase válido recalcula SOLO la línea interna...". |
| 44 | 616 | f3 checks: el desenlace deriva del mínimo de ratios (R9) | Conservada | `reglas-produccion`: "check deriva el desenlace sugerido del mínimo...". Unidad: `lib/modules/f3/gates.test.ts` (R9). |
| 45 | 624 | f3 checks: confirmar exige justificación si difiere (R10) | Conservada | `reglas-produccion`: "confirmar un desenlace distinto al sugerido exige justificación (R10)...". |
| 46 | 634 | f3 comunicaciones: solo tras desenlace todo_bien (R4) | Conservada | `reglas-produccion`: "comunicación de adelanto solo se permite con un check todo_bien...". |
| 47 | 645 | f3 schemas: versiona +1; veredicto aprobado mueve el proyecto (E-18) | Conservada | `reglas-produccion`: "cada esquema nuevo versiona +1..." y "veredicto de schema aprobado ... mueve el proyecto a aprobado_compras". |
| 48 | 658 | f3 veredicto rechaza a otro verificador (R6) | Conservada | `reglas-produccion`: "veredicto de schema de otro verificador válido no sustituye...". |
| 49 | 666 | f3 retoma: la anomalía dispara cambio de contrato (E-16) | Conservada (parcial) | `reglas-produccion`: "guardar una retoma con anomalía abre un cambio de contrato...". El no-duplicado no se fija: ver "defectos". |
| 50 | 676 | f3 equipo: personas/roles round-trip | Descartada | CRUD sin regla en la prueba. |
| 51 | 685 | f3 producto/gates: módulos y estimaciones del fixture | Descartada | Depende de fixtures del mock (proj12, 4 módulos, factor 1.15). No es regla. |
| 52 | 694 | f5 módulos: avanza un paso, rechaza saltos | Conservada | `reglas-produccion`: "estado de módulo avanza un paso a la vez...". Unidad: `lib/modules/f4f5f6/gates.test.ts`. |
| 53 | 706 | f5 calidad: sin citación no se aprueba (P-17), sin cambio de estado (R4) | Conservada | `reglas-produccion`: "veredicto de calidad sin citación previa..." (incluye R4). |
| 54 | 718 | f5 veredicto calidad rechazado abre reproceso origen calidad (E-54) | Conservada | `reglas-produccion`: "veredicto de calidad rechazado abre un reproceso...". |
| 55 | 729 | f5 instalaciones: rechaza rangos de más de 5 días (R40) | Conservada | `reglas-produccion`: "programar instalación rechaza rangos de más de 5 días (R40)...". Unidad: `lib/modules/f4f5f6/gates.test.ts`. |
| 56 | 737 | f5 iniciar exige gate P24 | Conservada | `reglas-produccion`: "iniciar instalación exige gate de calidad aprobado...". |
| 57 | 751 | f5 marcar instalada pasa a instalado; fallida abre reproceso | Conservada | `reglas-produccion`: "marcar instalada pasa el proyecto a instalado...". |
| 58 | 764 | f5 R4: iniciar sin check todo_bien deja adelantadaPor en null | Conservada | `reglas-produccion`: "iniciar instalación exige gate..." (verifica adelantadaPor null). |
| 59 | 777 | f5 R4: iniciar con check todo_bien asigna adelantadaPor | Conservada | `reglas-produccion`: "instalación iniciada con check todo_bien previo...". |
| 60 | 800 | f5 actas: solo si hay instalación instalada; firmar mueve a entregado (E-26) | Conservada | `reglas-produccion`: "acta de entrega solo se genera con instalación instalada...". |
| 61 | 816 | f5 garantía: exige entregado y calcula dentro de garantía (R1/R2) | Conservada | `reglas-produccion`: "reportar garantía exige proyecto entregado" y "...dentro de la ventana contractual...". Unidad: `lib/modules/f4f5f6/gates.test.ts`. |
| 62 | 828 | f5 garantía: rechaza más de 5 fotos (R4) | Conservada | `reglas-produccion`: "reportar garantía con más de 5 fotos se rechaza". |
| 63 | 834 | f5 garantía: flujo diagnosticar, orden, resolver, cerrar | Conservada | `reglas-produccion`: "flujo de garantía: diagnóstico, orden de reparación...". |
| 64 | 851 | f5 citas de garantía: agendar -> porCaso | Descartada | CRUD sin regla. |
| 65 | 859 | f6 disponible = cuentas menos obligaciones pendientes | Conservada | Unidad: `lib/modules/f4f5f6/gates.test.ts` (`calcularCajaDisponible`). Integración: el gate de caja de `reglas-finanzas` usa ese cálculo. |
| 66 | 866 | t-181 entrada suma saldo y crea crédito en cuenta destino | Conservada | `reglas-finanzas`: "entrada suma al saldo y queda como crédito...". |
| 67 | 889 | t-181 salida resta saldo, crea débito y guarda proveedor | Conservada | `reglas-finanzas`: "salida resta del saldo...". |
| 68 | 910 | t-181 permite saldo negativo | Conservada | `reglas-finanzas`: "el saldo de una cuenta puede quedar negativo...". |
| 69 | 919 | t-181 rechaza proveedor en entrada y cuenta inexistente | Conservada | `reglas-finanzas`: "un proveedor solo se asocia a una salida...". |
| 70 | 938 | t-181 actualizar completa proveedor y proyecto de una salida | Conservada | `reglas-finanzas`: "editar una salida completa proveedor y proyecto...". |
| 71 | 964 | t-181 actualizar ajusta saldo por la diferencia del monto | Conservada | `reglas-finanzas`: "si la edición cambia el monto, el saldo se ajusta...". |
| 72 | 978 | t-181 actualizar rechaza proveedor en entrada; null si no existe | Conservada | `reglas-finanzas`: "editar un movimiento: proveedor en una entrada...". |
| 73 | 997 | t-181 anular revierte saldo, es idempotente, no permite editar | Conservada | `reglas-finanzas`: "anular revierte el saldo...". |
| 74 | 1022 | f6 registrarPago: parcial luego pagado, crea movimiento (R3) | Conservada | `reglas-finanzas`: "registrar pagos de una obligación...". |
| 75 | 1036 | f6 caja autorizarPago paga si hay caja (E-20) | Conservada | `reglas-finanzas`: "autorizar pago de una OC en pago...". |
| 76 | 1047 | f6 caja bloquea si es insuficiente y registra gate (R2) | Conservada | `reglas-finanzas`: "autorizar pago bloqueado por caja insuficiente...". |
| 77 | 1060 | f6 cuentas de cobro: obligación origen proveedor automática (R2) | Conservada | `reglas-finanzas`: "cuenta de cobro sin firma digital se rechaza; con firma crea una obligación...". |
| 78 | 1082 | f2 productos de tienda: visibles solo si visibleEnTienda (R1) | Conservada | `reglas-catalogo-publico`: "la tienda pública lista solo los productos con visibleEnTienda=true". |
| 79 | 1091 | p27 productos de tienda compuestos de N componentes | Descartada | Tabla hija de composición: solo alta y baja, sin cálculo ni regla en la prueba. |
| 80 | 1108 | p27 catálogo: SKU autogenerado único y precio directo <= público (R3) | Conservada | `reglas-catalogo-publico`: "precio directo mayor que el precio público se rechaza (R3)" y "dos productos con la misma descripción reciben SKUs distintos...". Unidad: `lib/data/skus.test.ts`. |
| 81 | 1123 | p27 SKU inmutable; publicar exige imagen o galería (R5, t-139) | Conservada | `reglas-catalogo-publico`: "el SKU no cambia al editar...", "publicar en la web exige...", "eliminar un producto del catálogo lo marca como anulado". |
| 82 | 1143 | p27 round-trip de galería, campos personalizados y ficha (t-139) | Descartada | Persistencia de campos JSON: sin regla en la prueba. La regla de la ficha (solo R2) sí se conserva: "la ficha técnica solo guarda URLs de R2". |
| 83 | 1162 | p27 búsqueda: tildes, tokens AND, typo | Conservada | Unidad existente: `lib/search/normalizar.test.ts` (tokens AND, tolerancia a tildes, fuzzy). `lib/ops/busqueda.ts` la usa sin lógica propia. |
| 84 | 1177 | portafolio publicado: destacado primero, luego orden; filtra publicado | Conservada | `reglas-catalogo-publico`: "el portafolio publicado ordena primero los destacados..." y "el slug del portafolio lo genera el servidor...". |
| 85 | 1195 | testimonios: publicados filtra publicado (R1) | Conservada | `reglas-catalogo-publico`: "un testimonio solo se expone al publicarlo...". |
| 86 | 1213 | portafolio: módulos de artefactos round-trip | Descartada | CRUD sin regla. |
| 87 | 1223 | f4 pedido web: enganchar crea OT de producción y no duplica (E-44) | Conservada | `reglas-produccion`: "enganchar un pedido web crea una OT de producción...". |
| 88 | 1239 | f4 línea de OC: exactamente una vía (D-04) | Conservada | `reglas-compras`: "una línea de OC debe tener exactamente una vía...". |
| 89 | 1249 | f4 líneas desde sugeridos: crea todas de una vez (D-04) | Conservada | `reglas-compras`: "crear las líneas desde la lista sugerida...". |
| 90 | 1260 | f4 OC crear genera obligación origen proveedor (C-01) | Conservada | `reglas-finanzas`: "crear una orden de compra genera en la misma operación...". |
| 91 | 1272 | f4 recepción 3/3 verificado: OC y líneas (E-21, D-04) | Conservada | `reglas-compras`: "recepción con los 3 checks en orden..." y "recepción: con checks incompletos...". |
| 92 | 1297 | f4 reponer herramienta: OC operativa, sin duplicar (E-45) | Conservada | `reglas-compras`: "reponer una herramienta crea una OC operativa...". |
| 93 | 1310 | f4 reponer sin proveedor no crea OC vacía (D-05) | Conservada | `reglas-compras`: "reponer una herramienta sin proveedor asignado...". |
| 94 | 1319 | f7 documentos: R2 sin imágenes se rechaza; alta y baja | Conservada | `reglas-catalogo-publico`: "un documento alojado en R2 sin imágenes se rechaza...". |
| 95 | 1336 | d08a personas: round-trip de fotos y email | Descartada | CRUD sin regla. |
| 96 | 1347 | d08a proveedores y obligaciones: filtros por persona y proveedor | Descartada | Lecturas sobre fixtures del mock (mock-prov01, obl02, obl03). No hay regla de cálculo. |
| 97 | 1363 | p21 OC crea obligación vinculada con montoPagado 0 | Conservada | `reglas-finanzas`: "crear una orden de compra genera en la misma operación..." (mismo caso que #90). |
| 98 | 1379 | p21 autorizarPago actualiza montoPagado y estado de la obligación | Conservada | `reglas-finanzas`: "autorizar pago de una OC en pago: paga si la caja alcanza...". |
| 99 | 1415 | p23 cuenta de cobro crea obligación vinculada | Conservada | `reglas-finanzas`: "cuenta de cobro sin firma digital se rechaza; con firma crea una obligación...". |
| 100 | 1437 | p23 marcarPagada rechaza sin obligación (dato heredado) | Conservada | `reglas-finanzas`: "cuenta de cobro sin obligación vinculada (dato heredado)...". |
| 101 | 1454 | p23 marcarPagada valida el movimiento de su obligación | Conservada | `reglas-finanzas`: "marcar pagada una cuenta de cobro exige el movimiento de pago...". |
| 102 | 1490 | comunicaciones: visibleAlCliente filtra en el portal (R4) | Conservada | `reglas-catalogo-publico`: "el portal del cliente solo muestra las comunicaciones marcadas como visibles...". |

## Defectos encontrados (no corregidos en este trabajo)

Las pruebas no fijan los comportamientos defectuosos: cubren lo que sí cumple hoy y dejan el resto anotado aquí.

1. **P24 compara fechas como texto** (`lib/modules/f4f5f6/gates.ts`, `v.creadoEn >= citacion.fecha`). `creadoEn` llega de
   Postgres con espacio (`2026-12-02 10:15:03`) y la fecha de citación en ISO con `T`. El mismo día, la verificación
   sale menor y el gate falla. Con fecha `YYYY-MM-DD` funciona. `reglas-produccion` usa ese formato. No hay UI que
   llame a la citación todavía (`useCrearCitacionCalidadMutation` no tiene llamadas), así que es latente.
   Corrección sugerida: comparar instantes (`Date`) en vez de texto.
2. **Retoma duplica el cambio de contrato** (`lib/data/actions/f3.ts`, `guardarRetomaAction`). La deduplicación
   busca `c.descripcion.includes('Retoma')` con mayúscula, y la descripción guardada es
   `'Anomalía detectada en retoma de medidas'`. Cada guardado con anomalía agrega otro cambio. Corrección sugerida:
   buscar `'retoma'` en minúscula o comparar con una constante compartida.

## No cubierto

- **Artefactos en la duplicación de espacios.** El código actual copia el contenedor descriptivo, no los artefactos
  (`espacios_artefactos`). La regla antigua de #35 no tiene equivalente exacto.
- **Campos referenciales de ítems** (`esReferencial`, `fuenteReferencial`, `grupoReferencial`): solo se restauró el
  total de línea (#38). El round-trip no tiene regla propia en el código.
- **No duplicado de cambios de contrato al re-guardar la retoma**: bloqueado por el defecto 2.
- **Citación con fecha ISO**: bloqueado por el defecto 1.
- **Persistencia de galería, campos personalizados y ficha técnica** (#82): round-trip sin regla; el tipado de la base
  lo cubre el esquema, no una prueba de regla.
