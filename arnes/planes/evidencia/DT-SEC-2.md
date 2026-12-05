# DT-SEC-2 — Matriz rol→permiso real (reemplaza la matriz TEMPORAL)

Fecha: 2026-12-05. Rama: `feat/cero-deuda-dt-sec-2` (clon `/home/airhon/Proyectos/clones/dt-sec-2`).
Estado: commits locales, sin push. Pendiente de revisión del Supervisor (ver "Decisiones a revisar").

## Alcance

- `lib/auth/permisos.ts`: se reemplaza `PERMISOS_POR_ROL` (todos los roles con todos los permisos) por la matriz de esta tabla. La export pública (`PERMISOS`, `Permiso`, `PERMISOS_POR_ROL`) no cambia de nombre ni de tipo.
- `lib/auth/permisos.test.ts`: reemplaza la prueba TEMPORAL por casos (a)–(d) y la prueba de positivo.
- Sin cambios en `lib/auth/accion.ts`, en ninguna acción de `lib/data/actions/`, en el schema ni en la base de datos.

## Inventario de uso (fuente: `lib/auth/inventario-acciones.json`, grep de `protegerAccion`)

- Acciones protegidas por `protegerAccion`: 187 antes y 187 después (`grep -rho "protegerAccion(" lib/data/actions | wc -l`).
- Desglose: 170 con permiso, 3 de sesión de cliente, 14 públicas, 0 pendientes.

## Tabla rol × permiso

Leyenda: X = concedido. Admin siempre tiene todos.

| Permiso | Acc. | admin | desarrollador | comercial | compras | taller | finanzas | supervisora_qa | Dónde se usa (archivo) |
|---|---|---|---|---|---|---|---|---|---|
| erp:acceso | 3 | X | X | X | X | X | X | X | `lib/data/actions/longpoll.ts`, `lecturas-sesion.ts`, `app/erp/layout.tsx` |
| cotizador:leer | 5 | X | X | X | | | | | `lecturas-cotizador*.ts`, `public.ts`; `app/erp/(modern)/cotizador`, `vista-previa-propuesta` |
| cotizador:escribir | 3 | X | X | X | | | | | `core.ts`, `public.ts`; `app/erp/(modern)/cotizador` |
| proyectos:leer | 2 | X | X | X | | | | | `core.ts`, `lecturas-proyecto.ts`; `app/erp/(modern)/proyectos` |
| proyectos:escribir | 25 | X | X | X | | | | | `core.ts`, `f7-tienda.ts`; `app/erp/(modern)/cotizador` |
| clientes:leer | 1 | X | X | X | | | | | `lecturas-clientes.ts`; `app/erp/(modern)/clientes` |
| clientes:escribir | 2 | X | X | X | | | | | `core.ts` |
| contratos:escribir | 3 | X | X | X | | | | | `core.ts`, `f3.ts` |
| catalogo:leer | 5 | X | X | X | | | | | `lecturas-catalogo.ts`; `app/erp/(modern)/catalogo` |
| catalogo:escribir | 16 | X | X | | | | | | `core.ts` (productos y plantillas) |
| comercial:leer | 2 | X | X | X | | | | | `lecturas-comercial.ts`, `lecturas-pedidos-web.ts` |
| comercial:escribir | 5 | X | X | X | | | | | `leads.ts`, `f5.ts` |
| compras:leer | 1 | X | X | | X | | | | `lecturas-compras.ts` |
| compras:escribir | 11 | X | X | | X | | | | `f4.ts`, `f6.ts` |
| taller:leer | 2 | X | X | | | X | | | `lecturas-taller.ts`, `lecturas-herramientas.ts` |
| taller:escribir | 3 | X | X | | | X | | | `f4.ts` |
| produccion:leer | 2 | X | X | | | X | | X | `lecturas-proyecto-detalle.ts` (snapshot calidad/desarrollo) |
| produccion:escribir | 22 | X | X | | | X | | X | `f3.ts`, `f5.ts` |
| garantia:leer | 1 | X | X | | | X | | X | `lecturas-garantia.ts` |
| garantia:escribir | 7 | X | X | | | X | | X | `f5.ts` |
| finanzas:leer | 1 | X | X | | | | X | | `lecturas-finanzas.ts`; `app/erp/(modern)/finanzas` |
| finanzas:escribir | 13 | X | X | | | | X | | `core.ts`, `f6.ts`, `f7-tienda.ts` |
| equipo:leer | 1 | X | X | | | | | | `lecturas-equipo.ts` |
| equipo:escribir | 6 | X | X | | | | | | `f3.ts` (solo admin por regla; ver decisiones) |
| sistema:escribir | 1 | X | X | | | | | | `core.ts` (`actualizarParametro`) |
| sistema:leer | 0 | X | X | | | | | | sin acciones |
| tienda:escribir | 3 | X | X | | | | | | `f7-tienda.ts` |
| marketing:leer | 5 | X | X | | | | | | `lecturas-portafolio.ts`, `catalogo-espacios.ts`, `renders.ts` |
| marketing:escribir | 19 | X | X | | | | | | `portafolio.ts`, `renders.ts`, `catalogo-espacios.ts`, `atributos-tecnicos.ts` |

Nota de alcance del mapeo de pantallas: el cruce con `app/erp` se hizo por nombre de acción importada. Solo produjo coincidencias para catálogo, cotizador, proyectos, finanzas, clientes y el layout. El resto de pantallas (taller, compras, garantía, marketing, equipo) no se cruzó de forma completa.

## Justificación por rol

- **admin**: todos los permisos, sin cambios.
- **desarrollador**: todos los permisos. Se mantiene el acceso que hoy tiene (la producción lo tiene en 1 usuario). Es un rol técnico; ver decisiones.
- **comercial**: cotizador (`cotizador:*`, `core.ts`, `public.ts`), proyectos (el cotizador define el proyecto, `proyectos:escribir` aparece en `core.ts`), clientes (`clientes:*`, `leads.ts` convierte leads en clientes), contratos (`contratos:escribir`), catálogo solo lectura, pedidos web y comercial. No recibe `catalogo:escribir` ni finanzas.
- **compras**: `compras:*` (`f4.ts`, `f6.ts`, `lecturas-compras.ts`). Nada más.
- **taller**: `taller:*` (`f4.ts`, herramientas), `produccion:*` (`f3.ts`, `f5.ts`, `lecturas-proyecto-detalle.ts`), y `garantia:*` (`f5.ts`, `lecturas-garantia.ts`). Produce y repara; decisión a revisar.
- **finanzas**: `finanzas:*` (`core.ts`, `f6.ts`, `f7-tienda.ts`, `lecturas-finanzas.ts`).
- **supervisora_qa**: `produccion:*` (crear checks, citaciones de calidad, reprocesos y veredictos en `f3.ts`/`f5.ts`) y `garantia:*` (diagnóstico de casos). Decisión a revisar.

Permisos sin dueño de rol canónico (solo admin y desarrollador): `catalogo:escribir`, `equipo:*`, `sistema:*`, `tienda:escribir`, `marketing:*`. Motivo: ninguno de los 7 roles canónicos tiene como área esos módulos según el código.

## Decisiones a revisar por el Supervisor

1. **desarrollador = todos los permisos.** Rol técnico, con el acceso actual. Si debe ser más restrictivo, cambiar su línea en `PERMISOS_POR_ROL`.
2. **comercial con `proyectos:escribir` (25 acciones, incluye `eliminarProyecto`)** y `contratos:escribir`. Es la lectura que el código sugiere (el cotizador define el proyecto), pero el alcance es amplio.
3. **`catalogo:escribir` solo admin/desarrollador.** Comercial solo lee catálogo. Si comercial mantiene el catálogo, añadirlo.
4. **taller y supervisora_qa comparten `produccion:*` y `garantia:*`.** No hay rol canónico que dueñe esas áreas; se asignó por el contenido de las acciones.
5. **`marketing:*`, `tienda:escribir`, `equipo:*`, `sistema:*` sin rol dueño.** Ningún rol canónico los tiene, salvo admin/desarrollador. Si marketing o tienda necesitan un rol, hay que decidirlo.
6. **Efecto en producción**: los usuarios reales (2 admin, 1 desarrollador, según la lectura de producción de la tarea) conservan exactamente la matriz de su rol. No se rompe ningún acceso actual. Los roles nuevos solo afectan a usuarios que aún no existen.

## Salida real de verificación

Entorno de prueba: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder'` y `SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min'`.

```
$ npx tsc --noEmit
TSC_EXIT=0

$ npx eslint lib/auth
ESLINT_EXIT=0

$ npx tsx lib/auth/permisos.test.ts
ok - (a) admin tiene todos los permisos
ok - desarrollador tiene todos los permisos (decisión a revisar)
ok - (b) ningún rol fuera de admin/desarrollador tiene sistema:escribir ni equipo:escribir
ok - todo rol canónico tiene erp:acceso y solo permisos conocidos
ok - (c) cada permiso usado por protegerAccion({permiso}) existe en PERMISOS
ok - (d) negativo: rol sin el permiso no lo obtiene (compras no tiene finanzas:escribir)
ok - (d) negativo: rol de prueba fuera de la matriz no obtiene erp:acceso
ok - positivo: compras con compras:escribir ejecuta la acción
permisos.test.ts: 8 casos ok
EXIT=0

$ npx tsx lib/auth/cobertura-acciones.test.ts
cobertura-acciones.test.ts: ok. 187 acciones marcadas, 0 pendientes de decisión (documentadas).
EXIT=0

$ otros tests del área que leen la matriz (exit codes)
EXIT=0  lib/auth/accion.test.ts
EXIT=0  lib/auth/longpoll-permiso.test.ts
EXIT=0  lib/asistente/matriz-permisos.test.ts
EXIT=0  lib/ops/__pruebas__/autorizar.test.ts
EXIT=0  lib/auth/accion-cliente.test.ts, autoria.test.ts, invitaciones.test.ts, verificadores.test.ts

Conteo de cobertura antes y después
  protegerAccion( en lib/data/actions: antes 187, después 187
  inventario-acciones.json: 187 entradas, 170 con permiso, 3 cliente, 14 públicas
```

Línea base previa al cambio: `tsc` exit 0; `permisos.test.ts` 2 casos ok (la prueba TEMPORAL); `cobertura-acciones.test.ts` 187 acciones, 0 pendientes.

## NO verificado

- No se verificó contra la base real ni se leyeron roles de producción en esta sesión. Los usuarios y roles mencionados vienen de la tarea, no de una consulta propia.
- No se corrieron `npx eslint .` (todo el repo) ni `npx next build`. Solo se lintó `lib/auth`.
- No se probó la UI de `app/erp` con cada rol. El cruce con pantallas es parcial (ver nota de alcance).
- No se corrieron las suites completas de `lib/ops` ni `lib/asistente`. Solo los tests que leen la matriz.
- No se verificó que el usuario de producción tipo "desarrollador" siga funcionando en navegador; el cambio no altera su matriz, pero no se probó en runtime.
- No hay commit de push: la rama está en local.
