# Hermanos García González S.A.S (Veta de Oro) — ERP + Sitio Web — V3 "Veta Dorada Real"

**Fuente de verdad del arnés agéntico.** Todo agente lee este archivo antes de actuar. Si algo que quieres que haga un agente no está aquí, no va a pasar.

**Regla canónica: Skill @arnes/proceso/ARNES_AGENTICO (obligatorio).** Este repo adopta el modelo de arneses agéntico (`@arnes/proceso/ARNES_AGENTICO`): 5 roles + rotación obligatoria de modelos (nunca el mismo modelo dos veces seguidas).

```bash
opencode run --dir "<worktree>" --agent explore|general -m "<model_id de arnes/MODELOS.md>" "<prompt con criterios de aceptación explícitos>"
```

> ⚠️ **Corrección de documentación falsa (2026-08-07):** no existen los agentes `hermes`/children en `.opencode/agents/` — la regla canónica anterior era documentación vendedora sin base real. Los subagentes se lanzan con agentes built-in (`explore` para lectura/rastreo, `general` para razonamiento) y el modelo explícito con `-m`. La **intercalación de modelos** (opencode/zen + OpenRouter free, estado desbloqueado) ES `arnes/MODELOS.md` — contrato vivo del stack, gana sobre cualquier otra referencia de modelo.

## Cómo arrancar (si eres un agente, esto es lo primero)

Este proyecto se trabaja por roles. Ningún agente actúa por su cuenta: cada uno asume un rol y cumple su contrato.

1. Termina de leer este archivo. Define las zonas, las prohibiciones y cómo se verifica el trabajo.
2. Lee `arnes/estado.md`. Dice en qué punto quedó el proyecto y cuál es la próxima acción permitida.
3. Lee `arnes/INDEX.md`. Dice qué más hace falta leer, y solo eso.
4. Asume tu rol leyendo su contrato en `arnes/roles/`:

| Rol | Contrato | Para qué |
|-----|----------|----------|
| Orquestador | `arnes/roles/orquestador.md` | Traduce lo que pide el humano en tareas. No escribe código. |
| Iniciador | `arnes/roles/iniciador.md` | Escribe el plan antes de que se toque código. |
| Código | `arnes/roles/codigo.md` | Ejecuta un plan ya aprobado, dentro de una sola zona. |
| QA | `arnes/roles/qa.md` | Verifica con evidencia mecánica. Nunca acepta la palabra del ejecutor. |
| Supervisor | `arnes/roles/supervisor.md` | Es el humano (Javier). Es el único que aprueba. |

Si nadie te dijo qué rol asumir, asume **Orquestador** y pregunta antes de actuar.

**Regla de arranque que no se negocia:** no escribas ni modifiques código sin un plan aprobado para una tarea registrada.

## Ruta de la V3 (el orden importa)

1. **Diamante 4 (diseño visual)** — CERRADO (PoC 3.1 verificada 2026-08-04). Definió el sistema visual: stack técnico del arnés de estilos, tokens D4 (`app/globals.css`), primitivas (`components/veta/`). **Su código (PoC 1/2/3/3.1, t-098/t-099) es prueba de concepto de estética/tokens/interacción únicamente — nunca evidencia de que una pantalla de negocio existe o está aprobada** (ver `Prohibido`).
2. **Banda F0-F9 (histórica)** — cada fase producía diseño + plan de código aprobado antes de escribir `lib/`/`app/`. F0–F7 se dieron por aprobados con ese método; F8 (hardening) quedó abierto. **Superada 2026-09-30 por el foco núcleo** (punto 2.b): en vez de continuar la banda F0-F9 sobre todos los módulos, el trabajo activo se concentra en el ciclo cotizador → ficha de proyecto → contrato → seguimiento. La planeación histórica de la banda F0-F9 (`arnes/lineas/ola7/`, `arnes/lineas/ola6/`) se archivó fuera del working tree de `dev` (rama `arnes-historico-fase0`) por volumen excesivo — ver `arnes/INDEX.md` §Purga y `arnes/decisiones_cerradas.md` para lo que sigue vigente de esas decisiones.
2.b **Foco núcleo (vigente desde 2026-09-30)** — alcance activo: cotizador (definidor de proyecto), ficha de proyecto, contratos, clientes, catálogo, y finanzas en versión simplificada. El resto de módulos ya construidos (taller, garantía, compras, herramientas, gates, equipo, comercial, pedidos-web, catálogos de espacios arquitectónicos) queda fuera de foco — no se planifica trabajo nuevo ahí sin checkpoint explícito del Supervisor. Detalle y plan de limpieza en `arnes/estado.md`.
3. **Checkpoint final del Supervisor** antes de mergear `dev` → `main`.

## Qué construye este proyecto

**V3 "Veta Dorada Real"** — reconstrucción completa del ERP + sitio web público de Hermanos García González S.A.S (Veta de Oro), con **código nuevo desde cero** (sin el motor "Agnostic Seed" ni los patrones del prototipo v2). **Mismo negocio, misma infraestructura de proveedores, arquitectura de aplicación nueva.** El conocimiento del negocio (schema de 65 tablas, 34 pantallas, 5 gates, decisiones) vive en `arnes/` y es repo-independiente; el código se escribe nuevo.

## Modelo de repositorio y despliegue (léelo antes de tocar git)

**No hay repo nuevo, no hay Neon nuevo, no hay Cloudflare R2 nuevo, no hay proyecto Vercel nuevo.** Todo vive en el mismo repositorio GitHub (`Airhonreality/empresa_muebles`), la misma base de datos Neon, el mismo bucket R2, el mismo proyecto Vercel (`empresa-muebles-vl37`). Lo único que cambia es el código de la aplicación.

**🔴 CORTE DE PRODUCCIÓN DEL SITIO PÚBLICO YA OCURRIÓ (2026-08-28) — el "Flujo de corte" original de abajo describía un merge `dev`→`main` como único disparador de producción; eso ya no es el modelo vigente para el sitio público.** Lo que pasó en la práctica: se cambió la configuración **"Production Branch" del proyecto Vercel de `main` a `dev`**, directamente, sin fusionar ni tocar historial de git. Es el mismo proyecto de siempre — solo cambió qué rama sirve el dominio real. Detalle completo en `arnes/estado.md` (entrada "CORTE DE PRODUCCIÓN DEL SITIO PÚBLICO", 2026-08-28).

```text
main                     → YA NO es lo que sirve el dominio público. Sigue existiendo; su último deploy (el
                            sistema legacy "Agnostic") quedó congelado en su propia URL fija de Vercel
                            (ver arnes/estado.md para la URL exacta) — el equipo sigue usando ESA URL para
                            cotizar en el ERP viejo hasta que el ERP nuevo (`/erp/**` en `dev`) esté terminado.
                            Sigue sin tocarse con push/merge nuevo (ver Prohibido).
legacy-agnostic-backup   → snapshot de seguridad del sistema Agnostic, congelado en el commit fbe9bdd (2026-07-31).
                            Puro respaldo. Nunca se le hace push de código nuevo.
backup/dev-v2-arquitectura-20260804
                         → snapshot del trabajo de arquitectura v2 (prototipo) congelado en 8526676 (2026-08-04).
                            Puro respaldo: la rama `dev` v2 nunca se pusheó a producción y su código se descartó.
                            Todo el conocimiento valioso ya está en `arnes/`.
dev                      → rama huérfana (sin historia de main) donde se construye la V3. DESDE 2026-08-28 es la
                            "Production Branch" real de Vercel: cada push se despliega automáticamente al
                            dominio público (`vetadorada.co`, con `vetadeoro.co` en 301 permanente desde el
                            2026-10-23) y al ERP nuevo en `/erp/**` del mismo dominio.
                            Se trabaja en el worktree `../empresa_muebles_clone_v3` (ESTA carpeta), nunca en el
                            working tree principal del humano (que sigue en `main` con su propio trabajo en curso).
```

**Consecuencia operativa directa:** cualquier push a `dev` ahora es un despliegue a producción real del sitio público (y, aunque nadie lo esté usando todavía para trabajo real, también del ERP nuevo bajo el mismo dominio). Ya no hay una URL de preview intermedia que amortigüe errores antes del dominio real — tratar cada push a `dev` con el mismo cuidado que antes se reservaba para el merge a `main`.

**Flujo de corte (histórico — así se pensó originalmente; sigue aplicando tal cual para decidir, más adelante, qué hacer con `main`/el ERP legacy, no para el sitio público que ya se cortó distinto):**
1. Todo el trabajo de reconstrucción ocurre en `dev` (este worktree, `empresa_muebles_clone_v3`).
2. Vercel, al tener Git Integration activada sobre este mismo proyecto, genera automáticamente una URL de preview por cada push a `dev` — usando las MISMAS variables de entorno de Neon/R2 que producción (`DATABASE_URL`/`DATA_IMPL` ya están también en el entorno Production desde el corte del 2026-08-28, no solo Preview — checkpoint que este mismo párrafo marcaba como pendiente ya está resuelto).
3. Javier prueba con datos REALES (misma base de datos Neon que producción — escrituras SÍ tocan datos reales, no hay entorno de pruebas aislado).
4. Para el ERP (pendiente, no corrido todavía): cuando esté listo para reemplazar al legacy, es un checkpoint explícito del Supervisor — igual de deliberado que el corte del sitio público, aunque el mecanismo exacto (merge, o repetir el cambio de Production Branch que ya se usó una vez) se decide en el momento.
5. Nunca se hace push directo a `main` durante la migración. `legacy-agnostic-backup` queda como punto de retorno si algo sale mal.

## Prohibido

- No se debe hacer push ni merge a `main` sin aprobación explícita del Supervisor (checkpoint final de la migración).
- No se debe modificar ni hacer push a `legacy-agnostic-backup` — es un snapshot congelado.
- **Prohibido persistir entidades de negocio sin tablas tipadas** (blobs JSON genéricos, EAV, o un almacén único tipo `agnostic_records`). Motivo: el motor "Agnostic Seed" guardaba datos sin tipos, claves foráneas ni restricciones; ese es el problema, no la generación de código.
- **Prohibido escribir en una tabla saltándose sus reglas de negocio** (estados, cálculos de montos, historial, permisos). Toda escritura pasa por la función de su entidad.
- **Permitido** (buena ingeniería, no se considera un patrón "Agnostic"):
  - especificaciones declarativas por entidad (campos, validaciones y permiso en un solo lugar), con tipos derivados del esquema en tiempo de compilación;
  - helpers de escritura compartidos que solo operen sobre una **lista explícita de entidades** y ejecuten el hook de reglas de negocio de cada una;
  - describir campos para validación, documentación o para exponerlos a un modelo de lenguaje.
  - **No permitido:** leer columnas de la base en tiempo de ejecución para decidir qué escribir.
- No se debe migrar un registro de datos "as-is" sin haberlo revisado en el diagnóstico de Fase 0 (ya completado — ver `arnes/estado.md` §"FASE 0 COMPLETA"; el diagnóstico detallado quedó archivado en la rama `arnes-historico-fase0`).
- No se debe modificar el schema de datos (ORM) ni las reglas de este `AGENTS.md` sin pasar por el checkpoint de Supervisor.
- Credenciales y secretos nunca viven en archivos versionados. Las credenciales reales (Neon, R2, GitHub) ya existen en las variables de entorno de Vercel de este mismo proyecto — no hay que crear ni copiar ninguna.
- Un agente **nunca** hace `checkout` de `dev` sobre el working tree principal del humano (`c:\Users\javir\Documents\DEVs\empresa_muebles_clone`). Todo trabajo de la V3 ocurre en el worktree `../empresa_muebles_clone_v3`.
- No se debe reutilizar código del prototipo v2 (`backup/dev-v2-arquitectura-20260804`) — la V3 es código nuevo a propósito. Si un patrón del prototipo resultara necesario, se discute con el Supervisor antes de copiarlo.
- **El código de las PoC (Diamante 4: PoC 1/2/3/3.1, o cualquier prueba de concepto futura, sea v1/v2/v3) nunca es evidencia de que una pantalla de negocio "existe" o está aprobada.** Es prueba de concepto de estética/tokens/interacción exclusivamente. La única fuente de aprobación de una pantalla es un `disenio_PXX.md`/`disenio_FXX.md` con checkpoint del Supervisor (decisión 2026-08-08, corrige el hallazgo de que `estado.md`/`plan_f7.md` daban F-01 por "existente" citando la PoC).
- **[REGLA DE ECOSISTEMA WINDOWS] Prohibido usar Git Worktrees para proyectos con Antigravity:** Debido a un bug arquitectónico en el motor de Golang del IDE Antigravity, crear entornos (`v4`, `v5`, etc.) usando `git worktree add` causará *Deadlocks* infinitos. Toda nueva versión debe instanciarse exclusivamente mediante un `git clone` tradicional nativo.
- **[REGLA DE ECOSISTEMA WINDOWS] Blindaje de Contexto Obligatorio:** Todo repositorio DEBE tener un archivo `.antigravityignore` en la raíz que excluya las carpetas masivas (`.opencode/`, `node_modules/`, `.next/`, `poc_screenshots/`) y los JSON gigantes (`tsconfig.tsbuildinfo`, `package-lock.json`) para evitar que el motor de la IA colapse por *Catastrophic Backtracking*. Nunca usar `*` como comodín global.

## Zonas y dueños

Zonas activas hoy:

| Zona | Qué contiene | Dueño | Riesgo |
|------|--------------|-------|--------|
| `arnes/` | Arnés: núcleo de negocio, líneas de trabajo, roles, ledger | Supervisor | alto |
| `arnes/nucleo/` | Verdad de negocio compartida entre líneas (schema, lógica, glosario) — contrato vivo | Supervisor | alto |
| `arnes/lineas/` | Líneas de trabajo paralelas (técnica, demanda, futuras) — cada una con su propio progreso | Supervisor | medio-alto según línea |
| `datos` | Cimientos F0: schema Drizzle (`lib/db/`), lógica de identidad/auditoría (`lib/modules/f0/`: roles, parámetros con historial, eventos, audit) — SIN UI | Código | alto |

Las zonas de código de producto (auth, catálogo, cotizador, contratos, producción, finanzas, sitio público, etc.) ya fueron declaradas y están en uso (ver árbol `app/erp/` y `lib/modules/`); el plan de arquitectura que las originó quedó archivado en la rama `arnes-historico-fase0`. `datos` (F0) fue la primera zona de código declarada, aprobada por el Supervisor el 2026-08-05 junto con el arranque de t-074.

## Comandos de verificación

Stack cerrado por el **Diamante 4** (metodología archivada en la rama `arnes-historico-fase0`): Next.js + TypeScript + Drizzle ORM + Neon Postgres (misma base de datos de producción, ver modelo de ramas arriba).

| Qué verifica | Comando | Nota |
|--------------|---------|------|
| Tipos | `npx tsc --noEmit` | Cubre todo el árbol. Úsese siempre, en cada tarea. |
| Estilo | `npx eslint .` | Configurado (`eslint.config.mjs`). Encontró y se usó para corregir 4 errores reales (`<a>` en vez de `next/link`) el 2026-07-31. |
| Pruebas | `npx tsx <archivo>.test.ts` (uno por módulo, sin framework instalado — patrón `node:assert` manual) | No hay runner que corra todos a la vez todavía; correr cada `*.test.ts` del módulo tocado. **Los tests que importan `lib/db/client.ts` (directo o indirecto, ej. `lib/modules/*/queries.test.ts`) fallan al importar si `DATABASE_URL` no está definida en el entorno** — el cliente Postgres se construye al importar el módulo, aunque el test nunca abra una conexión real. Correr así: `DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx <archivo>.test.ts`. No es un bug: ningún valor real de Neon debe usarse acá, el placeholder solo satisface la construcción del cliente. |
| Construcción | `npx next build` | **Verificación parcial únicamente**: páginas que no consultan la base de datos compilan y prerenderizan bien (encontró y permitió corregir 2 bugs reales el 2026-07-31: falta de `<Suspense>` alrededor de `useSearchParams()`, y una relación de Drizzle mal definida). Páginas que sí consultan datos (`/colecciones`, `/portafolio`, etc.) fallan con `ECONNREFUSED` sin una `DATABASE_URL` real — **esto es esperado**, no un defecto de código, hasta que exista la rama `dev-local` de Neon (ver `arnes/estado.md`, hallazgo crítico). Correr igual: cualquier error que NO sea de conexión es un bug real que hay que arreglar. |
| Ejecución | `npm run dev` | Ya se puede correr: `.env.local` del worktree `dev` apunta a la rama `dev-local` de Neon (creada 2026-08-01, ver `arnes/estado.md`), nunca a producción. Requiere `SESSION_SECRET` además de `DATABASE_URL` (sin fallback a propósito, ver `lib/auth/session.ts`) — si falta, la app falla fuerte con un error claro en vez de firmar sesiones con un valor adivinable. |

## Checkpoints obligatorios

- Antes de mergear `dev` → `main` (corte final de producción).
- Antes de cualquier mutación del arnés (`arnes/`, `AGENTS.md`).
- Antes de decidir el stack/arquitectura final de destino.
- Antes de que cualquier escritura desde `dev` toque la base de datos real de producción (ver nota del paso 3 del flujo de corte).
- Antes de habilitar el entorno Preview de Vercel a usar las credenciales reales de Neon/R2 (si no estaban ya habilitadas).

## Secretos y credenciales

Tareas marcadas `[SOLO_HUMANO]` en el ledger porque requieren credenciales que el sandbox del agente no puede leer (redactadas automáticamente): auditoría de objetos en Cloudflare R2 (`CF_R2_*`). El repo, Neon y Vercel YA EXISTEN — no hace falta crear nada, por eso ya no hay una tarea `[SOLO_HUMANO]` de "provisionar infraestructura".

## Versión del prefab

```
version_prefab: 1
```
