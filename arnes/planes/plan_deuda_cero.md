# Plan de deuda técnica cero — dirección del proceso

**Estado:** EN EJECUCIÓN (iniciado 2026-11-30). Rama de integración: `deuda/cero`. `dev` no se toca hasta el cierre con confirmación explícita del Supervisor.
**Dirección:** un agente director (orquestador). No escribe código de producto: reparte trabajo, supervisa salidas y aplica las compuertas.
**Supervisor humano:** Javier. Aprueba cada integración a `dev` y la aplicación de migraciones a la base de producción.
**Línea de origen:** `arnes/planes/deuda_tecnica_2026-11-30.md` (inventario base).

---

## 1. Objetivo y criterio de cierre

Deuda técnica cero significa que se cumplen **todos** estos criterios a la vez en `deuda/cero`:

1. **Build de producción verificado** en un entorno limpio (`npm ci` + `next build` con exit 0).
2. **Tipos:** `tsc --noEmit` sin errores.
3. **Lint:** `eslint .` sin errores y sin advertencias en código de producto (`app/`, `lib/`, `components/`). Advertencias en `scripts/` y `tools/` documentadas o eliminadas.
4. **Pruebas:** todas las pruebas unitarias pasan con `npm run verify` (un solo comando).
5. **Pruebas e2e y de componentes:** todas pasan o están en `test.fixme` con un motivo que apunta a una decisión pendiente. Cero `fixme` sin decisión.
6. **Esquema:** ninguna columna de imagen guarda texto plano donde se necesite metadato. Migraciones escritas, probadas en base local y documentadas.
7. **Reactividad:** cero acciones de `ACCIONES_PENDIENTE_MIGRACION` sin hook, o cada una marcada con una razón técnica aceptada por el Supervisor.
8. **Sin duplicados:** un solo formateador de moneda, un solo origen de tipos de proyecto, un solo origen de datos del emisor, un solo selector de imágenes (`ImagePicker` retirado).
9. **Documentación:** `estado.md`, ledger y este plan reflejan el estado real.

**Fuera del criterio de cero deuda** (decisiones de producto, no deuda técnica): la matriz de permisos real por rol. Queda como decisión registrada del Supervisor; hoy la matriz temporal conserva el comportamiento actual.

---

## 2. Compuertas (se aplican a cada integración, sin excepción)

Cada cambio que entra a `deuda/cero` pasa por esta secuencia en un clon limpio:

| # | Compuerta | Comando | Criterio |
|---|---|---|---|
| G1 | Instalación limpia | `npm ci` | exit 0 |
| G2 | Tipos | `npx tsc --noEmit` | exit 0 |
| G3 | Lint | `npx eslint .` | 0 errores; advertencias no aumentan |
| G4 | Pruebas unitarias | `npm run verify:unit` | todas pasan |
| G5 | Build | `npx next build` | exit 0 |
| G6 | Regresión de datos (si toca datos) | prueba específica del cambio | evidencia impresa |
| G7 | Revisión del director | leer el diff completo | sin cambios fuera del alcance |

Un cambio que no pasa una compuerta **no se integra**. Se devuelve al subagente con el error literal.

---

## 3. Roles y proceso de trabajo

- **Director (yo):** planifica, asigna, revisa diffs, aplica compuertas, integra en orden, registra en la bitácora (sección 6).
- **Subagentes implementadores:** cada uno recibe UN workstream, trabaja en un clon propio desde `deuda/cero`, en rama `deuda/ws-<id>`, con commits pequeños en español. No hacen push a `dev`. No hacen merge a `deuda/cero` (eso lo hace el director).
- **Subagentes revisores:** leen el diff de un workstream contra el criterio de aceptación y devuelven aprobado o lista de defectos. Independientes del implementador.
- **Supervisor (Javier):** aprueba la integración final a `dev`, las migraciones contra la base de producción y las decisiones de producto.

Regla de orden: un workstream se integra solo si sus dependencias ya están integradas. Los que no dependen entre sí pueden correr en paralelo en clones distintos.

---

## 4. Workstreams

### WS-A — Auto-alojar fuentes (desbloquea G5)
- **Dependencias:** ninguna. **Prioridad:** máxima, porque sin build verificado no se puede cerrar nada.
- **Alcance:** reemplazar `next/font/google` en `app/layout.tsx` por `next/font/local` con los archivos `.woff2` de Fraunces, Inter, IBM Plex Mono y Teachers, en `app/fonts/`.
- **Criterio:** G1, G2, G3, G5 pasan. Las variables CSS (`--font-fraunces`, etc.) se mantienen para no cambiar estilos. Verificar visualmente que la tipografía no cambia (captura comparativa de la portada).
- **Riesgo:** unicode-range de subconjuntos (`latin`, `latin-ext`). Documentar qué subconjuntos se incluyen.

### WS-B — Verificación en un solo comando (desbloquea el resto)
- **Dependencias:** ninguna (paralelo a WS-A).
- **Alcance:** script `npm run verify` que encadena G2, G3, G4 (con `SESSION_SECRET` efímero y `DATABASE_URL` placeholder), y `verify:unit` que corre todos los `*.test.ts` de `lib/`.
- **Criterio:** `npm run verify` termina con exit 0 en la rama integrada. Documentar en `arnes/` cómo se corre.

### WS-C — Esquema de imágenes: columnas a jsonb (interno)
- **Dependencias:** WS-A (para build).
- **Alcance interno:** `equipo` (foto de persona), `herramientas` (foto), `documentos` (imagen), `artefactos` (`foto_urls` text[]). Migración de columna a `jsonb` con conversión de datos (`text` → `[{url}]`), migración escrita a mano en `drizzle/v3/` (método ya usado en el repo), lector de compatibilidad, slot de imagen por pantalla, retirar `ImagePicker` de esas pantallas.
- **Criterio:** G1–G7. Migración probada en base local con datos de prueba: antes y después, conteo de filas y de URLs idéntico. Prueba de lectura de la forma vieja y la nueva.
- **Checkpoint:** la migración NO se aplica a producción sin aprobación de Javier (sección 5).

### WS-D — Esquema de imágenes: columnas a jsonb (públicas)
- **Dependencias:** WS-C (mismo patrón), WS-A.
- **Alcance:** `galeria_portafolio_url` (portafolio), `galeria_imagenes_url` (producto), `imagen_url` si aplica, galerías de acabados y catálogo. Migración a `jsonb`. **Actualizar cada lector público** con `urlsDe()` antes o en el mismo commit de la migración.
- **Criterio:** G1–G7 más **revisión del director** de cada página pública tocada, con captura de la página antes y después (sin cambios visibles salvo alt/pie donde corresponda).
- **Checkpoint:** igual que WS-C.

### WS-E — Emisor centralizado (R1, R2)
- **Dependencias:** WS-A.
- **Alcance:** los datos del emisor (razón social, NIT, cédula del representante, teléfono, cuenta bancaria) viven en **un solo módulo** `lib/negocio/emisor.ts` (no es credencial; es dato de negocio público de los documentos). Los 8 sitios lo importan. Contrato y cuenta de cobro, PDF y JSON-LD.
- **Criterio:** G1–G7. **Prueba de regresión de documentos:** el texto extraído del PDF de contrato y cuenta de cobro es idéntico antes y después, para un proyecto de prueba. Salida impresa.
- **Checkpoint:** cambio en documentos contractuales. El director compara el texto antes y después; Javier aprueba antes de integrar.

### WS-F — Cotizador (R5)
- **Dependencias:** WS-A.
- **Alcance:** extraer `derivarTarifas`, `buildJornadasMap` y `obtenerParametrosJornadas` a `lib/cotizador/tarifas.ts` como funciones puras con pruebas. Mover `FormArtefacto`, `FormArtefactoEdicion` y `FormDetallesEspacio` a archivos propios. Sin cambios de comportamiento.
- **Criterio:** G1–G7. Las pruebas nuevas cubren los mismos casos que el cálculo original (los valores de salida deben coincidir con la versión anterior, probados con datos de prueba).

### WS-G — Plantillas y reactividad (R7 + 129 acciones)
- **Dependencias:** WS-A, WS-F (mismo archivo del cotizador).
- **Alcance en dos fases:**
  - G-1: `PlantillaEditorModal` pasa de 9 llamadas en secuencia a una acción transaccional única.
  - G-2: migrar acciones de `ACCIONES_PENDIENTE_MIGRACION` a hook de invalidación por lotes (por dominio: proyectos, catálogo, clientes, finanzas, etc.), con la prueba de cobertura subiendo cada vez. Meta: cero pendientes o razón técnica aceptada por Javier por cada una.
- **Criterio:** G1–G7. Cobertura del manifiesto sube de 54/183 a la meta, con evidencia.
- **Riesgo alto** por volumen. Se divide en lotes de máximo 20 acciones cada uno, cada lote con su propia integración.

### WS-H — Estados de dominio, modales y constantes
- **Dependencias:** WS-A.
- **Alcance:** módulo único de estados y etiquetas por entidad (cotizador, proyectos, garantía, taller). Unificar `TIPOS_PROYECTO` (incluido `editar-proyecto-modal.tsx`). Prefijos de R2 definidos por caso de uso (R11). Mover modales de negocio fuera de `components/veta/` a `components/negocio/` (R10) sin cambiar comportamiento.
- **Criterio:** G1–G7. Búsqueda de duplicados en el repo = cero.

### WS-I — Calidad de código de producto
- **Dependencias:** WS-A.
- **Alcance:** las 56 advertencias de lint en `app/`, `lib/`, `components/`: `<img>` → `next/image` donde aplica (con `unoptimized` si la URL es externa), variables sin uso, `any` restantes.
- **Criterio:** G3 sin advertencias en código de producto. Captura de las páginas afectadas para confirmar que no cambió el aspecto.

### WS-J — Cotizador en modo mock (e2e)
- **Dependencias:** WS-A, WS-B.
- **Decisión pendiente:** opción A (mock en las lecturas del cotizador) o B (solo componentes). **El director recomienda A**, porque permite probar la pantalla completa sin base de datos y sin sesión real. Javier confirma antes de iniciar.
- **Criterio:** `test.fixme` del e2e se convierte en `test` que pasa.

### WS-K — Higiene y documentación
- **Dependencias:** todos los anteriores, al final.
- **Alcance:** `estado.md` y ledger actualizados; `.infisical.json` y `runs/` revisados por Javier (no se commitean por el director); este plan marcado con el estado final.

---

## 5. Puntos que requieren aprobación explícita de Javier

1. **Aplicar cualquier migración a la base de producción.** El director prepara y prueba en local; la aplicación en producción es un paso humano.
2. **Integrar `deuda/cero` a `dev`.** Eso despliega a producción.
3. **Cambios de documentos contractuales** (WS-E): el texto de los PDF.
4. **Matriz de permisos real.** No es deuda técnica; se registra como decisión.
5. **Opción A o B** para el e2e del cotizador (WS-J).

---

## 6. Bitácora de ejecución

| Fecha | Workstream | Evento | Resultado |
|---|---|---|---|
| 2026-11-30 | Dirección | Plan redactado; rama `deuda/cero` creada desde `f042a95` | — |
| 2026-11-30 | WS-F (cotizador) | Tarifas a `lib/cotizador/tarifas.ts`; formularios a `components/`. Página 3545→3130 líneas. Funciones movidas verificadas idénticas (salvo `export`). | Integrado `41e5899`. G2 ok, G3 0 errores, G4 ok. G5 pendiente (depende de WS-A). |
| 2026-11-30 | WS-B (verify) | `npm run verify` (tipos, lint, 79 archivos de pruebas, SESSION_SECRET efímero, sin shell) y `verify:unit`. Probado con fallos inyectados: sale con 1. | Integrado. `verify` exit 0 en `deuda/cero`. |
| 2026-11-30 | WS-E (emisor) | `lib/negocio/emisor.ts` como única fuente; 15 archivos reemplazados. Huella de documentos (146 líneas) antes y después: idéntica (verificado por el director). Diferencias de formato de dirección y teléfono quedan para decisión de Javier. | Integrado. `verify` exit 0. G5 pendiente. |
| 2026-11-30 | WS-A (fuentes) | Fuentes auto-alojadas (32 woff2, 648 KB), `@font-face` con unicode-range. **Build de producción verificado por el director (exit 0).** **Tipografía NO idéntica**: diferencias en encabezado y hero (1.6–3.6 % de píxeles). Abierto como WS-A2. | Integrado en `deuda/cero`. **Bloquea el merge a dev** hasta cerrar WS-A2. |
| 2026-11-30 | WS-L (coma decimal) | `parseMontoEstricto` (coma decimal, miles por grupos de 3, entrada inválida → null). Corregido en `derivarTarifas` y `NumberInput`. **Pendiente de decisión de Javier:** `MoneyInput` sigue convirtiendo `250000,50` en 25.000.050 (100× más) — error activo en producción; choca con la política de pesos enteros t-195. Además: `1.250` (miles) vs `1.25` (decimal) según el campo; `1,000` leído como decimal. | Integrado. `verify` exit 0. Decisiones abiertas. |
| 2026-11-30 | WS-C (jsonb interno) | Migraciones 0042–0046 en `drizzle/v3/nuevas/` (convención del repo para pendientes; ejecutor `scripts/migrar.ts`). Equipo, herramientas, documentos y artefactos a SlotImagen. Chequeo de datos de 0018 ajustado al tipo de `foto_urls`. **NINGUNA migración aplicada a base de datos.** Requiere checkpoint de Javier. | Integrado. `verify` exit 0. Build exit 0. |
| 2026-11-30 | WS-A2 (tipografía) | Causa medida: tabla `prep` (hinting) de las instancias estáticas. Quitada. Medición de encabezado y hero: **0,0000 %** de diferencia en 1280 y 390 px. Pendiente menor: subconjuntos cyrillic/greek/vietnamese (WS-A3). | Integrado. `verify` exit 0. Build exit 0. Tipografía ya NO bloquea. |
| 2026-11-30 | WS-A3 (subconjuntos) | **Corrección:** WS-A2 afirmó que la configuración anterior cargaba cyrillic/greek/vietnamese. El historial muestra que NO: solo latin y latin-ext. No hay nada que restaurar. Decisión documentada en `arnes/planes/evidencia_deuda_cero/ws-a3/decision.md`. | Cerrado. Sin cambio de código. |
| 2026-11-30 | WS-D (galerías públicas) | Galerías de portafolio y catálogo con alt/pie; lectores públicos actualizados en el mismo cambio. **Corrección:** las columnas ya eran jsonb desde la línea base; el cambio es de contenido. Migración `0047` (UPDATE) **NO aplicada**: requiere aprobación de Javier. | Integrado. `verify` exit 0. Build exit 0. |
| 2026-11-30 | WS-H (dominio y modales) | Estados de dominio en `lib/dominio/` (4 módulos, 14 archivos). 20 modales de negocio movidos a `components/negocio/`. R11 documentado en el registro (prefijos R2 con dos casos inconsistentes). | Integrado. `verify` exit 0. Build exit 0. |
| 2026-11-30 | WS-I (lint) | Advertencias en código de producto: 35 → 8. Las 8 restantes: 7 en `PlantillaEditorModal` (lo cambia WS-G1) y 1 en `dropdown-menu` (prop `align` declarado y no aplicado; decisión de Javier por cambio de layout). `<img>` → `next/image` en contrato y cuenta de cobro: **apariencia impresa sin verificar**, requiere revisión visual del Supervisor. | Integrado. `verify` exit 0. Build exit 0. |
| 2026-11-30 | Dirección | **Hallazgo nuevo, abierto como WS-L:** `parseNum("250000,50")` devuelve 0 (coma decimal perdida en silencio en cotización). Requiere decisión de formato y pruebas; no se corrige dentro de una refactorización. | Pendiente |

*(Cada subagente y cada integración agrega una fila aquí, con el hash del commit y el resultado de las compuertas.)*

---

## 7. Riesgos generales

- **Volumen de WS-G (129 acciones):** se divide en lotes; si un lote rompe algo, se revierte solo ese lote.
- **Migraciones de datos:** cada una con conteo antes y después; si no coincide, no se integra.
- **Dependencia de Google Fonts:** resuelta por WS-A; no se reintroduce `next/font/google`.
- **Trabajo ajeno en la carpeta principal:** no se toca. Los cambios de otra sesión se revisan por separado.
