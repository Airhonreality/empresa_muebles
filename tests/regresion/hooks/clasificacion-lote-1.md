# Clasificación del lote WS-G2-1 (28 acciones)

Criterio: igual que lote 0 (ver `lib/data/queries/coverage-manifest.ts`). Las 28 acciones son
**MUTACIÓN**: cada cuerpo tiene al menos un `.insert(`/`.update(`/`.delete(` (evidencia `write@`
abajo). Ninguna es consulta, así que ninguna va a ACCIONES_SOLO_LECTURA.

Conteos (`npx tsx lib/data/queries/coverage.test.ts`):

| Lista | Antes | Después |
|---|---|---|
| ACCIONES_CON_HOOK | 59 | 61 (+2) |
| ACCIONES_SOLO_LECTURA | 3 | 3 |
| ACCIONES_PENDIENTE_MIGRACION | 122 | 120 (-2) |
| Total de actions reales | 184 | 184 |

## Mover a ACCIONES_CON_HOOK (2) — hook ya existente, sin cambio de código

| Acción | Hook | Consumidor vivo | Evidencia |
|---|---|---|---|
| actualizarEstadoProyectoAction | `useActualizarEstadoProyectoMutation` (useCotizadorQueries.ts:253) | cotizador-compat.tsx:177 | core.ts:45 (escritura dentro del cuerpo) |
| crearCatalogoAcabadoAction | `useCrearAcabadoCatalogoMutation` (useCotizadorQueries.ts:406) | cotizador-compat.tsx:184 | f7-tienda.ts:110 |

## Se quedan en ACCIONES_PENDIENTE_MIGRACION (26) — razón técnica

Razón común: el único llamador en el árbol es el adaptador legacy `lib/data/drizzle-impl.ts`
(DataStore), consumido por pantallas `app/erp/(datastore)/**` (p.ej. `equipo/page.tsx`,
`compras/page.tsx`, `finanzas/cuentas-cobro/page.tsx`). Su reactividad hoy es `notify()` del
store, no TanStack. No existe query key TanStack del dominio (garantía, compras, tienda,
portafolio, equipo, bancos, producción), así que un hook nuevo tendría que inventar la clave y la
invalidación, o quedaría sin consumidor. Migrarlos exige decisión del Supervisor (claves por
dominio + migración de pantalla fuera del foco núcleo). No se inventó nada.

| Acción | Definición (archivo:línea) | Escritura | Llamador legacy |
|---|---|---|---|
| actualizarEstadoPedidoWebAction | f5.ts:46 | :47 | drizzle-impl.ts:769 |
| actualizarEstadoSchemaAction | f3.ts:165 | :169 | drizzle-impl.ts:644 |
| actualizarParametroAction | core.ts:1028 | :1031 | drizzle-impl.ts:507 |
| actualizarPersonaAction | f3.ts:286 | :290 | drizzle-impl.ts:699 |
| actualizarPortafolioAction | portafolio.ts:61 | :71 | drizzle-impl.ts:1390 |
| actualizarProductoTiendaAction | f7-tienda.ts:93 | :96 | drizzle-impl.ts:1302 |
| actualizarProveedorAction | f6.ts:291 | :295 | drizzle-impl.ts:1113 |
| actualizarProveedorCuentaBancariaAction | f6.ts:356 | :365 | drizzle-impl.ts:1152 |
| actualizarVerificadorAction | core.ts:219 | :222 | drizzle-impl.ts:210 |
| adjuntarFacturaCuentaCobroAction | f7-tienda.ts:58 | :59 | drizzle-impl.ts:1264 |
| agendarCitaGarantiaAction | f5.ts:219 | :220 | drizzle-impl.ts:875 |
| anularCuentaCobroAction | f7-tienda.ts:74 | :75 | drizzle-impl.ts:1274 |
| aplicarDesfaseAction | f3.ts:58 | :61 | drizzle-impl.ts:586 |
| asignarRolAction | f3.ts:317 | :322 | drizzle-impl.ts:724 |
| cerrarCasoGarantiaAction | f5.ts:214 | :215 | drizzle-impl.ts:867 |
| confirmarCheckAction | f3.ts:105 | :113 | drizzle-impl.ts:605 |
| crearAcabadoMuestraAction | f7-tienda.ts:148 | :149 | drizzle-impl.ts:1371 |
| crearAtributoTecnicoAction | atributos-tecnicos.ts:12 | :14 | drizzle-impl.ts:1440 |
| crearBitacoraArticuloAction | portafolio.ts:132 | :134 | drizzle-impl.ts:1518 |
| crearBancoAction | f6.ts:317 | :318 | drizzle-impl.ts:1124 |
| crearBomAction | f3.ts:176 | :177 | drizzle-impl.ts:652 |
| crearCambioContratoAction | f3.ts:253 | :254 | drizzle-impl.ts:681 |
| crearCatalogoProductoAcabadoAction | f7-tienda.ts:141 | :142 | drizzle-impl.ts:1362 |
| crearCategoriaAction | f7-tienda.ts:79 | :80 | drizzle-impl.ts:1285 |
| crearCheckAction | f3.ts:90 | :96 | drizzle-impl.ts:599 |
| crearCitacionCalidadAction | f5.ts:65 | :66 | drizzle-impl.ts:782 |

Todas las líneas de escritura y de llamador son de la rama de trabajo `deuda/ws-g2-1` al momento
de la clasificación (las rutas son relativas a `lib/data/`).

## Decisiones para Supervisor

1. ¿Las 26 pasan a hooks TanStack en la migración de sus pantallas (`app/erp/(datastore)/**`,
   fuera de foco núcleo) o se mantienen en el DataStore legacy hasta su retiro? Si pasan, hay que
   definir claves por dominio antes de cablear invalidación.
2. Las acciones de garantía, compras, tienda y portafolio no tienen claves de caché: confirmar si
   su invalidación es `invalidarSiempre` sobre una clave nueva o si siguen por `notify()`.
