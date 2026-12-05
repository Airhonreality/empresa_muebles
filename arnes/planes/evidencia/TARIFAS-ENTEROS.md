# Evidencia: tarifas por jornada en pesos enteros (línea cero deuda)

Rama: `feat/cero-deuda-tarifas` (clon `/home/airhon/Proyectos/clones/tarifas-enteros`, sin push).
Base: `dev` @ `2b3eaf29`.

## Decisión aplicada

Las tarifas por rol (`valor_hora_desarrollador|carpintero|auxiliar`) solo aceptan pesos enteros,
con el mismo criterio y mensajes que `MoneyInput` (`parsearMontoEntrada` de
`lib/utils/monto-entrada.ts`, reutilizado, no duplicado). Un valor con centavos o mal formado se
RECHAZA: el rol queda en 0 y el motivo viaja en `errores`. No hay redondeo en silencio.

Nota: el mensaje exacto que pedía la tarea ("Ingresa pesos enteros, sin centavos") NO existe en el
repo. El mensaje real de `parsearMontoEntrada` es "el valor debe ser en pesos enteros; no se admiten
centavos". Se reutiliza ese (no se inventó un texto nuevo).

## Commits

Ver `git log --oneline dev..feat/cero-deuda-tarifas` (ver sección de commits al final).

## Consumidores (grep de `parseMontoEstricto`, `derivarTarifas`, `TarifasMO`, `valor_hora_*`)

| # | Archivo | Uso | Estado |
|---|---------|-----|--------|
| 1 | `lib/cotizador/tarifas.ts` | Definición de `derivarTarifas`. Antes usaba `parseMontoEstricto`; ahora `parsearMontoEntrada` y devuelve `errores`. | Modificado |
| 2 | `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` | `derivarTarifas(store)` (línea ~128). Muestra `tarifas.errores` en modo edición (antes de "Espacios") y en `VistaSoloLectura` (bajo "Mano de Obra"). Quitado import sin uso `TarifasMO`. | Modificado (cambio pequeño, 2 bloques + import; el otro agente de tamaño de este archivo debe revisar conflictos) |
| 3 | `app/erp/(datastore)/finanzas/parametros/page.tsx` | Formulario que ESCRIBE las tarifas (`MoneyInput`). `handleSubmit` ahora valida con `parsearMontoEntrada` y no guarda nada si alguna tarifa es inválida; el motivo se muestra en el banner existente. | Modificado |
| 4 | `lib/cotizador/tarifas.test.ts` | Pruebas de la función. Casos con centavos pasan de "esperar 65000.75" a "esperar rechazo". | Modificado |
| 5 | `lib/propuesta/mano-obra.ts` | Recibe `TarifasManoObra` (números). Compatible con el campo extra `errores`. | Sin cambio |
| 6 | `tests/regresion/parseo-montos/tabla.ts` | Usa `parseMontoEstricto` (columna) y `derivarTarifas.auxiliar`. Sigue compilando y corre (exit 0). `antes.md`/`despues.md` NO regenerados (son históricos). | Sin cambio |
| 7 | `lib/data/actions/public.ts` (~líneas 280-355) | **Propuesta pública (servidor)**. NO usa `derivarTarifas` ni `parseMontoEstricto`: lee con `Number(valorNumeric ?? valorTexto)`, y si NaN devuelve 0 y cae con `\|\| default` a `PARAMETROS_DEFAULT`. Es decir: "65000,75" en BD se convierte **en silencio** al default. | **NO modificado. Pendiente de decisión** (ver abajo) |
| 8 | `app/erp/(datastore)/finanzas/parametros/page.tsx` `costoEjemplo` | Vista de ejemplo con `parseFloat`: "65000,75" se muestra como 65000. Solo visual. | NO modificado (residual) |
| 9 | `lib/db/__pruebas__/dt01-*.ts`, `dt02-*.ts` | Escriben tarifas enteras en BD de prueba; no parsean texto. | Sin cambio |
| 10 | `lib/utils/parseo-montos.ts` (`parseMontoEstricto`) | Tras el cambio, **cero consumidores de producción**. Solo lo usan `parseo-montos.test.ts` y `tabla.ts`. Su prueba (44 casos) sigue válida como parser. | Sin cambio (candidato a borrar; decisión del orquestador) |

## Casos (entrada → resultado en `derivarTarifas`, rol auxiliar)

Fuente: `lib/cotizador/tarifas.test.ts` (exit 0) y tabla de regresión (exit 0).

| Entrada (`valorTexto`) | Resultado | Errores |
|---|---|---|
| `65000` | 65000 | ninguno |
| `65000,00` | 65000 | ninguno |
| `1.250.000` | 1250000 | ninguno |
| `65000,75` | 0 | "Tarifa Auxiliar: el valor debe ser en pesos enteros; no se admiten centavos" |
| `95000.50` (rol carpintero) | 0 | "Tarifa Carpintero: ..." |
| `250000.50` | 0 | centavos rechazados |
| `-5000` | 0 | error (negativo) |
| `abc` | 0 | error |
| `""` (vacío) | 0 | ninguno (sin tarifa cargada) |
| valorNumeric `70000.00` (sin valorTexto) | 70000 | ninguno |

Antes del cambio: `65000,75` daba 65000.75 (y `250000.50` daba 250000.5). Ese comportamiento ya no existe.

## Datos existentes con centavos

**NO VERIFICADO.** No se consultó producción ni ninguna BD. Solo se revisaron fixtures
(`lib/data/fixtures.ts`: `35000`, `30000`, `25000`, todos enteros).

Consulta de solo lectura sugerida al orquestador (tabla `parametros`; columnas `clave`, `valor_texto`,
`valor_numeric` verificadas en `lib/db/schema.ts`):

```sql
SELECT clave, valor_texto, valor_numeric
FROM parametros
WHERE clave IN ('valor_hora_desarrollador','valor_hora_carpintero','valor_hora_auxiliar')
  AND (valor_numeric <> trunc(valor_numeric)
       OR valor_texto ~ ',[0-9]*[1-9]'
       OR valor_texto ~ '\.[0-9]{1,2}$');
```

Esta consulta es una sugerencia, no ejecutada. Su regex puede marcar falsos positivos (p. ej. `1.250`
de miles) y no está validada. Si devuelve filas, esas tarifas quedarán en 0 con aviso en la UI hasta
que se corrijan a mano. NO se migró ni modificó ningún dato.

## Verificación (salida real)

Entorno: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder'`,
`SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min'`.

| Comando | Exit | Resultado |
|---|---|---|
| `npx tsc --noEmit` (tras el cambio) | 0 | 0 errores TS |
| `npx eslint lib/cotizador/tarifas.ts lib/cotizador/tarifas.test.ts "app/erp/(modern)/cotizador/[proyectoId]/page.tsx" "app/erp/(datastore)/finanzas/parametros/page.tsx"` | 0 | sin problemas (tras quitar import sin uso `TarifasMO`, antes había 1 warning) |
| `npx tsx lib/cotizador/tarifas.test.ts` | 0 | `tarifas.test.ts: OK` |
| `npx tsx lib/utils/parseo-montos.test.ts` | 0 | `44 casos OK` |
| `npx tsx lib/utils/monto-entrada.test.ts` | 0 | `ℹ tests 20 / pass 20 / fail 0` |
| `npx tsx lib/propuesta/mano-obra.test.ts` | 0 | `ok mano-obra: fórmula, selección contractual y snapshot legado` |
| `npx tsx lib/propuesta/comparar-variantes.test.ts` | 0 | `comparar-variantes.test.ts OK` |
| `npx tsx tests/regresion/parseo-montos/tabla.ts` | 0 | tabla generada (columna `derivarTarifas.auxiliar` refleja la política nueva) |

Las pruebas de tipo `*.test.ts` no fallaron. Línea base previa al cambio: `tsc` exit 0, mismas pruebas exit 0.

## NO verificado

- Datos reales con centavos en la BD (sin consultar producción; ver arriba). Queda pendiente la verificación de solo lectura por el orquestador.
- Render real de la UI (`npm run dev` / Playwright): el mensaje de error en `cotizador/[proyectoId]` y en `finanzas/parametros` no se vio en navegador. Solo se verificó tipado, lint y lógica.
- Propuesta pública (`lib/data/actions/public.ts`): NO modificada. Con un valor "65000,75" en BD cae en silencio al default. Propuesta: usar `parsearMontoEntrada` en el servidor y, si es inválido, devolver error explícito (no default). Cambia comportamiento público, requiere decisión.
- `costoEjemplo` en `finanzas/parametros` usa `parseFloat` (solo visual).
- `tests/regresion/parseo-montos/antes.md` y `despues.md` no se regeneraron.
- Si `parseMontoEstricto` se elimina, hay que retirar también su prueba y la columna de `tabla.ts`.
- No se ejecutó `next build` ni pruebas de componentes/e2e (Playwright).
