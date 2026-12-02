# Registro de líneas de trabajo

Índice de las líneas de trabajo activas en el arnés. Una línea es un frente de trabajo con su propio progreso y sus propios bucles/diamantes, sin vivir mezclada con el histórico de otra línea. Las dos líneas de hoy (`ola7`, `demanda`) además escriben hacia `arnes/nucleo/` (verdad de negocio compartida) o hacia `lineas/ola7/pantallas/` (determinantes de pantalla) — pero eso es una consecuencia de que ambas producen software o insumos para software, **no un requisito de toda línea.** Una línea de finanzas, legal o RRHH puede no tocar `nucleo/` ni `pantallas/` nunca — su entregable puede ser puramente una decisión o un documento, y eso también cuenta como progreso real.

Para abrir una línea nueva, usar `_plantilla/LEEME.md`.

| Línea | Estado | Qué produce | Escribe hacia | Detalle |
|---|---|---|---|---|
| `respuesta_cliente` | **Planificada 2026-09-30** — Capa 0-1 construir, Capa 2-4 bloqueadas por decisiones del Supervisor. **Reabre `comercial` + `compras` + `produccion`** (congeladas ese mismo día, `AGENTS.md` §2.b) por pedido explícito del Supervisor | Bandeja unificada de WhatsApp (proveedores / leads / producción) + monitor IA de respuesta al cliente. Ya construido: `lib/modules/comercial/leads.ts`, `lib/data/actions/leads.ts` | `nucleo/` (propone `conversaciones`, `mensajes`, `compromisos`) | `lineas/respuesta_cliente/estado_respuesta_cliente.md` |
| `ola7` | **Archivada 2026-09-30** (planeación histórica sacada del working tree, ver `arnes/INDEX.md` §Purga). Sustituida por el foco núcleo vigente en `arnes/estado.md`. | Schema (F0/F1), pantallas (F2-F7), hardening/QA (F8/F9) del ERP + sitio — histórico | `nucleo/` (propone cambios de schema/eventos) | rama `arnes-historico-fase0` |
| `demanda` | v3 del marco, sin aprobar — bloqueada esperando Supervisor | Diagnóstico y plan de captación/conversión/marca; determinantes de pantalla para el sitio público | `nucleo/` (ej. schema de `leads`, Bloque A) | `demanda/estado_demanda.md`, `demanda/plan_demanda.md` |
| `auditoria_cascadas` | **Abierta 2026-10-15** — plan escrito, sin ejecutar; bloqueada por decisión A/B/C del Supervisor | Diagnóstico del modelo de borrado/cascadas (119 FK) + método repetible + red de seguridad (test de cobertura) para todo el schema y reutilizable en otros proyectos | `nucleo/` (propone cambiar `onDelete` de las FK en `lib/db/schema.ts`) | `lineas/auditoria_cascadas/estado_auditoria_cascadas.md` |

## Regla de convivencia entre líneas

1. **`nucleo/` es tierra común.** Cualquier línea puede proponer un cambio (nueva tabla, campo, evento, entrada de vocabulario), pero el cambio se aplica en `nucleo/` una sola vez — no se duplica el dato en la carpeta de la línea.
2. **Una línea no edita el archivo histórico de otra.** `lineas/ola7/archivo/` y `lineas/demanda/archivo/` son propiedad de su línea.
3. **Una línea puede insertar trabajo en otra explícitamente**, citando el documento que lo hace (ej. `plan_estructura_sitio_publico.md` de `demanda` reserva F-09..F-13 en `ola7/pantallas/`) — nunca implícitamente.
4. **El ledger (`arnes/tareas/`) es compartido.** Los IDs de tarea son un solo pool secuencial entre todas las líneas.

| `modularizacion` | **Abierta 2026-11-27** — axioma fijado, auditoría en curso, sin ejecutar código | Descomposición de monstruos de código (cotizador primero) en submódulos con API pública, por clon y rama, sin cambio de comportamiento | ninguna (no toca `nucleo/` ni schema) | `lineas/modularizacion/estado_modularizacion.md` |
