# Plan — Línea de modularización

Estado: **abierta** (2026-11-27). Plan vigente de la línea. Fuente única de sus decisiones.

## 1. Axioma de modularización (regla fija)

> **Todo archivo tiene una sola razón para cambiar.** Un componente de UI renderiza y delega; no contiene reglas de negocio ni accede a datos. Una regla de negocio vive en `lib/` como función pura y testeable. El acceso a datos vive en acciones o consultas de servidor. Las dependencias apuntan de afuera hacia adentro: la UI depende de hooks y servicios; los servicios no dependen de la UI.

Consecuencias verificables (esto es lo que se revisa en cada PR de la línea):

1. **Umbral de alerta:** un archivo de más de **400 líneas**, o con **más de 3 responsabilidades** (render de secciones distintas, estado de modales, cálculo, acceso a datos), entra en la lista de monstruos. Es un disparador de revisión, no un límite duro: un archivo grande puede justificarse si es una sola responsabilidad (ej. una tabla de datos con su configuración).
2. **Separación obligatoria:** en un archivo de monstruo, todo cálculo (financiero, de jornadas, de precios, de validación) sale a `lib/<dominio>/` con tests. No queda JSX con fórmulas.
3. **Un submódulo = una carpeta con API pública:** `index.ts` exporta lo que otros pueden usar. Ningún archivo externo importa rutas internas del submódulo.
4. **Estado local:** un componente tiene como máximo 3 `useState` de nivel superior. Lo que pase de ahí va a un hook de su submódulo (`use<Algo>.ts`).
5. **Sin cambio de comportamiento en la extracción.** Extraer no cambia lógica, nombres visibles ni textos. Cualquier mejora funcional va en un cambio separado.
6. **Duplicación:** un bloque repetido en 2 o más archivos se extrae a un componente o función compartida antes de dividir el monstruo que lo contiene.
7. **Sin `any` nuevo.** Los `any` existentes se reducen al tocar el archivo, no se amplían.

## 2. Método (cómo se ejecuta)

Basado en prácticas estándar de refactor seguro (characterization tests, strangler fig, cambios pequeños y reversibles):

1. **Aislamiento:** cada monstruo se trabaja en un **clon** (`git clone` del repo a `../empresa_muebles_modular`, nunca en el working tree principal del humano), en una rama `modularizacion/<monstruo>` creada desde `dev`. No se usa `git worktree` (regla de Antigravity en `AGENTS.md`).
2. **Red de seguridad antes de mover nada:** si el monstruo no tiene prueba, se escribe una prueba de caracterización (qué hace hoy, aunque sea feo) o una prueba e2e con Playwright de la pantalla afectada. Sin red, no se extrae.
3. **Extracción en pasos pequeños:** un submódulo por commit. Después de cada paso: `npx tsc --noEmit`, `npx eslint`, pruebas del submódulo.
4. **Verificación visual:** las pantallas afectadas se prueban con Playwright (`playwright.config.ts`) y con revisión humana. Un refactor no se da por bueno sin prueba en navegador.
5. **Integración:** un monstruo = una rama = una integración. Se integra a `dev` solo con checkpoint del Supervisor, porque **`dev` es la rama que Vercel despliega a producción** (`AGENTS.md`).
6. **Sin cambios de schema** dentro de esta línea. Si un monstruo lo exige, se detiene y se pide checkpoint aparte.

## 3. Alcance

- **Dentro:** descomponer los monstruos de `app/`, `components/` y `lib/` identificados en la auditoría (ver `archivo/auditoria_monstruos_2026-11-27.md`).
- **Fuera:** pantallas fuera de foco según `AGENTS.md` §2.b (taller, garantía, compras, herramientas, gates, equipo, comercial, pedidos-web, catálogos de espacios arquitectónicos). Se listan en la auditoría pero no se planifican sin checkpoint explícito del Supervisor.
- **Fuera:** cambios funcionales, schema, rediseño visual.

## 4. Prioridad

Se prioriza por **frecuencia de cambio × tamaño**, no solo por tamaño. Primer monstruo: el cotizador (`app/erp/(modern)/cotizador/[proyectoId]/page.tsx`, ~3.566 líneas), porque es foco núcleo y es el que bloquea el editor compartido de plantillas (fase 2 del catálogo).

Orden definitivo (según `archivo/auditoria_monstruos_2026-11-27.md`, verificado en parte):

1. **Cotizador** (`page.tsx`, 3.629 líneas) — foco núcleo; bloquea el editor de plantillas.
2. **Capa de datos** en este orden: `contracts.ts` (tipos por dominio), luego `actions/core.ts`, luego `drizzle-impl.ts`. Va después del cotizador porque el cotizador consume estos tipos.
3. **`schema.ts`** — solo con verificación de la ruta de drizzle; no tocar sin checkpoint, porque el axioma §1 excluye cambios de schema en esta línea.
4. **Utilidades duplicadas** (`formatCOP` en 24 archivos, `numeroALetras`): un solo módulo en `lib/utils/`. Es el cambio de menor riesgo y el de mayor retorno en líneas.
5. **Proyectos, propuesta pública, contrato, mock-store** — según tiempo y foco. `mock-store.ts` queda al final: su división depende de si el mock sigue vigente tras la migración a Drizzle.

## 5. Decisiones abiertas

- Umbral de 400 líneas: confirmar con el Supervisor.
- Si el cotizador se modulariza antes o después de cerrar el editor de plantillas: propuesta, después (el editor se extrae como primer submódulo del cotizador, así que nace modular).
