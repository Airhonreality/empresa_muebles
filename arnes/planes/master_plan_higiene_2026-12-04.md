# Master plan de minimalismo y higiene del repositorio · 2026-12-04

**Base:** `origin/dev` = `316e97c7`. Tag local de respaldo: `pre-higiene-316e97c7`.
**Objetivo:** que el repo contenga solo lo que se usa, se verifica y es necesario para operar. Menos documentación duplicada, menos código y scripts muertos, cero datos de negocio o personales versionados, ignorar bien lo generado.
**Autoridad:** Supervisor (Javier), con control total de la operación según su instrucción del 2026-12-04. Lo que requiere decisión explícita del Supervisor se marca **[DECISIÓN]**.

---

## 1. Diagnóstico

Cada cifra se obtuvo en solo lectura sobre `origin/dev` (`git ls-files`, `git log`, `knip@5`, lectura de JSON sin imprimir valores).

### H1 · CRÍTICO · Datos de clientes en el historial de un repo público
- El repo `Airhonreality/empresa_muebles` es **PÚBLICO** (`gh repo view`).
- `storage/` tuvo **538 rutas distintas** en el historial (`git log --all -- storage`), en **120 commits**. Hoy no está en `dev`, pero sigue en el historial de cualquier clon.
- Se escanearon ~64 MB de JSON de `storage/` en historia: **13 correos distintos** (dominios: `gmail.com` y dominios de prueba), **25 números con formato celular colombiano** y **344 campos de cliente** (`cliente`, `telefono`, `email`, `documento`, `nombreCliente`).
- Los conteos son de patrones, no confirman que sean personas reales. Aun así, es la categoría que más daño puede hacer.
- **Acción inmediata recomendada:** [DECISIÓN D1] pasar el repo a privado. Es reversible y no toca el historial. Verificar antes que Vercel siga teniendo acceso al repo.
- **[DECISIÓN D2]** reescribir el historial (`git filter-repo` + force push a `dev`, `main` y respaldos). Es destructivo: cambia todos los hashes, rompe clones existentes y no borra cachés de GitHub ni forks. No se ejecuta sin aprobación explícita y sin un inventario de qué archivos se purgan.

### H2 · ALTO · `node_modules` versionado
- **1.178 archivos** bajo `tools/vdo_erp_sync/node_modules/` están en `dev`. Incluye `esbuild` (10,9 MB) y `typescript.js` (8,7 MB).
- Causa: `.gitignore` tiene `/node_modules` **anclado a la raíz**. No cubre `tools/*/node_modules`.
- Contribuye a un `.git` de **76 MB** (pack de 75,5 MB).

### H3 · ALTO · `.gitignore` corrupto
- Las líneas **48 a 50** están en **UTF-16** mezclado con ASCII: fragmentos de `dev.log` y `dev.err`. Son reglas inútiles que hacen fallar herramientas que leen el archivo (knip falla con `ERR_INVALID_ARG_VALUE`).
- Reglas ancladas que dejan pasar generados (`node_modules` anidados, ver H2).

### H4 · MEDIO · Artefactos de editor y de herramientas versionados
- `.history/` (historial local de VS Code): **2 archivos** versionados.
- `scripts/backups/`: **4 JSON** de respaldo de datos de negocio (cambios de nombres de proyectos, portafolio, un cliente). Son datos, no código.
- `.opencode/agents/hermes*.json`: **6 archivos**. `AGENTS.md` dice textualmente que los agentes `hermes` **no existen** y que esa documentación era falsa. Los archivos siguen en el repo.
- `poc_screenshots/`: **7 PNG** de la prueba de concepto de diseño (Diamante 4). `AGENTS.md` los excluye del contexto del agente.

### H5 · MEDIO · Datos personales en documentación
- `tools/vdo_erp_sync/INFISICAL_ENV.md` contiene **2 correos personales** (dominio `gmail.com`). Hay que redactarlos.

### H6 · ALTO · Documentación excesiva y duplicada
- `arnes/`: **165 archivos Markdown**, **22.617 líneas**, **6 MB**. Fuera de `arnes/`, **41 Markdown** más. Total versionado: **205 `.md`**.
- `arnes/planes/`: **42 archivos sueltos**. Ejemplos de solapamiento:
  - Deuda: `deuda_tecnica_2026-11-30.md`, `deuda_tecnica_plan_2026-11-30.md`, `plan_deuda_cero.md`.
  - Decisiones: `decisiones_director_asistente.md`, `decisiones_ejecucion_total.md`.
  - Auditorías del mismo estado: `auditoria_arquitectura_desacoplada_2026-11-27.md` y el cierre de `tests/regresion/release-cero-deuda.md`, que ya tiene §10 y §11 con el mismo estado.
- `arnes/tareas/`: **184 JSON** de tareas, la mayoría cerradas.
- Evidencia gráfica en `arnes/planes/evidencia*`: **27 PNG** fuera de `tools/` (~3,9 MB), incluido `evidencia_deuda_cero/` (1,2 MB).
- Causa: cada fase produjo su propio informe, y el cierre se repitió en varios documentos. Yo contribuí a esto en la última pasada (§10 y §11).

### H7 · MEDIO · Código sin uso (`knip@5`, con la configuración por defecto)
- **140 archivos** de código no-test sin importaciones. Varios son falsos positivos (helpers de integración cargados por ruta). Hay que verificar cada uno antes de borrar.
- **88 exports** sin uso y **118 tipos** exportados sin uso.
- **Dependencias sin uso** en `package.json`: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `@pdfme/generator`, `@tanstack/react-table`, `msw`, `zustand`. Además `eslint-config-next` y `glob` en devDependencies.
- **Usadas por código sin uso:** `msw` solo lo importa `lib/mocks/handlers.ts`, que tampoco se usa. `@pdfme/generator` solo lo importa `lib/pdf/cotizacion.ts`, que está sin uso. El PDF de cotización podría estar muerto por completo. [DECISIÓN D4]
- **Dependencias no declaradas:** `@eslint/eslintrc` y `postcss` se usan sin estar en `package.json`.
- **Candidatos a verificar:** `components/veta/webgl-hero*.tsx`, `components/veta/stepper.tsx`, `lib/hooks/useToolbarMenu.ts`, `lib/hooks/useDragDropItems.ts`, `app/actions/pdf/cotizacion.ts`, `lib/data/queries/useDesarrolloQueries.ts`, `lib/data/queries/useSinPantallaQueries.ts`, `lib/modules/f3/index.ts`, `lib/ops/entidades/cuentas.ts`.

### H8 · MEDIO · Superficie pública de acciones
- Hay **189 acciones** inventariadas: **175 protegidas** y **14 públicas**. **4** están marcadas como ambiguas en el inventario.
- Exports sin uso en `lib/data/actions/`: `guardarRetomaAction`, `crearCambioContratoAction` (`f3.ts`), `crearCitacionCalidadAction` (`f5.ts`), `crearBitacoraArticuloAction` (`portafolio.ts`), `obtenerGrupoItemHidratado` y `obtenerGruposItemRootDelEspacio` (`lecturas-cotizador.ts`). Son acciones protegidas, así que el riesgo es de mantenimiento, no de exposición. Cada una que no tenga UI ni llamada es superficie que mantener.

### H9 · BAJO · Scripts
- `scripts/`: **64 archivos**. Solo **13** están en `package.json`. Unos **20** no los referencia ningún otro archivo: son de migración puntual de datos ya aplicados (`apply-eimy-gonzalez`, `dedupe-victoria`, `fix-portafolio`, `migrate-core`, `normalize-proyecto-names`, `seed-notion`, etc.).
- Scripts `.js` sueltos (`notion-query.js`, `notion-search.js`, `process-portfolio.js`) de un flujo anterior.

### H10 · BAJO · Pruebas de paridad con código anterior
- `lib/db/__pruebas__/referencia/anterior/` y `lib/ops/__pruebas__/referencia/` (5 archivos) son copias del código previo usadas por `m4-equivalencia` y `dx04-lote-equivalencia`. Tienen sentido mientras la migración esté en curso. Cuando se cierre, se pueden retirar. [DECISIÓN D3]

### Lo que sí está bien (y no se toca)
- `.antigravityignore` existe, con BOM UTF-8, y excluye `.opencode/`, `.next/`, `node_modules/`, `poc_screenshots/`, `tsconfig.tsbuildinfo`, `package-lock.json`, `build.log` y `.env*`.
- `.env*` no está versionado. No hay claves de API reales en el repo (`sk-or-`, `sk-ant-`, `AKIA`, `re_` no aparecen).
- Las credenciales de los tests son ficticias (contraseñas de un carácter).

---

## 2. Decisiones que requieren al Supervisor

| # | Decisión | Recomendación | Por qué |
|---|---|---|---|
| D1 | Repo público → privado | **Sí, ya** | Reversible, sin tocar historial. Confirmar antes que Vercel conserva acceso. |
| D2 | Reescribir historial para purgar `storage/` y `scripts/backups/` | **Decidir después de inventariar** | Destructivo. Necesita lista exacta de rutas y aprobación explícita. Tampoco borra cachés de GitHub. |
| D3 | Retirar `referencia/` y pruebas de equivalencia | **Esperar a cerrar M4** | Son la evidencia de que la migración no cambió comportamiento. |
| D4 | Retirar el PDF de cotización (`lib/pdf`, `app/actions/pdf`, `@pdfme/generator`) | **Confirmar que no es necesario** | Si el PDF es una función viva para el negocio, se conserva y se documenta. Si no, se retira. |
| D5 | Retirar `.opencode/agents/hermes*.json` | **Sí** | `AGENTS.md` declara que no existen. |
| D6 | Qué documentos de `arnes/` se conservan como vigentes | **Propuesta en la Fase F2** | Requiere criterio de negocio sobre qué sigue activo. |

---

## 3. Fases y responsables

Cada fase se ejecuta en un **clon propio**, nunca en la carpeta principal del Supervisor ni con worktrees (regla de Antigravity). El resultado es un parche (`git format-patch`) que se integra en `higiene/integracion`. **Nada se sube a `dev` sin aprobación.**

### F1 · Higiene del repo (sin tocar lógica)
- Reparar `.gitignore`: eliminar las líneas corruptas 48–50, reemplazar `/node_modules` por `node_modules/` y agregar `.history/`, `scripts/backups/`, `*.log`.
- Dejar de versionar `tools/vdo_erp_sync/node_modules/` (`git rm -r --cached`), `.history/` y `scripts/backups/`. Mover los JSON de respaldo fuera del repo, a la carpeta local del Supervisor.
- Redactar los correos de `tools/vdo_erp_sync/INFISICAL_ENV.md`.
- Retirar `.opencode/agents/hermes*.json` y `poc_screenshots/` (D5; `poc_screenshots` queda fuera del repo, documentado en §5).
- **Criterio:** `git ls-files` no contiene esos patrones; `git check-ignore` confirma las reglas; el tamaño del repo baja.

### F2 · Documentación
- Consolidar en **un** documento vivo: la deuda (`deuda_tecnica_*`, `plan_deuda_cero`), las decisiones (`decisiones_*`) y el cierre (`release-cero-deuda.md`). Los documentos fusionados pasan a un solo archivo y los demás se retiran.
- Archivar la evidencia de fases cerradas: conservar un índice de una línea por fase y retirar PNG y logs que no sean prueba viva.
- Retirar las tareas JSON cerradas que no tengan decisión pendiente. Conservar solo las abiertas y las que documenten una decisión.
- Revisar enlaces internos de los Markdown que quedan; ningún enlace puede romperse.
- Actualizar `arnes/INDEX.md` y `arnes/estado.md` con el estado nuevo.
- **Criterio:** número de Markdown bajo `arnes/` y `tests/regresion/` reducido a un conteo fijado al cierre de la fase (se acuerda con el Supervisor al ver la propuesta); cero enlaces rotos (script de verificación); ninguna decisión vigente perdida (lista de decisiones migradas adjunta).

### F3 · Código sin uso y dependencias
- Por cada candidato de H7: verificar con `grep` del nombre (incluido texto dinámico) y con `tsc`; retirar solo lo que no tenga ninguna referencia real.
- Retirar dependencias sin uso (`@dnd-kit/*`, `@tanstack/react-table`, `zustand`, `msw` junto con `lib/mocks/`). Declarar las no declaradas que sí se usan.
- Retirar `lib/pdf` y `@pdfme/generator` **solo si D4 lo aprueba**.
- **Criterio:** `knip` sin archivos de producción sin uso fuera de una lista explícita de falsos positivos; `tsc` y `eslint` limpios; `verify:unit` verde.

### F4 · Scripts
- Retirar los scripts de migración puntual ya aplicados (los 20 de H9), uno por uno, verificando que el dato ya está migrado.
- Mantener los 13 scripts de `package.json` y los que usen las pruebas.
- **Criterio:** cada script retirado tiene su motivo en el mensaje de commit; `npm run` de los 13 sigue funcionando.

### F5 · Superficie de acciones
- Retirar exports de acciones sin llamada ni UI (H8). Mantener cada eliminación justificada con grep.
- Revisar las 4 acciones ambiguas del inventario y cerrar la ambigüedad.
- **Criterio:** `cobertura-acciones.test.ts` verde; el inventario coincide con el código; número de acciones públicas igual o menor.

### F6 · Verificación e integración
- Integrar los parches de F1–F5 en `higiene/integracion`.
- Verificación completa: `tsc`, `eslint .`, `verify:unit`, `test:integracion` (dos corridas), build contra base migrada efímera, E2E `plantillas`, DX-02.
- Comparar métricas antes y después (tabla de §4).
- Presentar el resultado al Supervisor. Sin su aprobación no hay push a `dev`.

---

## 4. Métricas de referencia (línea base `316e97c7`)

| Métrica | Antes | Meta |
|---|---|---|
| Archivos versionados de `node_modules` | 1.178 | 0 |
| Tamaño del `.git` | 76 MB | medir después de F1; bajar más solo con D2 |
| Líneas corruptas en `.gitignore` | 3 | 0 |
| Respaldos de datos en el repo | 4 JSON | 0 |
| Correos personales en docs | 2 | 0 |
| Markdown en `arnes/` + `tests/regresion/` | 165 + pocos | conteo fijado en F2 |
| Archivos PNG de evidencia | 27 (~3,9 MB) | solo los que sean prueba viva |
| Archivos de código no-test sin uso | 140 (con falsos positivos) | 0 reales |
| Dependencias sin uso en `package.json` | 7 + 2 devDeps | 0 |
| Scripts sin referencia | 20 | 0 |
| Acciones públicas | 14 (4 ambiguas) | igual o menos, sin ambiguas |

---

## 5. Principios y reglas

1. **Reversible primero.** Todo borrado queda en el historial de git y en el tag `pre-higiene-316e97c7`. No se reescribe historial sin D2.
2. **Un cambio por commit,** con motivo en el mensaje y evidencia de verificación.
3. **Cero cambios de comportamiento.** La higiene no cambia lógica de negocio, esquema ni migraciones. Si un borrado cambia comportamiento, se detiene y se pregunta.
4. **Nada de datos de negocio en el repo.** Los respaldos viven fuera del repo.
5. **Lo generado se ignora, no se versiona.**
6. **Ningún agente hace push a `dev`, `main` ni a respaldos.** Los agentes entregan parches. El push lo hace el orquestador tras la aprobación del Supervisor.
7. **Los agentes no crean worktrees.** Trabajan en clones nuevos (regla de Antigravity en `AGENTS.md`).
8. **Credenciales:** el repo no guarda secretos. Si una credencial real aparece en el historial, se rota, no solo se borra (ya acordado con el Supervisor: la rotación de credenciales es su responsabilidad).

---

## 6. Riesgos

- **Reescritura de historial (D2):** rompe clones, invalida enlaces a commits y no borra cachés. Mitigación: no ejecutarla sin inventario y aprobación.
- **Falsos positivos de knip:** helpers de integración cargados por ruta. Mitigación: verificación por grep antes de cada borrado.
- **Pérdida de documentación con valor histórico:** mitigación con un índice de decisiones migradas y archivado en git.
- **Visibilidad del repo (D1):** Vercel necesita acceso. Mitigación: confirmar antes de cambiar.
- **Regresión en build por dependencias retiradas:** mitigación con build y E2E completos antes de cualquier push.

---

## 7. Estado

- [x] Diagnóstico (este documento, §1).
- [ ] D1 y D2 resueltas por el Supervisor.
- [ ] F1 Higiene del repo.
- [ ] F2 Documentación.
- [ ] F3 Código y dependencias.
- [ ] F4 Scripts.
- [ ] F5 Superficie de acciones.
- [ ] F6 Verificación e integración.
- [ ] Aprobación del Supervisor y push a `dev`.
