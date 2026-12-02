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

## Lote 2.2 — proveedores (3 acciones del bloque WS-G2-1)

Pantallas/componentes: `components/negocio/proveedor-form-modal.tsx` (edición de proveedor) y
`components/negocio/cuentas-bancarias-proveedor-modal.tsx` (edición de cuenta bancaria y alta de
banco). Ambos son componentes compartidos, no páginas: se migra la escritura y se deja la pantalla
que los abre sin cambios.

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| actualizarProveedorAction | useActualizarProveedorMutation | catalogoKeys.all | invalidarSiempre (el proveedor sí está en CatalogoSnapshot) |
| actualizarProveedorCuentaBancariaAction | useActualizarCuentaBancariaProveedorMutation | sin clave | ninguna (ver nota) |
| crearBancoAction | useCrearBancoMutation | sin clave | ninguna (ver nota) |

Decisiones:
- Nota sobre "sin clave": cuenta bancaria y `bancos` no están en ningún snapshot TanStack. Crear una
  clave sin lector sería plomería vacía, así que no se crea. Las listas siguen en el DataStore, que se
  refresca por NOTIFY (ambas tablas tienen trigger en la migración 0030). Se desvía de
  "invalidarSiempre" solo porque no hay nada que invalidar.
- `crearBanco`: el select de cuentas debe mostrar el banco recién creado en el mismo instante, sin
  esperar al NOTIFY. Por eso el modal conserva los bancos creados en la sesión y los fusiona con la
  lista del DataStore.
- Residuales del DataStore que NO son del bloque y se quedan como están: `store.proveedoresCuentasBancarias.crear`,
  `store.proveedoresCuentasBancarias.eliminar` (en el mismo modal) y `store.proveedores.crear` (ruta
  de alta del formulario). Se migrarían en un lote posterior si el Supervisor lo pide.

## Conteos (tras lote 2.2)

| Lista | Antes del lote 2.2 | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 66 | 69 (+3) |
| ACCIONES_SOLO_LECTURA | 3 | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 115 | 112 (-3) |
| Total de actions reales | 184 | 184 |

## Lote 2.3 — cronograma (3 acciones del bloque WS-G2-1)

Pantalla: `app/erp/(datastore)/proyectos/[proyectoId]/cronograma/page.tsx`. Solo migran sus
escrituras; las lecturas siguen en el DataStore (refrescadas por NOTIFY).

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| aplicarDesfaseAction | useAplicarDesfaseMutation(proyectoId) | proyectoKeys.detalle | invalidarSiempre (el desfase sí está en ProyectoSnapshot) |
| crearCheckAction | useCrearCheckMutation | sin clave | ninguna (ver nota) |
| confirmarCheckAction | useConfirmarCheckMutation | sin clave | ninguna (ver nota) |

Nota: `checks_produccion` no está en ProyectoSnapshot, así que no hay clave que invalidar. Se
mantiene la regla: no crear claves sin lector. El DataStore recibe la fila por NOTIFY.
Residuales del DataStore que NO son del bloque y se quedan: `store.novedades.crear` y
`store.comunicaciones.crear` en la misma pantalla.

## Conteos (tras lote 2.3)

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 69 | 72 (+3) |
| ACCIONES_PENDIENTE_MIGRACION | 112 | 109 (-3) |

## Lote 2.4 — desarrollo (2 acciones del bloque WS-G2-1)

Pantalla: `app/erp/(datastore)/proyectos/[proyectoId]/desarrollo/page.tsx`. Migran
`actualizarEstadoSchemaAction` (3 usos: aprobar, para revisión, reproceso) y `crearBomAction`.
Hooks `useActualizarEstadoSchemaMutation` y `useCrearBomMutation` en `proyecto-compat.tsx`, sin clave:
`schemas_proyecto` y `bom_material` no están en ProyectoSnapshot. Residuales del DataStore fuera del
bloque: `store.schemas.crear`, `store.verificaciones.emitirVeredicto`.

## Conteos (tras lote 2.4)

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 72 | 74 (+2) |
| ACCIONES_PENDIENTE_MIGRACION | 109 | 107 (-2) |

## Lote 2.5 — equipo (3 acciones del bloque WS-G2-1)

Pantallas: `app/erp/(datastore)/equipo/page.tsx` (asignar rol y verificador) y
`app/erp/(datastore)/equipo/[personaId]/page.tsx` (actualizar persona).

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| actualizarVerificadorAction | useActualizarVerificadorMutation (proyecto-compat.tsx) | proyectoKeys.detalle(proyectoId) | onSettled con la clave del proyecto de la llamada (la clave del factory es fija, no sirve aquí) |
| actualizarPersonaAction | useActualizarPersonaMutation (useEquipoQueries.ts) | sin clave | ninguna: persona no está en un snapshot |
| asignarRolAction | useAsignarRolMutation (useEquipoQueries.ts) | sin clave | ninguna: persona_rol no está en un snapshot |

Residuales del DataStore fuera del bloque en estas pantallas: `store.personas.crear`,
`store.personas.desactivar`, `store.personas.reactivar`, `store.personasRoles.desasignar` y
`store.proyectos.crear`/`actualizar` (si los hay en la página).

## Conteos (tras lote 2.5)

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 74 | 77 (+3) |
| ACCIONES_PENDIENTE_MIGRACION | 107 | 104 (-3) |

## Lote 2.6 — parámetros financieros y atributos técnicos (2 acciones del bloque WS-G2-1)

Pantallas: `app/erp/(datastore)/finanzas/parametros/page.tsx` (guardado en lote de parámetros) y
`app/erp/(datastore)/portafolio/atributos-tecnicos/page.tsx` (alta de atributo).

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| actualizarParametroAction | useActualizarParametroMutation (useFinanzasQueries.ts) | sin clave | ninguna (ver nota) |
| crearAtributoTecnicoAction | useCrearAtributoTecnicoMutation (usePortafolioQueries.ts) | sin clave | ninguna: atributos no están en un snapshot |

Nota sobre parámetros: `CotizadorSnapshot` sí contiene `parametros`, pero el cotizador se refresca por
NOTIFY con su propio filtro de tablas (`cotizador-reactividad.ts` incluye `parametros`). Por eso el hook
no invalida la clave del cotizador: duplicaría el refresco.

Residuales del DataStore fuera del bloque: `store.atributosTecnicos.actualizar`/`eliminar` (en la
misma pantalla) y `store.parametros.listar` (lectura, se refresca por NOTIFY).

## Conteos (tras lote 2.6)

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 77 | 79 (+2) |
| ACCIONES_PENDIENTE_MIGRACION | 104 | 102 (-2) |

## Lote 2.7 — portafolio (1 acción del bloque WS-G2-1)

Pantallas: `app/erp/(datastore)/portafolio/page.tsx` (toggles destacado y orden),
`app/erp/(datastore)/portafolio/nuevo/page.tsx` y `app/erp/(datastore)/proyectos/[proyectoId]/portafolio/page.tsx`
(guardado de entrada en edición).

| Acción | Hook | Clave | Invalidación |
|---|---|---|---|
| actualizarPortafolioAction | useActualizarPortafolioMutation (usePortafolioQueries.ts) | sin clave | ninguna: portafolio no está en un snapshot TanStack |

Residuales del DataStore fuera del bloque: `store.portafolio.crear/publicar/despublicar/eliminar`.

## Conteos (tras lote 2.7)

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 79 | 80 (+1) |
| ACCIONES_PENDIENTE_MIGRACION | 102 | 101 (-1) |
