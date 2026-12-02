# Evidencia F7 final — verificación real en producción (sub-agente K)

> **Superado (2026-11-30, DT-16):** los topes `ASISTENTE_TOPE_*` ya no son variables de entorno; están en la configuración guardada (ver `arnes/planes/evidencia/TOPES.md`). Lo que sigue describe el estado de su fecha.

Fecha: 2026-11-29/30. Clon `/home/airhon/Proyectos/empresa_muebles_seguridad_acciones`, rama `feat/plan-total`, commit base `a6f26a9`. Sin push. Base: `DATABASE_URL_V3_PREVIEW` (host enmascarado `ep-mud***`), cargada con `set -a` desde el `.env.local` del original. Credenciales no impresas ni escritas en el repo. Topes: `ASISTENTE_TOPE_MOVIMIENTO_PESOS=1000000`, `ASISTENTE_TOPE_LOTE_PESOS=5000000`.

Registro de cada operación (fecha, operación, tabla, id, marca, estado): `arnes/planes/registro_pruebas_produccion_2026-11-29.md`, sección "Sesión K".

Marca usada: `PRUEBA-MCP-20261130-<n>`, con n = 1 a 14 según el orden de creación.

## Estado por flujo

| Flujo | Estado | Resumen |
|---|---|---|
| A. Token MCP | Hecho | Token de admin 1 (`PRUEBA-MCP-20261130-2 token A`) creado con `crearTokenMcp`, `vence` 90 días. Revocado en E-7. |
| B. Cliente | Hecho | `clientes.crear` por propuesta y confirmación. Búsqueda sin acentos (`PRUEBA MCP 20261130 cliente`) devuelve el id. |
| C. Cotización completa | Hecho | Propuesta `cotizacion.crear_completa` con 2 productos existentes (precio de catálogo), IVA 19%. Confirmada. Total servidor = función única del cotizador. |
| D. Movimiento | Hecho con desviación | Entrada de $1 confirmada. Se agregó una salida compensatoria de $1 (ver Desviaciones). Saldo final igual al inicial. |
| E. MCP por HTTP | Hecho | `next dev` en puerto 3100 con `DATABASE_URL` del preview. 401 sin token, cotización adicional por MCP, 401 vencido, 401 revocado, 429 con 61 peticiones. Servidor detenido. |
| F. Confirmación ajena | Hecho | Propuesta creada con token A; confirmación con token de admin 2 devuelve `isError: true`, "La propuesta no existe.". Propuesta cancelada con token A. |
| G. Limpieza | Hecha | Borrados por id: movimientos, ítems, espacios, proyectos, propuestas, mensajes, conversaciones, procedencia, límite de uso, tokens (A, admin 2, límite y vencido). Conteo final 0. |

## Operaciones y ids

Escrituras de prueba (todas con marca):

| Flujo | Operación | Tabla | Id | Marca |
|---|---|---|---|---|
| A | crear token | tokens_mcp | 1b264403-a08b-43d1-8203-ce86ab4944f2 | -2 |
| B-0 | conversación de soporte (mensaje con marca) | conversaciones_asistente / mensajes_asistente | e0dc527f-a90e-4003-a4a4-aaa5c3fc5a3d / 8f57ab11-527a-4682-9c14-50a62812d79d | -3 |
| B | propuesta clientes.crear | propuestas_asistente | 7c02540c-4f86-4d1c-9769-d2249fcc7367 | -1 |
| B | cliente creado | clientes | 0e3f4fbd-8195-42c4-a599-98993f1979c1 | -1 |
| C | propuesta cotizacion.crear_completa | propuestas_asistente | 9864a3ab-0deb-472d-b888-043993b984d6 | -4 |
| C | proyecto (COT-2026-11-29-001) | proyectos | 49a5d28b-b949-4623-ae9b-8ee73fcdb9fd | -4 |
| C | espacio | espacio_variantes | d821303f-5e6b-435f-8f33-2c98ab97ea05 | -5 |
| C | ítems | items_variante | 32ea8d6f-b03d-4668-b766-d7e30e08a4d7, 34efec3e-2ee5-4e78-a92d-d07eaabe8b77 | (hijos del espacio) |
| D | propuesta movimiento entrada | propuestas_asistente | 4d2a1429-cf07-4084-8fa1-4cfa256c7ae8 | -6 |
| D | movimiento entrada $1 | movimientos_financieros | 624a1b35-8e85-49d7-969f-8fa4d37f7864 | -6 |
| D | propuesta movimiento salida compensatoria | propuestas_asistente | 473354bd-5e30-4249-8727-c81b4330b905 | -7 |
| D | movimiento salida $1 | movimientos_financieros | b7f0c9f2-f0fa-4e3e-b730-4e0774df7034 | -7 |
| E-3 | propuesta cotización por MCP | propuestas_asistente | ed2eef40-a133-4f23-aea1-2df2cd2b5a7a | -8 |
| E-3 | proyecto (COT-2026-11-29-002) | proyectos | f99949e6-4c34-4da1-af72-a95a88770958 | -8 |
| E-3 | espacio | espacio_variantes | 3182caf4-1dd9-4201-a2b5-07fd5de3f4d3 | -9 |
| E-3 | ítem | items_variante | a8666d08-8b28-493b-9f2f-de0b7bf13aaa | (hijo del espacio) |
| E-4 | token admin 2 | tokens_mcp | 2798e77c-1259-44fb-a44c-92a5c1ef5da3 | -10 |
| E-5 | token límite | tokens_mcp | 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 | -11 |
| E-6 | token vencido | tokens_mcp | 119fcbe4-4ac5-4087-a8ef-b6edeb7c1dc3 | -12 |
| F | propuesta cotización ajena (cancelada) | propuestas_asistente | 9baa208a-9836-410c-a86e-a0ad67e690bb | -13 |

Datos existentes (solo lectura, ids anotados): cliente creado por B no existía antes. Producto de catálogo `66a47f9f-3cd4-4a49-b224-7d3609a7e528` (Bisagras, $11.500) y `c392937f-9923-48ee-bb30-f87bfee9a4f3` (Tablero, $506.000). Cuenta `a60cb0bf-0d39-41c1-9625-a50aa479411e` (Caja principal). Usuarios admin: `4552887f-dbea-42ad-9037-c669e0b94fb8` (admin 1) y `bb77eb09-f1e5-4b65-a0e4-07457bf14811` (admin 2).

## Verificaciones (salida real resumida)

- **B:** `clientes.buscar` con "PRUEBA MCP 20261130 cliente" devuelve `total: 1` y el id `0e3f4fbd…`.
- **C:** `proyectos`: nombre `PRUEBA-MCP-20261130-4 Cotizacion`, `aplica_iva: true`, `porcentaje_iva: 19.00`. `items_variante`: 23000.00 (2 x 11500) y 506000.00 (1 x 506000). Subtotal 529000, IVA 100510, total 629510 (confirmación). `cotizacion.consultar` devuelve "Subtotal materiales (sin mano de obra)": 529000. Función única `calcularTotalesCotizacion` (script de comparación, `lib/dinero/calculo.ts`): subtotal 529000, iva 100510, total 629510. **Coinciden.**
- **D:** saldo antes 1808000.00. Tras la entrada: 1808001.00 (confirmado). Tras la salida compensatoria: 1808000.00.
- **E-1 (401 sin token):** `status 401`, cuerpo `Token MCP inválido, revocado o ausente.`
- **E-2 (dominios/operaciones/ejecutar con token A):** `dominios` y `operaciones(cotizacion)` respondieron 200. `clientes.buscar` devolvió el cliente. `catalogo.productos_buscar` respondió 200.
- **E-3 (cotización por MCP):** propuesta `pendiente`, resumen con marca; confirmación por MCP `estado: ejecutada`, total 11500 sin IVA.
- **E-4/E-6 (token vencido):** tras forzar `expira_en` del token X (UPDATE por id, con verificación de marca, 1 fila), `status 401`.
- **E-5 (429):** 61 peticiones concurrentes con token límite: `{"200": 60, "429": 1}`, `Retry-After: 12`.
- **E-7 (token revocado):** token A revocado con la función `revocarTokenMcp`; siguiente petición `status 401`.
- **F (confirmación ajena):** token admin 2 confirma propuesta de token A: `isError: true`, texto `La propuesta no existe.`
- **Servidor:** `next dev -p 3100` detenido tras E; el puerto 3100 quedó libre.

## Conteo final (tras la limpieza completa)

Escaneo de solo lectura de todas las tablas `public` por marca `PRUEBA-MCP-20261130-%` y por los ids registrados de F7: **sin filas** (resultado `{}`).

| Tabla | Filas con marca | Filas con ids de F7 | Nota |
|---|---|---|---|
| clientes | 0 | 0 | |
| proyectos | 0 | 0 | |
| espacio_variantes (la tabla "espacios") | 0 | 0 | la tabla `espacios` no existe en el esquema |
| items_variante | 0 | 0 | sin campo de marca; borrados por id |
| movimientos_financieros | 0 | 0 | |
| tokens_mcp | 0 | 0 | 3 revocados borrados por id (ver abajo) |
| propuestas_asistente | 0 | 0 | |
| procedencia_asistente | 0 | 0 | 22 filas borradas por id |
| llamadas_herramienta_asistente | 0 | 0 | |
| limite_uso_mcp | n/a | 0 | 4 filas borradas por token_id |
| conversaciones_asistente | n/a | 0 | 3 borradas por id |
| mensajes_asistente | 0 | 0 | 2 de título borradas por conversacion_id (+1 con marca borrada antes) |

Saldo de la cuenta `a60cb0bf-0d39-41c1-9625-a50aa479411e`: 1808000.00 (igual al inicial).

## Limpieza sin marca (decisión del director)

Criterio: solo ids registrados por la sesión K, verificados antes en el registro y en la base. Orden: limite_uso_mcp por token_id, tokens_mcp por id (revocados), procedencia_asistente por id, mensajes por conversacion_id, conversaciones por id.

| Tabla | Filas borradas | Ids |
|---|---|---|
| limite_uso_mcp | 4 | por token_id: 1b264403…(2), 2798e77c…(1), 3ff7f95f…(1) |
| tokens_mcp | 3 | 1b264403-a08b-43d1-8203-ce86ab4944f2, 2798e77c-1259-44fb-a44c-92a5c1ef5da3, 3ff7f95f-3132-467c-83d4-d6b4a8d4bee0 (todos revocados antes) |
| procedencia_asistente | 22 | creadas por la sesión K (admin 1, 03:11–03:14 UTC del 30; ninguna previa en la tabla). Lista en el registro, sección "Limpieza sin marca". |
| mensajes_asistente | 2 | e3ff8ccb-da59-4c2b-a2a4-959c87b90225, 97e66d8d-8de4-4a93-b8e3-081316b44a7c (por conversacion_id) |
| conversaciones_asistente | 3 | e0dc527f-a90e-4003-a4a4-aaa5c3fc5a3d (sesión de B-D), bef761b2-7be2-4b3e-a7a6-1933a4395195 y b71859eb-937a-460f-81c5-d8f87871d133 (MCP, E-3 y F) |

Nota de trazabilidad: las conversaciones bef761b2… y b71859eb… no se anotaron con su id al crearse. Se registraron ahora con la prueba de creación: son la conversación de las propuestas registradas ed2eef40… (E-3) y 9baa208a… (F). Así quedó en el registro antes de borrar.

Tokens 119fcbe4… (vencido) ya estaba borrado desde G, por eso el último DELETE devolvió 0 filas.

## Desviaciones

1. **D: salida compensatoria de $1.** La entrada de $1 cambió `saldo_actual` de la cuenta. Borrar el movimiento no revierte el saldo, y la regla de datos existentes prohíbe escribir en la cuenta. Para no dejar el saldo $1 arriba, se registró una salida de $1 con marca (movimiento `b7f0c9f2…`). Efecto neto: saldo igual al inicial (1808000.00). Esto es un paso extra que §10 no lista: el Supervisor debe aceptarlo o rechazarlo.
2. **Procedencia previa a cada escritura:** la app exige búsqueda reciente (60 min) antes de proponer. Se ejecutaron búsquedas de cuenta y producto antes de proponer. Un primer intento de D y uno de C fueron rechazados con `ProcedenciaInvalida`, sin fila creada.
3. **Tokens D y límite revocados en G:** no estaban en §10, pero quedaban activos con marca. Se revocaron con `revocarTokenMcp` (por id, mismo usuario).
4. **Tokens y tablas sin marca:** resueltos con la decisión del director (ver "Limpieza sin marca"). Antes había 3 tokens revocados bloqueados por FK; ya están borrados.
5. **Items sin campo de marca:** se borraron por id, con verificación de que el espacio padre tiene marca (`nombre_espacio`).
6. **Marca de la tabla "espacios":** la tabla real es `espacio_variantes`.
7. **Ejecución local de la CLI:** una llamada a `npx tsx` se hizo fuera del clon y `npx` instaló `tsx` en la caché de npm (no en el repo). Sin efecto en el repo.

## Lo que no se verificó

- Token expirado por tiempo real (solo se forzó `expira_en`); el cálculo de vencimiento automático no se probó.
- Límite de 60 por minuto con peticiones secuenciales (se probó con concurrencia; el conteo por ventana en la base no se inspeccionó).
- Usuarios no admin, usuario inactivo y permisos por dominio (token con `dominios` no nulo) no probados.
- Total servidor vs cotizador de la UI: se comparó la función única, no la pantalla.
- Migración 0041 aplicada en J: no se revalidó aquí.
- No se hizo push. No se tocó `/home/airhon/Proyectos/empresa_muebles`.
