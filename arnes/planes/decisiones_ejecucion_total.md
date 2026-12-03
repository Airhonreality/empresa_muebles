# Decisiones de ejecución total — 2026-11-30

**Autoridad:** Supervisor. Aval total para ejecutar con sub-agentes hasta completar el plan maestro y el plan MCP axiomático, con verificación completa y listo para push a `dev`.

## 1. Incidente de la migración 0011 (aceptado)

El Supervisor acepta el estado actual de `parametros.transiciones_proyecto` (valor de la `0011`, idéntico al respaldo de `lib/data/transiciones-proyecto.ts`). No se restaura el valor anterior.

- Registro: evidencia en `arnes/planes/evidencia/F1.md`, sección del incidente.
- El valor anterior **no se recuperó**. Si aparece más adelante, se documenta, pero no se restaura sin decisión nueva.
- Ningún sub-agente vuelve a escribir en `parametros` ni en tablas de negocio de producción fuera de F7.

## 2. Reglas de ejecución (vinculantes para todos los sub-agentes)

1. **Una sola rama de integración:** `feat/plan-total`, creada desde `feat/plan-maestro-F1`. Todos los sub-agentes trabajan en ella, **en serie**, para evitar conflictos.
2. **Un solo push a `dev`, al final.** Solo cuando F10 (verificación independiente del director) pase completa. Antes de ese push no se sube nada a `dev`.
3. **Ningún SQL de escritura contra producción** fuera de la fase F7, y en F7 solo sobre registros con marca de prueba.
4. **El ejecutor de migraciones no ejecuta SQL por defecto.** Modos separados: `listar` (default), `marcar` (solo registra en `schema_migrations` tras verificar objetos, sin ejecutar SQL), y `ejecutar` (requiere bandera explícita y lista impresa). Ningún sub-agente usa `ejecutar` contra producción.
5. **Evidencia obligatoria:** cada fase deja `arnes/planes/evidencia/<fase>.md` con salida real de comandos. Sin salida, no hay aceptación.
6. **No se acepta "verificado" sin comando.** Lo no probado se declara como no probado.
7. **Commits** con trailer `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.
8. **Sin credenciales** en código, tests, evidencia ni commits.
9. **Sin `DROP`, `TRUNCATE`, `DELETE` sin `WHERE id = …`, ni `UPDATE` masivo** en ningún script.

## 3. Decisiones sobre pendientes de F1

- **`0018`, `0030`, `0034`:** no se ejecutan. Se verifica si sus objetos existen en producción; si todos existen, se registran con `marcar`; si falta algo, se documenta y se decide en su fase. Para `0034`, que contiene sentencias de datos, **no se registra** sin una revisión de esas sentencias contra producción.
- **Línea base de F1:** la aceptación queda así: todos los archivos `completo` registrados; `0018`, `0030`, `0034` con su resolución documentada.

## 4. Fusión de fases (para no hacer el trabajo dos veces)

El plan MCP axiomático absorbe dos fases del plan maestro:
- **F2** (control del MCP y procedencia) se ejecuta dentro de **M1**.
- **F6** (permisos unificados) se ejecuta dentro de **M1**.

## 5. Orden de ejecución

| # | Fase | Qué | Sub-agente |
|---|---|---|---|
| 1 | F1 cierre | Migrador en modos seguros; resolución de `0018`/`0030`/`0034` | A |
| 2 | M0 | Infraestructura de pruebas de integración con base efímera y migraciones reales | A |
| 3 | F3 | Cifrado versionado; configuración validada al leer | B |
| 4 | F4 | Conocimiento como módulo generado | B |
| 5 | F5 | Equivalencia de subtotal entre cotizador y asistente | B |
| 6 | M1 (incluye F2 y F6) | Núcleo `lib/ops`, procedencia en tabla propia, matriz única, pruebas de contrato | C |
| 7 | M2 | Portar las ~40 operaciones del asistente con prueba de integración | D (varios, en serie) |
| 8 | M3 | Adaptadores MCP y chat sobre un solo registro | E |
| 9 | N1 | Transversal sobre las 186 acciones: permisos, montos, errores, cobertura | F |
| 10 | M4 | Maestros declarativos (clientes, productos, proveedores, cuentas) | G |
| 11 | F8 y M5 (F9) | Cobertura real y nombres en español | H |
| 12 | F7 | Verificación en producción con marcas y limpieza por id | I |
| 13 | F10 | Verificación independiente del director y push a `dev` | director |

## 6. Criterio de "listo para push"

- Todos los pasos de §5 con evidencia.
- `tsc` sin errores (salvo el preexistente de `imagen.ct.spec.tsx`, que se documenta).
- Tests de integración en verde contra la base efímera.
- `next build` con variables de placeholder → exit 0.
- Grep de secretos vacío.
- F7 con registro completo: cada registro creado está anotado y borrado, y la verificación final da cero filas con la marca.
- Ninguna operación del asistente se ejecuta sin confirmación.

## 7. Riesgos que se aceptan

- Las pruebas en producción escriben filas reales (F7), limitadas por marca y borrado por id.
- El tamaño del trabajo es grande; cada fase puede requerir más de un sub-agente.

## 8. Decisión del director — acceso a lib/data/actions en N1 (2026-11-30)

Se autoriza tocar `lib/data/actions/` **solo** para N1, con estas restricciones:
- Permitido: verificar permisos contra `lib/auth/permisos.ts`; reemplazar cálculos de montos duplicados por la función única del cotizador o de `lib/ops/dinero.ts`, con prueba de equivalencia de integración por cada acción tocada.
- Prohibido: cambiar firmas, nombres exportados, textos de error que la interfaz pueda leer, o comportamiento observable.
- Cada acción tocada tiene prueba de integración contra la base efímera que demuestra el mismo resultado en base.
- Las acciones de lectura de pantalla no se reescriben (son N3, diferido).

## 9. Decisiones del director tras N1 (2026-11-30)

- **D-N1-1 Redondeo del total de línea:** se alinea `core.ts` (`totalLinea`) a la función única del cotizador (`calcularTotalLinea`), con prueba de equivalencia en base. Razón: una sola fuente para montos (principio 3). No aplica a filas ya guardadas.
- **D-N1-2 `hidratarClientePropuesta` pública:** se mantiene pública porque la propuesta del cliente se ve sin login. Se revisa que devuelva solo campos de presentación; si expone algo interno, se recorta.
- **D-N1-3 Mensaje `documento_duplicado` leído por texto en `equipo`:** no se cambia en esta fase (N1-c). Se migra en M4 junto con el código de error tipado, con cambio coordinado de la interfaz.

## 10. Definición de los flujos F7 (director, 2026-11-30)

Los flujos A–G se definen así, sobre el plan maestro §2 F7:

- **A. Token MCP:** crear un token con la función de `lib/mcp/tokens.ts` para un usuario admin activo (id leído, no email). Revocar y borrar al final.
- **B. Cliente:** crear cliente `PRUEBA-MCP-20261130-1 Cliente`; buscarlo sin acentos; verificar por id.
- **C. Cotización completa:** cliente de B + producto de catálogo EXISTENTE (solo lectura, precio > 0). Proponer y confirmar `cotizacion.crear_completa` con marca en el nombre del proyecto. Verificar proyecto, espacios e ítems por id, y que el total del servidor coincide con la función única del cotizador.
- **D. Movimiento:** entrada de $1 en cuenta EXISTENTE (solo lectura), descripción con marca. Proponer, confirmar, verificar por id.
- **E. MCP por HTTP real:** levantar `next dev` en el clon con `DATABASE_URL` igual a la variable `DATABASE_URL_V3_PREVIEW` del entorno del proceso (sobrescribe `.env.local`). Con el token de A: `dominios`, `operaciones`, `ejecutar` (una cotización adicional marcada). Sin token → 401. Token revocado → 401. 61 peticiones en un minuto con token de prueba → 429.
- **F. Confirmación por otro usuario:** propuesta creada con el token de A; confirmación con otro usuario admin distinto (crear un segundo token de prueba para él). Debe rechazar con "no encontrado". Si no existe un segundo usuario, se registra como no verificado.
- **G. Limpieza:** por id, orden: movimiento → ítems → espacios → proyecto → cliente → tokens. Conteo final por tabla con marca = 0.

Las escrituras son las de §0.1 del plan maestro. Ningún flujo escribe fuera de A–G.
