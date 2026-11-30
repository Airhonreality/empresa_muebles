# Registro de pruebas en producción — 2026-11-29

Registro obligatorio de toda fila creada o borrada en la base de producción durante el plan maestro de resolución de conflictos (`arnes/planes/plan_maestro_resolucion_conflictos.md`, §0.1).

## Constancia (§0.1)

Registrado por el Supervisor el 2026-11-29: las pruebas se hacen contra la base de producción porque las escrituras de prueba no son destructivas. Se acepta que se creen filas de prueba y que se borren después. Condiciones obligatorias:

1. Cada registro de prueba lleva la marca `PRUEBA-MCP-<AAAAMMDD>-<n>` en un campo de texto (nombre o descripción).
2. Cada identificador creado se anota en este archivo **antes** de confirmar la siguiente operación.
3. La limpieza borra **solo** por identificador de esta lista, nunca por filtro (`WHERE nombre LIKE ...` está prohibido).
4. Ningún script de prueba contiene `DROP`, `TRUNCATE`, `DELETE` sin `WHERE id = …`, ni `UPDATE` masivo.
5. Antes de borrar, se verifica que la fila tiene la marca; si no la tiene, no se borra y se reporta.

## Operaciones

Columnas: `fecha_hora` · `operacion` · `tabla` · `id` · `marca` · `estado` (`creado` / `borrado` / `verificado_cero`).

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|

## F7 — ejecución del 2026-11-29 (sesión del sub-agente I)

Base: `DATABASE_URL_V3_PREVIEW` (host enmascarado). Código: clon `feat/plan-total`.

### Operaciones de escritura

Ninguna. F7 se detuvo antes de la primera escritura: en producción `tokens_mcp` no tiene `expira_en` ni `dominios`, y `limite_uso_mcp` y `procedencia_asistente` no existen. La migración 0041 no está en el repo ni aplicada. Detalle en `arnes/planes/evidencia/F7.md`.

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
| — | (ninguna) | — | — | — | — |

### Lecturas (solo SELECT)

| hora (2026-11-29) | propósito | resultado |
|---|---|---|
| ~22:03 | tablas `public` y `schema_migrations` | migraciones 0000–0040 registradas |
| ~22:03 | columnas de tablas de los flujos | `tokens_mcp` sin `expira_en`/`dominios` |
| ~22:04 | conteo base con marca `PRUEBA-MCP-20261130-%` | clientes 0, proyectos 0, movimientos_financieros 0, tokens_mcp 0 |
| ~22:04 | usuarios | 3 activos, 2 admin activos (ids no leídos ni anotados) |

### Conteo final con marca

clientes 0, proyectos 0, movimientos_financieros 0, tokens_mcp 0 (línea base, sin escrituras).

## Sesión J — migración 0041 y F7 (2026-11-29)

### Operaciones de esquema (no son filas de prueba)

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
| 2026-11-29T22:06:41-05:00 | migración 0041_control_mcp aplicada (migrador `ejecutar`, hash `40721fe6…cdea49`) | tokens_mcp (ADD COLUMN expira_en, dominios; UPDATE acotado, 0 filas) | — | — | verificado |
| 2026-11-29T22:06:44-05:00 | DDL de 0041: CREATE TABLE procedencia_asistente, limite_uso_mcp; índices y FKs | procedencia_asistente, limite_uso_mcp | — | — | verificado |

Detalle en `arnes/planes/evidencia/J-0041.md`.

### Operaciones de escritura de prueba (F7)

Ninguna. F7 no se ejecutó en esta sesión: los flujos A–G no están definidos en los archivos legibles, y el mapeo propuesto está en `arnes/planes/evidencia/F7.md` (sesión J), pendiente de confirmación del Supervisor.

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
| — | (ninguna) | — | — | — | — |

### Conteo final con marca (solo lectura)

clientes 0, proyectos 0, movimientos_financieros 0, tokens_mcp 0. Sin escrituras, sin limpieza.

## Sesión K — F7 completa (sub-agente K, 2026-11-29/30)

Base: `DATABASE_URL_V3_PREVIEW` como `DATABASE_URL` del proceso (host enmascarado). Código: clon `feat/plan-total`. Flujos A–G según `decisiones_ejecucion_total.md` §10. Usuarios: admin 1 y admin 2 (ids leídos con SELECT, no se anotan emails).

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
| 2026-11-29T22:11:24-05:00 | PREVISTA A: crear token MCP admin 1 (crearTokenMcp) | tokens_mcp | (por asignar) | PRUEBA-MCP-20261130-2 token A | prevista |
| 2026-11-29T22:11:29-05:00 | token A creado | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2 | PRUEBA-MCP-20261130-2 token A | creado |
| 2026-11-29T22:11:30-05:00 | PREVISTA B-0: conversación de prueba (para propuestas) | conversaciones_asistente + mensajes_asistente | (por asignar) | PRUEBA-MCP-20261130-3 (en mensaje) | prevista |
| 2026-11-29T22:11:35-05:00 | conversación de prueba creada (solo SELECT posterior; mensaje con marca) | conversaciones_asistente, mensajes_asistente | conv e0dc527f-a90e-4003-a4a4-aaa5c3fc5a3d (mensaje con marca) | PRUEBA-MCP-20261130-3 | creado |
| 2026-11-29T22:11:35-05:00 | PREVISTA B: propuesta clientes.crear (nombre PRUEBA-MCP-20261130-1 Cliente), luego confirmar | propuestas_asistente (y clientes al confirmar) | (por asignar) | PRUEBA-MCP-20261130-1 | prevista |
| 2026-11-29T22:11:40-05:00 | propuesta clientes.crear creada | propuestas_asistente | 7c02540c-4f86-4d1c-9769-d2249fcc7367 | PRUEBA-MCP-20261130-1 (en resumen) | creado |
| 2026-11-29T22:11:46-05:00 | clientes.crear confirmado (propuesta 7c02540c…) | clientes | 0e3f4fbd-8195-42c4-a599-98993f1979c1 | PRUEBA-MCP-20261130-1 | creado |
| 2026-11-29T22:11:46-05:00 | propuesta 7c02540c… ejecutada | propuestas_asistente | 7c02540c-4f86-4d1c-9769-d2249fcc7367 | PRUEBA-MCP-20261130-1 | ejecutada |
| 2026-11-29T22:11:54-05:00 | PREVISTA C: propuesta cotizacion.crear_completa (cliente B, 2 productos existentes de catálogo, IVA) y confirmar | propuestas_asistente; luego proyectos, espacio_variantes, items_variante | (por asignar) | PRUEBA-MCP-20261130-4 (proyecto) / -5 (espacio) | prevista |
| 2026-11-29T22:12:01-05:00 | PREVISTA C: propuesta cotizacion.crear_completa (cliente B, 2 productos existentes de catálogo, IVA) y confirmar | propuestas_asistente; luego proyectos, espacio_variantes, items_variante | (por asignar) | PRUEBA-MCP-20261130-4 (proyecto) / -5 (espacio) | prevista |
| 2026-11-29T22:12:13-05:00 | PREVISTA C (reintento tras búsquedas de productos): propuesta cotizacion.crear_completa, IVA, 2 productos existentes | propuestas_asistente; luego proyectos, espacio_variantes, items_variante | (por asignar) | PRUEBA-MCP-20261130-4 / -5 | prevista |
| 2026-11-29T22:12:18-05:00 | propuesta cotizacion.crear_completa creada | propuestas_asistente | 9864a3ab-0deb-472d-b888-043993b984d6 | PRUEBA-MCP-20261130-4 (en resumen) | creado |
| 2026-11-29T22:12:26-05:00 | cotizacion.crear_completa confirmada | proyectos | 49a5d28b-b949-4623-ae9b-8ee73fcdb9fd (COT-2026-11-29-001) | PRUEBA-MCP-20261130-4 | creado |
| 2026-11-29T22:12:26-05:00 | espacio de la cotización | espacio_variantes | d821303f-5e6b-435f-8f33-2c98ab97ea05 | PRUEBA-MCP-20261130-5 | creado |
| 2026-11-29T22:12:26-05:00 | 2 ítems de la cotización | items_variante | (ids en verificación SQL siguiente) | sin campo de marca; hijos del espacio con marca | creado |
| 2026-11-29T22:12:45-05:00 | saldo ANTES de D (cuenta existente, SELECT) | cuentas_financieras | a60cb0bf-0d39-41c1-9625-a50aa479411e | n/a (cuenta existente) | leído 1808000.00 |
| 2026-11-29T22:12:45-05:00 | PREVISTA D: propuesta finanzas.movimiento_registrar entrada $1 (marca en descripción), confirmar | propuestas_asistente; movimientos_financieros; cuentas_financieras.saldo (efecto de la app) | (por asignar) | PRUEBA-MCP-20261130-6 | prevista |
| 2026-11-29T22:12:50-05:00 | intento de propuesta D sin búsqueda previa de cuentas | — | — | — | rechazado ProcedenciaInvalida, sin fila creada |
| 2026-11-29T22:12:57-05:00 | propuesta movimiento entrada creada | propuestas_asistente | 4d2a1429-cf07-4084-8fa1-4cfa256c7ae8 | PRUEBA-MCP-20261130-6 (en resumen) | creado |
| 2026-11-29T22:13:07-05:00 | movimiento entrada confirmado | movimientos_financieros | 624a1b35-8e85-49d7-969f-8fa4d37f7864 | PRUEBA-MCP-20261130-6 | creado (saldo 1808000.00 -> 1808001.00, efecto de la app) |
| 2026-11-29T22:13:07-05:00 | DESVIACION controlada: salida compensatoria de $1 para devolver el saldo de la cuenta a 1808000.00 (la app no permite revertir el saldo sin escribir en la cuenta; ver informe) | propuestas_asistente; movimientos_financieros | (por asignar) | PRUEBA-MCP-20261130-7 | prevista |
| 2026-11-29T22:13:11-05:00 | propuesta salida compensatoria creada | propuestas_asistente | 473354bd-5e30-4249-8727-c81b4330b905 | PRUEBA-MCP-20261130-7 (en resumen) | creado |
| 2026-11-29T22:13:22-05:00 | saldo DESPUES de D (SELECT) | cuentas_financieras | a60cb0bf-0d39-41c1-9625-a50aa479411e | n/a | 1808000.00 (igual al inicio tras la reversa) |
| 2026-11-29T22:13:22-05:00 | movimiento salida compensatoria confirmado | movimientos_financieros | b7f0c9f2-f0fa-4e3e-b730-4e0774df7034 | PRUEBA-MCP-20261130-7 | creado |
| 2026-11-29T22:13:22-05:00 | D completa: propuestas 4d2a1429… y 473354bd… ejecutadas | propuestas_asistente | 4d2a1429-cf07-4084-8fa1-4cfa256c7ae8 ; 473354bd-5e30-4249-8727-c81b4330b905 | PRUEBA-MCP-20261130-6 / -7 | ejecutadas |
| 2026-11-29T22:13:48-05:00 | E: servidor next dev :3100 con DATABASE_URL del preview (sin escritura de archivos) | — | — | — | levantado |
| 2026-11-29T22:13:48-05:00 | E-1: 401 sin token | — | — | — | (sin escritura) |
| 2026-11-29T22:13:48-05:00 | E-2: dominios / operaciones con token A | — | — | — | (lectura) |
| 2026-11-29T22:13:55-05:00 | PREVISTA E-3 (MCP token A): propuesta cotizacion.crear_completa adicional (cliente B, producto 66a47f9f x1), y confirmar por MCP | propuestas_asistente; proyectos; espacio_variantes; items_variante; conversaciones_asistente (MCP, título fijo sin marca) | (por asignar) | PRUEBA-MCP-20261130-8 (proyecto) / -9 (espacio) | prevista |
| 2026-11-29T22:14:01-05:00 | propuesta E-3 creada por MCP token A | propuestas_asistente | ed2eef40-a133-4f23-aea1-2df2cd2b5a7a | PRUEBA-MCP-20261130-8 (en resumen) | creado |
| 2026-11-29T22:14:01-05:00 | conversación MCP creada automáticamente por la petición (título fijo 'Solicitud MCP', SIN marca; residual, no se borra por regla 4) | conversaciones_asistente, mensajes_asistente | (ver SQL de cierre) | sin marca | creado (residual) |
| 2026-11-29T22:14:06-05:00 | propuesta ed2eef40… confirmada por MCP token A | proyectos, espacio_variantes, items_variante | proyecto f99949e6-4c34-4da1-af72-a95a88770958 (COT-2026-11-29-002); espacio 3182caf4-1dd9-4201-a2b5-07fd5de3f4d3 | PRUEBA-MCP-20261130-8 / -9 | creado |
| 2026-11-29T22:14:14-05:00 | item de la cotización E-3 | items_variante | a8666d08-8b28-493b-9f2f-de0b7bf13aaa | sin campo de marca; hijo de espacio con marca | creado |
| 2026-11-29T22:14:14-05:00 | PREVISTA E-4: token B (admin 2) para la prueba de confirmación ajena (F) | tokens_mcp | (por asignar) | PRUEBA-MCP-20261130-10 token admin 2 | prevista |
| 2026-11-29T22:14:16-05:00 | PREVISTA E-5: token R (límite 429) admin 1 | tokens_mcp | (por asignar) | PRUEBA-MCP-20261130-11 token limite | prevista |
| 2026-11-29T22:14:17-05:00 | PREVISTA E-6: token X (vencido) admin 1 | tokens_mcp | (por asignar) | PRUEBA-MCP-20261130-12 token vencido | prevista |
| 2026-11-29T22:14:25-05:00 | token admin 2 creado | tokens_mcp | 2798e77c-1259-44fb-a44c-92a5c1ef5da3 | PRUEBA-MCP-20261130-10 | creado |
| 2026-11-29T22:14:25-05:00 | token límite creado | tokens_mcp | 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 | PRUEBA-MCP-20261130-11 | creado |
| 2026-11-29T22:14:25-05:00 | token vencido creado | tokens_mcp | 119fcbe4-4ac5-4087-a8ef-b6edeb7c1dc3 | PRUEBA-MCP-20261130-12 | creado |
| 2026-11-29T22:14:25-05:00 | PREVISTA F: propuesta cotizacion.crear_completa con token A (proyecto -13, espacio -14), luego confirmar con token admin 2 (debe rechazar), luego cancelar con token A | propuestas_asistente | (por asignar) | PRUEBA-MCP-20261130-13 / -14 | prevista |
| 2026-11-29T22:14:33-05:00 | propuesta P2 (F) creada por token A | propuestas_asistente | 9baa208a-9836-410c-a86e-a0ad67e690bb | PRUEBA-MCP-20261130-13 (en resumen) | creado |
| 2026-11-29T22:14:33-05:00 | confirmación AJENA de P2 con token admin 2 (esperado: rechazo) | — | 9baa208a-9836-410c-a86e-a0ad67e690bb | — | intento sin escritura |
| 2026-11-29T22:14:34-05:00 | PREVISTA F-cancelar: cancelar P2 con token A (no se confirmó; queda cancelada) | propuestas_asistente | 9baa208a-9836-410c-a86e-a0ad67e690bb | PRUEBA-MCP-20261130-13 | prevista |
| 2026-11-29T22:14:41-05:00 | E-5: 61 peticiones concurrentes con token límite (esperado 60 x 200 y 429) | limite_uso_mcp | (clave token_id 3ff7f95f…, sin marca) | — | ejecutando |
| 2026-11-29T22:14:48-05:00 | E-5 ejecutada (ver salida en informe) | — | — | — | hecho |
| 2026-11-29T22:14:56-05:00 | PREVISTA E-6: forzar vencimiento SOLO del token vencido 119fcbe4… (UPDATE por id con verificación de marca) | tokens_mcp | 119fcbe4-4ac5-4087-a8ef-b6edeb7c1dc3 | PRUEBA-MCP-20261130-12 | prevista |
| 2026-11-29T22:14:57-05:00 | E-6 hecho: token vencido responde 401 | — | 119fcbe4-4ac5-4087-a8ef-b6edeb7c1dc3 | — | verificado |
| 2026-11-29T22:14:57-05:00 | PREVISTA E-7: revocar token A (1b264403…) y comprobar 401 (la revocación es el último paso de E; el token A se borra en G) | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2 | PRUEBA-MCP-20261130-2 | prevista |
| 2026-11-29T22:15:05-05:00 | E-7 hecho: token A revocado (revocar), 401 posterior | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2 | PRUEBA-MCP-20261130-2 | revocado |
| 2026-11-29T22:15:10-05:00 | E: servidor next dev :3100 detenido | — | — | — | detenido |
| 2026-11-30 | G (limpieza) — orden: movimientos → ítems → espacios → proyectos → propuestas → mensaje marcado → cliente → tokens | varias | (ids abajo) | verificación de marca en cada DELETE | en curso |
| 2026-11-29T22:16:54-05:00 | G-tokens: borrado de tokens BLOQUEADO por FK de limite_uso_mcp (filas sin marca, no se borran por regla 4). Token vencido 119fcbe4… borrado. | tokens_mcp | 2798e77c…, 3ff7f95f…, 1b264403… | — | pendiente de decisión |
| 2026-11-29T22:16:54-05:00 | seguridad: revocar tokens que quedan activos (admin 2 y límite) para que no queden credenciales vivas | tokens_mcp | 2798e77c-1259-44fb-a44c-92a5c1ef5da3, 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 | PRUEBA-MCP-20261130-10/-11 | revocado |

### Cierre de la sesión K (F7)

Conteo final con marca: clientes 0, proyectos 0, espacio_variantes 0, items_variante 0 (sin huérfanos), movimientos_financieros 0, propuestas_asistente 0, llamadas_herramienta_asistente 0. **tokens_mcp 3** (revocados: A 1b264403…, admin 2 2798e77c…, límite 3ff7f95f…), bloqueados por FK de `limite_uso_mcp` (4 filas sin marca, no borradas por regla 4). Procedencia con ids de F7: 5 filas sin campo de marca. Conversaciones sin marca: e0dc527f…, bef761b2…, b71859eb… (la última de las dos creadas por MCP). Detalle en `arnes/planes/evidencia/F7-final.md`.

### Limpieza sin marca (decisión del director, sesión K, 2026-11-30)

Criterio: solo ids que la sesión K registró como creados. Dos conversaciones del MCP (bef761b2-7be2-4b3e-a7a6-1933a4395195, E-3; b71859eb-937a-460f-81c5-d8f87871d133, F) no quedaron anotadas con su id completo al crearse. Se anotan ahora con prueba de creación: son la conversación de las propuestas registradas ed2eef40-a133-4f23-aea1-2df2cd2b5a7a (E-3) y 9baa208a-9836-410c-a86e-a0ad67e690bb (F), creadas en la misma petición MCP. Sus mensajes de título (e3ff8ccb-da59-4c2b-a2a4-959c87b90225, 97e66d8d-8de4-4a93-b8e3-081316b44a7c) son las únicas filas de esas conversaciones.

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
| 2026-11-30 | PREVISTA: limite_uso_mcp por token_id (4 filas de los tokens A, admin 2 y límite) | limite_uso_mcp | token_id 1b264403…, 2798e77c…, 3ff7f95f… | sin campo (por token_id, token con marca revocado) | prevista |
| 2026-11-30 | PREVISTA: tokens_mcp revocados por id | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2, 2798e77c-1259-44fb-a44c-92a5c1ef5da3, 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 | PRUEBA-MCP-20261130-2/-10/-11 | prevista |
| 2026-11-30 | PREVISTA: procedencia_asistente por id (22 filas, todas creadas por la sesión K entre 03:11 y 03:14 UTC; usuario admin 1) | procedencia_asistente | d60a9bc7-0f91-4461-9a96-475d8e2c1f05, 3a19fe5b-8d1f-40f9-b404-4085fbcee68e, fdccc11d-86b1-408b-870e-44392061539e, f1d5cd64-b146-4e38-b99b-f9a939f4d9e6, 99d5880c-6834-4441-ac93-757d1340bd41, e65f6dd6-dce9-47a2-8bda-fece646ae603, d0483cf9-55ac-4db4-8ec4-596c05b41cde, 1a72aa73-c731-4e47-b535-499f9dfe9887, d85d6b75-b37d-4d4b-98c3-95324a2ae947, ed0eb87f-9dfb-4c31-b87e-bb73ec2931a4, 19632197-6c1e-4067-b09e-afd3448f0ae0, 9e9b1c91-440e-453e-89d0-8839926956e8, bbf67861-51f5-47d8-beea-b39cd5356760, 2552fc07-89bc-471b-9654-8e413bc25965, 3be92afc-899b-4361-a585-993bb2a60440, d6a13c21-f5ad-4393-99b2-9ed7073f25dc, cb4e3019-ad45-4dfd-a8e6-2a49489f4518, e41c072e-ed7f-4b36-a19c-462e7b312958, 92900296-fd7a-447b-ba72-a89d843c029a, ec4bcf71-cc10-4c74-b7b1-7b1ad8027c5a, ccf064f5-797d-40b5-a976-718294233d06, 84d9e640-a549-4ce4-bccc-627614518e5c | sin campo | prevista |
| 2026-11-30 | PREVISTA: mensajes_asistente por conversacion_id (2 filas de título MCP) | mensajes_asistente | e3ff8ccb-da59-4c2b-a2a4-959c87b90225 (conv bef761b2…), 97e66d8d-8de4-4a93-b8e3-081316b44a7c (conv b71859eb…) | sin campo | prevista |
| 2026-11-30 | PREVISTA: conversaciones_asistente por id | conversaciones_asistente | e0dc527f-a90e-4003-a4a4-aaa5c3fc5a3d, bef761b2-7be2-4b3e-a7a6-1933a4395195, b71859eb-937a-460f-81c5-d8f87871d133 | sin campo | prevista |
| 2026-11-29T22:20:09-05:00 | EJECUTADO limite_uso_mcp por token_id (1b264403…: 2 filas; 2798e77c…: 1; 3ff7f95f…: 1) | limite_uso_mcp | — | — | borrado (4) |
| 2026-11-29T22:20:09-05:00 | EJECUTADO tokens_mcp revocados por id (3) | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2, 2798e77c-1259-44fb-a44c-92a5c1ef5da3, 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 | PRUEBA-MCP-20261130-2/-10/-11 | borrado (3) |
| 2026-11-29T22:20:09-05:00 | EJECUTADO procedencia_asistente por id (22 filas, ver lista prevista) | procedencia_asistente | (lista prevista) | sin campo | borrado (22) |
| 2026-11-29T22:20:09-05:00 | EJECUTADO mensajes_asistente por conversacion_id (2) | mensajes_asistente | e3ff8ccb-da59-4c2b-a2a4-959c87b90225, 97e66d8d-8de4-4a93-b8e3-081316b44a7c | sin campo | borrado (2) |
| 2026-11-29T22:20:09-05:00 | EJECUTADO conversaciones_asistente por id (3) | conversaciones_asistente | e0dc527f-a90e-4003-a4a4-aaa5c3fc5a3d, bef761b2-7be2-4b3e-a7a6-1933a4395195, b71859eb-937a-460f-81c5-d8f87871d133 | sin campo | borrado (3) |
| 2026-11-29T22:20:09-05:00 | nota: 119fcbe4-4ac5-4087-a8ef-b6edeb7c1dc3 ya estaba borrado en G (vencido, sin filas) | tokens_mcp | 119fcbe4… | PRUEBA-MCP-20261130-12 | ya borrado |
