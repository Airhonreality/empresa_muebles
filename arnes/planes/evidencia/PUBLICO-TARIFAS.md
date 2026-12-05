# Evidencia: tarifas por hora de la propuesta pública (línea cero deuda)

Rama: `feat/cero-deuda-publico-tarifas` (clon en `/home/airhon/Proyectos/clones/publico-tarifas`, base `dev` @ 2b3eaf29). No hay push.

## Problema

`lib/data/actions/public.ts` (`construirSnapshotPropuestaPublica`) leía `valor_hora_desarrollador`, `valor_hora_carpintero` y `valor_hora_auxiliar` con `Number(valorNumeric ?? valorTexto)`. Si el valor era inválido, `Number` daba NaN, la función devolvía 0 y luego `|| Number(PARAMETROS_DEFAULT...)` aplicaba el default. El cliente veía la mano de obra en 0 sin ningún aviso.

## Decisión: opción (a), error explícito

Se elige (a): si una tarifa presente es inválida, la acción lanza un error con la clave y el motivo. La propuesta no se publica ni se muestra con una tarifa inválida.

Por qué (a) y no (b):
- (b) obligaría a cambiar el contrato de `PropuestaPublicaData` y a que la página pública y el PDF manejen un estado de error nuevo, con más superficie.
- Los tres puntos que llaman a la función (`leerVersionPublica`, `previsualizarPropuestaPublicaAction`, `publicarPropuestaAction`) ya propagan excepciones. El error llega al empleado en el ERP y a la página pública sin tocar la UI.

Parámetro AUSENTE (sin fila en `parametros`) sigue usando el default de `PARAMETROS_DEFAULT`. Es un comportamiento legítimo, no un error.

## Cambios

| Archivo | Cambio |
|---|---|
| `lib/propuesta/tarifas-publicas.ts` (nuevo) | Resolución pura, sin base de datos: `resolverValorTarifa` y `resolverTarifasPublicas`. Usa `parseMontoEstricto` (`lib/utils/parseo-montos.ts`), la misma regla de `lib/cotizador/tarifas.ts`. |
| `lib/propuesta/tarifas-publicas.test.ts` (nuevo) | Pruebas de ausente, válido, inválido y acumulación de errores. |
| `lib/data/actions/public.ts` | Se sustituyen `valorPorClave` y los tres `||` por `resolverTarifasPublicas`. Si hay error, `throw new Error(...)`. Se quita el `import` dinámico de `PARAMETROS_DEFAULT` (ahora vive en el módulo puro). Firmas exportadas sin cambios. |

No se tocó `lib/cotizador/tarifas.ts`, ni `lib/propuesta/mano-obra.ts`, ni el schema, ni migraciones.

### Hallazgo que afecta el plan original

El encargo decía que `derivarTarifas` "ya rechaza valores inválidos con un motivo". Eso no es cierto en el código: `derivarTarifas` devuelve 0 en silencio para entradas inválidas (solo acepta la coma es-CO). Por eso no se pudo reutilizar tal cual para señalar error. Se reutilizó `parseMontoEstricto`, que es el mismo parser que usa `derivarTarifas`. `derivarTarifas` queda sin cambios, así que el cotizador interno sigue cayendo a 0 en silencio. Eso es deuda pendiente de la misma familia, fuera de este encargo.

### Otros cambios de comportamiento (todos para valores que antes daban resultado incorrecto)

- Negativos: antes se usaban (p. ej. -5000); ahora son error.
- Texto con miles "1.250": antes 1.25; ahora 1250 (regla del cotizador).
- Texto con coma "65000,75": antes 0 silencioso; ahora 65000.75 (regla del cotizador).
- Fila presente sin valor (vacía o null/null): antes 0 silencioso; ahora error.
- Precedencia `valorNumeric ?? valorTexto` se conserva de la propuesta pública. El cotizador interno usa la contraria (`valorTexto ?? valorNumeric`). Si ambas columnas tuvieran valores distintos, la propuesta y el cotizador podrían mostrar tarifas diferentes. Hoy no se sabe si ocurre; queda como pendiente.

## Tabla de casos (antes / después)

Salida real de un script temporal (no commiteado) que ejecuta la lectura anterior, copia literal del código original, y la nueva `resolverValorTarifa` con las mismas entradas (rol desarrollador):

```
caso | ANTES | DESPUES
AUSENTE (sin fila) | 0 (silencioso) | 0
VALIDO numeric "120000.00" | 120000 (silencioso) | 120000
VALIDO numeric "95000.50" | 95000.5 (silencioso) | 95000.5
VALIDO numeric "0.00" | 0 (silencioso) | 0
VALIDO texto "80000" | 80000 (silencioso) | 80000
VALIDO texto "65000,75" (es-CO) | 0 (silencioso) | 65000.75
VALIDO texto "1.250" (miles) | 1.25 (silencioso) | 1250
INVALIDO texto "abc" | 0 (silencioso) | ERROR: k="abc" no es un monto válido
INVALIDO texto "$120000" | 0 (silencioso) | ERROR: k="$120000" no es un monto válido
INVALIDO texto "" (vacio) | 0 (silencioso) | ERROR: k está guardado sin valor
INVALIDO fila sin valor (null/null) | 0 (silencioso) | ERROR: k está guardado sin valor
INVALIDO negativo "-5000" | -5000 (silencioso) | ERROR: k="-5000" es negativo
```

"(silencioso)" marca la columna ANTES para que se vea que el resultado nunca avisaba. En las filas VALIDO la columna ANTES sale igual salvo las excepciones de la sección anterior.

Nota: en el caso "AUSENTE" el default es `'0'` en `PARAMETROS_DEFAULT`, así que antes y después dan 0. El default legítimo se conserva por lectura de la constante, no por un número fijo.

## Verificación (salida real)

Variables: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min'`.

```
$ npx tsc --noEmit
TSC_EXIT=0

$ npx eslint lib/data/actions/public.ts lib/propuesta/tarifas-publicas.ts lib/propuesta/tarifas-publicas.test.ts
ESLINT_EXIT=0

$ npx tsx lib/propuesta/tarifas-publicas.test.ts
tarifas-publicas.test.ts: OK
EXIT=0

$ npx tsx lib/propuesta/mano-obra.test.ts
ok   mano-obra: fórmula, selección contractual y snapshot legado
EXIT=0

$ npx tsx lib/cotizador/tarifas.test.ts
tarifas.test.ts: OK
EXIT=0
```

## NO verificado

- No probé la propuesta pública en el navegador ni con datos reales. No hay base de datos conectada en esta sesión.
- No escribí en ninguna base de datos. Las pruebas no abren conexión.
- No ejecuté `npx next build` ni `npm run dev`.
- La acción `construirSnapshotPropuestaPublica` no tiene prueba propia (requiere base de datos). Solo se verificó el resolvedor puro y que `tsc` compila la acción modificada.
- No confirmé la precedencia real de columnas en la escritura de parámetros (cuál de `valorNumeric`/`valorTexto` se llena según el tipo). Tampoco revisé si existen filas con ambas columnas.
- La línea 600-601 de `public.ts` (`obtenerPrecioAsesoria3dAction` / `precio_asesoria_3d`) usa `Number(param.valorNumeric)`, pero no es una tarifa por hora. No está en este encargo y no la toqué.
- `derivarTarifas` (cotizador) sigue devolviendo 0 en silencio para entradas inválidas. Queda pendiente.
