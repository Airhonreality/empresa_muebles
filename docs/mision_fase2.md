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
| D8 | Lead → cliente | Deduplica por teléfono; `contrato_firmado` no sale de `descartado`. |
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
