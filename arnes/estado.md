# Estado del proyecto — dashboard

Este archivo se lee al arrancar. Es el estado actual, no un historial.

- **Actualizado:** 2026-12-04, consolidación de higiene (fase F2 del plan `arnes/planes/master_plan_higiene_2026-12-04.md`).
- **Bitácora cronológica anterior** (539 líneas, hasta 2026-09-29): `git show 316e97c7:arnes/estado.md`. No se carga por defecto.
- **Mapa de documentos:** `arnes/INDEX.md`.

---

## 1. Producción y ramas

- `dev` es la **Production Branch** de Vercel desde el 2026-08-28. Cada push se despliega al dominio público y al ERP en `/erp/**`. Tratar cada push como despliegue.
- `main` **no sirve el dominio público**. Su último deploy (sistema legacy "Agnostic") queda en `https://empresa-muebles-vl37-lte53e8dh.vercel.app`. El equipo lo usa para cotizar en el ERP viejo hasta que el ERP nuevo esté listo. No recibe push.
- `legacy-agnostic-backup` (commit `fbe9bdd`) y `backup/dev-v2-arquitectura-20260804`: solo respaldo.
- Integrar `release/cero-deuda` (o cualquier cambio) a `dev` requiere checkpoint del Supervisor. Ver `arnes/planes/deuda_tecnica.md` §4.

## 2. Foco activo

Desde 2026-09-30, el trabajo activo es el ciclo núcleo: **cotizador → ficha de proyecto → contrato → seguimiento**, con clientes y catálogo como soporte, y finanzas en versión simplificada.

Congelados (sin trabajo nuevo sin pedido explícito del Supervisor; el código se conserva): `comercial`, `taller`, `compras`, `equipo`, `herramientas`, `pedidos-web`, `portafolio`, `catalogos/espacios-arquitectonicos`, `garantia`. El módulo `gates` se eliminó. Detalle: `arnes/decisiones_cerradas.md`.

## 3. Deuda técnica

- Registro vivo: `arnes/planes/deuda_tecnica.md`. Hay 16 filas abiertas, la mayoría verificaciones o decisiones del Supervisor, no fallas de código.
- Cierre de referencia: `tests/regresion/release-cero-deuda.md` §11 (2026-12-04). Verificado en esa pasada: `tsc` sin errores, `eslint` sin errores ni avisos, `verify:unit` 91/91 archivos (449 casos), integración en verde, `next build` exit 0, E2E `plantillas` 10/10, DX-02 3/3.
- Lo más urgente: confirmar en la base real que `tokens_mcp` tiene columnas `timestamptz` (DT-06b). La migración `0048` está registrada, pero no hay verificación de las columnas.

## 4. Base de datos

- Migraciones `0041` a `0049` aplicadas y registradas en la base real (verificado en solo lectura, release §11).
- La bitácora anterior tenía afirmaciones contradictorias sobre qué base usa cada entorno (`dev-local`, `v3-preview`, `production`). **No se verificó en esta pasada.** Antes de usar una URL de base, confirmarla en el entorno. No copiar valores de conexión a este archivo.

## 5. Líneas de trabajo

Cada línea tiene su progreso en `arnes/lineas/`. Estado al 2026-12-04, sin verificar en esta pasada:

- **Demanda** (captación, marca): `arnes/lineas/demanda/estado_demanda.md`. Pendiente el alcance de captación (`plan_demanda.md` §5).
- **Respuesta al cliente**: `arnes/lineas/respuesta_cliente/INDEX.md`. Bloqueada por decisiones: token de Meta, proveedor de IA y scheduler.
- **Cascadas e integridad referencial**: `arnes/lineas/auditoria_cascadas/`. Bloqueada por la decisión A/B/C del Supervisor.
- **Modularización**: `arnes/lineas/modularizacion/`.

## 6. Tareas (ledger)

- `arnes/tareas/`: 138 JSON. Son las abiertas o las que documentan una decisión. Las cerradas sin decisión pendiente se retiraron (2026-12-04). Su contenido queda en el historial.
- `t-008.json` no parsea. Está pendiente de reparar.

## 7. Decisiones vigentes (aplican a todas las líneas)

- Stack: TypeScript en toda la pila. Next.js App Router. Drizzle ORM sobre la misma base Neon.
- Sin motor genérico schema-driven. Nada de blobs JSON ni almacenes tipo `agnostic_records`.
- Tareas de riesgo alto o máximo pasan por checkpoint humano antes de darse por terminadas para producción.
- La infraestructura de proveedores (Neon, R2, Vercel) no cambia. Solo cambia el código.
- `main` no recibe push directo durante la migración.
- Ningún agente corre la app ni prueba flujos de escritura mientras `DATABASE_URL` apunte a la base de producción.
- El código de las PoC del Diamante 4 (PoC 1/2/3/3.1) es prueba de concepto de estética y tokens. No prueba que una pantalla de negocio exista ni esté aprobada. La única fuente de aprobación es un `disenio_PXX.md` o `disenio_FXX.md` con checkpoint del Supervisor.
- Matryoshka por línea: `arnes/nucleo/` es la verdad de negocio compartida. Cada línea tiene su progreso, plan y archivo.
- Server-state del ERP: TanStack Query. Zustand solo para estado local de UI. Sitio público: RSC y Server Actions.
- Línea `ui-slots` cancelada por decisión axiomática (2026-09-10); no tuvo artefactos.

## 8. Advertencias vigentes (citadas desde el código)

- **`scripts/migrate-core.ts` está deshabilitado por un guard.** Su cabecera dice que volver a correrlo borraría los datos de `v3-preview`: contratos reales desde el backfill del 2026-08-16 y ediciones de ERP en vivo. Solo se corre con `CONFIRM_MIGRATE_CORE_DESTRUCTIVE=1` y confirmación del Supervisor. Dato tomado de la bitácora de 2026-08-20; no re-verificado.
- **Antes de correr cualquier seed,** leer `arnes/lineas/respuesta_cliente/riesgo_seed_allowlist_produccion.md`. La allowlist de `scripts/seed-dev.ts` incluía el host de producción (corregido, según `arnes/INDEX.md`).
- **`scripts/bootstrap-admin-produccion.ts`** es la excepción deliberada para crear el primer admin en la base de producción. Leer su cabecera antes de usarlo; no repetir sin checkpoint.

## 9. Decisiones pendientes del Supervisor

- Higiene del repo: D1 (repo público a privado) y D2 (reescribir historial). Ver `arnes/planes/master_plan_higiene_2026-12-04.md` §2.
- Deuda: lista en `arnes/planes/deuda_tecnica.md` §4.
- Decisiones de negocio abiertas (I-1 a I-3 y rama de seguridad): `arnes/decisiones_cerradas.md`.
