# WS-A3 — Decisión sobre subconjuntos cyrillic / greek / vietnamese

Fecha: 2026-11-30. Rama de trabajo: `deuda/ws-a3` (clon aislado desde `deuda/cero`).

## Decisión

**NO restaurar** los subconjuntos cyrillic, greek ni vietnamese. La tipografía auto-alojada
(`app/fonts/*.woff2` con `@font-face` y `unicode-range` de latin / latin-ext) se mantiene sin cambios.

## Evidencia 1 — la configuración anterior nunca los declaró

Historial de `app/layout.tsx` (`git log --all -p`), todas las declaraciones `subsets` que existieron:

- `subsets: ["latin"]` (Plex Mono)
- `subsets: ["latin", "latin-ext"]` (Fraunces, Inter, Teachers)

Ningún commit del repositorio contiene `cyrillic`, `greek` ni `vietnamese` como subconjunto de código.
Solo aparecen en la bitácora WS-A2 (`612a9b7`), que afirmaba que la configuración anterior los incluía.
Esa afirmación no se sostiene con el código: la configuración anterior y la nueva cargan exactamente
los mismos subconjuntos (latin y latin-ext; plex-mono solo latin).

## Evidencia 2 — búsqueda de caracteres en el contenido

Búsqueda sobre `app/`, `components/`, `lib/` y `drizzle/` (archivos de texto, excluyendo binarios):

- **Cirílico (U+0400–U+04FF, U+0500–U+052F):** 0 hallazgos en texto.
- **Griego (U+0370–U+03FF, U+1F00–U+1FFF):** 10 hallazgos, todos la letra `Σ` (sumatoria) dentro de comentarios
  de código: `lib/data/mock-store.ts:2029`, `lib/modules/f4f5f6/gates.ts:69`, `lib/modules/finanzas/parametros.ts:60`
  y similares. No se renderizan en pantalla.
- **Vietnamita (marcas combinadas U+0300–U+036F, U+1EA0–U+1EF9):** solo marcas combinadas usadas para
  normalizar texto en código (`NFD` + `replace(/[̀-ͯ]/g, '')`) en `components/asistente/configuracion-formulario.ts:108`,
  `lib/asistente/conocimiento.ts:81` y `lib/utils/slug.ts:1`. No son texto renderizado.
- **Fixtures de prueba (`lib/data/fixtures.ts`):** los únicos caracteres fuera de latin/latin-ext son
  `–` `—` `→` `−` `≥` `─`. Son puntuación y símbolos, no alfabetos. `−` (U+2212) está en el subconjunto latin de Google;
  `≥` y `─` no lo están, pero tampoco lo estaban en la configuración anterior (mismos subconjuntos), así que no es una regresión de WS-A3.
- **Emojis** (⭐, 🗑, 📦, ⚠️, etc.) se renderizan con la fuente de emoji del sistema, no con estas fuentes.

## Conclusión

Ningún texto renderizado del sitio ni de los datos de prueba usa cirílico, griego ni vietnamita.
Restaurar esos subconjuntos añadiría peso de descarga sin beneficio visible.
Si en el futuro entra contenido en esos alfabetos (por ejemplo, nombres de clientes), reabrir esta decisión
añadiendo el subconjunto correspondiente con la misma técnica (woff2 de Google, `@font-face` y `unicode-range`).

## Qué no se verificó

- No se hizo build ni captura de pantalla: no hubo cambios de código, así que no aplicaba la verificación del Paso 2.
- No se revisaron datos reales de la base de datos (Neon); la evidencia cubre código y fixtures. Un cliente con nombre en cirílico u otro alfabeto no aparecería en esta búsqueda.
- No se midió el tamaño de descarga de una versión con los subconjuntos añadidos.
