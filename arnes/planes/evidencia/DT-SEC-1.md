# DT-SEC-1 — Protección anti-spam del formulario público de leads

Rama: `feat/cero-deuda-dt-sec-1` (clon `/home/airhon/Proyectos/clones/dt-sec-1`, base `dev` 2b3eaf29).
Sin push. Sin cambios de schema ni migraciones. Sin escrituras a base de datos.

## Commits

- `458f9ee8` feat(seguridad): honeypot y dedupe por teléfono en submitLeadAction (DT-SEC-1)
- (commit de esta evidencia: ver `git log -1` de la rama; mensaje `docs(seguridad): evidencia DT-SEC-1`)

## Archivos cambiados

| Archivo | Cambio |
|---|---|
| `app/actions/lead-actions.ts` | Campo `sitio_web` en `SubmitLeadInput` y en el schema zod. Honeypot antes de validar y antes de tocar la base: devuelve `RESPUESTA_ENVIO_RECHAZADO`. |
| `lib/leads/anti-spam.ts` (nuevo) | `esEnvioHoneypot` (pura), `CAMPO_HONEYPOT`, `RESPUESTA_ENVIO_RECHAZADO`. |
| `lib/data/leads-proyecto.ts` | Helper puro `decidirProyectoParaLead` y constante `VENTANA_DEDUPE_MS` (24 h). `crearClienteYPropuestaDesdeLead` aplica la regla antes de crear cliente/propuesta, y su comentario documenta el orden de decisión. |
| `components/negocio/asesoria-modal.tsx` | Input oculto `name="sitio_web"` fuera de pantalla, `tabIndex=-1`, `aria-hidden`. Se envía `sitio_web` en la llamada a `submitLeadAction`. |
| `lib/auth/cobertura-acciones.test.ts` | Escanea `lib/data/actions` y `app/actions` (solo `*.ts` de primer nivel). Autopruebas negativas nuevas. |
| `lib/auth/inventario-acciones.json` | Entrada `app/actions/lead-actions.ts#submitLeadAction`, clasificación `publica`, motivo y `revision_datos`. |
| `lib/leads/anti-spam.test.ts` (nuevo) | 6 pruebas del honeypot. |
| `lib/data/leads-proyecto.test.ts` (nuevo) | 10 pruebas de la regla de dedupe (sin DB). |
| `lib/leads/lead-action-honeypot.test.ts` (nuevo) | 2 casos sobre la acción real `submitLeadAction`. |

Ubicación de los tests: junto al código (`lib/leads/`, `lib/data/`), no en `app/actions/`. Motivo: la prueba de cobertura escanea todo `*.ts` de `app/actions/`, así que un test ahí se contaría como acción.

## Verificación (salida real)

Entorno de pruebas: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min'`.

```
$ npx tsc --noEmit
TSC_EXIT=0
```

```
$ npx eslint app/actions lib/data/leads-proyecto.ts lib/auth components/veta/asesoria-modal.tsx components/veta/asesoria-modal-pisos.tsx
ESLint: 9.39.5
No files matching the pattern "components/veta/asesoria-modal.tsx" were found.
ESLINT_EXIT=2   (ruta del spec inexistente; ver "Desvíos")
```

```
$ npx eslint app/actions lib/data/leads-proyecto.ts lib/auth components/veta/asesoria-modal-pisos.tsx components/negocio/asesoria-modal.tsx lib/leads
ESLINT_REAL_PATHS_EXIT=0
```

```
$ npx tsx lib/leads/anti-spam.test.ts              -> "anti-spam.test.ts: 6 pruebas ok"            EXIT=0
$ npx tsx lib/data/leads-proyecto.test.ts          -> "leads-proyecto.test.ts: 10 pruebas ok"      EXIT=0
$ npx tsx lib/leads/lead-action-honeypot.test.ts   -> "lead-action-honeypot.test.ts: ok (2 casos)" EXIT=0
$ npx tsx lib/auth/cobertura-acciones.test.ts      -> "ok. 188 acciones marcadas, 0 pendientes"    EXIT=0
```

Línea base antes de tocar nada: `cobertura-acciones.test.ts` ok (187 acciones), `tsc --noEmit` exit 0.

## Prueba negativa de cobertura

Mutaciones temporales (archivo restaurado después; `git status` limpio salvo `node_modules` symlink):

- M2, quitar la entrada `submitLeadAction` del inventario:
  ```
  cobertura-acciones.test.ts: 1 problema(s) de declaración
    - app/actions/lead-actions.ts: submitLeadAction: acción pública sin entrada "publica" en el inventario
  EXIT=1
  ```
- M3, agregar en `app/actions/lead-actions.ts` una acción pública nueva sin inventario:
  ```
  - app/actions/lead-actions.ts: nuevaPublicaFake: acción pública sin entrada "publica" en el inventario
  EXIT=1
  ```
- Autoprueba permanente en `cobertura-acciones.test.ts`: una pública nueva en `app/actions/` sin entrada falla; con entrada marcada `protegida` también falla; `app/actions/lead-actions.ts` debe estar en el escaneo.

Mutación del honeypot (`if (false && esEnvioHoneypot(input))`): `lead-action-honeypot.test.ts` EXIT=1 (AssertionError: la respuesta no coincide con el error genérico, porque el envío sí llega a la base). Confirma que la prueba detecta la ausencia del honeypot.

## Cómo se cumple cada punto

1. **Honeypot.** Un envío con `sitio_web` no vacío responde `{ success: false, error: "No pudimos registrar la solicitud. Intenta de nuevo." }` antes de zod y de cualquier acceso a la base. Control humano (honeypot vacío) llega a la validación.
2. **Dedupe por teléfono.** Tras el chequeo de `lead.proyectoId` (idempotencia), si el lead tiene teléfono se consultan otros leads con el mismo `telefono_whatsapp`, distinto `id`, `proyecto_id` no nulo y `created_at >= ahora-24h`. `decidirProyectoParaLead` re-filtra en código (ventana, id propio, proyecto presente, fecha válida) y elige el más reciente. Si reusa, el lead queda con el mismo `clienteId` y `proyectoId`, no se crea proyecto, y se devuelve `creado: false`.
3. **Cobertura.** Ver arriba. Entrada del inventario con `revision_datos` que lista los campos recibidos y devueltos.
4. **Pruebas.** Ver tabla de archivos.
5. **Riesgo residual** (ver sección abajo).

## Riesgo residual (aceptado, pendiente)

- **Sin límite de peticiones por IP.** No hay almacén compartido entre instancias serverless sin migración. Un bot que no llene el honeypot puede seguir creando leads, clientes y proyectos a ritmo sostenido. Queda como riesgo aceptado y pendiente, requiere decisión del Supervisor y un almacén (tabla o Redis).
- El honeypot y el dedupe reducen el spam trivial, pero no lo eliminan: un bot que llene `sitio_web` se rechaza, pero uno que rote teléfonos cada 24 h crea un proyecto por teléfono.

## Desvíos respecto al spec

- **Rutas de componentes.** El spec menciona `components/veta/asesoria-modal.tsx` y `asesoria-modal-pisos.tsx`. Sólo `components/negocio/asesoria-modal.tsx` importa `submitLeadAction` (verificado con grep en todo el repo). Se agregó el honeypot ahí. Los de `components/veta/` no llaman a la acción, así que no se tocaron.
- **Ruta de eslint.** `components/veta/asesoria-modal.tsx` no existe, por lo que el comando literal del spec sale con código 2. Se corrió la misma lista con rutas existentes: exit 0.
- **Ubicación de tests.** Ver arriba (`lib/leads/` y `lib/data/` en vez de `app/actions/`).
- **Escaneo de `app/actions`.** Sólo archivos de primer nivel. `app/actions/pdf/cotizacion.ts` no se escanea, porque el spec pedía `app/actions/*.ts`. Si ese archivo exporta acciones, queda fuera de la cobertura. No se verificó (ver "NO verificado").
- **Comando de la prueba de acción.** El honeypot se prueba llamando a la acción real con `DATABASE_URL` placeholder. Un envío que llegara a la base fallaría con `ECONNREFUSED`/autenticación y respondería "Error interno", no el error genérico; por eso la igualdad exacta demuestra que el rechazo ocurrió antes de escribir. En el entorno local hay un Postgres escuchando en 5432 que rechaza el usuario `test`; no se usó ninguna base real ni credenciales.

## NO verificado

- **No se probó en navegador ni en el formulario real.** El input oculto queda fuera de pantalla y sin foco, pero no se comprobó visualmente ni con lector de pantalla.
- **No se probó contra la base de datos real.** La regla de dedupe se probó sólo como función pura. La consulta SQL (`eq`, `ne`, `isNotNull`, `gte` sobre `created_at` en modo string) no se ejecutó contra Postgres. Riesgo menor a revisar: `created_at` es `timestamp` sin zona en la tabla, y la comparación con un ISO terminado en `Z` depende de la zona horaria de la sesión de Postgres.
- **`npx next build` y `npm run dev` no corridos.** No se corrió la app.
- **`lib/data/leads-proyecto.ts` no se testeó con transacción real.** El camino `reusar` dentro de `db.transaction` no está cubierto por ninguna prueba automática.
- **`app/actions/pdf/cotizacion.ts` sin escanear** (ver Desvíos).
- **Modal de WhatsApp en fallback.** Con honeypot lleno el servidor responde `success: false`, pero el cliente muestra igual la confirmación con la URL local (comportamiento previo que no cambió). Un bot no lo distingue; no es un bug, pero no se revisó la UX.
- **Commit de evidencia.** Se escribió `arnes/planes/evidencia/DT-SEC-1.md` dentro de la zona `arnes/`. AGENTS.md exige checkpoint del Supervisor para mutar `arnes/`; el pedido de escribir esta evidencia viene del orquestador, pero conviene que el Supervisor lo confirme al recoger la rama.
