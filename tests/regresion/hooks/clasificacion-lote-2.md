# Clasificación del lote WS-G2-2 (migración de pantallas a TanStack)

Decisión del Supervisor (Javier): las acciones de `ACCIONES_PENDIENTE_MIGRACION` pasan a TanStack
reescribiendo las pantallas `app/erp/(datastore)/**` que las usan. Claves por dominio siguiendo el
patrón del lote 1; invalidación por defecto `invalidarSiempre`.

## Lote 2.1 — finanzas / cuentas de cobro (5 acciones)

Pantalla: `app/erp/(datastore)/finanzas/cuentas-cobro/page.tsx` (migrada: lecturas y escrituras
ya no pasan por `useDataStore`).

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| crearCuentaCobroProveedorAction | useCrearCuentaCobroMutation | finanzasKeys.snapshot | invalidarSiempre |
| vincularOcCuentaCobroAction | useVincularOcCuentaCobroMutation | finanzasKeys.snapshot | invalidarSiempre |
| adjuntarFacturaCuentaCobroAction | useAdjuntarFacturaCuentaCobroMutation | finanzasKeys.snapshot | invalidarSiempre |
| marcarPagadaCuentaCobroAction | useMarcarPagadaCuentaCobroMutation | finanzasKeys.snapshot | invalidarSiempre |
| anularCuentaCobroAction | useAnularCuentaCobroMutation | finanzasKeys.snapshot | invalidarSiempre |

Decisiones:
- Clave: se reusa `finanzasKeys.snapshot`, que ya trae `cuentasCobro`, `ordenesCompra`,
  `obligaciones` y `proveedores` (`lecturas-finanzas.ts`). No hace falta clave nueva.
- Sin optimismo (`aplicarOptimista` identidad): crear genera además una obligación y marcar
  pagada depende de movimientos; se reconcilia la fila devuelta y se invalida el snapshot.
- Alcance: 2 de estas acciones están en el bloque de 25 de WS-G2-1; `crear`, `vincularOC` y
  `marcarPagada` están en la lista pendiente general y se migran aquí porque son la misma pantalla
  (dejar la pantalla mitad DataStore y mitad TanStack no tenía sentido). Se movieron a
  `ACCIONES_CON_HOOK` en `coverage-manifest.ts`.
- Dependencia residual: `ProveedorFormModal` (componente compartido) sigue escribiendo por
  DataStore. La pantalla invalida `finanzasKeys.all` en `onSaved` para que el proveedor nuevo
  aparezca en el selector.

## Conteos

| Lista | Antes del lote 2 | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 61 | 66 (+5) |
| ACCIONES_SOLO_LECTURA | 3 | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 120 | 115 (-5) |
| Total de actions reales | 184 | 184 |

Nota de conteo: el bloque WS-G2-1 de `coverage-manifest.ts` contiene 25 entradas, no 26 como
decía el encabezado de `clasificacion-lote-1.md`. La tabla de ese documento también lista 25 filas.
Se trabaja con las 25 reales.
