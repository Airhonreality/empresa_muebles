# Paridad ERP ↔ MCP: contrato del proyecto

Área: `lib/ops/entidades/contrato.ts` (operaciones MCP), `lib/data/contratos-escritura.ts` (regla de guardado compartida
por el ERP y el MCP) y `lib/data/contrato-borrador.ts` (borrador y carga de la cotización). Prueba:
`lib/ops/__pruebas__/contrato-ia.integracion.ts` (12 comprobaciones por MCP real, base efímera con migraciones reales).

Leyenda: **cubierta** = la IA hace lo mismo que la pantalla, con las mismas reglas · **parcial** = hace una parte ·
**pendiente** = no está en el MCP, con el motivo · **no aplica** = el ERP no tiene esa acción.

## Operaciones MCP

| Operación | Tipo | Permiso | Produce / consume | Equivale a |
|---|---|---|---|---|
| `contrato.consultar` | lectura | `contratos:leer` | produce `cotizaciones` | lectura del contrato y borrador de `ContratoModal` |
| `contrato.cambios_listar` | lectura | `contratos:leer` | produce `cotizaciones` | sin lector en la pantalla hoy |
| `contrato.retoma_consultar` | lectura | `produccion:leer` | produce `cotizaciones` | sin lector en la pantalla hoy |
| `contrato.crear` | escritura | `contratos:escribir` | consume `cotizaciones` | `crearContratoAction` |
| `contrato.actualizar` | escritura | `contratos:escribir` | consume `cotizaciones` | `actualizarContratoAction` |
| `contrato.cambio_registrar` | escritura | `contratos:escribir` | consume `cotizaciones` | `crearCambioContratoAction` |
| `contrato.retoma_guardar` | escritura | `produccion:escribir` | consume `cotizaciones` | `guardarRetomaAction` |

Las escrituras van en dos pasos (`contrato.crear` propone, `propuestas.confirmar` aplica). Los ids de cotización
deben venir de una búsqueda reciente del mismo usuario (`cotizacion.buscar`, 60 minutos).

## Tabla de paridad

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/core.ts:crearContratoAction` | `contrato.crear` | cubierta | Misma función de guardado (`crearContratoEnTx`). Sin datos, usa el borrador del ERP. |
| `lib/data/actions/core.ts:actualizarContratoAction` | `contrato.actualizar` | cubierta | Mezcla lo indicado con el contrato actual. Sin `hitos`, el plan de pagos no se toca. |
| `lib/data/actions/f3.ts:guardarRetomaAction` | `contrato.retoma_guardar` | cubierta | Una retoma por cotización. La anomalía abre un cambio de contrato una sola vez. |
| `lib/data/actions/f3.ts:crearCambioContratoAction` | `contrato.cambio_registrar` | cubierta | Igual que la acción. Ninguna pantalla la llama hoy. |
| `ContratoModal` (valores por defecto del alta) | `contrato.consultar` → `borradorSugerido` | cubierta | Valor = total de la cotización con mano de obra; plan de `abonos` del proyecto o 50/25/25; código `CTR-año-últimos 4`. |
| `requisitosPendientes` (`lib/data/contrato-validacion.ts`) | `contrato.crear` y `contrato.actualizar` | cubierta | Se valida al proponer y otra vez dentro de la transacción al confirmar. |
| Candado de firma (plazo, fecha de entrega, SEXTA, penalidad definitiva, IVA) | `contrato.actualizar` → conflicto de estado | cubierta | Solo cuando `estado = 'firmado'`. El mensaje es el de la pantalla. |
| Revalidación (la cotización cambió después de proponer) | `propuestas.confirmar` → revalidación | cubierta | No escribe nada; la propuesta reabre con el valor nuevo. |
| Conversión de Google Ads al guardar (`registrarConversionOfflineDeContrato`) | efecto de `contrato.crear` y `contrato.actualizar` | cubierta | Se llama dentro de la misma transacción, con savepoint. |
| Firma del contrato (cambiar `estado` a `firmado`) | — | **pendiente** | Ninguna acción del ERP escribe `firmado`; la pantalla solo lo lee como candado. No se inventó la regla. |
| `guardarTambienEnCotizacion` → `guardarCondicionesComercialesAction` | `ficha.condiciones_guardar` | cubierta | Guarda garantía, plazo y abonos en la cotización (ver ficha.md). |
| `lib/data/actions/lecturas-clientes.ts` (todos los contratos) | — | pendiente | Listado global de la pantalla de clientes. Fuera de esta área; `contrato.consultar` lee uno por cotización. |
| `emailAsunto`, `emailCuerpo`, `alcanceSuministros`, `holguraDias` | — | no aplica | El modal no los expone. El MCP los conserva al actualizar. |

## Reglas que el MCP comparte con el ERP

- **Plan de pagos:** al menos 2 hitos; con porcentajes, la suma es 100 %; con montos fijos, la suma cuadra con el valor total.
  Los hitos se numeran 1..n. Un plan nuevo reemplaza al anterior por completo.
- **Un contrato por cotización:** `contrato.crear` rechaza si ya existe; los cambios van por `contrato.actualizar`.
- **Firma:** con `estado = 'firmado'` no cambian plazo, fecha de entrega, cláusula SEXTA, penalidad definitiva ni IVA. Esos
  cambios se registran con `contrato.cambio_registrar`.
- **Borrador:** se fija la fecha de firma al proponer, así la confirmación compara contra lo que vio la persona.

## Decisiones tomadas por el agente (revisar)

- **Firma fuera del MCP:** la operación no existe. Crear la firma sería inventar una regla de negocio. Cuando el Supervisor
  defina qué cambia `estado` a `firmado`, se agrega como operación nueva con su permiso y su prueba.
- **Actualizar no recalcula el valor desde la cotización:** igual que la pantalla, el valor guardado solo cambia si la persona
  lo indica. Lo que sí se recalcula al cambiar el plazo es la fecha de entrega sugerida (si no viene una fecha nueva).
- **Campos que el ERP reinicia al actualizar:** `columnasContrato` aplica valores por defecto a los campos que no llegan
  (`plazoEjecucionTexto`, `aplicaClausulaPenalidad`, `incluyeIVA`, etc.). La pantalla siempre manda el formulario
  completo, así que no se nota; el MCP mezcla con el contrato actual para no reiniciarlos.
- **Tarifas de mano de obra:** el valor por defecto de `valor_hora_*` es 0 (`lib/modules/finanzas/parametros.ts`). Sin tarifa
  guardada, la mano de obra de todas las cotizaciones es cero. La tarifa se guarda como texto con pesos enteros: si se guardara
  como número, `valor_numeric` devuelve `50000.00` y el parser de montos (`parsearMontoEntrada`) lo rechaza.
