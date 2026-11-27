# Inventario estatico: secciones del DataStore por ruta ERP

Generado por `runs/fase0-inventario/inventario.mjs` (analisis estatico: sin ejecutar la app ni la BD). Aproximacion: no resuelve accesos dinamicos ni props pasadas entre componentes.

## Totales

- Secciones en `interface DataStore`: 65
- Rutas (page.tsx bajo app/erp): 41
- Layouts bajo app/erp: 9
- Rutas con cierre sin uso de store: 0
- Rutas marcadas ambiguas: 0
- Archivos fuera de app/erp que usan store/hooks: 26 (con ruta ERP en su cierre: 25)

## Advertencias de metodo

- `secciones` = atribucion sobre el cierre completo por imports. Incluye server actions `'use server'` que los componentes solo invocan por RPC (p. ej. `lib/data/actions/public.ts`, alcanzado via `components/erp/query-provider.tsx` -> `lib/data/queries/outbox-cotizador.ts`).
- `secciones_sin_server_actions` excluye esos archivos. Es la vista mas cercana a lo que renderiza la pagina.
- Los bridges `use*Compat` (`lib/data/queries/*-compat.tsx`) NO usan `useDataStore`: construyen un `CompatStore` desde queries TanStack. Sus claves coinciden con nombres de seccion y se cuentan como uso; su origen no es el snapshot de `drizzle-impl.ts`.
- `clientes` aparece en las 41 rutas en la vista sin server actions por un solo motivo: `lib/auth/session.ts` (login de cliente, `store.clientes` dentro de la funcion de login) importado desde `app/erp/layout.tsx`. No es lectura de render de cada pagina.
- Archivos de implementacion excluidos de la atribucion (siguen en el cierre): lib/data/mock-store.ts, lib/data/fixtures.ts, lib/data/drizzle-impl.ts, lib/data/store.ts, lib/data/snapshot.ts, lib/data/contracts.ts.

## Rutas con cierre sin uso de store

(ninguna)

## Secciones usadas por mas rutas (top 15, vista sin server actions)

| seccion | rutas | ejemplos |
|---|---|---|
| clientes | 41 | /erp/catalogo/acabados, /erp/catalogos/espacios-arquitectonicos, /erp/comercial |
| proyectos | 26 | /erp/comercial, /erp/compras/[ordenCompraId], /erp/compras |
| proveedores | 12 | /erp/compras/[ordenCompraId], /erp/compras, /erp/compras/proveedores/[proveedorId] |
| catalogo | 8 | /erp/compras/[ordenCompraId], /erp/compras/[ordenCompraId]/recepcion, /erp/proveedores |
| ordenesCompra | 8 | /erp/compras/[ordenCompraId], /erp/compras/[ordenCompraId]/recepcion, /erp/compras |
| obligacionesPendientes | 8 | /erp/compras/proveedores/[proveedorId], /erp/equipo/[personaId], /erp/finanzas/cuentas-cobro |
| bancos | 7 | /erp/compras, /erp/compras/proveedores/[proveedorId], /erp/finanzas/cuentas-cobro |
| proveedoresCuentasBancarias | 7 | /erp/compras, /erp/compras/proveedores/[proveedorId], /erp/finanzas/cuentas-cobro |
| espacios | 6 | /erp/comercial, /erp/proyectos/[proyectoId]/portafolio, /erp/cotizador/[proyectoId]/contrato |
| items | 5 | /erp/comercial, /erp/cotizador/[proyectoId]/contrato, /erp/cotizador/[proyectoId]/cuenta-cobro |
| parametros | 5 | /erp/comercial, /erp/finanzas/parametros, /erp/cotizador/[proyectoId]/contrato |
| verificaciones | 5 | /erp/compras, /erp/proyectos/[proyectoId]/calidad, /erp/proyectos/[proyectoId]/desarrollo |
| contratos | 5 | /erp/clientes/[clienteId], /erp/clientes, /erp/cotizador/[proyectoId]/contrato |
| catalogoAcabados | 4 | /erp/catalogo/acabados, /erp/cotizador/[proyectoId]/contrato, /erp/cotizador/[proyectoId]/cuenta-cobro |
| modulos | 4 | /erp/garantia, /erp/proyectos/[proyectoId]/calidad, /erp/taller |

## Secciones sin uso en ninguna ruta ERP (vista completa)

- plantillas
- retomas
- cambiosContrato
- estimaciones
- caja
- categorias

## Casos ambiguos

(ninguno)

## Control de cobertura

- Secciones del contrato sin bloque en drizzle-impl.ts: (ninguna)
- Bloques en drizzle-impl.ts que no estan en el contrato: subscribe, getVersion
- Imports relativos o @/ no resueltos: 0
- Bridges compat detectados: useCatalogoCompat, useClientesCompat, useCotizadorCompat, useCotizadorListaCompat, useFinanzasCompat, useProyectoCompat
