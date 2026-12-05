# DT-E2E: suite de humo de navegador (Riesgo 6) y WS-J del cotizador

Rama: `feat/cero-deuda-e2e` (clon `/home/airhon/Proyectos/clones/dt-e2e`, desde `origin/dev` 2b3eaf29). No se hizo push. No se tocó `/home/airhon/Proyectos/empresa_muebles`.

## 1. Entorno de prueba

- Postgres efímero: contenedor `dt-e2e-pg18` (`postgres:18`), `127.0.0.1:55433`, base `muebles_test`. `max_connections=400` (con 100 el dev server agotaba conexiones: `sorry, too many clients already`).
- Migraciones: `drizzle/v3/baseline/0001` + `drizzle/v3/nuevas/0041..0049`, aplicadas con `psql -v ON_ERROR_STOP=1`. Resultado: 90 tablas (igual que la verificación de `release-cero-deuda.md` §3).
- `scripts/test-local-setup.ts` (225 triggers de notificación) y `scripts/seed-test-local.ts` con `TEST_DB_PORT=55433`. Ambos guards aceptan el puerto por variable de entorno; no se modificó ningún guard.
- `.env.test.local` creado localmente (gitignored, `.env*`). Contiene solo valores de prueba: `DATA_IMPL=drizzle`, la URL del contenedor local y un `SESSION_SECRET` placeholder de 50 caracteres (iron-session exige 32+). No se leyó ningún `.env` del repo principal.
- `node_modules` del clon es un symlink al de la carpeta principal (según la instrucción). No se commitea.

## 2. Cambios

| Archivo | Cambio |
|---|---|
| `tests/e2e/humo.spec.ts` (nuevo) | Suite de humo: 4 rutas públicas + 37 rutas del ERP. Por ruta: HTTP < 400, sin texto "Application error", sin `pageerror`, sin errores de consola de React (`hydrat`, `minified react error`, `warning:`, `react`). |
| `playwright.config.ts` | Proyecto `humo` (depende de `plantillas-guard` y `setup`). `webServer.command` usa `next start` si `E2E_SERVIDOR=produccion`; por defecto sigue `next dev`. |
| `package.json` | `test:e2e:humo` (build + `next start` + proyecto humo), `test:e2e:diseno`. |
| `tests/e2e/cotizador.diseno.spec.ts` | WS-J (ver §4). Los 3 `test.fixme` pasan a `test` reales. |

Commits: ver §7.

## 3. Resultados (salida real)

| Comando | Exit | Resultado | Log |
|---|---|---|---|
| `npx tsc --noEmit` | 0 | sin errores | `/tmp/dt-e2e-tsc2.log` |
| `npx eslint playwright.config.ts tests/e2e/humo.spec.ts tests/e2e/cotizador.diseno.spec.ts` | 0 | 0 errores, 0 avisos | `/tmp/dt-e2e-eslint2.log` |
| `npm run test:e2e:plantillas` (final) | 0 | **10 passed** (incl. setup y guard) | `/tmp/dt-e2e-plantillas-final.log` |
| `npm run test:e2e:humo` (final, `next start`) | 0 | **43 passed**: setup, guard, 4 públicas, 37 ERP | `/tmp/dt-e2e-humo-4.log` |
| `npm run test:e2e:diseno` (final) | 1 | **3 passed, 1 failed** (tablet-768) | `/tmp/dt-e2e-diseno-1.log` |

Detalle del fallo de diseño (real, no del harness):

```
  1) [diseno] cotizador.diseno.spec.ts:22:7 › cotizador carga sin desbordar en tablet-768
    Error: scrollWidth vs viewport
    Expected: <= 768
    Received:    944
```

La pantalla del cotizador desborda horizontalmente a 768 px (944 px de ancho de documento). Movil-360 y escritorio-1280 pasan. No se corrigió el UI: la tarea es de pruebas. Queda como prueba roja a propósito, sin `test.fail` ni `skip`, para que el Supervisor decida si se corrige el layout o se marca como deuda con fecha.

### Historial de corridas de humo (importante para interpretar el verde)

| Corrida | Modo | Resultado | Causa |
|---|---|---|---|
| humo-1 | dev, DB con `max_connections=100` | 40 pasan, 3 fallan | `too many clients already` en el servidor. Se subió `max_connections` a 400. |
| humo-2 | dev | 40 pasan, 3 fallan | `ERR_EMPTY_RESPONSE` y luego `ERR_CONNECTION_REFUSED` en `/erp/proyectos/…/portafolio`. |
| humo-3 | dev | 38 pasan, 5 fallan | El proceso `next-server` murió. Kernel: `Out of memory: Killed process … next-server … anon-rss:4181572kB` (`journalctl -k`). El host tiene 15 GB y otros dev servers activos. |
| humo-4 | `next build` + `next start` | **43 pasan** | Sin caídas. |

Consecuencia: el humo corre contra el build de producción (`next start`), no contra `next dev`. Esto también ejecuta la ruta de errores de hidratación de producción (errores minificados de React). La suite de plantillas y la de diseño siguen en dev.

Caveat: `next dev` por sí solo sí pasa la suite en una corrida aislada de la ruta que falló (`humo.spec.ts -g portafolio`, 3/3 passed). La caída es de memoria del dev server, no de la página. Sin causa raíz de la fuga de memoria.

## 4. WS-J: E2E del cotizador (opción A del Supervisor NO implementada)

El Supervisor decidió opción A (mock en las lecturas). No la implementé. Motivo:

1. La lectura del cotizador es `obtenerSnapshotCotizadorAction` (`lib/data/actions/lecturas-cotizador.ts`). El layout `app/erp/(modern)/cotizador/[proyectoId]/layout.tsx` la llama en el **servidor** (`qc.prefetchQuery` dentro del RSC). Esa llamada no pasa por el navegador, así que `page.route` no puede mockearla.
2. El mock de datos (`lib/data/mock-store.ts`, `fixtures.ts`/`DATA_IMPL=mock`) fue retirado en la release (`release-cero-deuda.md` §2). No hay una costura de mock en `lib/data`.
3. Una costura para mock dentro del servidor exige cambiar código de producción (flag en las acciones o alias de módulo en `next.config`). Eso queda fuera de una tarea de pruebas, y lo decide el Supervisor.

Lo hecho en su lugar: los tres `test.fixme` del cotizador pasan a `test` reales contra la base local desechable, con el proyecto sembrado `00000000-0000-4000-8000-000000000201` ("Proyecto de Pruebas"). Las lecturas son reales, no fixtures. Esto cubre más que el mock (usa Drizzle y las acciones reales), pero no es la opción A. **Pendiente de confirmación del Supervisor.**

Los `test.fixme` del cotizador antes de este cambio: 3 (uno por viewport), todos con el comentario "PENDIENTE: el cotizador lee de Postgres aunque DATA_IMPL=mock". No quedan `fixme` ni `skip` en `tests/e2e/`.

## 5. Cobertura

Cubiertas (41 pruebas de humo + cotizador):

- Públicas: `/`, `/colecciones`, `/portafolio`, `/politica-de-privacidad`.
- ERP (sesión admin): `/erp/login`, `/erp/catalogo`, `/erp/catalogo/acabados`, `/erp/catalogos/espacios-arquitectonicos`, `/erp/clientes`, `/erp/clientes/[cliente sembrado]`, `/erp/comercial`, `/erp/compras`, `/erp/cotizador`, `/erp/cotizador/new`, `/erp/cotizador/[proyecto sembrado]` (+ `/contrato`, `/cuenta-cobro`), `/erp/equipo`, `/erp/finanzas` (+ `/cuentas-cobro`, `/obligaciones`, `/parametros`), `/erp/garantia`, `/erp/herramientas`, `/erp/pedidos-web`, `/erp/portafolio` (+ `/atributos-tecnicos`, `/galeria`, `/nuevo`, `/testimonios`), `/erp/proveedores`, `/erp/taller`, `/erp/proyectos/[proyecto sembrado]` (+ `/calidad`, `/cronograma`, `/desarrollo`, `/documentos`, `/entrega`, `/instalacion`, `/portafolio`), `/erp/vista-previa-propuesta/[proyecto sembrado]`.

No cubiertas, con motivo:

| Ruta | Motivo |
|---|---|
| `/erp/login/activar` | Requiere un token de invitación; la semilla no crea invitaciones. |
| `/erp/compras/[ordenCompraId]`, `/recepcion` | Requiere una orden de compra sembrada; la semilla no crea compras. |
| `/erp/compras/proveedores/[proveedorId]` | Requiere un proveedor sembrado; la semilla no crea proveedores. |
| `/erp/equipo/[personaId]` | Requiere una persona sembrada; la semilla no crea personas. |
| Resto de públicas (`/espacios/*`, `/bitacora`, `/cuenta/*`, `/propuesta/[proyectoId]`, `/testimonios`, `/como-trabajamos`, `/conocenos`, `/para-arquitectos`, etc.) | Fuera de la lista mínima pedida (4 públicas). Añadirlas es trivial en `RUTAS_PUBLICAS`. |

Login del ERP: funciona con la semilla (`admin@dev.local` / `dev-local`, tabla `usuarios`, login por Drizzle). Ninguna ruta del ERP se omitió por falta de sesión.

## 6. Lo que no se verificó (NO verificado)

- `npm run test:integracion`, `npm run verify:unit`, `npx eslint .` completo, `tests/componentes` (Playwright CT) y `tests/dx02`: no se corrieron.
- El humo verifica "carga sin excepciones ni errores de React". No verifica contenido, flujos de escritura ni diseño visual, salvo el cotizador.
- Dev server: la fuga de memoria no está diagnosticada (solo se midió el OOM). El humo en producción no la reproduce, pero la causa sigue sin investigar.
- Playwright usa `next start` en el humo; no se probó `next start` con datos reales ni la base de Neon. La base usada es solo la local desechable.
- El `SESSION_SECRET` local es placeholder; no se probó nada de sesiones en producción.
- Riesgo de lectura de consola: solo se consideran errores con las palabras clave de React. Otros errores de consola (p. ej. recursos 404) no fallan la prueba por diseño.
- No se verificó la suite en un entorno limpio (CI). Se corrió en esta máquina con el contenedor `dt-e2e-pg18` (sigue corriendo; retirar con `docker rm -f dt-e2e-pg18`).

## 7. Commits

Ver `git log --oneline origin/dev..feat/cero-deuda-e2e` en el clon. Sin push.

## 8. Decisiones pendientes para el Supervisor

1. Confirmar si WS-J se cierra con la variante "base desechable real" (implementada) o si se mantiene la opción A, que exige una costura de mock en código de producción.
2. Tablet-768 del cotizador: corregir el desborde o marcarlo como deuda con fecha. Hoy la prueba está roja a propósito.
3. Humo en `next start` (no en `next dev`) por el OOM del dev server; confirmar que es el modo aceptado para la suite de humo.
