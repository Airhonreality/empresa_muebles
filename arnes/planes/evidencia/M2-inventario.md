# M2 — Inventario de operaciones del asistente (paso 0)

> **Superado (2026-11-30, DT-16):** `lib/asistente/produccion.ts` y `lib/mcp/produccion.ts` ya no existen; el registro vigente es `lib/ops/registro.ts`. Lo que sigue describe el estado de su fecha.

Fecha: 2026-11-29. Rama `feat/plan-total`. Fuente: registro real `lib/asistente/registro.ts` (`crearOperaciones`),
que compone chat y MCP (`lib/asistente/produccion.ts`, `lib/mcp/produccion.ts`). Las operaciones de prueba
`prueba.buscar` y `prueba.nota` (`lib/ops/__pruebas__/`) NO se portan.

## Operaciones registradas hoy (14)

| Operación | Dominio | Tipo | Permiso | Superficies | Dónde vive hoy |
|---|---|---|---|---|---|
| clientes.buscar | clientes | lectura | clientes:leer | chat, mcp | lib/asistente/ops/clientes.ts |
| clientes.crear | clientes | escritura | clientes:escribir | chat, mcp | lib/asistente/ops/clientes.ts |
| catalogo.espacios | catalogo | lectura | catalogo:leer | chat, mcp | lib/asistente/ops/catalogo.ts |
| catalogo.productos_buscar | catalogo | lectura | catalogo:leer | chat, mcp | lib/asistente/ops/catalogo.ts |
| cotizacion.buscar | cotizacion | lectura | cotizador:leer | chat, mcp | lib/asistente/ops/cotizacion.ts |
| cotizacion.consultar | cotizacion | lectura | cotizador:leer | chat, mcp | lib/asistente/ops/cotizacion.ts |
| cotizacion.crear_completa | cotizacion | escritura | cotizador:escribir | chat, mcp | lib/asistente/operaciones/cotizacion-completa.ts |
| finanzas.cuentas | finanzas | lectura | finanzas:leer | chat, mcp | lib/asistente/ops/finanzas.ts |
| finanzas.movimiento_registrar | finanzas | escritura | finanzas:escribir | chat, mcp | lib/asistente/ops/finanzas.ts |
| ayuda.procedimiento | ayuda | lectura | erp:acceso | chat, mcp | lib/asistente/ops/ayuda.ts |
| propuestas.listar | propuestas | lectura | erp:acceso | chat, mcp | lib/asistente/ops/propuestas.ts |
| propuestas.confirmar | propuestas | (declarada `esEscritura: false`, ejecuta la escritura) | erp:acceso | mcp | lib/asistente/ops/propuestas.ts |
| propuestas.cancelar | propuestas | (declarada `esEscritura: false`) | erp:acceso | mcp | lib/asistente/ops/propuestas.ts |

Nota: `propuestas.confirmar` y `propuestas.cancelar` se declaran como lectura en el registro anterior, pero su
ejecución escribe (confirma una escritura pendiente). En `lib/ops` se portan como lectura que llama al ciclo
`confirmar`/`cancelar` de `lib/ops/escrituras.ts`, con la misma forma de salida. Queda anotado para revisión.

## Operaciones pedidas por el plan que NO existen

| Operación pedida | Estado | Nota |
|---|---|---|
| finanzas.saldo_caja | NO EXISTE | No hay ninguna definición con ese nombre. El saldo está en `finanzas.cuentas`. No se inventa. |
| proyecto.consultar | NO EXISTE | El equivalente real es `cotizacion.consultar` (mismo dominio, sin dominio `proyecto`). No se inventa. |
| finanzas.lote_movimientos | NO EXISTE | No hay operación de lote. Solo `finanzas.movimiento_registrar`. No se inventa. |

El plan menciona "~30–40 operaciones"; el registro real tiene 14. La cifra del plan no coincide con el código.

## Dónde más aparecen las operaciones

- Chat: `lib/asistente/operaciones.ts` (ejecutarOperacion), `lib/asistente/bucle.ts`, `lib/asistente/propuestas.ts` (confirmar/cancelar desde la UI).
- MCP: `lib/mcp/servidor.ts` (mismo registro, filtrado por canal y alcance de dominio).
- Producción: `lib/asistente/produccion.ts` (REGISTRO_OPERACIONES). Hoy el chat, la UI de confirmación y el MCP siguen usando esta versión.
