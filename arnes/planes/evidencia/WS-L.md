# Evidencia WS-L — formato de montos (política: pesos enteros)

Fecha: 2026-12-05 · Rama: `feat/cero-deuda-ws-l` (clon `/home/airhon/Proyectos/clones/ws-l`) · Base: `dev` @ 2b3eaf29

## Commits

| sha | mensaje |
|---|---|
| 4b284366 | fix(montos): mensaje exacto de centavos y pruebas de la tabla WS-L |

No se hizo push. No se tocó `/home/airhon/Proyectos/empresa_muebles`. No se usó `git worktree`. No se escribió en ninguna base de datos. No se cambió el schema.

## Archivos

- `lib/utils/monto-entrada.ts`: parser canónico de MoneyInput. Mensaje de centavos unificado en la constante exportada `MENSAJE_SOLO_PESOS_ENTEROS = "Ingresa pesos enteros, sin centavos"`.
- `lib/utils/monto-entrada.test.ts`: dos pruebas nuevas (tabla completa de la especificación con mensaje exacto; vacío y negativo).
- `arnes/planes/evidencia/WS-L.md`: este documento.

## Estado de partida (hallazgo)

El trabajo sustantivo ya estaba en `dev`: `1406f573` ("pesos enteros en el campo; centavos rechazados con motivo") y `0c1e8a48` (pruebas del parser). `MoneyInput` ya emite el valor canónico (`"1250000"`, string) y rechaza centavos, y no hay filtro de dígitos que multiplique por 100 (el bug ×100 de `7bc34028` ya no existe: `canonicoDesdeDb` reemplazó el filtro). Por eso la tarea se redujo a alinear el mensaje y cerrar la tabla de pruebas. No se creó un parser nuevo: duplicarlo habría sido peor.

## Tabla de casos (comportamiento real, capturado antes y después del cambio)

Script de captura: `/tmp/ws-l-evidencia/casos.ts` (fuera del repo), llamando a `parsearMontoEntrada`.

| entrada | antes (HEAD 2b3eaf29) | después (4b284366) | esperado (spec) |
|---|---|---|---|
| `1.250` | OK `1250` | OK `1250` | 1250 (miles) |
| `1.250.000` | OK `1250000` | OK `1250000` | 1250000 |
| `1250000` | OK `1250000` | OK `1250000` | 1250000 |
| `65000` | OK `65000` | OK `65000` | 65000 |
| `1250000,00` | OK `1250000` | OK `1250000` | 1250000 |
| `1250000.00` | OK `1250000` | OK `1250000` | 1250000 |
| `1250000,50` | ERROR "el valor debe ser en pesos enteros; no se admiten centavos" | ERROR "Ingresa pesos enteros, sin centavos" | error |
| `1,5` | ERROR (mismo texto antiguo) | ERROR "Ingresa pesos enteros, sin centavos" | error |
| `1.5` | ERROR (mismo texto antiguo) | ERROR "Ingresa pesos enteros, sin centavos" | error |
| `1250000.50` | ERROR (mismo texto antiguo) | ERROR "Ingresa pesos enteros, sin centavos" | error |
| `1.250.000,50` | ERROR (mismo texto antiguo) | ERROR "Ingresa pesos enteros, sin centavos" | error |
| `""` | OK `""` (sin monto) | OK `""` (sin monto) | vacío = null (ver decisión 1) |
| `-5` | ERROR "no se aceptan montos negativos" | ERROR "no se aceptan montos negativos" | error |

Único cambio de comportamiento observable: el texto del error de centavos. Ningún valor aceptado cambió. El negativo ya se rechazaba antes y sigue igual (pruebas `8.` y `WS-L vacío ... negativo se rechaza`, ambas OK).

## Consumidores revisados

- `MoneyInput` (componente): `app/erp/(datastore)/compras/page.tsx`, `finanzas/cuentas-cobro/page.tsx`, `finanzas/obligaciones/page.tsx`, `finanzas/parametros/page.tsx`, `herramientas/page.tsx`, `app/erp/(modern)/cotizador/ContratoModal.tsx`, `app/erp/(modern)/cotizador/[proyectoId]/page.tsx`, `components/cotizador/EstanciaItemFila.tsx`, `EstanciaModalesAlta.tsx`, `EstanciaPresupuesto.tsx`, `components/negocio/cuenta-financiera-modal.tsx`, `item-editor-modal.tsx`, `movimiento-financiero-modal.tsx`, `components/veta/entity-fields.tsx`. No se revisó cada uno línea por línea: se verificó que todos consumen la misma API `value`/`onChange` (string canónico).
- `parseMoney` (usa el mismo parser, 0 si es inválido): `finanzas/obligaciones/page.tsx`, `cuenta-financiera-modal.tsx` (saldo inicial), `movimiento-financiero-modal.tsx` (`<= 0` rechazado), `components/veta/smart-search.tsx` (solo muestra precio).
- Validadores del servidor: `lib/data/actions/f6.ts:167` y `lib/ops/entidades/finanzas.ts:23` usan `^\d{1,12}(\.0{1,2})?$` (pesos enteros; aceptan ".00" y rechazan centavos). Coinciden con la política; no se tocaron.
- `lib/utils/parseo-montos.ts` (`parseMontoEstricto`): NO es el parser de MoneyInput. Lo usa `lib/cotizador/tarifas.ts` (tarifas por hora). Acepta decimales (`"65000,75"` -> 65000.75; `"250.5"` -> 250.5). Diverge de la política. No se tocó (ver decisión 2).

## Salida real de verificación

```
$ npx tsc --noEmit            -> exit 0   (log: /tmp/ws-l-evidencia/tsc.log)
$ npx eslint lib/utils/monto-entrada.ts lib/utils/monto-entrada.test.ts components/veta/money-input.tsx
                              -> exit 0   (log: /tmp/ws-l-evidencia/eslint.log)
$ DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min' npx tsx lib/utils/monto-entrada.test.ts
  ℹ tests 22 · ℹ pass 22 · ℹ fail 0      -> exit 0
$ ... npx tsx lib/utils/parseo-montos.test.ts
  parseo-montos.test.ts: 44 casos OK    -> exit 0 (sin cambios)
```

## Decisiones a revisar (Supervisor)

1. **Vacío**: el parser devuelve `{ ok: true, valor: "" }` en vez de `null`. Se conserva porque `MoneyInput` y los consumidores ya dependen de ese contrato. Cambiarlo tocaría la firma pública.
2. **Dos parsers de montos en la base**: `parseo-montos.ts` (tarifas) acepta centavos y decimales con coma; `monto-entrada.ts` (MoneyInput) no. Alinearlos cambiaría el resultado de las tarifas por hora (hoy un texto inválido da 0 silencioso y los decimales válidos se aceptan). Es un cambio de comportamiento de una acción/cálculo, así que no se hizo. Decidir si las tarifas pasan a pesos enteros.
3. **Negativos**: se rechazan en MoneyInput. Coincide con saldo inicial no negativo (`lib/ops/entidades/cuentas.ts`) y con movimientos `> 0`. El saldo de obligaciones sí admite negativo (f6.ts:38), pero el campo de pago no. Confirmar que ningún campo de monto necesita negativos.
4. **`parseMoney` devuelve 0 con centavos o texto inválido**: `smart-search.tsx` muestra `parseMoney(item.precioPublico)`. Un precio guardado con centavos (`"250000.50"`) se mostraría como 0 en ese buscador. Es solo presentación, pero conviene revisar.
5. **Ambigüedades** (documentadas en las pruebas): `1.250` y `1.250.000` son miles; `1.5` y `1250000.50` son decimal y se rechazan; `1,00` se acepta como cero decimal.

## NO verificado

- No se probó el componente `MoneyInput` en el DOM (ni eventos onBlur/Enter/Escape ni el error inline). La lógica de confirmación vive dentro del componente y no se extrajo a una función pura; solo se probó el parser que usa.
- No se corrieron las pruebas de integración de base de datos (`lib/db/__pruebas__/*.integracion.ts`) ni `next build`. Ningún cambio toca el servidor.
- No se probó en navegador con datos reales.
- No se verificó `npx eslint .` completo, solo los archivos tocados.
