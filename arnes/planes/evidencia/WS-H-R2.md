# Evidencia WS-H · prefijos R2 (R11)

Rama: `feat/cero-deuda-ws-h-r2` (clon `/home/airhon/Proyectos/clones/ws-h-r2`, base `dev`). Sin push.

## Regla aplicada

No se movió ningún objeto ni se cambió ninguna ruta efectiva. Los seis prefijos usados en los tres casos
se centralizaron en `lib/r2/prefijos.ts` con su valor histórico exacto. Cada literal se reemplazó por la
constante de igual valor. El test `lib/r2/prefijos.test.ts` lo verifica.

## Inventario final (caso de uso -> constante -> ruta -> archivos que la usan)

| Caso de uso | Constante | Ruta R2 (valor) | Archivos |
|---|---|---|---|
| Fotos del espacio (cotizador) | `PREFIJO_COTIZADOR_ESPACIO_FOTOS` | `cotizador/espacio` | 1: `FormDetallesEspacio.tsx` |
| Fotos de diseño del espacio | `PREFIJO_COTIZADOR_ESPACIO_DISENIO` | `cotizador/disenio` | 1 de uso real: `FormDetallesEspacio.tsx`; `lib/r2/upload.ts` y `image-picker.tsx` solo lo citan en comentarios |
| Fotos de referencia del espacio | `PREFIJO_COTIZADOR_ESPACIO_REFERENCIA` | `cotizador/referencia` | 1: `FormDetallesEspacio.tsx` |
| Imagen y galería de ficha de portafolio | `PREFIJO_PORTAFOLIO_FICHA` | `portafolio` | 2 de uso: `portafolio/nuevo/page.tsx`, `proyectos/[proyectoId]/portafolio/page.tsx`; `lib/r2/optimize.ts` lo usa como heurística de contexto |
| Renders conceptuales (galería) | `PREFIJO_PORTAFOLIO_RENDERS` | `renders-conceptuales` | 1: `portafolio/galeria/page.tsx` |
| Foto de acabado | `PREFIJO_CATALOGO_ACABADO_FOTO` | `catalogo/acabados/` | 3: `catalogo/acabados/page.tsx`, `components/veta/acabado-admin-row.tsx`, `components/veta/acabado-picker.tsx` |
| Default del uploader | `PREFIJO_PORTAFOLIO_POR_DEFECTO` | `portafolio` (= FICHA) | 1: `lib/r2/upload.ts` |

Decisiones sobre los tres casos del plan:

- **(a) Espacio / diseño / referencia.** `FormDetallesEspacio` (`cotizador/*`) se conserva como ruta de lectura y de subida. `GrupoFotosUpload` con `cotizador/grupos/*` **no existe en este clon**: ni el componente ni el literal aparecen en `app/`, `components/` ni `lib/`. No se creó ninguna constante para él. Ver "Discrepancias".
- **(b) Portafolio.** `portafolio` aparece en dos pantallas con el mismo literal y el mismo caso de uso (ficha y galería de una entrada de portafolio). Comparten `PREFIJO_PORTAFOLIO_FICHA`. Ninguna subida nueva cambia de ruta. `renders-conceptuales` es un caso distinto (renders conceptuales, no fotos de obra) y se conserva como constante propia.
- **(c) Acabado.** `catalogo/acabados/` queda en una sola constante, con su barra final. Los tres archivos leen de ella.

Fuera de alcance de este ítem (siguen como literales, no son los tres casos): `cotizador/artefactos`, `cotizador/artefactos/archivos`, `cotizador/items/`, `catalogo/`, `catalogo/ficha-tecnica/`, `equipo`, `garantia`, `herramientas`, `documentos`, `entrega`, `atributos-tecnicos`, `finanzas/comprobantes`, `general` (default de `image-picker`).

## Cambios

Archivos modificados (10) y nuevos (2):

- `lib/r2/prefijos.ts` (nuevo): constantes comentadas, con indicación de legado y `TODOS_LOS_PREFIJOS_R2`.
- `lib/r2/prefijos.test.ts` (nuevo): valores históricos y escaneo de literales.
- `lib/r2/upload.ts`: default `prefixParam` usa `PREFIJO_PORTAFOLIO_POR_DEFECTO`; dos comentarios JSDoc.
- `lib/r2/optimize.ts`: `p.includes(PREFIJO_PORTAFOLIO_FICHA)`.
- `components/veta/image-picker.tsx`: solo un comentario JSDoc.
- `app/erp/(modern)/cotizador/components/FormDetallesEspacio.tsx`: 3 `r2Prefix`.
- `app/erp/(datastore)/portafolio/nuevo/page.tsx`, `app/erp/(datastore)/proyectos/[proyectoId]/portafolio/page.tsx`: 1 `r2Prefix` cada uno.
- `app/erp/(datastore)/portafolio/galeria/page.tsx`: 1 `r2Prefix`.
- `app/erp/(datastore)/catalogo/acabados/page.tsx`, `components/veta/acabado-admin-row.tsx`, `components/veta/acabado-picker.tsx`: 1 `r2Prefix` cada uno.

`git diff --stat` (antes del commit de evidencia):

```
10 files changed, 22 insertions(+), 13 deletions(-)
```

## Verificación (salida real)

- `npx tsc --noEmit` -> exit **0**.
- `npx eslint lib/r2 <8 archivos tocados>` -> exit **0**.
- `DATABASE_URL=... SESSION_SECRET=... npx tsx lib/r2/prefijos.test.ts` -> exit **0**:
  ```
  ok - cada constante tiene el valor historico exacto
  ok - el modulo exporta exactamente los prefijos historicos (ninguno nuevo sin registrar)
  ok - no hay literales de prefijo R2 fuera de lib/r2/prefijos.ts
  3 pruebas pasaron
  ```
- Control negativo: se inyectó temporalmente `<SlotImagen r2Prefix="cotizador/espacio" />` en `components/__probe_ws_h.tsx`. El test falló con `components/__probe_ws_h.tsx:1 -> "cotizador/espacio"`. El archivo de prueba se borró después.

Alcance del escaneo: `app/`, `components/`, `lib/` (`.ts`/`.tsx`), excluyendo `lib/r2/prefijos.ts`, el propio test y `lib/db/` (ahí `"portafolio"` es nombre de tabla, no prefijo). Solo se marcan las líneas con `r2Prefix`, `prefixParam`, `prefijo` o `prefix`. Así no caen claves de query ni contextos que comparten texto (`queryKeys.ts` usa `"renders-conceptuales"` como clave).

## Discrepancias con el plan

1. `GrupoFotosUpload` y `cotizador/grupos/{espacio,diseno,referencia}` no existen en el código de este clon. El plan `arnes/planes/deuda_tecnica.md` §5/§6 los menciona. Hay que revisar si pertenecen a otra rama o si el plan está desactualizado.
2. El test de escaneo se limita a las líneas con contexto R2. Un `r2Prefix=` partido en dos líneas no lo detectaría. En el código actual todos son de una línea (verificado con grep).

## NO verificado

- **No se consultó el bucket R2.** No hay evidencia de qué objetos existen bajo cada prefijo ni de que las rutas históricas tengan objetos. La afirmación "legado con objetos existentes" en `prefijos.ts` es una deducción del código (las URLs se guardan con su clave), no una comprobación en el bucket. Hace falta un listado de solo lectura con checkpoint del Supervisor. No se hizo ninguna llamada de escritura ni de borrado.
- No se ejecutó la app ni una subida real: la prueba es estática (valores y escaneo), no de integración con R2.
- `npx next build` no se corrió en este ítem (la verificación pedida fue tsc + eslint + test).
- La decisión de unificar o no `cotizador/grupos` y `portafolio/galeria` queda para el Supervisor. Este cambio no mueve ninguna ruta.
