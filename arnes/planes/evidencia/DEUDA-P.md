# Evidencia DEUDA-P · deuda de código (DT-06, DT-09 a DT-16)

Fecha: 2026-11-30 · Rama `feat/deuda-codigo` (desde `FETCH_HEAD` de `dev` del remoto `Airhonreality/empresa_muebles`) · Sin push.
Entorno de pruebas: `DATABASE_URL` y `SESSION_SECRET` placeholders (no son credenciales). La prueba de integración usó Postgres 18 efímero en Docker.

## Commits

| Commit | Ítem | Asunto |
|---|---|---|
| da5cd85 | DT-06 | regla de carpetas de `drizzle/v3` + flujo documentado |
| 76e176f | DT-09 | duplicado de documento por código tipado |
| 842ce27 | DT-10 | inventario de acciones públicas con motivo y revisión de datos |
| 2d47bb4 | DT-12 | lint de `lib scripts app` sin errores |
| a7dcdeb | DT-13 | origen y dueño de `eventos_conversion_offline` |
| efbb5f2 | DT-14 | guía de re-ingreso de claves |
| 07fa9f0 | DT-15, DT-16 | marcado de planes y evidencias superados |

Todos llevan el trailer `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.

## Estado por ítem

| Ítem | Estado | Evidencia |
|---|---|---|
| DT-06 | Cerrado | `lib/db/cadena-migraciones.test.ts` (pasa con el estado actual, falla con un archivo suelto) |
| DT-09 | Cerrado | `lib/data/errors.test.ts`; grep sin `=== 'documento_duplicado'` |
| DT-10 | Cerrado (inventario y prueba). Cuatro hallazgos abiertos, ver abajo | `lib/auth/cobertura-acciones.test.ts`, `lib/auth/inventario-acciones.json` |
| DT-11 | Cerrado: 50 de 50 en verde. Causa no reproducida | sección DT-11 |
| DT-12 | Cerrado | `tsc` exit 0; `eslint` 0 errores |
| DT-13 | Documentado. **Dueño funcional: por asignar** | `arnes/planes/evidencia/DT13-origen-tablas.md` |
| DT-14 | Cerrado | `arnes/guias/reingreso-claves-proveedor.md`; `lib/asistente/cifrado.test.ts` (9 casos) |
| DT-15 | Cerrado con marcas | sección DT-15 |
| DT-16 | Cerrado con marcas | sección DT-16 |

Nota: en `arnes/planes/deuda_tecnica_plan_2026-11-30.md` la sección 4 lista DT-06 a DT-15. DT-16 no aparece allí; se trabajó según la descripción del encargo (planes que mencionan `produccion.ts` o `ASISTENTE_TOPE_` como vigentes).

## DT-06

- Prueba: `lib/db/cadena-migraciones.test.ts`. La historia 0000–0040 se permite por lista explícita (42 entradas, incluido el 0014 duplicado). `meta/` queda permitido.
- Salida real (estado actual):

```
cadena-migraciones.test.ts: ok. 58 archivos revisados, historia 42 listada.
```

- Prueba negativa (archivo `0099_prueba_negativa.sql` creado a propósito y borrado después):

```
cadena-migraciones.test.ts: 1 problema(s)
  - 0099_prueba_negativa.sql: archivo en la raíz de drizzle/v3/ fuera de la cadena histórica; las migraciones nuevas van en drizzle/v3/nuevas/
EXIT 1
```

- Flujo documentado en `drizzle/v3/meta/README.md`.

## DT-09

- Tipo: `DocumentoDuplicado` y `esDocumentoDuplicado` en `lib/data/errors.ts`. Se usan en `lib/data/actions/f3.ts`, `lib/data/mock-store.ts` y en las dos pantallas de equipo.
- Decisión: el código viaja en `message` además de en `codigo`. Las acciones de servidor de Next no garantizan conservar clases ni propiedades hasta el cliente en producción; el texto antiguo sí llegaba, así que el código en `message` es el camino seguro.
- Mensajes visibles sin cambio: "Ya existe un empleado con ese documento." (alta) y "Ya existe otro empleado con ese documento." (edición).
- Grep:

```
$ grep -rn "'documento_duplicado'" app lib components scripts
lib/data/errors.test.ts:18: ... new Error('documento_duplicado') ... 'el texto antiguo ya no es código'
lib/data/errors.test.ts:20: ... esDocumentoDuplicado('documento_duplicado') ...
```

Las dos coincidencias son la prueba que asegura que el texto antiguo ya no cuenta como código. Ninguna comparación de pantalla queda por texto.

- Prueba `lib/data/errors.test.ts`: `errors.test.ts: ok`.

## DT-10

- Prueba nueva (`cobertura-acciones.test.ts`): falla si el código declara `publica: true` sin entrada `publica` en el inventario; si el inventario marca pública algo que el código no declara; si falta `motivo`; si falta `revision_datos` (mínimo 20 caracteres).
- Inventario: las 14 acciones públicas tienen `motivo` y `revision_datos`. Se corrigieron dos motivos que decían "no filtra publicado" y "sin PII" de forma inexacta.
- Prueba negativa real (se añadió `zzPublicaNueva` con `publica: true` a `lib/data/actions/public.ts`, se corrió y se restauró):

```
cobertura-acciones.test.ts: 1 problema(s) de declaración
  - lib/data/actions/public.ts: zzPublicaNueva: acción pública sin entrada "publica" en el inventario (agregar con motivo y revision_datos)
```

- Salida con el código real: `cobertura-acciones.test.ts: ok. 186 acciones marcadas, 0 pendientes de decisión (documentadas).`

### Hallazgos de revisión de datos (no corregidos: requieren decisión del Supervisor)

- **H-1** `listarPortafolioPublicadosAction` devuelve la fila completa de `portafolio`, incluido `proyectoId`. `proyectoId` es el secreto que abre la propuesta pública (`obtenerPropuestaPublicaAction`), así que la lista pública permite leer la propuesta de ese proyecto. Recomendación: proyectar sin `proyectoId`.
- **H-2** `listarTestimoniosPublicadosAction` devuelve la fila completa, incluidos `clienteId` y `proyectoId`. El comentario del código dice "solo los campos que ya expone el sitio", y no se cumple. Recomendación: proyectar contenido, nombreAutor, barrio, tipoProyecto, rating, fuente, urlFuente.
- **H-3** `obtenerPropuestaPublicaAction`: si no hay versión publicada, sirve el cálculo en vivo del proyecto a quien tenga el UUID. Es decisión de diseño documentada en el motivo; hay que confirmarla.
- **H-4** `hidratarClientePropuesta` es pública y procesa un payload arbitrario del llamador (lo devuelve filtrado). Confirmar si debe ser interna.

Menores (sin acción): `listarProductosTiendaVisiblesAction` y el detalle de producto exponen `inventarioDisponible` (stock).

## DT-11

Comando: `npx tsx lib/asistente/bucle.test.ts` repetido 50 veces seguidas, con el mismo entorno placeholder. Cada ejecución: exit code y número de casos `ok`. Las líneas `[ops] error interno` son trazas intencionales de las pruebas de adaptador, no fallos.

```
1 exit=0 ok=15 fallos_lineas=9
2 exit=0 ok=15 fallos_lineas=9
3 exit=0 ok=15 fallos_lineas=9
4 exit=0 ok=15 fallos_lineas=9
5 exit=0 ok=15 fallos_lineas=9
6 exit=0 ok=15 fallos_lineas=9
7 exit=0 ok=15 fallos_lineas=9
8 exit=0 ok=15 fallos_lineas=9
9 exit=0 ok=15 fallos_lineas=9
10 exit=0 ok=15 fallos_lineas=9
11 exit=0 ok=15 fallos_lineas=9
12 exit=0 ok=15 fallos_lineas=9
13 exit=0 ok=15 fallos_lineas=9
14 exit=0 ok=15 fallos_lineas=9
15 exit=0 ok=15 fallos_lineas=9
16 exit=0 ok=15 fallos_lineas=9
17 exit=0 ok=15 fallos_lineas=9
18 exit=0 ok=15 fallos_lineas=9
19 exit=0 ok=15 fallos_lineas=9
20 exit=0 ok=15 fallos_lineas=9
21 exit=0 ok=15 fallos_lineas=9
22 exit=0 ok=15 fallos_lineas=9
23 exit=0 ok=15 fallos_lineas=9
24 exit=0 ok=15 fallos_lineas=9
25 exit=0 ok=15 fallos_lineas=9
26 exit=0 ok=15 fallos_lineas=9
27 exit=0 ok=15 fallos_lineas=9
28 exit=0 ok=15 fallos_lineas=9
29 exit=0 ok=15 fallos_lineas=9
30 exit=0 ok=15 fallos_lineas=9
31 exit=0 ok=15 fallos_lineas=9
32 exit=0 ok=15 fallos_lineas=9
33 exit=0 ok=15 fallos_lineas=9
34 exit=0 ok=15 fallos_lineas=9
35 exit=0 ok=15 fallos_lineas=9
36 exit=0 ok=15 fallos_lineas=9
37 exit=0 ok=15 fallos_lineas=9
38 exit=0 ok=15 fallos_lineas=9
39 exit=0 ok=15 fallos_lineas=9
40 exit=0 ok=15 fallos_lineas=9
41 exit=0 ok=15 fallos_lineas=9
42 exit=0 ok=15 fallos_lineas=9
43 exit=0 ok=15 fallos_lineas=9
44 exit=0 ok=15 fallos_lineas=9
45 exit=0 ok=15 fallos_lineas=9
46 exit=0 ok=15 fallos_lineas=9
47 exit=0 ok=15 fallos_lineas=9
48 exit=0 ok=15 fallos_lineas=9
49 exit=0 ok=15 fallos_lineas=9
50 exit=0 ok=15 fallos_lineas=9
```

Resultado: 50 de 50 con exit 0, 15 casos `ok` cada una, 0 casos `not ok`.

El fallo original ("Violación de segmento") no se reprodujo en 50 ejecuciones (ni en las 3 anteriores del problema original). No se aisló causa porque no hubo fallo que aislar. Hipótesis no verificadas: un módulo nativo cargado en otro entorno de Node, o la ejecución en paralelo con otras pruebas. Si reaparece, anotar versión de Node, comando exacto y salida completa.

## DT-12

- `npx tsc --noEmit` → exit 0, 0 errores.
- `npx eslint lib scripts app` → 0 errores, 33 avisos.

Línea base previa: 24 errores, todos en `scripts/`.

Corregidos (triviales): `prefer-const` en `seed-missing-portfolio.ts`, `seed-notion.ts`, `ultimate-fix.ts`, `fix-orientation-r2.ts`.

Excluidos explícitamente en `eslint.config.mjs`, por archivo y con justificación escrita:
- `scripts/**/*.js`: `no-require-imports` desactivada. Son CommonJS de un solo uso.
- `dedupe-portfolio.ts`, `fix-orientation-r2.ts`, `seed-notion.ts`, `test-middleware.ts`, `ultimate-fix.ts`: `no-explicit-any` desactivada. Respuestas de API sin tipo.

Cualquier otra regla sigue activa en esos archivos. `tests/componentes/imagen.ct.spec.tsx` no se tocó: `tsc` no reporta nada y el lint de este encargo no cubre `tests/`.

## DT-13

Ver `arnes/planes/evidencia/DT13-origen-tablas.md`. Origen documentado (diseño en `demanda`, baseline 0040, escritor de t-188/t-189). **Dueño funcional: por asignar**, porque el repo no lo nombra.

## DT-14

- Guía: `arnes/guias/reingreso-claves-proveedor.md`.
- Mensaje probado: `lib/asistente/cifrado.test.ts` (ya existía) con el texto exacto "no se pudo descifrar la clave guardada: vuelva a ingresarla en Configuración del asistente".

```
$ npx tsx lib/asistente/cifrado.test.ts
9 casos ok
EXIT 0
```

## DT-15

Búsqueda sobre `arnes/planes/*.md`:

- `matriz-chat`: sin resultados.
- `herramientas planas`: 2 resultados (`diseno_capa_acciones_asistente.md`, `decisiones_director_asistente.md`). Ambos son la alternativa descartada, no un plan superado. Cada documento recibió una nota de cabecera (DT-15) que lo dice.

Ningún plan de etapas anteriores estaba vigente con esos nombres.

## DT-16

Búsqueda de `produccion.ts` y `ASISTENTE_TOPE_` en planes vigentes (`arnes/planes/*.md`): sin resultados. Los archivos `lib/asistente/produccion.ts`, `lib/mcp/produccion.ts` y `lib/ops/produccion.ts` ya no existen; `grep` de `ASISTENTE_TOPE_` en `lib app scripts` no da resultados.

Quedaban como vigentes en evidencias de su fecha. Se marcaron con una línea de superación que apunta a `lib/ops/registro.ts` o a `arnes/planes/evidencia/TOPES.md`:

- `arnes/planes/evidencia/M2.md`
- `arnes/planes/evidencia/M2-inventario.md`
- `arnes/planes/evidencia/M3.md` (afirmaba que había que definir `ASISTENTE_TOPE_*` en Vercel)
- `arnes/planes/evidencia/F7.md`
- `arnes/planes/evidencia/F7-final.md`

## Verificación final (salida real)

| Comando | Resultado |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint lib scripts app` | 0 errores, 33 avisos |
| Pruebas `*.test.ts` en `lib/ops`, `lib/asistente`, `lib/mcp`, `lib/auth`, `lib/db`, `lib/propuesta` (41 archivos) | 41 de 41 con exit 0 |
| `npm run test:integracion` | `✅ pruebas de integración en verde`, exit 0 |
| `npx next build` (con placeholders) | exit 0 |
| `grep -rlE` con forma de clave (prefijos de OpenRouter, Anthropic y Google seguidos de longitud real) sobre `app lib components conocimiento scripts arnes` | sin resultados (exit 1) |
| grep literal de prefijos de clave sobre `app lib components conocimiento scripts arnes` (como pide el encargo) | **no vacío**: 12 archivos de `arnes/planes/evidencia/` (M0, M1, M2, M3, M4, F1, F5, G1, G2, N1, DT01-DT02, DT05-DT07). Solo citan el propio comando de búsqueda; no contienen valores de clave. No se editaron por ser evidencia histórica. |

Árbol limpio tras los commits. No se hizo push ni se tocó `/home/airhon/Proyectos/empresa_muebles`.
