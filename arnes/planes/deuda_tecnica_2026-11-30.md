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
