# Revisión crítica: layout del cotizador (commit e1f8849d, rama feat/layout-cotizador)

Revisor: agente de QA (solo lectura). No se modificó código, no hay commit ni push.
Referencias: `docs/qa/concepto_layout_cotizador.svg`, `docs/qa/DISENIO_propuesta_cotizador.md`, `app/globals.css`, `components/veta/mobile-dock.test.ts`.

## Veredicto: CAMBIOS OBLIGATORIOS

El commit resuelve la jerarquía de escritorio (encabezado, espacios, columna de inversión). Pero deja a los tablets (640–1023 px) sin acceso a la inversión ni al total, y el commit describe ese acceso como si existiera en todo `<lg`.

## Verificación mecánica (resultado literal)

- `npx tsc --noEmit`: salida sin errores (solo `npm notice`), **EXIT=0**.
- `npx eslint` sobre los 3 archivos: sin hallazgos (solo `npm notice`), **EXIT=0**.
- `npx tsx components/veta/mobile-dock.test.ts`: **`mobile-dock.test.ts: OK`**, EXIT=0.
- Grep de literales en el diff (`#hex`, `rgb(`, `style=`): **cero coincidencias**.

## Problemas

### Severidad alta

1. **Tablets 640–1023 px: no hay forma de ver la inversión ni el total.**
   - La columna lateral es `hidden lg:block` (`[proyectoId]/page.tsx:818`).
   - La hoja `MobileActionSheet` tiene `sm:hidden` (`components/veta/mobile-dock.tsx:162`).
   - El dock (`MobileDock`) tiene `sm:hidden` en su contenedor, así que el botón de total no existe desde `sm`.
   - La pila inferior del shell es `md:hidden` (`components/veta/erp-shell.tsx:75`). Entre 640 y 767 px aparece la nav sin dock, y de 768 a 1023 px no aparece ninguna barra.
   - El commit dice "Móvil (<lg): el total de la barra inferior abre la inversión". Eso solo es cierto por debajo de 640 px.
   - Cambio recomendado: añadir en la fila 2 del encabezado un botón "Inversión · $X" visible solo en `<lg` (`lg:hidden`) que abra la hoja. Quitar `sm:hidden` de la hoja mediante una prop (p. ej. `soloMovil`), porque hoy la clase está fija para todos sus usos.

2. **Columna principal muy estrecha entre 1024 y 1279 px.**
   - El sidebar ocupa `w-56` = 224 px (`components/veta/erp-sidebar.tsx:37`), y el padding es `px-6`.
   - A 1024 px: 1024 − 224 − 48 − 320 − 24 = **408 px** para espacios, con tablas de ítems (cantidades, precios, botones).
   - Cambio recomendado: activar la grilla de dos columnas en `xl:` (1280 px) y dejar una columna bajo `xl`, o ajustar la columna a `18rem`. Verificar en navegador a 1024 y 1280.

### Severidad media

3. **Dos totales distintos con nombres distintos.**
   - El chip de versión muestra el total de la última versión publicada (`[proyectoId]/page.tsx:316-320`).
   - La columna muestra "Inversión total" con el total vivo (`ResumenFinancieroCotizador.tsx:216`).
   - El dock muestra "Total del proyecto ▴" (`page.tsx:861`).
   - DISENIO 1.1 dice explícitamente "sin total en el chip". El código lo incluye.
   - Cambio recomendado: quitar el total del chip, o etiquetarlo "Publicada: $X". Unificar la etiqueta del total en todo el cotizador ("Total" en el dock, "Inversión total" en la columna).

4. **Top del sticky de la columna desalineado.**
   - Estimado sin medir: fila 1 (`py-2` + select/botones `h-7`) ≈ 45–50 px; fila 2 (`py-1.5` + botones `min-h-11`) ≈ 56 px. Total ≈ 100–108 px.
   - La columna usa `lg:top-40` = 160 px (`page.tsx:818`). Hay un hueco de unos 50 px entre el encabezado y la columna cuando está pegada.
   - Cambio recomendado: medir el encabezado (ResizeObserver que publique una variable CSS, como ya hace el shell con `--erp-stack-h`) o usar `lg:top-28` (112 px) como primera aproximación. Verificar en navegador.

5. **Botones de la popover de Costos operativos por debajo de 44 px.**
   - "Cancelar" y "Guardar" son `size="sm"` (`h-8` = 32 px) (`ResumenFinancieroCotizador.tsx:107-111`).
   - El commit dice "44px mínimo" para las acciones del encabezado. Los botones de la popover lo incumplen.
   - Cambio recomendado: `size="md"` en esos dos botones.

6. **"Compartir" publica sin el modal de versiones.**
   - Si no hay versión publicada, usa `window.confirm` y publica directamente (`page.tsx:326-340`). Salta el nombre opcional y el histórico del modal.
   - DISENIO 1.13 (D3) dice que la confirmación es el modal existente.
   - Cambio recomendado: o abrir `VersionesPropuestaModal` con la acción "copiar enlace al publicar", o documentar la excepción en el DISENIO.

7. **En móvil, las tres acciones de la fila 2 son solo íconos.**
   - Publicar, Compartir y Costos aparecen sin texto en `<sm` (`page.tsx:485-500`). El SVG de concepto las muestra con texto.
   - Cambio recomendado: texto visible también en `xs` si cabe, o una etiqueta corta ("Publicar", "Enlace", "Costos"). Como mínimo, verificar en 390 px.

8. **Carga cognitiva de la columna: 11 cifras y 2 campos editables.**
   - Filas: Materiales, Mano de obra (3 subfilas), Costos operativos, Imprevistos, Descuento (editable), Ajuste (editable), Subtotal, IVA, Total. El SVG de concepto tiene 4 filas más el total.
   - Imprevistos, Descuento y Ajuste no están en el concepto. Son "sobra" frente al SVG.
   - Cambio recomendado: mover Descuento, Ajuste e Imprevistos a la popover de Costos (o a Parámetros), dejando en la columna Materiales, Mano de obra, Costos, Subtotal, IVA y Total.

9. **Ambigüedad de "Costos operativos" e "Imprevistos".**
   - El nombre "Costos operativos" aparece en el botón del encabezado, en una fila de la columna y como título de la popover (`ResumenFinancieroCotizador.tsx:76, 85, 94, 179`).
   - La fila "Imprevistos de instalación" dice "Se edita en Costos operativos" (`:184-185`), pero la popover edita también imprevistos. El usuario no lo sabe por el nombre del botón.
   - "Ajuste" no tiene explicación.
   - Cambio recomendado: renombrar el botón a "Costos e imprevistos" (o cambiar la nota a "Se edita en Costos e imprevistos") y dar a "Ajuste" una etiqueta o `title` explicativo.

### Severidad baja

10. **Repetición de entradas.** "Versiones anteriores" está en el menú y el botón Publicar abre el mismo modal. "Propuesta pública" está en el menú y "Compartir" copia el enlace del mismo destino. Aceptable, pero conviene quitar una de cada par.

11. **Literales de tipografía fuera de escala.** `text-[11px]` en `ResumenFinancieroCotizador.tsx:185` (el token más cercano es `text-xs` = 12 px). Además `lg:top-40`, `w-72`, `max-w-[calc(100vw-2rem)]` y `lg:grid-cols-[minmax(0,1fr)_20rem]` son valores arbitrarios. No son colores ni fuentes, así que no rompen el sistema; el `20rem` podría ser un token de ancho.

12. **Subcomponente local duplicado.** `FilaCifra` (`ResumenFinancieroCotizador.tsx`, ~línea 155) reimplementa una fila etiqueta/valor. `components/veta/` no tiene un primitivo equivalente (`stat-card` es un KPI con otro propósito). Aceptable; si se repite, moverlo a `components/veta/`.

13. **Clase inválida heredada.** `components/veta/money-input.tsx:131` contiene `style:font-size:[clamp(...)]`, que no es una clase válida de Tailwind y no hace nada. Es previa al commit. El 16 px del commit depende de `[&_input]:text-base`, que sí funciona, pero conviene limpiar la clase inválida.

14. **Conteo de clics (medido sobre el código, no sobre el navegador).**
    - Publicar nueva versión: 2 (botón Publicar, luego confirmar en el modal).
    - Publicar y copiar enlace sin versión previa: 2 (Compartir y `window.confirm`).
    - Copiar enlace con versión publicada: 1 (Compartir).
    - Editar un ítem: 3 (expandir "Ítems", ⋮, "Editar ítem") o 2 (miniatura, si abre el modal).
    - Editar costos operativos: 1 (abrir), 2 campos, 1 (Guardar).

## Concepto SVG frente a código

| Elemento del SVG | Estado en código |
|---|---|
| Barra de entidad sticky con código, nombre y estado | Cumple (`EntityHeader`). Código oculto en móvil, como indica el SVG. |
| Franja de versión con "Costos operativos" y "Versiones" como enlaces | Parcial. "Costos" es un botón; "Versiones" está en el menú. |
| Publicar y Compartir con texto | Cumple en escritorio. En móvil no tienen texto. |
| Espacios con total por espacio y subsecciones con resumen | Cumple en parte (total por espacio existe; resumen de Ítems e Imágenes sí). |
| "Ver desglose por espacio ›" | Falta. |
| Columna con Materiales, MO, Costos operativos, Total (30 px) | Cumple, con filas extra (ver problema 8). |
| "IVA y garantía en ⋮ → Parámetros" bajo el total | Falta la nota. El IVA se muestra solo si es mayor que cero. |
| Móvil: Publicar, Compartir, Costos y Total en barra inferior fija | **Contradice el código**: en el código las tres acciones están en el encabezado y la barra solo tiene Total y CTA. DISENIO 1.8 coincide con el código, así que la inconsistencia está entre SVG y DISENIO. Hay que decidir cuál es la fuente. |

## Clips del commit: lo que promete frente a lo que hace

- "Móvil: el total abre la inversión como hoja": solo en `<sm`. Falla entre 640 y 1023 px (problema 1).
- "Acciones 44px mínimo": cumplido en el encabezado, incumplido en la popover (problema 5).
- "Columna de 320 px, espacios flexibles": cumplido, pero deja 408 px en 1024 px (problema 2).
- "Sin cambios de lógica de guardado ni de cálculo": no encontré cambios de lógica en el diff.
- "Imágenes N/3" y "Ítems · N · $X": cumplido. El `3` está fijo en `VarianteContenido.tsx:356`, que es un literal aceptable pero debe coincidir con los 3 `SlotImagen` de `FormDetallesEspacio.tsx`.
- "Campos numéricos con font-size 16px en móvil": plausible por `[&_input]:text-base`, no verificado en navegador.

## Lo que NO pude verificar sin navegador

- Altura real del encabezado sticky y el hueco exacto con `top-40` (problema 4).
- Desbordes horizontales en 360 y 390 px, incluido el encabezado de fila 1 (select y `EntityActionsBar`), que el commit no tocó.
- Anchura real de la columna de espacios en 1024 y 1280 px con el sidebar expandido y colapsado (problema 2).
- Si la popover de costos queda recortada por el encabezado sticky en móvil.
- Si el texto de los íconos de la fila 2 es legible en 390 px.
- Solapamiento de la hoja de inversión con la nav inferior y el dock (`--erp-stack-h`).
- Comparación visual con el SVG de concepto.
