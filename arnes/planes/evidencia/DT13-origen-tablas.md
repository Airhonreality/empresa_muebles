# DT-13 · Origen y dueño de `eventos_conversion_offline`

Fecha: 2026-11-30 · Rama: `feat/deuda-codigo` · Alcance: solo documentación (sin cambios de código ni de esquema).

## Origen (según el repo)

| Hito | Fuente | Qué dice |
|---|---|---|
| Diseño | `arnes/lineas/demanda/04_medicion_atribucion/investigacion_P5_ModeloDatos.md` §2 | Propone la entidad append-only `eventos_conversion_offline` para subir conversiones offline a Google Ads. |
| Plan | `arnes/lineas/demanda/04_medicion_atribucion/plan_arquitectura_medicion_v3.md` (P5) | Ampliar `leads` y crear `eventos_conversion_offline` en Drizzle. |
| Resuelto en la línea | `arnes/lineas/demanda/estado_demanda.md` H3 (2026-08-21) | "`leads` ampliada ... y nueva tabla `eventos_conversion_offline`". |
| Producción sin CREATE | `arnes/planes/evidencia/F0.md` l.25 y `F1-linea-base.md` l.74 | Existía en producción (12 columnas) sin ningún `CREATE TABLE` en `drizzle/v3/`. |
| Baseline | `drizzle/v3/0040_baseline_tablas_huerfanas.sql` | Reconstruida desde producción (solo lectura) el 2026-11-29. |
| Escritor | `lib/data/conversion-offline.ts` (t-188/t-189), `avanzarLeadEtapaAction` en `lib/data/actions/leads.ts` | Escribe una fila `pendiente` al firmar un contrato con clic de Google (gclid/wbraid/gbraid). Idempotente. |
| Lector pendiente | `lib/data/conversion-offline.ts` (encabezado) | El uploader hacia la API de Ads espera credenciales (t-110, `[SOLO_HUMANO]`). Hoy nada envía las filas. |
| Cierre de la fuga | `arnes/lineas/respuesta_cliente/estado_respuesta_cliente.md` (fila 2, "Cerrada 2026-09-30") | Antes la cola nunca recibía filas; el escritor se conectó entonces. |

Esquema actual: `lib/db/schema.ts` líneas 143–168 (FK `lead_id` → `leads.id` CASCADE; `contrato_id` → `contratos.id` SET NULL).
Ajustes de FK documentados en `arnes/planes/evidencia/DT05-DT07.md`.

## Dueño funcional

**Dueño funcional: Supervisor (Javier).** Decisión del director dentro del control total de la operación (2026-12-04): la tabla queda bajo la zona `arnes/lineas/` que `AGENTS.md` asigna al Supervisor, hasta que la línea `demanda` tenga responsable propio. Si esa línea se reactiva, el dueño se reasigna aquí.

Lo que el repo documenta, para que el Supervisor decida:

- La línea que diseñó y resolvió la tabla es `demanda` (`arnes/lineas/demanda/`). Su estado dice: "documentada desde el mapeo y sin dueño" (`estado_demanda.md` l.57). Su contrato de la sección de demanda está en `arnes/lineas/REGISTRO_LINEAS.md` como "bloqueada esperando Supervisor".
- La línea `respuesta_cliente` (`arnes/lineas/respuesta_cliente/`) documenta el cierre de la fuga de escritura, pero no nombra dueño de la tabla.
- `AGENTS.md` asigna la zona `arnes/lineas/` al Supervisor. Eso es dueño de la documentación, no un dueño funcional de la tabla.

Acción pedida al Supervisor: nombrar quién responde por la cola (revisar pendientes, decidir cuándo se activa el uploader de t-110).
