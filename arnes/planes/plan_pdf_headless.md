# Plan · Generación de PDF en servidor (headless) para cotizaciones, contratos y cuenta de cobro · 2026-12-04

**Estado:** diseño. Pendiente de aprobación del Supervisor antes de implementar.
**Relación:** reemplaza el uso de `window.print()` como única salida de documentos. Retira `lib/pdf/` y `@pdfme/generator` (D4) cuando el reemplazo esté verificado.

---

## 1. Problema

- Hoy cotizaciones, contratos y cuenta de cobro salen por `window.print()` con CSS de `@media print`:
  - `app/erp/(modern)/cotizador/[proyectoId]/contrato/page.tsx` (1.019 líneas, botón `window.print()`).
  - `app/erp/(modern)/cotizador/[proyectoId]/cuenta-cobro/page.tsx` (491 líneas, `setTimeout(() => window.print(), 500)`).
  - `app/(publico)/propuesta/[proyectoId]/PropuestaPrintDocument.tsx` (1.439 líneas, `hidden print:block`).
- **Desde el celular el resultado no es igual**: cada navegador móvil trata `@media print`, los saltos de página y las fuentes de forma distinta. El diálogo de impresión no siempre ofrece "guardar como PDF".
- **No hay artefacto**: el contrato impreso no queda guardado. Si mañana cambia una tarifa, no hay forma de reproducir el documento que se firmó.
- `lib/pdf/cotizacion.ts` usa `@pdfme/generator` y **no tiene llamador**. `cuenta-cobro/page.tsx` documenta que se eliminó ese generador porque "fallaba en runtime (basePdf null)". No conviene volver a pdfme.

## 2. Objetivo

Un botón "Descargar PDF" que genere un archivo PDF **en el servidor**, idéntico en contenido y maquetación en cualquier dispositivo, y que quede guardado como **snapshot inmutable** asociado a la versión del documento.

No es objetivo: rediseñar los documentos ni cambiar su contenido. El PDF debe reproducir lo que hoy muestra la vista imprimible.

## 3. Opciones evaluadas

| Opción | Fidelidad al diseño actual | Costo de implementación | Riesgo principal | Veredicto |
|---|---|---|---|---|
| **A. Chromium headless** renderiza la misma ruta imprimible y devuelve el PDF | Alta: reutiliza el HTML y el CSS existentes (~2.900 líneas) | Bajo-medio | Peso del binario, tiempo de arranque y memoria en Vercel | **Recomendada** |
| B. `@react-pdf/renderer` | Media: hay que reescribir cada maquetación | Alto | Diferencias visuales con lo que el cliente ya conoce | Descartada salvo que A falle |
| C. `pdf-lib` / `pdfkit` a mano | Baja a media | Alto | Mantenimiento de coordenadas | Descartada |
| D. `@pdfme/generator` | — | — | Ya falló en runtime según el propio código | Descartada |

**Recomendación:** opción A, con snapshot en R2 al emitir.

## 4. Diseño propuesto (opción A)

### 4.1 Flujo
1. El usuario pulsa "Descargar PDF" en la vista del documento.
2. El servidor (ruta `POST /api/pdf/<tipo>`) verifica la sesión y el permiso con `protegerAccion` (permiso de lectura del documento).
3. Si ya existe un snapshot para la versión del documento, lo devuelve desde R2.
4. Si no existe, el servidor:
   a. Genera un **token de un solo uso y vida corta** (60 s), ligado al documento y al usuario.
   b. Lanza Chromium headless y abre la **ruta imprimible interna** con ese token, no con la cookie de sesión.
   c. Espera a que las imágenes y fuentes carguen (`networkidle`).
   d. Llama a `page.pdf()` con tamaño carta/A4 y márgenes del documento.
   e. Guarda el PDF en R2 con su hash SHA-256 y registra la fila del snapshot (documento, versión, hash, fecha, usuario).
5. Devuelve el PDF como archivo descargable (`Content-Disposition: attachment`), que funciona igual en móvil.

### 4.2 Snapshot inmutable
- El PDF se genera **una vez por versión** del documento y no se vuelve a generar. Un cambio en el contrato crea una versión nueva y un PDF nuevo.
- Esto da evidencia de lo que se firmó y evita que un cambio de precio altere un contrato ya entregado.
- Requiere una tabla nueva de snapshots. **Cambiar el esquema requiere checkpoint del Supervisor (AGENTS.md).** Es la única decisión que bloquea la implementación antes de codificar.

### 4.3 Ruta imprimible sin sesión
- La ruta que Chromium abre no puede depender de la cookie del navegador del usuario. Se valida solo el token firmado (HMAC con un secreto dedicado, no `SESSION_SECRET` reutilizado, o con el mismo secreto y un prefijo distinto para no mezclar propósitos).
- La ruta solo renderiza el documento indicado en el token y responde 404 a cualquier otro uso.

### 4.4 Fuentes e imágenes
- Las fuentes ya están en el repo (`app/fonts/*.woff2`, por ejemplo Fraunces). Chromium las carga de la propia app, sin red externa.
- Las imágenes vienen de R2 (URLs públicas). Hay que esperar a que carguen y tener un tiempo máximo; si una falla, el PDF sale con un marcador, no se omite en silencio.

## 5. Límites y restricciones (lo que hay que confirmar)

Estos puntos no se pueden resolver desde el repo. Cada uno tiene un dueño.

1. **Plan de Vercel (dueño: Supervisor).** Las rutas del proyecto usan `maxDuration` de 25 a 60 s. La generación con Chromium puede tardar varios segundos en arranque en frío. Hay que confirmar el límite de duración, de memoria y de tamaño de función del plan actual antes de elegir la estrategia.
2. **Tamaño del binario.** Chromium para funciones serverless (por ejemplo `@sparticuz/chromium` con `puppeteer-core`) pesa decenas de MB. Hay que medir que la función quede dentro del límite del plan.
3. **Tiempo y costo por generación.** Medir en una vista previa de Vercel: arranque en frío, generación en caliente y memoria pico. Sin esas cifras no hay criterio de aceptación de tiempo.
4. **Concurrencia.** Varias descargas simultáneas multiplican la memoria. Opción: cola simple o límite de generaciones concurrentes por instancia.
5. **Almacenamiento.** R2 ya está en uso (`lib/r2/upload.ts`). Hay que confirmar que las credenciales de la vista previa permiten escribir en el prefijo de PDFs.
6. **Secreto del token.** Decidir si se usa `SESSION_SECRET` o uno nuevo. Recomendado: uno nuevo, para no reutilizar un secreto con dos propósitos.
7. **Contenido legal del contrato.** Cualquier cambio en el texto requiere revisión del Supervisor. Este plan no cambia el texto.
8. **Entorno local.** Para desarrollo y pruebas hace falta Chromium. Ya existe en el entorno de Playwright del repo (`@playwright/test` está en devDependencies), pero hay que confirmar que `npx playwright install chromium` funciona en la máquina del Supervisor.

## 6. Fases

**F0 · Decisiones (Supervisor).**
- Confirmar plan de Vercel (límites de duración, memoria y tamaño).
- Aprobar la opción A y el snapshot en R2 con su tabla.
- Decidir el orden de documentos (propuesta recomendada: contrato, luego cuenta de cobro, luego propuesta).

**F1 · Medición (spike).** En una rama de prueba con vista previa de Vercel, generar un contrato real de la base de datos de prueba y medir arranque en frío, tiempo total, memoria pico y tamaño de función. **Criterio de paso:** dentro del límite del plan con margen de al menos 30 %. Si no pasa, se evalúa la opción B para ese documento.

**F2 · Contrato.** Ruta de generación, token, snapshot, botón de descarga. Pruebas: generación, token caducado, token de otro documento (debe fallar), permiso insuficiente (debe fallar), snapshot reutilizado y no regenerado.

**F3 · Cuenta de cobro.** Mismo mecanismo.

**F4 · Propuesta.** Mismo mecanismo, con el snapshot de la versión publicada.

**F5 · Retiro.** Eliminar `lib/pdf/`, `app/actions/pdf/` y `@pdfme/generator` (D4), cuando F2 a F4 estén verificados.

## 7. Criterios de aceptación

- Descarga desde un celular y desde un escritorio produce el mismo archivo, byte a byte para el mismo snapshot.
- El texto del PDF se puede copiar y buscar (no es una imagen).
- Montos, fechas y nombres del PDF coinciden con la vista del documento. Prueba: extraer el texto del PDF y comparar con datos sembrados.
- Cada snapshot tiene hash en base de datos y coincide con el archivo en R2.
- Un usuario sin permiso no puede descargar el PDF ni con el token de otro documento.
- Tiempo de generación dentro del límite medido en F1, con margen.
- `tsc`, `eslint`, `verify:unit`, integración y build en verde, más pruebas nuevas de generación.

## 8. Puede implementarlo un subagente

**Sí, pero en este orden:**
1. Este diseño aprobado (F0).
2. La medición F1 hecha, porque define si la opción A funciona en el plan actual. Un subagente puede hacer la medición en una rama de prueba.
3. La implementación F2 a F5 en una rama propia, con checkpoint antes de cualquier cambio de esquema (tabla de snapshots) y antes de subir a `dev`, que despliega a producción.

Un subagente **no** puede decidir el plan de Vercel, aprobar el esquema ni subir a `dev`. Esas tres cosas son del Supervisor.

## 9. Riesgos

- **Plan insuficiente para Chromium:** el plan de Vercel no alcanza para tiempo o memoria. Mitigación: F1 antes de codificar, y opción B para ese documento.
- **Diferencias de render entre Chromium y el navegador del usuario:** son pocas porque el documento se renderiza una sola vez en el servidor.
- **Snapshot con error:** un PDF mal generado queda guardado. Mitigación: permitir regenerar con una versión nueva del documento, nunca sobrescribir el snapshot.
- **Token robado:** vida de 60 s y ligado a un solo documento y usuario.
