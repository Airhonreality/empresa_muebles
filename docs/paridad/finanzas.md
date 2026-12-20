# Paridad de finanzas: ERP ↔ MCP

Área: finanzas. Orden del Supervisor (2026-12-19): la IA opera las finanzas del ERP como lo hace una persona, con las mismas reglas.

Cada acción de finanzas del ERP aparece con la operación MCP que la cubre, o con "pendiente" y su motivo. Donde el MCP no replica la pantalla, la regla está en "Decisiones de regla", para que el Supervisor la confirme. Las referencias `archivo:línea` apuntan al código actual.

**Código:** `lib/ops/entidades/finanzas-ia.ts` (operaciones nuevas), `lib/ops/entidades/finanzas.ts` y `finanzas-lote.ts` (existentes).
**Pruebas:** `lib/ops/__pruebas__/finanzas-ia.integracion.ts` (MCP real sobre base efímera), `lib/ops/__pruebas__/paridad-finanzas.integracion.ts` (existente), `lib/modules/finanzas/caja.test.ts`.

## Acciones del ERP

| Acción del ERP | Operación MCP | Estado | Nota |
|---|---|---|---|
| `f6.ts:40` `crearMovimientoManualAction` | `finanzas.movimiento_registrar` (existente) | cubierta | Usa la misma regla compartida (`lib/ops/movimientos-manuales.ts`). Paridad probada en `paridad-finanzas.integracion.ts`. |
| `f6.ts:48` `actualizarMovimientoManualAction` | `finanzas.movimiento_editar` | cubierta, con D2 | Ajusta el saldo por la diferencia, como la pantalla. |
| `f6.ts:93` `anularMovimientoManualAction` | `finanzas.movimiento_anular` | cubierta, con D2 y D13 | Borrado lógico y reverso del saldo, como la pantalla. |
| `f6.ts:119` `registrarPagoObligacionAction` | `finanzas.obligacion_pagar` | cubierta, con D1 | Débito a la cuenta y actualiza la obligación. |
| (la pantalla no tiene acción de cobro) | `finanzas.cobro_registrar` | nueva, con D1 | Cobro de un abono de contrato: crédito a la cuenta y baja el saldo por cobrar. |
| `f6.ts:176` `autorizarPagoCajaAction` | `finanzas.oc_pagar` | cubierta, con D3 y D12 | Paga una OC `en_pago` si la caja alcanza. |
| `f6.ts:260` `crearBancoAction` | `finanzas.banco_crear` | cubierta, con D11 | |
| `f6.ts:151` `crearOrdenCompraAction` | `compras.oc_crear` | cubierta | Crea la OC en `solicitada` y su obligación de pago (ver operacion.md). |
| `f6.ts:171` `actualizarEstadoOrdenCompraAction` | `compras.oc_cambiar_estado` | cubierta con límite | El MCP no fija `pagada`: lo marca el pago de caja (ver operacion.md). |
| `f6.ts:220` `crearProveedorAction` | `proveedores.crear` | cubierta fuera de finanzas | Ya existe en la entidad de proveedores. |
| `f6.ts:234` `actualizarProveedorAction` | `proveedores.editar` | cubierta | Ver catalogo-clientes.md. |
| `f6.ts:15` `crearCuentaFinancieraAction` | `finanzas.cuenta_crear` | cubierta | Misma alta (nombre, tipo, saldo inicial, permiso `finanzas:escribir`). Diferencias: la acción acepta un `id` externo y el alias `saldoActual`; el MCP usa `saldoInicial` y deja que la base asigne el id. |
| `f6.ts:269`, `f6.ts:299`, `f6.ts:331`: cuentas bancarias de proveedor (crear, actualizar, eliminar) | — | pendiente: proveedores | Permiso `compras:escribir`. |
| `f7-tienda.ts:27` `crearCuentaCobroProveedorAction` | `finanzas.cuenta_cobro_crear` | cubierta, con D8 y D9 | Crea la cuenta (`emitida`) y su obligación de proveedor. |
| `f7-tienda.ts:44` `vincularOcCuentaCobroAction` | `finanzas.cuenta_cobro_vincular_oc` | cubierta, con D6 | Mismo proveedor en ambos. |
| `f7-tienda.ts:55` `adjuntarFacturaCuentaCobroAction` | `finanzas.cuenta_cobro_adjuntar_factura` | cubierta, con D15 | |
| `f7-tienda.ts:60` `marcarPagadaCuentaCobroAction` | `finanzas.cuenta_cobro_marcar_pagada` | cubierta, con D5 | |
| `f7-tienda.ts:71` `anularCuentaCobroAction` | `finanzas.cuenta_cobro_anular` | cubierta, con D4 | |
| `lecturas-finanzas.ts:8` `obtenerSnapshotFinanzasAction`: cuentas, movimientos, obligaciones, cuentas de cobro, OC | `finanzas.cuentas`, `finanzas.movimientos`, `finanzas.obligaciones`, `finanzas.cuentas_cobro`, `finanzas.ordenes_compra`, `finanzas.bancos`, `finanzas.resumen` | cubierta | El snapshot completo se reparte en lecturas con filtros. Las OC se listan todas o por estado. |
| Mismo snapshot: proyectos, clientes, personas, parámetros | — | pendiente: otras áreas | Son listas de referencia de otras áreas, no de finanzas. |
| `app/erp/(modern)/finanzas/page.tsx:96-105` "Resumen del mes" | `finanzas.resumen` (campo `resumenMes`) | cubierta, con D14 | Entradas, salidas y resultado del mes. |
| Bloqueos de caja (`registros_gate_caja`, creados en `f6.ts:192`) | `finanzas.resumen` (campo `bloqueosCaja`) | lectura cubierta; resolver: pendiente | No encuentro en el ERP ninguna acción que resuelva un bloqueo (búsqueda de `resolucion`/`decision` sin resultados en acciones ni operaciones). No hay regla que replicar. |
| Caja disponible: `lib/modules/finanzas/caja.ts:11` `calcularCajaDisponible` | `finanzas.resumen`, `finanzas.oc_pagar` | cubierta, con D4 | La usan también `f6.ts:187`, `finanzas-compat.tsx:97` y `proyecto-compat.tsx:99`. |
| `app/erp/(datastore)/finanzas/cuentas-cobro/page.tsx` | `finanzas.cuentas_cobro` y las operaciones de cuenta de cobro | cubierta | |
| `app/erp/(datastore)/finanzas/obligaciones/page.tsx` | `finanzas.obligaciones`, `finanzas.obligacion_pagar`, `finanzas.cobro_registrar` | cubierta, con D1 | |
| `app/erp/(datastore)/finanzas/parametros/page.tsx` (`ParametrosFinanzas`: roles de jornada, tipos de costo) | — | pendiente: parámetros | Parámetros de costeo; no son de caja ni de movimientos. |
| Topes de movimiento (clave `topes_movimientos` en `configuracion_asistente`; lectura en `lib/ops/topes-movimientos.ts:11`) | — (solo se leen, para validar) | pendiente | El MCP los lee para validar, pero no tiene operación para cambiarlos. Se configuran en "Configuración del asistente". |
| Lote de movimientos (`finanzas-lote.ts:239`) | `finanzas.lote_movimientos` (existente) | cubierta | |

## Decisiones de regla (para confirmar)

Donde el MCP no replica la pantalla, aquí están la regla, el motivo y la línea del ERP. Todas se pueden revertir.

- **D1 — Cobros de cliente.** `registrarPagoObligacionAction` (`f6.ts:119-149`) no revisa el origen y siempre registra un débito (`f6.ts:139`), también para `contrato_hito` ("Cobro cliente"). Un cobro al cliente debería entrar dinero, así que parece un defecto. El MCP rechaza `obligacion_pagar` sobre esas obligaciones y ofrece `finanzas.cobro_registrar`, que registra un crédito. **Confirmar.** Si la pantalla debe seguir debitando, hay que cambiar esta regla en el ERP al mismo tiempo.
- **D2 — Movimientos ligados.** Editar o anular un movimiento que paga una obligación u OC (`f6.ts:48-116`) no ajusta `montoPagado` ni el estado de la obligación, así que la deja desalineada. El MCP lo rechaza con el motivo. Para corregir un pago hace falta una operación que ajuste la obligación; el ERP no tiene una.
- **D3 — Caja al pagar OC.** En la pantalla, si la caja no alcanza, `autorizarPagoCajaAction` (`f6.ts:191-195`) inserta un bloqueo y devuelve `null`, sin explicar. El MCP rechaza la propuesta con el saldo disponible y no crea registro. Si la caja cae entre proponer y confirmar, el MCP registra el bloqueo y devuelve `bloqueado: true`; no es un error, para que el registro sobreviva a la transacción. El efecto sobre la caja es el mismo.
- **D4 — Cuenta de cobro anulada.** `anularCuentaCobroAction` (`f7-tienda.ts:71-74`) solo cambia la cuenta a `anulada` y deja su obligación pendiente, que sigue restando caja para siempre. El MCP anula también la obligación, y `calcularCajaDisponible` excluye las anuladas. Esto cambia la caja de todo el ERP (`f6.ts:187`, `finanzas-compat.tsx:97`, `proyecto-compat.tsx:99`). Es la corrección correcta; **confirmar**. El MCP rechaza anular una cuenta cuya obligación tiene pagos.
- **D5 — Marcar pagada.** `marcarPagadaCuentaCobroAction` (`f7-tienda.ts:60-69`) solo revisa que el primer movimiento ligado a la obligación sea un débito; no revisa que la obligación esté pagada. El MCP exige la obligación pagada completa y un débito ligado.
- **D6 — Vincular a OC.** `vincularOcCuentaCobroAction` (`f7-tienda.ts:44-53`) no revisa el estado de la cuenta. El MCP exige `emitida`. Ambos exigen el mismo proveedor; la pantalla responde `null` sin explicar y el MCP dice por qué.
- **D7 — Fecha de los movimientos automáticos.** `registrarPagoObligacionAction` (`f6.ts:138`) y `autorizarPagoCajaAction` (`f6.ts:189` y `f6.ts:202`) usan la fecha UTC (`toISOString()`). Después de las 19:00 en Bogotá, un pago cae en el día siguiente. El MCP usa la fecha de Bogotá. Los movimientos manuales usan, en ambos, la fecha que escribe la persona.
- **D8 — Vencimiento.** `crearCuentaCobroProveedorAction` (`f7-tienda.ts:27-42`) no revisa que el vencimiento sea posterior a la emisión. El MCP lo rechaza.
- **D9 — Firma.** Si falta la firma, la pantalla devuelve `null` en silencio (`f7-tienda.ts:28`). El MCP la pide y explica el rechazo.
- **D10 — Firma en la salida.** La firma digital de la cuenta de cobro no sale por el MCP (`cuentaCobroSalida` la omite).
- **D11 — Bancos.** El nombre duplicado lo rechaza el MCP al proponer, con un mensaje claro. La unicidad está en la base (`bancos.nombre`).
- **D12 — OC sin obligación.** Si la OC no tiene obligación vinculada, el pago se hace igual y no se actualiza ninguna obligación (`f6.ts:203` y `f6.ts:210`), igual que la pantalla. **No está probado.**
- **D13 — Anular un movimiento ya anulado.** La pantalla devuelve el mismo movimiento sin error (`f6.ts:100`). El MCP lo rechaza con el motivo. El saldo no cambia en ninguno de los dos casos.
- **D14 — Mes del resumen.** La pantalla calcula el mes con `new Date().toISOString()` (`app/erp/(modern)/finanzas/page.tsx:73`, UTC). El MCP usa el mes de Bogotá, igual que sus movimientos (D7). Solo difieren en la última noche de cada mes.
- **D15 — URL de la factura.** La pantalla no valida la URL (`f7-tienda.ts:55-58`). El MCP exige una URL válida.

## Verificación

- `finanzas-ia.integracion.ts`: 17 comprobaciones, todas `ok`, con el MCP real sobre Postgres 18 efímero. Cubre las 18 operaciones nuevas.
- `caja.test.ts`: 2 pruebas, `ok`.
- `paridad-finanzas.integracion.ts` (existente): 8 casos `PASA`; 7 de paridad plena y 1 de paridad de rechazo.
- Sin probar: D10, D12 y D14 en la noche de cambio de mes.

## Pendiente fuera de esta área

- Órdenes de compra (crear, cambiar estado) y cuentas bancarias de proveedor: área de operación y de proveedores.
- Parámetros de costeo y topes de movimiento: área de parámetros.
- Resolver bloqueos de caja: no hay acción en el ERP que replicar.
- Proyectos, clientes y personas como listas de referencia: otras áreas.
