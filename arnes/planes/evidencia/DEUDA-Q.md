# Evidencia DEUDA-Q · exposición pública (H-1, H-2, H-3, H-4) y pruebas DX-03 a DX-06 y DX-02

Fecha: 2026-11-30 · Rama `feat/deuda-q` (desde `feat/deuda-codigo` 21b2c64) · Sin push.
Entorno: `DATABASE_URL` y `SESSION_SECRET` placeholders (no son credenciales). Pruebas de integración contra Postgres 18 efímero en Docker (`npm run test:integracion`). Sin conexión a producción.

## A. Exposición pública

### H-1 · `listarPortafolioPublicadosAction` · CERRADO

- La acción ya no devuelve `proyectoId`. El tipo público es `PortafolioPublico = Omit<Portafolio, 'proyectoId'>` (`lib/data/actions/public.ts`).
- Búsqueda de uso en UI: `app/(publico)/portafolio/PortafolioListaClient.tsx`, `app/(publico)/page.tsx`, `app/sitemap.ts`, `app/llms.txt/route.ts`. Ninguna usa `proyectoId` de la lista. Solo cambió el tipo del prop de `PortafolioListaClient`.
- Prueba: `lib/db/__pruebas__/h1h2-exposicion-publica.integracion.ts`. La lista no contiene `proyectoId` ni `clienteId`, y el UUID del proyecto no aparece en la respuesta. Un borrador no sale.

### H-2 · `listarTestimoniosPublicadosAction` · CERRADO

- La acción ya no devuelve `clienteId` ni `proyectoId`. El tipo público es `TestimonioPublico`.
- La UI sí usaba `proyectoId`: `app/(publico)/testimonios/page.tsx` cruzaba `proyectoId` contra la lista de portafolio para armar el enlace `/portafolio/<slug>`. Se cambió el enlace para que no dependa del id interno. La acción resuelve `slugPortafolio` (slug público, primera obra publicada del proyecto) en el servidor. La página ya no pide la lista de portafolio. Este cambio está reportado.
- Prueba: la misma `h1h2-exposicion-publica.integracion.ts`. Ningún UUID de cliente ni de proyecto aparece en la respuesta. El testimonio con obra recibe `slugPortafolio` del borrador no publicado; el testimonio sin proyecto recibe `null`.

### H-3 · `obtenerPropuestaPublicaAction` · RIESGO ACEPTADO (decisión del director)

- Sin cambio de código. Se mantiene el cálculo en vivo cuando no hay versión publicada, con la regla G2 (sin campos internos).
- Registrado en `lib/auth/inventario-acciones.json` (campo `revision_datos`): el UUID del proyecto funciona como enlace, igual que la URL pública actual. Motivo: existen enlaces compartidos con clientes desde antes de las versiones.

### H-4 · `hidratarClientePropuesta` · BLOQUEADO (conflicto con la decisión)

- No se implementó. La decisión dice: "solo acepta `proyectoId` (uuid) y nada más". El código no lo permite sin romper funciones:
  - `app/(publico)/propuesta/[proyectoId]/page.tsx` pasa el snapshot completo de la versión, incluido el caso `?version=N` (snapshot pasado que no se puede reconstruir desde el id).
  - `app/erp/vista-previa-propuesta/[proyectoId]/page.tsx` pasa el resultado de `previsualizarPropuestaPublicaAction` (sin publicar).
  - Las pruebas `n1`, `g2`, `dt01`, `dt02` pasan snapshots.
- Validar con un Zod estricto de las claves de primer nivel tampoco es seguro sin revisar los snapshots guardados: `filtrarSnapshotPublico` conserva con `...resto` las claves heredadas de versiones anteriores, y no tengo forma de verificarlas sin leer producción. Rechazar una clave antigua dejaría sin mostrar propuestas ya enviadas a clientes.
- Decisión que se necesita del Supervisor: (1) separar la lectura de la versión (`{proyectoId}` → snapshot) de la hidratación, para que la hidratación reciba solo el id; o (2) validación estricta de claves después de verificar en producción las claves de `propuestas_versiones.snapshot_json`. Hasta entonces H-4 queda abierto.

## B. Pruebas

### DX-03 · concurrencia de lotes · CERRADO

- Prueba: `lib/db/__pruebas__/m3-lote-concurrencia.integracion.ts`. Ocho rondas. En cada una, dos `propuestas.confirmar` simultáneos sobre la misma propuesta `finanzas.lote_movimientos`. Una ejecuta (`sinCambios: false`); la otra no escribe (`sinCambios: true`, o `ConflictoEstado` sin escritura). Exactamente una fila por ronda y un solo cambio de saldo.
- Protección: `repositorioPropuestasDrizzle.cambiarEstado` (`lib/ops/repositorio.ts`), transición condicionada `pendiente → ejecutada` dentro de la transacción.
- Prueba negativa (mutación): se quitó la condición `eq(t.estado, desde)` de `cambiarEstado`. La prueba falla con `actual: 2, expected: 1`. Archivo restaurado con `git checkout`.
- Salida real: `ok   DX-03 8 rondas de dos confirmaciones simultáneas: una escribe, la otra no duplica (8 movimientos, saldo 1800036)`.

### DX-04 · equivalencia del lote contra la base · CERRADO

- Versión anterior: `git show 5aec9fe:lib/asistente/ops/finanzas-lote.ts` y `finanzas.ts`, copiadas en `lib/db/__pruebas__/referencia/anterior/` sin cambios de lógica. Solo se reapuntaron imports; `herramientas.ts` es un shim de tipos y `tienePermiso`. `finanzas.ts` lleva `@ts-nocheck` (la función `operacionesFinanzas` no usada tiene parámetros sin tipo; la prueba solo usa `PuertoFinanzas` y `topeMovimientoPesos`).
- Adaptador de la versión anterior: el SQL de `lib/asistente/operaciones/finanzas-produccion.ts` (5aec9fe), enlazado a la base efímera en vez del `db` global.
- Prueba: `lib/db/__pruebas__/dx04-lote-equivalencia.integracion.ts`. Siete escenarios (válido; fila inválida; duplicado dentro del lote; duplicado contra la base; tope del lote; tope por movimiento; cuenta inexistente) en dos bases efímeras idénticas. Compara resultado (escribe o rechaza), filas de movimiento, saldo final y que preparar no escribe.
- Diferencias de montaje (documentadas en la cabecera de la prueba): la versión anterior toma los topes de variables de entorno y la nueva de la base (mismos valores); la procedencia de la versión anterior se simula; en el escenario de cuenta inexistente la nueva rechaza por procedencia y la anterior por cuenta no encontrada (ambas rechazan, sin escritura; textos distintos).
- Prueba negativa (mutación): se cambió el tipo `credito`/`debito` en `insertarMovimiento` de `lib/ops/entidades/finanzas-lote.ts`. La prueba falla en el escenario válido: `mismas filas de movimiento en base`. Archivo restaurado.
- Salida real: `ok   DX-04 7 escenarios: mismo resultado, mismas filas y mismo saldo en base (0 diferencias)`.

### DX-05 · vencimiento y límite · CERRADO

- Prueba: `lib/db/__pruebas__/dx05-vencimiento-limite.integracion.ts`. Usa los repositorios de producción (`repositorioTokensMcp`, `repositorioLimiteMcp`) sobre la base efímera y el reloj inyectado.
- Vencimiento: token creado en T0; vigente en T0 + 90 d − 1 ms; vencido en T0 + 90 d y después.
- Límite: 61 peticiones MCP secuenciales (`manejarMcpOps`) en el mismo minuto simulado. Las 60 primeras → 200. La 61 y la 62 → 429 con `Retry-After: 50`. Contador de la ventana = 62 (cuenta también las rechazadas, como está implementado). Al empezar el minuto siguiente → 200.
- Salida real: `ok   DX-05a ...` y `ok   DX-05b ...`.

### DX-06 · zona horaria · CERRADO para columnas timestamptz; HALLAZGO ABIERTO DT-06b

- Prueba: `lib/db/__pruebas__/dx06-zona-horaria.integracion.ts`. Escribe procedencia y token con reloj fijo T = 2026-11-29T15:00:10Z.
- `procedencia_asistente.creado_en` / `vence_en` (timestamptz): la base y la app leen T y T + 1 h. OK en cualquier zona.
- `tokens_mcp.expira_en` (timestamptz): la base y la app leen T + 90 días. OK en cualquier zona.
- HALLAZGO DT-06b: `tokens_mcp.creado_en`, `ultimo_uso_en` y `revocado_en` son `timestamp` SIN zona (ver `lib/db/schema.ts`). La base guarda la hora UTC de T (correcto). La app los lee con `new Date(texto)`, que interpreta la hora como local del proceso.
  - Salida con zona America/Bogota (y con la zona por defecto de este entorno, -05): `HALLAZGO DT-06b tokens_mcp.creado_en: la aplicación lee 2026-11-29T20:00:10.000Z, esperado 2026-11-29T15:00:10.000Z (desfase 5 h)`.
  - Con `TZ=UTC` (servidor Vercel) la lectura es correcta: `info tokens_mcp.creado_en: la aplicación lee T (zona UTC)`.
  - Es el mismo desfase de 5 h que se observó en F7. Lo que se ve en pantalla depende de la zona del proceso que escribe/lee.
  - Corrección (requiere checkpoint del Supervisor, cambia el schema): convertir las columnas a `timestamptz`, o leer como UTC en `aFila` de `lib/mcp/repositorio-tokens.ts`. No se cambió nada aquí.
- Prueba: el criterio se verifica sobre las columnas timestamptz (no bloquea el cierre de DX-06). El hallazgo se imprime como diagnóstico, sin fallar la suite.

### DX-02 · pruebas de navegador · NO EJECUTADO (criterio registrado)

- Estado del repo: Playwright está configurado (`playwright.config.ts`, `tests/e2e/`), pero el único spec es `tests/e2e/cotizador.diseno.spec.ts` (diseño del cotizador con datos mock, `DATA_IMPL=mock`). No hay specs para la propuesta pública ni para la pantalla de topes.
- Por qué no se ejecutó: no existe prueba que correr. Hacer una nueva con base efímera implica un servidor de desarrollo con `DATA_IMPL=drizzle`, datos sembrados y, para los topes, una sesión de empleado (`PanelConfiguracion` en `components/asistente/`). Eso es trabajo nuevo, fuera del encargo.
- Criterio (pendiente, descripción de cada pantalla y resultado esperado):
  - `/propuesta/<proyectoId>` (sin sesión): carga con encabezado de la propuesta, espacios, ítems y total. No aparece ningún `clienteId` ni `proyectoId` en el HTML.
  - `/portafolio` y `/testimonios` (sin sesión): la tarjeta de testimonio con obra enlaza a `/portafolio/<slug>` (no a un id).
  - Configuración del asistente, panel de topes: muestra los valores guardados (`topes_movimientos`), se pueden guardar, y un valor inválido se rechaza con mensaje.

## Verificación (salida real)

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint lib app components` | exit 0, 0 errores, 36 avisos (avisos preexistentes; ninguno en archivos nuevos) |
| `*.test.ts` de `lib/ops`, `lib/asistente`, `lib/mcp`, `lib/auth`, `lib/db`, `lib/propuesta`, `lib/data` (62 archivos) | 60 de 62 con exit 0. Fallan `lib/data/queries/coverage.test.ts` (15 acciones de plantillas sin registrar en el manifest) y `lib/data/mock-store.test.ts` (línea 1199, `porSlug` devuelve `undefined`). **Ambos fallan igual en la base `feat/deuda-codigo` sin mis cambios** (verificado con `git stash`). Fuera de alcance; no se corrigieron. |
| `npm run test:integracion` | verde, exit 0 (incluye las pruebas nuevas: h1h2, m3-lote-concurrencia, dx04, dx05, dx06) |
| `npx next build` (placeholders) | exit 0 |
| `grep -rln "sk-or-\|sk-ant-\|AIza" app lib components conocimiento scripts` | vacío |

## Lo que no se pudo verificar y por qué

- H-4: no implementado (conflicto de diseño, ver arriba).
- DX-02: no ejecutado (ver arriba).
- DT-06b: hallazgo abierto (requiere decisión del Supervisor sobre el schema).
- Las dos fallas unitarias de `lib/data` son preexistentes y fuera del alcance del encargo.
