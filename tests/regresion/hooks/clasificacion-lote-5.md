# Lote 5: retiro de `useDataStore` como capa de lectura (WS-G2-3)

Autorización: Supervisor (Javier) aprobó la operación TOTAL y delegó las decisiones. Objetivo: que
ninguna pantalla, componente ni página de `app/`, `components/` o `lib/` importe `useDataStore`.

Patrón (igual a garantía lote 3 y finanzas): por pantalla o grupo, un Server Action de solo lectura
(`protegerAccion`, `select` únicamente) con su permiso, registrado en `lib/auth/inventario-acciones.json`
y en `ACCIONES_SOLO_LECTURA` de `coverage-manifest.ts`; un hook TanStack con clave de `queryKeys.ts`;
y la pantalla invalida esa clave por NOTIFY con `useInvalidarAlCambiarTablas` (debounce 300 ms, mismo
mecanismo que los `*SnapBridge`). Las escrituras ya tenían hook; donde no, invalidan su clave al asentar.

## Lote 5.1 (ERP, 4 pantallas + 1 componente)

| Pantalla / componente | Entidades que leía del DataStore | Lectura nueva (acción / clave) | Tablas NOTIFY |
|---|---|---|---|
| `catalogo/acabados/page.tsx` | catalogoAcabados | `obtenerAcabadosCatalogoAction` / `catalogoAcabadosKeys.listado` | catalogo_acabados |
| `components/veta/acabado-admin-row.tsx` | catalogoAcabados.crear (escritura) | alta por `useCrearCatalogoAcabadoListadoMutation` (usa `crearCatalogoAcabadoAction`, ya en CON_HOOK) | — |
| `herramientas/page.tsx` | herramientas, proveedores, ordenesCompra | `obtenerSnapshotHerramientasAction` / `herramientasKeys.snapshot` | herramientas, proveedores, ordenes_compra |
| `taller/page.tsx` | proyectos, clientes, modulos, instalaciones, casosGarantia | `obtenerSnapshotTallerAction` / `tallerKeys.snapshot` | proyectos, clientes, modulos, instalaciones, casos_garantia |
| `portafolio/atributos-tecnicos/page.tsx` | atributosTecnicos | `obtenerAtributosTecnicosAdminAction` / `atributosTecnicosKeys.listado` | atributos_tecnicos |

Cambios de comportamiento:
1. Sin optimismo en las altas/ediciones de estas pantallas: la fila aparece cuando el servidor responde
   (antes el DataStore actualizaba localmente al instante).
2. Taller: el resumen por proyecto se calcula sobre el snapshot con los mismos filtros (módulos,
   instalaciones y casos por `proyectoId`; cliente por `id`). Sin cambio de reglas.
3. Primera carga: la pantalla muestra vacío hasta que llega el snapshot (antes llegaba hidratado desde el layout).
