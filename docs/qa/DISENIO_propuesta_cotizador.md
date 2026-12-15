# Diseño: propuesta pública y cotizador (versiones, encabezado, móvil)

**Estado:** v2 — diseño tras resoluciones del diseñador (R1 a R5) y segunda revisión · **Fecha:** 2026-12-15
**Referencia:** `docs/qa/QA_propuesta_cotizador_checklist.md` (O1 a O11)
**Criterio transversal:** menos clics, menor carga cognitiva, uso en celular (390px), acciones entendibles sin modal, sin duplicar componentes, sin escritura que salte reglas de negocio, sin datos internos expuestos.

**Veredicto de la segunda revisión: APROBADO CON CONDICIONES** (ver sección 6). Los cuatro cambios obligatorios de la v1 quedan resueltos. Quedan decisiones para el Supervisor (sección 5) y un hallazgo nuevo sobre `eliminarVersionPropuestaAction`.

---

## 0. Cambios respecto a la v1

| Resolución | Qué cambió en el diseño |
|------------|-------------------------|
| R1 (D1) | Se elimina "Actualizar crea N+1 borrador". Flujo ejecutable: "Publicar nueva versión" (siempre crea N+1 desde el estado actual) y "Ver versiones anteriores" en solo lectura con aviso. "Actualizar versión in-place" pasa a CHECKPOINT_DECISION. |
| R2 (D4) | La lista pública muestra "Versión N", fecha y total. No muestra `propuestas_versiones.nombre`. Sin notas internas ni márgenes. |
| R3 (O1) | La comparación se llama "Cambios entre versiones" (diff de dos snapshots publicados). Es distinta de "Comparar variantes" (`ComparadorVersiones`, `EspacioPropuestaSeccion.tsx:429`), que no se duplica. Modo de la misma página: `/propuesta/[proyectoId]?comparar=A-B`. |
| R4 (O10) | El desplegable de estado ya existe en el encabezado. Se lleva a la lista (O9/O10). `actualizarEstadoProyectoAction` devuelve error explícito en transición inválida. |
| R5 | Chip de versión visible en móvil. Qué sale del `mobile-dock`. O8 precisado (handler de mouseup). `useMediaQuery` con `useSyncExternalStore`. Referencia de imágenes corregida. Compartir reutiliza el patrón de `copy-field.tsx`. |

---

## 1. Diseño propuesto

### 1.1 Encabezado del cotizador (`app/erp/(modern)/cotizador/[proyectoId]/page.tsx`)
- **Fila 1:** nombre del proyecto + desplegable de estado (ya existe, líneas 416-436; se conserva).
- **Fila 2:** chip `vN · <nombre opcional> · publicada <fecha>`. Visible en móvil (se quita `hidden lg:inline` de la línea 444). Sin total en el chip para no competir con el dock. *(Decisión de diseño, pendiente de verificación a 390px.)*
- **Fila 3:** acciones con ícono y etiqueta:
  - `[Publicar nueva versión]`: hoy es `versiones-propuesta` (línea 346) y abre `VersionesPropuestaModal`. Se reutiliza ese modal; no se crea otro. Se conserva el modal porque publicar es visible para el cliente y no tiene deshacer: la confirmación es necesaria. El modal ya pide nombre opcional y muestra el histórico.
  - `[Compartir]`: si hay versión publicada, copia el enlace `/propuesta/[proyectoId]` (o `?version=N`) y muestra toast. Si no hay versión publicada, publica (con la misma confirmación del modal) y luego copia el enlace. No existe hoy en el cotizador (verificado con grep).
  - `[$ IVA y garantía]` (línea 331) y `[Costos operativos]` (ver 1.5).
  - `[Propuesta pública]` (línea ~338) se conserva.
- **⋮ (secundarias):** duplicar y eliminar cotización. Sin cambios respecto al estado actual.

### 1.2 Propuesta pública (O1), `app/(publico)/propuesta/[proyectoId]/page.tsx`
- **Lista de versiones** arriba de la propuesta: "Versión N", fecha y total. Marca de vigente = `MAX(version)`. Abre la vigente por defecto. No muestra `nombre`, notas internas ni márgenes (R2).
- **Ver una versión anterior:** `?version=N` (ya existe, líneas 44-48). Se agrega aviso visible "Esta no es la versión vigente" cuando N no es el máximo. *(Pendiente de verificar si el aviso existe hoy.)*
- **Cambios entre versiones:** modo `?comparar=A-B` de la misma página. Muestra el diff de dos snapshots publicados (espacios, ítems, cantidades y montos que cambiaron). Solo lectura. No usa `ComparadorVersiones` (que compara variantes). Requiere una función pura de diff entre dos `snapshotJson`, que hoy no está verificada.

### 1.3 Versiones en el cotizador (O2), resolución R1
- **Publicar nueva versión:** crea N+1 desde el estado actual del cotizador (`publicarPropuestaAction`, `public.ts:449`, ya congela desde el estado vivo). Nada se edita.
- **Ver versiones anteriores:** el histórico del `VersionesPropuestaModal` ya lista versiones con "Ver" (abre `?version=N` en otra pestaña). Se agrega el aviso de no vigente en la vista pública (1.2). El cotizador no abre el snapshot dentro de sí mismo: abre la vista pública en solo lectura. Esto evita duplicar el renderizado.
- **Actualizar in-place:** NO se diseña. Ver checkpoint C1 (sección 5). Hoy el schema es insert-only (comentario en `schema.ts:1941` y `public.ts:378`), y el criterio de O2 "sin generar un número nuevo" queda pendiente de decisión.
- **O2 se marca parcialmente cumplido:** cumple (b) abrir versiones antiguas en solo lectura con aviso. No cumple (a) actualizar sin número nuevo.

### 1.4 Espacios (O3)
- Cada subsección con estado propio, colapsada por defecto. Solo "Detalle de espacio (texto)" queda abierta.
- Orden: texto, ítems, imágenes.
- Las imágenes están en `app/erp/(modern)/cotizador/components/FormDetallesEspacio.tsx` (líneas 100-102: tres `SlotImagen`), no en `BloqueContextoEspacio`. Hay que mover ese bloque después de ítems.

### 1.5 Costos operativos e IVA/garantía (O4, O5)
- Costos operativos: acceso propio en la fila 3, panel compacto con solo sus campos.
- IVA y garantía: quedan en `ParametrosFinancierosModal` (abierto desde el botón de la fila 3).
- Ambos paneles son de escritura de parámetros: pasan por sus funciones actuales, sin cambios de regla.

### 1.6 Resumen de costos (O6)
- Resumen por espacio (materiales, mano de obra, total) y totales generales.
- Reutiliza `ResumenCostosPropuesta` (`components/veta/sidebar-tree-propuesta.tsx:78-110`), que ya usa la propuesta pública (`PropuestaPublicaClient.tsx:508`).
- Requiere una función de cálculo pura compartida con la propuesta pública. **No verificado** (ver sección 3).

### 1.7 Móvil (O8), prioritario, no depende de D1
- Reproducir en 390px antes de cambiar nada.
- `components/veta/number-input.tsx`: ya tiene `inputMode="decimal"` (línea 80) y commit en blur. El problema real es `handleMouseUp` (líneas 64-68): hace `preventDefault` en el primer mouseup tras enfocar, para que el clic no deshaga la selección (t-194). En táctil también dispara, porque el navegador emite mouseup tras touchend.
  - Cambio propuesto: reemplazar `onMouseUp` por `onPointerUp` con `e.pointerType === 'mouse'`. En táctil no se intercepta. Esto conserva el comportamiento de escritorio.
- Botones −/+ de `FilaItemContrato`: ya tienen `min-h-11 min-w-11` en la rama móvil. No requieren cambio.
- `lib/hooks/useMediaQuery.ts`: `useState(false)` (línea 11) y `setValue` en `useEffect`. Cambio: `useSyncExternalStore(subscribe, () => mql.matches, () => false)`. Servidor y primer render en `false`, sin salto de hidratación.
- `[proyectoId]/page.tsx:137`: el `useEffect` que colapsa grupos al montar en móvil. Revisar que no cause salto visual tras el cambio.

### 1.8 Dock móvil (R5)
- **Se queda en el dock:** total acumulado y CTA principal (`+ Añadir Espacio`, o `Generar Contrato` si hay contrato). Sin cambio.
- **Sale del dock:** las cuatro acciones de la fila 3. Pasan a la fila 3 del encabezado en móvil como grilla de 2 columnas con 44px mínimo (sin scroll horizontal).
- Criterio: a 390px el dock tiene como máximo dos elementos y no tapa el contenido.

### 1.9 Lista de cotizaciones (O9), `app/erp/(modern)/cotizador/(lista)/page.tsx`
- Fila: nombre de la cotización, valor de la última versión, fecha de la última versión. Sin código (hoy se muestra `proj.codigo`, línea 113).
- Acciones con ícono: **Editar**, **Ver propuesta** (abre `/propuesta/[proyectoId]`, la vigente), **Eliminar** (con `window.confirm`, como hoy).
- El valor de la última versión: `obtenerEstadoPublicacionPropuestaAction` (`public.ts:432`) ya devuelve `ultimaVersion`, pero no el total. Hay que agregar el total leyendo el snapshot. Costo en listas largas: no verificado.

### 1.10 Estado de flujo (O10)
- Desplegable en la lista, con las mismas opciones que el encabezado (`destinosEstadoValidos`, `lib/cotizador/tarifas.ts:94`).
- Escritura solo por `actualizarEstadoProyectoAction` (`core.ts:47`).
- Cambio: en transición inválida, devolver error con motivo en vez de `null` (`core.ts:57`). También `null` cuando el proyecto no existe (`core.ts:50`) debe ser error. La UI muestra el motivo en el toast, igual que el `catch` del encabezado.

### 1.11 Ajuste con concepto (O11), no se ejecuta
- Columna `ajuste_concepto text nullable`, aditiva. Requiere checkpoint de schema (C4).

### 1.12 Fases
| Fase | Contenido | Dependencia |
|------|-----------|-------------|
| F0 | Móvil (O8): `NumberInput` (pointer), `useMediaQuery` con `useSyncExternalStore`, verificación 390px | - |
| F1 | Espacios (O3): subsecciones colapsadas, orden texto-ítems-imágenes | - |
| F2 | Cálculo puro compartido de resumen (O6) | - |
| F3 | Encabezado: fila 2 visible en móvil, fila 3 (Compartir, Costos operativos), dock sin acciones (O4, O5, 1.8) | F2 |
| F4 | Público: lista de versiones, aviso de no vigente, modo `?comparar=A-B` (O1) | paralelo a F1 |
| F5 | Cotizador: publicar y ver versiones anteriores (reusa modal y `?version=N`) (O2 parcial) | F3, F4 |
| F6 | Lista de cotizaciones: valor, fecha, Ver propuesta, Eliminar con confirmación (O9) | - |
| F7 | Estado de flujo en la lista y error explícito en `actualizarEstadoProyectoAction` (O10) | F6 |
| F8 | Ajuste con concepto (O11) | checkpoint de schema (C4) |
| F9 | Cierre PC y móvil, `tsc`, `eslint`, tests, `next build`, verificación 390px | todas |

### 1.13 Decisiones del diseñador (vigentes)
- **D1 = resuelta en v2:** no hay borrador persistido. Flujo: publicar N+1 y ver anteriores en solo lectura. In-place es C1.
- **D3:** Compartir publica con confirmación si no hay versión publicada. La confirmación es el modal existente.
- **D4:** lista pública sin `nombre`, sin notas internas ni márgenes.
- **D5:** el desplegable sigue la regla del servidor.

---

## 2. Revisión de decisiones (v1 → v2)

| # | Decisión | Veredicto v2 | Razón |
|---|----------|--------------|-------|
| D1 | Actualizar = N+1 | **RESUELTO** | Se cambia a publicar N+1 y ver anteriores en solo lectura. In-place queda como C1. |
| D3 | Compartir publica con confirmación | APRUEBA | Publicar es visible para el cliente. Se usa el modal existente, no un modal nuevo. |
| D4 | Lista pública sin notas internas | **RESUELTO, con riesgo abierto** | Se excluye `nombre`. Márgenes: no verificado, ver sección 3. |
| D5 | Desplegable = regla del servidor | APRUEBA | Ya existe. Se agrega el motivo del rechazo (1.10). |
| Encabezado 3 filas, 4 acciones | APRUEBA con cambio | Móvil: las 4 acciones salen del dock (1.8). |
| Chip de versión siempre visible | APRUEBA | Se quita `hidden` de la línea 444. |
| Costos operativos con acceso propio | APRUEBA | Ya existe `ParametrosFinancierosModal`; se separa en un acceso directo. |
| Compartir con toast | APRUEBA | Mismo patrón de `navigator.clipboard` que `copy-field.tsx:13`. No se reutiliza el componente visual `CopyField` (es un botón con su propia UI). |
| Espacios colapsados, texto primero | APRUEBA | Referencia corregida: `FormDetallesEspacio.tsx:100-102`. |
| Resumen con `ResumenCostosPropuesta` | APRUEBA | Falta la función pura compartida (no verificado). |
| O1: comparación | **RESUELTO** | "Cambios entre versiones" como diff de snapshots; no se duplica `ComparadorVersiones`. Ruta `[proyectoId]`. |
| O8: NumberInput y 44px | APRUEBA con precisión | `handleMouseUp` se limita a mouse con `onPointerUp`. Los 44px ya existen. |
| `useMediaQuery` arranca en false | APRUEBA | `useSyncExternalStore` con snapshot de servidor `false`. |
| O9: lista | APRUEBA con nota | Falta el total de la última versión (costo no verificado). |
| O10: estado de flujo | **RESUELTO** | Se lleva a la lista. Error explícito en el action. |
| O11: ajuste | APRUEBA | Bloqueado por C4. |
| F0 a F9 | APRUEBA | F0 no depende de D1. F7 re-acotada. F5 depende de D1 resuelta. |

---

## 3. Verificación en código

| Afirmación | Resultado | Evidencia |
|------------|-----------|-----------|
| `useMediaQuery` arranca en `false` y el efecto lo corrige | VERIFICADO | `lib/hooks/useMediaQuery.ts:11` (`useState(false)`), `:15-16` (efecto con `setValue`). `useIsMobile` en `:29`. |
| `NumberInput` tiene el problema focus/mouseup | VERIFICADO | `components/veta/number-input.tsx:59-68` (`handleFocus`, `handleMouseUp`), `:86` (`onMouseUp`). `inputMode="decimal"` en `:80`. |
| Ruta pública real | VERIFICADO | `app/(publico)/propuesta/[proyectoId]/page.tsx`. Usa `?version=N` en `:44-48`. |
| Modal de versiones con histórico, "Ver" y "Eliminar" | VERIFICADO | `components/negocio/versiones-propuesta-modal.tsx:29-144`. "Ver" abre `/propuesta/${proyectoId}?version=N`. Input de nombre opcional. Botón "Crear nueva versión" o "Publicar". |
| Botón de versiones en la barra del cotizador | VERIFICADO | `[proyectoId]/page.tsx:346-349` (`versiones-propuesta`). |
| Desplegable de estado en el encabezado | VERIFICADO | `[proyectoId]/page.tsx:416-436`, `disabled` si no hay destinos. |
| Chip de versión oculto en móvil | VERIFICADO | `[proyectoId]/page.tsx:444`, `hidden lg:inline`. |
| Dock móvil con total y CTA | VERIFICADO | `[proyectoId]/page.tsx:768-790` (`MobileDock` con `info` y `primary`). |
| Imágenes en `FormDetallesEspacio` | VERIFICADO | `app/erp/(modern)/cotizador/components/FormDetallesEspacio.tsx:100-102`. |
| `ResumenCostosPropuesta` en componente compartido | VERIFICADO | `components/veta/sidebar-tree-propuesta.tsx:78-110`; uso en `PropuestaPublicaClient.tsx:508`. |
| Comparación existente | VERIFICADO | `app/(publico)/propuesta/[proyectoId]/ComparadorVersiones.tsx:138` (props `variantes`). Botón "Comparar versiones" en `EspacioPropuestaSeccion.tsx:429`, render en `:466`. |
| `actualizarEstadoProyectoAction` devuelve `null` en transición inválida | VERIFICADO | `lib/data/actions/core.ts:47` (firma `Promise<Proyecto \| null>`), `:50` (proyecto no existe, `null`), `:57` (transición inválida, `null`). |
| El hook de estado tolera `null` | VERIFICADO | `useCotizadorQueries.ts`: `useActualizarEstadoProyectoMutation`, reducer `(snap, r) => (r ? upsertProyecto(snap, r) : snap)`. Cambiar a error exige revisar el manejo de errores del outbox (**no verificado**). |
| Lista de cotizaciones: código, sin select de estado, Eliminar con confirm | VERIFICADO | `(lista)/page.tsx:37` (`window.confirm`), `:113` (`proj.codigo`), `:139-140` (badge de estado, sin select), `:142` (eliminar solo `activa`). |
| `publicarPropuestaAction` congela desde el estado vivo | VERIFICADO | `lib/data/actions/public.ts:449`; el comentario de `:442` dice que reusa la misma lógica del cálculo. |
| Estado de publicación para el botón | VERIFICADO | `public.ts:432` (`obtenerEstadoPublicacionPropuestaAction`), devuelve `ultimaVersion`, no el total. |
| Insert-only de versiones | **CONTRADICHO en parte** | El schema lo declara (`schema.ts:1941`), pero `public.ts:415` define `eliminarVersionPropuestaAction` con `db.delete` sobre `propuestas_versiones`. Hay DELETE en código. Ver C2. |
| Campos internos del snapshot público | PARCIAL | `lib/propuesta/snapshot-publico.ts:9-12` es una lista de exclusión (ids internos, notas y correos internos del contrato). No hay exclusión de márgenes ni costos en ese archivo. En `componer-propuesta-publica.ts` y `publicar-espacio.ts` no aparecen "margen" ni "costo" (grep). La ausencia de márgenes en el snapshot no está verificada de punta a punta. |
| Aviso de versión no vigente en la vista pública | **NO VERIFICADO** | No revisado en `app/(publico)/propuesta/[proyectoId]/page.tsx`. |
| Comando "Compartir" existente en el cotizador | VERIFICADO (no existe) | grep sin resultados en `app/erp/(modern)/cotizador` ni `components/veta`. |

### No verificado
- Render real a 390px (no se ejecutó la app ni un navegador).
- Márgenes fuera del snapshot público de punta a punta (sección 3, fila de campos internos).
- Función pura compartida de cálculo entre cotizador y propuesta pública (O6).
- Función de diff entre dos `snapshotJson` (para "Cambios entre versiones").
- Ruta estable del total en `snapshotJson` para la lista (O9).
- Manejo de errores del outbox al cambiar `actualizarEstadoProyectoAction` a error explícito.
- Comportamiento táctil real de `NumberInput` tras el cambio a `onPointerUp`.
- Costo de leer snapshots completos para listar valores en la lista de cotizaciones.

---

## 4. Revisión (criterios)

| Criterio | Evaluación v2 |
|----------|---------------|
| Menos clics | Mejor: "Compartir" y "Costos operativos" en la fila 3. "Ver propuesta" desde la lista. |
| Menor carga cognitiva | Mejor: la lista pública y el histórico muestran solo versión, fecha y total. |
| Celular 390px | Mejor, no verificado: el dock queda con dos elementos y las acciones en grilla de 2 columnas. |
| Acciones entendibles sin modal | Parcial: publicar mantiene el modal existente por ser irreversible para el cliente. Es una excepción justificada. |
| Sin duplicar componentes | Cumple: reusa `VersionesPropuestaModal`, `ResumenCostosPropuesta`, `ParametrosFinancierosModal`, `destinosEstadoValidos`. No duplica `ComparadorVersiones`. |
| Sin escritura que salte reglas | Cumple en el diseño: publicar usa `publicarPropuestaAction`, estado usa `actualizarEstadoProyectoAction`. Riesgo existente: `eliminarVersionPropuestaAction` (C2). |
| Sin datos internos expuestos | Cumple en el diseño (no muestra `nombre`, notas ni margen). Márgenes: no verificado de punta a punta. |

---

## 5. Checkpoints del Supervisor (decisiones que no ejecuta un agente)

**C1 — "Actualizar versión in-place" (O2 criterio a).**
Pregunta exacta: "¿Autoriza que una versión publicada se pueda editar sin crear número nuevo? Esto rompe la regla insert-only del schema (`schema.ts:1941`), así que requiere cambio de regla o de schema. Opciones: (a) no, se mantiene publicar N+1 y ver anteriores (recomendado); (b) sí, con borrador persistido (cambio de schema) y registro de historial; (c) sí, con UPDATE sin borrador y aviso al cliente."

**C2 — Eliminar versiones publicadas (`eliminarVersionPropuestaAction`, `public.ts:415`).**
Pregunta exacta: "Hoy existe una acción que borra versiones publicadas, aunque el schema las declara insert-only. ¿Se mantiene como excepción documentada (retirar pruebas del histórico del cliente), se restringe a versiones de prueba, o se elimina?"

**C3 — Mostrar el total en la lista de cotizaciones (O9).**
Pregunta exacta: "¿Aprueba leer el total desde `snapshotJson` para cada fila de la lista, aun con listas largas, o prefiere guardar el total en una columna aditiva (cambio de schema)?"

**C4 — Ajuste con concepto (O11).**
Pregunta exacta: "¿Aprueba la columna aditiva `ajuste_concepto text nullable` en `ajusteArbitrario`?"

**C5 — Compartir publica sin ver el borrador.**
Pregunta exacta: "¿Aprueba que el botón Compartir publique la versión (visible para el cliente) con la confirmación del modal, cuando todavía no hay versión publicada?"

---

## 6. Veredicto y fases ejecutables

**Veredicto: APROBADO CON CONDICIONES.**
Condiciones: (1) C1 a C5 respondidos antes de la fase que dependa de cada uno; (2) F0 puede empezar ya; (3) ninguna fase toca `arnes/`, `AGENTS.md` ni el schema.

| Orden | Fase | Criterio de aceptación (una línea) | Estado |
|-------|------|------------------------------------|--------|
| 1 | F0 Móvil (O8) | En 390px, cantidades y números se editan con táctil sin que se deshaga la selección, y `useMediaQuery` no produce salto en el primer render. | Ejecutable ya |
| 2 | F1 Espacios (O3) | Solo "Detalle de espacio (texto)" queda abierta por defecto y las imágenes van después de ítems. | Ejecutable ya |
| 3 | F2 Cálculo compartido (O6) | Cotizador y propuesta pública dan el mismo total para la misma versión en un test. | Ejecutable ya (verificar función pura primero) |
| 4 | F3 Encabezado y dock (O4, O5) | En 390px, el dock tiene total y CTA, y las cuatro acciones están en la fila 3 sin scroll horizontal. | Tras F2 |
| 5 | F4 Público (O1) | La lista muestra versión, fecha y total sin `nombre`, y `?comparar=A-B` muestra diff de dos snapshots sin usar `ComparadorVersiones`. | Ejecutable tras verificar diff (C3 no aplica) |
| 6 | F5 Versiones cotizador (O2 parcial) | Publicar crea N+1, y las versiones antiguas se abren en solo lectura con aviso de no vigente. | Tras F3, F4 y C2 |
| 7 | F6 Lista (O9) | Cada fila muestra nombre, total y fecha de la última versión, con Ver propuesta y Eliminar con confirmación. | Tras C3 |
| 8 | F7 Estado en lista (O10) | El desplegable de la lista cambia el estado y, ante transición inválida, muestra el motivo. | Tras verificar manejo de errores del outbox |
| 9 | F8 Ajuste (O11) | La columna aditiva existe solo después de aprobación de schema. | Bloqueado por C4 |
| 10 | F9 Cierre | `npx tsc --noEmit`, `npx eslint .`, tests del módulo, `npx next build` sin errores fuera de conexión, y verificación a 390px. | Al final |

### No verificado (resumen)
Ver sección 3. Lo más relevante: render a 390px, márgenes fuera del snapshot público, función de diff, función pura de cálculo, manejo de errores del outbox, costo de la lista con totales.
