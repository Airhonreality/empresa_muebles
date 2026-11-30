# Registro de deuda técnica — 2026-11-30

**Estado honesto:** la deuda no está en cero. Este registro separa lo cerrado, lo bloqueado por una decisión humana y lo técnico pendiente.

## 1. Cerrado en esta pasada

| Ítem | Qué se hizo | Evidencia |
|---|---|---|
| Cobertura de acciones (`coverage.test.ts`) | 15 acciones de plantillas y grupos registradas como pendientes de migración (deuda visible, no oculta) | `lib/data/queries/coverage-manifest.ts` |
| Prueba de portafolio (`mock-store.test.ts`) | Alineada al slug generado en servidor (t-144) | 103/103 pruebas |
| Precio fijo en botón de WhatsApp (`$250.000`) | Recibe el precio real desde `AppShell` por props | `whatsapp-float.tsx`, `app-shell.tsx` |
| Kanban de comercial sin transiciones si falta el parámetro | Mismo criterio que el cotizador: parámetro manda, default si falta | `comercial/page.tsx` |
| Lint con errores | 25 errores → 0. Las tres reglas relajadas solo en `scripts/` y `tools/` (CommonJS y utilidades de un solo uso) | `eslint.config.mjs` |

## 2. Bloqueado por decisión humana (checkpoint)

| Ítem | Motivo del bloqueo |
|---|---|
| Migrar `equipo`, `herramientas`, `documentos` (`text`) y `artefactos` (`text[]`) a `jsonb` | Cambio de esquema, requiere checkpoint. Sin esto no pueden guardar alt ni pie. |
| Portafolio, catálogo y producto (`text[]`) | Mismo cambio de esquema. Además leen páginas públicas: hay que actualizar lectores con `urlsDe()` en el mismo paso. |
| Datos del emisor (NIT, cuenta) repetidos en 8 sitios (R1, R2) | Tocan documentos contractuales. |
| Matriz rol→permiso real | Decisión del Supervisor. Hoy temporal: todos los permisos para todos los roles. |
| Revisión visual de la propuesta pública (pie, descripción, tarifas) | Requiere ojos humanos en producción. |

## 3. Técnico pendiente (sin checkpoint, pero no hecho)

| Ítem | Detalle |
|---|---|
| `cotizador/[proyectoId]/page.tsx` (R5) | ~3.500 líneas. Extraer cálculo de tarifas a `lib/` con pruebas. |
| `PlantillaEditorModal` (R7) | 9 llamadas de servidor en secuencia, sin transacción. Pasar a una acción transaccional. |
| Modales de negocio dentro de `components/veta/` (R10) | Mover a una capa de pantallas; crear shell de modal común. |
| Estados de dominio (cotizador, proyectos, garantía, taller) | Un solo módulo de estados y etiquetas. |
| Prefijos de R2 escritos en pantallas (R11) | Lo debe definir el caso de uso. |
| `TIPOS_PROYECTO` duplicado en `editar-proyecto-modal.tsx` | Forma distinta (`{codigo,label}`); unificar con adaptador. |
| Cotizador en modo mock (`DATA_IMPL=mock`) | Sus lecturas siguen en Postgres. La prueba e2e está en `test.fixme` hasta decidir la opción A o B. |
| 56 advertencias de lint | Sobre todo `<img>` (usar `next/image`) y variables sin uso. |
| Pruebas de autorización necesitan `SESSION_SECRET` | Correr con variable de entorno; documentar en el runner. |

## 4. Bloqueo de verificación en este entorno

- **Build de producción no verificado aquí.** `next/font/google` falla al compilar `app/layout.tsx` (`Cannot read properties of null (reading '1')` en el loader). Las fuentes responden bien por red, y builds anteriores de esta máquina sí pasaban. Causa no confirmada.
- **Solución durable recomendada:** auto-alojar las cuatro familias (Fraunces, Inter, IBM Plex Mono, Teachers) con `next/font/local`. Quita la dependencia de Google en cada build, también en producción.
- Verificado en esta pasada: `tsc` sin errores, lint sin errores, 78/78 pruebas unitarias.

## 5. Higiene del repositorio

- En la carpeta principal hay trabajo sin commitear de otra sesión (`core.ts` y el cotizador) y archivos sin rastrear, entre ellos `.infisical.json`, que puede contener credenciales. Revisar antes de cualquier commit.
- `estado.md` y el ledger no registran los merges de seguridad y de anti-hardcode.

## 6. R11 — prefijos R2

Inventario de `r2Prefix="..."` escritos a mano en pantallas y componentes (WS-H, parte 3). No se cambió ningún valor: el prefijo define la ruta del objeto en R2, así que cambiarlo mueve archivos existentes. Antes de tocarlos hay que decidir por caso de uso.

| Archivo | Caso de uso | Prefijo |
|---------|-------------|---------|
| `app/erp/(datastore)/catalogo/acabados/page.tsx:49` | Foto de acabado (admin) | `catalogo/acabados/` |
| `components/veta/acabado-admin-row.tsx:93` | Foto de acabado (fila admin) | `catalogo/acabados/` |
| `components/veta/acabado-picker.tsx:286` | Foto de acabado (selector) | `catalogo/acabados/` |
| `app/erp/(datastore)/equipo/[personaId]/page.tsx:247` | Foto de persona | `equipo` |
| `app/erp/(datastore)/garantia/page.tsx:189` | Fotos de caso de garantía | `garantia` |
| `app/erp/(datastore)/herramientas/page.tsx:322` | Foto de herramienta | `herramientas` |
| `app/erp/(datastore)/portafolio/atributos-tecnicos/page.tsx:84` y `:274` | Imagen de atributo técnico | `atributos-tecnicos` |
| `app/erp/(datastore)/portafolio/galeria/page.tsx:108` | Render conceptual de galería | `renders-conceptuales` |
| `app/erp/(datastore)/portafolio/nuevo/page.tsx:405` | Imagen de ficha de portafolio (alta) | `portafolio` |
| `app/erp/(datastore)/proyectos/[proyectoId]/portafolio/page.tsx:348` | Imagen de ficha de portafolio (desde proyecto) | `portafolio` |
| `app/erp/(datastore)/proyectos/[proyectoId]/documentos/page.tsx:240` | Documentos del proyecto | `documentos` |
| `app/erp/(datastore)/proyectos/[proyectoId]/entrega/page.tsx:124` | Fotos de acta de entrega | `entrega` |
| `app/erp/(modern)/cotizador/components/FormArtefacto.tsx:104` y `:106` | Fotos de artefacto y archivos del artefacto | `cotizador/artefactos` y `cotizador/artefactos/archivos` |
| `app/erp/(modern)/cotizador/components/FormArtefactoEdicion.tsx:92` y `:94` | Igual que FormArtefacto (edición) | `cotizador/artefactos` y `cotizador/artefactos/archivos` |
| `app/erp/(modern)/cotizador/components/FormDetallesEspacio.tsx:99`, `:100`, `:101` | Fotos de espacio, diseño y referencia | `cotizador/espacio`, `cotizador/disenio`, `cotizador/referencia` |
| `components/cotizador/GrupoFotosUpload.tsx:67`, `:80`, `:93` | Fotos de espacio, diseño y referencia (grupos) | `cotizador/grupos/espacio/`, `cotizador/grupos/diseno/`, `cotizador/grupos/referencia/` |
| `components/negocio/item-editor-modal.tsx:265` (antes `components/veta/`) | Imagen de ítem del cotizador | `cotizador/items/` |
| `components/negocio/movimiento-financiero-modal.tsx:277` (antes `components/veta/`) | Comprobante financiero | `finanzas/comprobantes` |

Valores por defecto (no escritos en pantallas, pero usados si no se pasa prefijo): `components/veta/image-picker.tsx:106` `"general"`, `components/veta/file-picker.tsx:47` `"archivos"`, `lib/r2/upload.ts:153` `"archivos"`.

Casos con prefijo distinto para el mismo caso de uso (hay que decidir cuál queda):

1. **Fotos de espacio, diseño y referencia del cotizador**: `FormDetallesEspacio` usa `cotizador/espacio|disenio|referencia`, y `GrupoFotosUpload` usa `cotizador/grupos/espacio/|diseno/|referencia/`. Además, el primero usa `disenio` y el segundo `diseno`. Son dos rutas de almacenamiento para la misma foto.
2. **Imagen de ficha de portafolio**: `portafolio/nuevo` y `proyectos/[proyectoId]/portafolio` comparten `portafolio` (coherente). Pero `portafolio/galeria` usa `renders-conceptuales`; si los renders son fotos de la misma ficha, es un segundo prefijo para el mismo dominio.
3. **Foto de acabado**: el mismo prefijo `catalogo/acabados/` aparece en tres archivos. Es coherente, pero el valor está repetido como literal; conviene una constante única si se cambia.

Pendiente: definir el prefijo por caso de uso (una constante por caso en un módulo de dominio) y migrar rutas existentes en R2 solo con checkpoint del Supervisor, porque mueve objetos en producción.
