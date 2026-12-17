# Asistente: diagnóstico de la configuración y flujo nuevo

Documento de QA y de diseño del modal del asistente (`components/asistente/`). Cubre cada campo, cada paso
de validación y cada respuesta del servidor que interviene al configurarlo, con la decisión tomada para cada uno.

## 1. Lo que estaba mal (diagnóstico)

El panel anterior era un formulario técnico con cuatro pestañas (Chat, Historial, Acceso MCP, Configuración)
donde la configuración y el chat no tenían relación entre sí. Problemas concretos, verificados en el código:

| # | Problema | Dónde | Consecuencia |
|---|----------|-------|--------------|
| P1 | El chat se abría sin claves ni topes; el error aparecía sólo al enviar el primer mensaje. | `ModalAsistente` + servidor (409/503 en el turno) | El usuario escribía, enviaba y recibía un error sin saber qué hacer. |
| P2 | Las claves siempre se guardaban como `openrouter`, sin importar el proveedor elegido arriba. | `ClavesProveedor` enviaba `proveedor: 'openrouter'` fijo | La UI mostraba un selector de proveedor que no afectaba nada. |
| P3 | El servidor aceptaba claves de `anthropic` y `google`, aunque no tienen catálogo ni uso verificados. | `esquemaClaveNueva` usaba la lista completa de proveedores | Se podían guardar claves que nunca podrían usarse. |
| P4 | Se podía guardar un modelo sin ninguna clave de su proveedor. | `guardarConfiguracionHttp` no comprobaba claves | El asistente quedaba bloqueado en silencio: "sin claves disponibles" al primer mensaje. |
| P5 | Una clave se guardaba sin comprobarla con el proveedor. | No existía prueba | Una clave mal copiada sólo se notaba dentro de un turno de chat. |
| P6 | El cuadro "Buscar modelo" parecía un campo de texto libre ("filtra la lista, no escribe el modelo"). | `SelectorModelo` | Confusión. (El modelo en sí sí es una lista cerrada validada por el catálogo; no era texto libre.) |
| P7 | Todos los errores de la configuración aparecían al final, en un bloque "Antes de guardar". | `PanelConfiguracion` | El administrador descubría los errores tarde y sin saber en qué sección estaban. |
| P8 | Eliminar una clave o revocar un acceso MCP se hacía con un solo clic, sin confirmación. | `ClavesProveedor`, `AccesoMcp` | Borrado accidental de credenciales. |
| P9 | Un no-administrador no tenía forma de saber si el asistente funcionaba. | `GET /configuracion` es sólo admin | Sin mensaje útil para el resto del equipo. |
| P10 | Pestañas de tipo "barra de herramientas": "Acceso MCP" (tokens personales) mezclado con la configuración del asistente. | `ModalAsistente` | Dos cosas distintas con el mismo peso visual. |
| P11 | Las pestañas no tenían semántica de pestañas (sin `tablist`/`aria-selected`) y el foco no se movía al cambiar. | `ModalAsistente` | Mala experiencia con lector de pantalla y teclado. |
| P12 | Los errores de validación no llevaban el foco al campo que falla. | Todos | El usuario tenía que buscar el campo. |

## 2. Inventario de campos (antes → después)

### Paso 1 · Proveedor y clave

| Campo | Tipo y reglas antes | Problema | Después |
|-------|---------------------|----------|---------|
| Proveedor | `<select>`: OpenRouter activo, Anthropic y Google deshabilitados. | No ligado a las claves (P2). | Mismo select, deshabilitado con explicación: sólo OpenRouter tiene catálogo verificado. Las claves se ligan a este proveedor. |
| Claves guardadas (lista) | Mostraba proveedor, últimos 4 y estado crudo (`activa`, `enfriada`…). Botón "Eliminar" de un clic. | Estados técnicos; borrado sin confirmar (P8). | Estado en español (`ESTADO_CLAVE_TEXTO`); la clave `invalida` se resalta; eliminar pide confirmación en dos pasos. |
| Etiqueta (opcional) | Texto, máximo 40 (servidor y UI). | — | Igual, con placeholder de ejemplo. |
| Clave del proveedor | `type=password`, mínimo 20 caracteres, sin mostrar/ocultar, sin prueba. | Sin prueba (P5), sin ver lo que se escribe. | Botón mostrar/ocultar, contador de longitud con mensaje, "Probar clave" obligatorio antes de "Guardar clave". |
| Probar clave (nuevo) | No existía. | — | `POST /api/asistente/claves/probar`. Ver §3.1. |
| Guardar clave | Botón "Agregar clave", activo con 20+ caracteres. | Se podía guardar sin probar. | Activo sólo si la última prueba fue válida **para ese mismo texto**: si cambia una letra, la prueba deja de valer. |

### Paso 2 · Modelo

| Campo | Tipo y reglas antes | Problema | Después |
|-------|---------------------|----------|---------|
| Buscar modelo | `type=search` filtra por nombre o identificador. | Etiqueta confusa (P6). | Etiqueta "Buscar modelo", ejemplos en el placeholder, contador de resultados. |
| Filtro de precio | No existía. | — | Botones Todos / Gratis / De pago (`aria-pressed`). |
| Modelo | `<select>` agrupado por gratis/pago. Validado contra el catálogo. | Sin precio ni contexto visibles antes de elegir. | Lista de opciones con nombre, identificador, precio y contexto. Tarjeta "Modelo elegido" arriba. |
| Aviso de catálogo | Texto bajo el selector cuando la lista viene de caché. | — | Mismo aviso, con "La lista puede no estar al día." y botón Reintentar si no hay lista. |

### Paso 3 · Límites y herramientas

| Campo | Regla (cliente y servidor) | Problema antes | Después |
|-------|----------------------------|----------------|---------|
| Temperatura | Selector cerrado: 0, 0.2, 0.5, 0.7, 1. | Sin explicar qué significa. | Texto de ayuda y etiqueta por valor ("la más precisa y repetible"). |
| Largo máximo de respuesta | Selector cerrado: 512 a 4096 tokens. | Sin consecuencia de costo. | Ayuda: respuestas más largas cuestan más. |
| Pasos por turno | Selector cerrado: 4, 8, 12. | Sin explicar. | Ayuda: cuántas herramientas puede encadenar antes de contestar. |
| Tope diario por usuario | Selector cerrado (1 a 50 USD). | Sin vista previa. | Ayuda + vista previa en USD. |
| Tope diario global | Selector cerrado (10 a 500 USD). **Debe ser ≥ tope por usuario.** | Error sólo al final. | Error inline en el campo y foco en el campo. |
| Aviso al llegar al | Selector cerrado: 50 %, 80 %, 90 % del tope por usuario. | Sin vista previa. | "Cada usuario verá un aviso al llegar a USD X…" se actualiza al cambiar. |
| Tope por movimiento | Selector cerrado (5 a 50 millones COP). | — | Ayuda: sin estos topes no registra movimientos. |
| Tope por lote | Selector cerrado (25 a 250 millones COP). **Debe ser ≥ tope por movimiento.** | Error sólo al final. | Error inline en el campo. |
| Herramientas | Casillas por dominio. | Sin "marcar todas", sin explicar las de escritura. | Marcar/desmarcar todas; las de escritura dicen que piden confirmación. |

Nota: en el servidor los topes de movimiento son **opcionales** (si no vienen, no se tocan). La UI los exige para
que la configuración quede completa. Es una decisión deliberada de la UI, no un cambio de contrato.

### Paso 4 · Revisar y activar

Resumen por bloque con "Cambiar…" hacia cada paso, lista de lo que falta con enlaces, y el botón
"Guardar y activar asistente" habilitado sólo si los tres pasos anteriores están completos.

Si el servidor rechaza el guardado, el error se muestra arriba y el asistente lleva al paso que lo corrige
(`pasoDeErrorServidor`): por ejemplo, "Agrega una clave activa de OpenRouter…" lleva al paso 1.

### Chat y conexión MCP

| Elemento | Antes | Después |
|----------|-------|---------|
| Chat sin configurar | Textarea activo; error al enviar. | Sin textarea. Lista de lo que falta, cada punto con botón "Resolver en el paso N". No-admin: "Pídeselo a un administrador." |
| Enviar | Enter envía, Shift+Enter salto de línea. | Igual, con contador y botón Enviar (deshabilitado si está vacío o enviando). |
| Sugerencias | No existían. | Tres preguntas de ejemplo que rellenan el cuadro. |
| Propuesta (confirmar/cancelar) | Tarjeta con resumen y botones. | Etiqueta "Acción pendiente de tu confirmación" y fecha de vencimiento. |
| Historial | Pestaña. | Sección "Conversaciones" en el menú lateral. |
| Acceso MCP | Pestaña con token y tabla. | Sección "Conectar Claude": pasos, dirección del servidor copiable, token mostrado una sola vez, revocar con confirmación. |

## 3. Verificación del servidor (pasos)

Cada guardado pasa por estas comprobaciones, en este orden (`lib/asistente/ruta.ts`):

1. Sesión presente (401) y rol admin (403).
2. Esquema cerrado `esquemaConfiguracion` (`.strict()`): campos desconocidos, valores fuera de lista, herramientas repetidas, tope global ≥ usuario, lote ≥ movimiento.
3. El modelo existe en el catálogo vigente del proveedor (503 si el catálogo no responde).
4. Cada herramienta existe en el registro y está permitida para quien configura.
5. **Hay una clave activa o en pausa del proveedor del modelo** (nuevo, P4).
6. Se guarda cada valor y los precios, tomados del catálogo y no del formulario.

Y para las claves: validación de proveedor (sólo OpenRouter, P3), longitud 20 a 400, etiqueta máximo 40; la clave
se cifra y sólo se guardan los últimos 4 caracteres.

### 3.1 Prueba de clave (nuevo)

`POST /api/asistente/claves/probar` consulta `GET https://openrouter.ai/api/v1/auth/key` con la clave en la
cabecera `Authorization`. No guarda nada y nunca devuelve la clave. Resultados:

- `valida`: HTTP 200.
- `invalida`: HTTP 401 o 403. La UI pide revisar la clave.
- `no_concluyente`: cualquier otra cosa, incluido un corte de red. **No se afirma que la clave esté mal.**

Estado de verificación: la lógica está probada con `fetch` inyectado (`proveedor-clave.test.ts`). **El endpoint
real de OpenRouter no se ha llamado desde este entorno** (sin red de prueba con una clave real). Hay que
confirmarlo con una clave real antes de dar por cerrado este punto.

## 4. Pruebas

| Qué | Dónde | Estado |
|-----|-------|--------|
| Diagnóstico de preparación (pasos, avisos, coherencia clave-modelo) | `lib/asistente/preparacion.test.ts` | Pasa |
| Prueba de clave (resultados, cabecera, sin fuga de la clave) | `lib/asistente/proveedor-clave.test.ts` | Pasa |
| Rutas: no admin, clave sólo OpenRouter, prueba de clave, guardado sin clave del proveedor (409) | `lib/asistente/ruta.test.ts` (17 casos) | Pasa |
| Esquema de configuración | `lib/asistente/configuracion-esquema.test.ts` | Pasa |
| Validación de formulario existente | `components/asistente/configuracion-formulario.test.ts` | Pasa |
| Lógica de pasos (validación por campo, estado, mapeo de errores, regla de la clave probada) | `components/asistente/configuracion-pasos.test.ts` (13 casos) | Pasa |
| Flujo en navegador: bloqueo, configuración completa de principio a fin, chat, rechazo del servidor con vuelta al paso | `tests/e2e/asistente.spec.ts` (Playwright, proyecto `asistente`) | 4/4 pasan |

El E2E corre contra `next dev` en modo mock (`DATA_IMPL=mock`). Todas las rutas `/api/asistente/**` se
interceptan en el navegador con las mismas reglas del servidor (`lib/asistente/preparacion.ts`). Se fuerza
`DATABASE_URL` a un puerto cerrado para que ninguna prueba pueda tocar una base real:

```bash
DATABASE_URL='postgres://no:no@127.0.0.1:1/no_db' npx playwright test --project=asistente
```

Los errores de consola que aparecen durante la prueba vienen de otros módulos del ERP (reactividad y
`/erp/clientes`, que consultan base real), no de las rutas del asistente.

## 5. Lo que no está verificado o queda pendiente

- **Guardado no atómico (pendiente, existente):** `guardarConfiguracionHttp` escribe cada valor en un bucle.
  Si falla a mitad, queda una configuración parcial. Corregirlo requiere una transacción en el repositorio; no
  se hizo en este cambio.
- **Prueba de clave contra OpenRouter real:** pendiente (ver §3.1).
- **Vista no-administrador en navegador:** la regla del servidor está probada, pero la prueba E2E sólo corre como
  administrador demo. El mensaje "Pídeselo a un administrador" no tiene prueba de navegador todavía.
- **Anthropic y Google:** deshabilitados a propósito. Se habilitan cuando haya catálogo verificado.
- **Base de datos real:** no se probó ninguna escritura contra Neon. El entorno de pruebas no tiene una base
  local separada confirmada (ver `arnes/estado.md`).
