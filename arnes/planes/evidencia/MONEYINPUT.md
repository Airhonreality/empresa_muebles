# Evidencia: MoneyInput acepta coma decimal (formato colombiano)

Rama: `feat/moneyinput` (desde `feat/deuda-r`). Clon `empresa_muebles_seguridad_acciones`. Sin push, sin migraciones, sin escrituras a base de datos.

## 1. Comportamiento anterior

Archivo: `components/veta/money-input.tsx`.

- **Parseo:** `handleChange` quitaba todo lo que no fuera dígito (`/[^\d]/g`). `"1.250.000,50"` quedaba en `"125000050"`, es decir, 100 veces el valor. Además, el valor entrante se leía con `parteEnteraDb` (solo parte entera), por lo que los centavos se descartaban al entrar.
- **Formato:** al perder foco mostraba `Intl.NumberFormat("es-CO", currency COP, 0 decimales)`. Al enfocar mostraba los dígitos crudos.
- **Emisión:** `onChange` recibía solo dígitos enteros, en un único punto de salida (`onBlurLocal`).

## 2. Regla adoptada

Coma = decimal. Punto o espacio = separador de miles.

| Entrada | Resultado | Motivo |
|---|---|---|
| `1.250.000,50` | `1250000.50` | miles con punto, decimal con coma |
| `1250000,50` | `1250000.50` | coma decimal sin miles |
| `1250000.50` | `1250000.50` | único punto, 2 dígitos después = decimal |
| `1.250.000` | `1250000` | varios puntos en grupos de 3 = miles |
| `1 250 000` | `1250000` | espacios = miles |
| `1.250` | `1250` | único punto, 3 dígitos después = miles |
| `1250000,5` | `1250000.50` | 1 decimal se completa a 2 |
| `1250000,75` | `1250000.75` | 2 decimales |
| `""` | `""` | sin monto, no es error |

Rechazos (no se redondean en silencio): negativos, letras, 3 decimales (`1250000,125`), dos comas, mezcla incorrecta (`1,250.000,50`, `1.250,000`), miles mal agrupados (`12.50.000`), punto final sin dígitos.

La salida canónica es texto con punto decimal, sin separadores y sin ceros decimales sobrantes: `"1250000"` o `"1250000.50"`. Un entero escrito en el formato antiguo produce exactamente el mismo texto que antes, así que los enteros no cambian en el cable.

## 3. Lo que cambió

- `lib/utils/monto-entrada.ts` (nuevo): `parsearMontoEntrada`, `canonicoDesdeDb`, `textoEdicionDesdeCanonico`, `formatoCOPDesdeCanonico`. Funciones puras, sin React.
- `components/veta/money-input.tsx`: mientras se edita, el texto crudo es la fuente de verdad. Al salir del campo o con Enter se parsea y se emite el valor canónico. Si es inválido, no se emite nada, el campo vuelve al último valor confirmado y muestra el motivo en `role="alert"`. Escape revierte. El historial propio de deshacer se mantiene.
- `parseMoney` (mismo archivo) usa el parser nuevo. Antes sumaba todos los dígitos; ahora `"1250000.50"` da `1250000.5` en vez de `125000050`. Un texto inválido devuelve `0`.

## 4. Pruebas

Unitarias (`lib/utils/monto-entrada.test.ts`, `npx tsx`): **20/20 pasan**.
Cubren: coma, punto, miles con punto, miles con espacio, solo entero, vacío, negativo rechazado, dos decimales, tres decimales rechazados, letras rechazadas, mezcla correcta e incorrecta, y presentación.

Componente (`tests/componentes/money-input.ct.spec.tsx`, Playwright CT, Chromium): **3/3 pasan**.
- Escribir `1.250.000,50` y Enter emite `1250000.50`.
- Entrada `1250000.50` emite el mismo valor.
- `1.250,500` no se emite, conserva `250000` y muestra el motivo.

Regresión: `lib/utils/dinero.test.ts` 3/3, `lib/validacion/montos.test.ts` 5/5, `lib/utils/numero.test.ts` 14/14.

## 5. Verificación

- `npx tsc --noEmit`: exit 0.
- `npx eslint components lib`: 0 errores. Las 23 advertencias son preexistentes y ninguna está en los archivos tocados.
- `npx next build` con `DATABASE_URL` y `SESSION_SECRET` placeholder: exit 0.
- Grep de secretos sobre el diff y los archivos nuevos: vacío.

## 6. Conflicto que requiere decisión del Supervisor

El brief dice que la base y las validaciones esperan texto decimal de hasta 2 decimales. **En este repo es lo contrario**:

- `lib/validacion/cotizador.ts:26` y `lib/validacion/finanzas.ts` (`montoPositivoTexto`) aceptan solo `^\d{1,12}(\.0{1,2})?$` ("pesos enteros, sin decimales reales").
- `lib/validacion/montos.test.ts:17` exige rechazar `1000.5`.
- La regla t-195 fija COP en pesos enteros.

Consecuencia: si alguien teclea centavos reales (`1250000,50`), el campo ahora emite `1250000.50`, y el servidor lo rechaza con "debe ser un monto en pesos enteros". Eso es un error visible, no un valor corrupto, pero el usuario no puede guardar centavos. Antes, los centavos se perdían en silencio.

Decisión pendiente: o los montos COP siguen siendo enteros (y el parser debería redondear o rechazar los centavos en la entrada, con mensaje claro), o se admiten centavos (cambio de validadores y de esquema, que requiere checkpoint). **No se modificaron validadores ni esquema**, porque están fuera de la zona de esta tarea.

## 7. Limitaciones conocidas

- Los consumidores que usan `parteEnteraDb` + `parseInt` (por ejemplo `app/erp/(datastore)/herramientas/page.tsx:155,170`) truncan los centavos. Esto no cambió. Si se admiten centavos, hay que revisarlos.
- `parseMoney` ya no es entero: `smart-search` y `obligaciones` reciben decimales si llegan.
- Verificado solo en Chromium (CT). No se probó en navegador real contra la app con sesión ni contra datos de Neon.
- `parseMoney` no tiene prueba unitaria propia; se cubre indirectamente por el parser.
