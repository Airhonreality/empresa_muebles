# Misión — Fase 2: paridad UI ↔ MCP y reglas compartidas

- **Inicio:** 2026-12-17. **Duración prevista:** 24 h con seguimiento cada 10 min.
- **Rama:** `dev` (Production Branch de Vercel). **Sin push.** Solo commits locales.
- **Decisiones:** las toma el orquestador (Claude). El Supervisor delegó todas las decisiones.

## Reglas duras
- No tocar `arnes/`, `AGENTS.md`, `lib/db/schema.ts` ni `drizzle/`.
- No ejecutar nada contra Neon ni contra `DATABASE_URL` de `.env.local`. Integración solo en Postgres efímero (`PRUEBA_INT_DATABASE_URL`).
- No `push`, no `merge`, no `checkout` de otras ramas.
- Cada workstream toca solo sus archivos (ver tabla). Si necesita otro archivo, lo reporta.

## Decisiones tomadas
| # | Tema | Decisión |
|---|---|---|
| D1 | Propuestas confirmar/cancelar | Son acciones permitidas al modelo por MCP. Se clasifican como tipo `accion` (no `lectura`), con permiso y registro. |
| D2 | Precio público 0 | Rechazado en UI y MCP. `precioDirecto` ≥ 0 y ≤ `precioPublico`. |
| D3 | Cliente con documento repetido | Rechazado en UI y MCP, con una función compartida y el mismo mensaje. |
| D4 | Movimiento financiero MCP | Acepta y guarda `proyectoId`, `proveedorId`, `comprobanteUrl`, `id`; idempotente por `id` como la UI. |
| D5 | Total de materiales en ficha | Excluye anulados, referenciales e inactivos (regla canónica `lib/ops/entidades/cotizacion.ts`). |
| D6 | Transición de estado de proyecto | Se valida con `transiciones_proyecto` en todas las rutas que cambian estado. |
| D7 | Eliminar versión pública | No se puede eliminar la versión vigente. |
| D8 | Lead → cliente | Deduplica por teléfono. (La parte "`contrato_firmado` no sale de `descartado`" queda SUPERADA por "Reglas de lead (decisión 2026-12-17)".) |
| D9 | Propuestas pendientes | Solo listar las no vencidas (`venceEn > ahora`). |
| D10 | Higiene | Arreglar fixture de migraciones; excluir `playwright/.cache` del lint; registrar suite de finanzas; SKU de prueba sin riesgo de medianoche. |

## Workstreams (dueños de archivos)
| WS | Tema | Archivos propios |
|---|---|---|
| WS1 | Finanzas (D4) | `lib/ops/entidades/finanzas.ts`, `lib/data/actions/f6.ts`, `lib/ops/__pruebas__/paridad-finanzas.integracion.ts` |
| WS2 | Clientes y productos (D2, D3) | `lib/data/actions/core.ts` (solo funciones de cliente/producto), `lib/ops/entidades/clientes.ts`, `lib/ops/entidades/productos.ts`, `lib/ops/__pruebas__/paridad-clientes-productos.integracion.ts`, `lib/validacion/` (nuevo módulo de reglas de cliente) |
| WS3 | Propuestas (D1, D9) | `lib/ops/entidades/propuestas.ts`, `lib/ops/definir.ts`, `lib/ops/ejecutar.ts`, `lib/ops/escrituras.ts`, `lib/asistente/repositorio.ts` |
| WS4 | Ficha y estado de proyecto (D5, D6) | `app/erp/(modern)/proyectos/[proyectoId]/page.tsx`, `lib/data/presentacion.ts`, `lib/data/queries/optimistic.ts`, `lib/data/actions/f5.ts`, `lib/data/actions/f3.ts`, `lib/data/transiciones-proyecto.ts`, `lib/dinero/paridad-materiales.test.ts` |
| WS5 | Públicas (D7) | `lib/data/actions/public.ts`, `lib/propuesta/ultima-version-lista.ts`, `lib/propuesta/versiones-publicas.ts` |
| WS6 | Leads (D8) | `lib/data/actions/leads.ts`, `lib/data/leads-proyecto.ts`, `lib/data/conversion-offline.ts` |
| WS7 | Higiene (D10) | `lib/db/migrador.test.ts`, `eslint.config.mjs`, `package.json` (scripts), SKU en `lib/ops/__pruebas__/paridad-clientes-productos.integracion.ts` (coordinar con WS2) |
| QA | Verificación final | solo lectura + logs en `/tmp` |

## Estado
- [ ] WS1  - [ ] WS2  - [ ] WS3  - [ ] WS4  - [ ] WS5  - [ ] WS6  - [ ] WS7  - [ ] QA final

## Pendiente de decisión del orquestador
_(vacío)_

## Reglas de lead (decisión 2026-12-17)

Reemplaza la fila D8 de la tabla de decisiones ("contrato_firmado no sale de descartado"). Contexto: `descartado` = el lead no califica (zona, tipo de proyecto, no-show). Es una etiqueta que pone una persona, no un estado terminal. La etapa es una etiqueta de seguimiento, no una máquina de estados.

- **R1. Movimientos manuales libres.** Cualquier etapa a cualquier etapa. Se eliminó la matriz `TRANSICIONES_LEAD` (y `transicionLeadValida`, `motivoTransicionLeadInvalida`, sus tests). La asociación ya no rechaza por etapa.
- **R2. Firma de contrato manda.** Si el lead tiene contrato firmado, su etapa pasa a `contrato_firmado` desde cualquier etapa, incluida `descartado`. El evento de Ads se encola solo con gclid/wbraid/gbraid y es idempotente por (lead, contrato). Un lead ya en `contrato_firmado` no reescribe `updated_at`.
- **R3. `descartado` fuera del detector.** `evaluarRiesgoLead` devuelve `null` para `descartado`. Si vuelve a `cotizado`, entra de nuevo. Nota: el detector no tiene llamadores de producción y el parámetro `lead_cotizado_silencio_horas` no se lee en ningún lado (el umbral 48 h está fijo en `UMBRALES_RIESGO_LEAD`). Pendiente de cableado, fuera de este cambio.
- **R4. Matriz eliminada.** `LEAD_ETAPAS` y `esLeadEtapa` se mantienen (espejo del enum de BD; sin cambios de enum ni migraciones). `ETAPAS_TERMINALES_LEAD` también se eliminó: ya no existen etapas terminales.
- **R5. Única regla condicional conservada al asociar:** `etapaTrasAsociar` (lib/modules/comercial/leads.ts). Asociar un proyecto lleva el lead a `cotizado` desde cualquier etapa, incluida `descartado`: una cotización hecha para el lead es un hecho y deja de estar descartado. Nunca degrada `contrato_firmado`. (Corregido el mismo día: la versión anterior dejaba un descartado sin mover.)
