# Decisiones cerradas — fuente única de verdad

Este archivo existe para resolver un problema concreto detectado el 2026-09-30: una decisión (ej. el precio del diseño 3D) podía estar cerrada e implementada en código, pero seguía documentada como "abierta" en más de una decena de archivos de planeación histórica — un agente nuevo caía en cualquiera de esos archivos y volvía a tratarla como pendiente.

**Regla de oro:** si una decisión de negocio está cerrada, su única fila de verdad vive aquí. No se repite en ningún otro archivo nuevo. Si un archivo histórico la menciona, ese archivo es contexto de cómo se llegó a la decisión — no la fuente de si sigue vigente.

**Cómo se actualiza:** Javier (Supervisor) puede editar esta tabla directamente, sin pasar por un agente. Un agente solo la edita cuando cierra una decisión nueva con checkpoint explícito del Supervisor en la misma conversación.

| Decisión | Valor / resolución | Dónde vive en código | Cerrada |
|---|---|---|---|
| Precio de la asesoría con diseño 3D | $130.000 + IVA (2 espacios), parámetro configurable, no hardcodeado. Deducible del anticipo. | `parametros` (clave `precio_asesoria_3d`, seed en `lib/data/fixtures.ts:73`), más `neto_diseno_3d_pct`/`iva_diseno_3d_pct` en el mismo módulo | 2026-08-08 |
| Modal de contrato requiere cliente vinculado | Resuelto: selector de cliente real en el modal, con opción explícita "Sin cliente — se crea con los datos de abajo". Ya no es callejón sin salida. | `app/erp/cotizador/ContratoModal.tsx` (t-169) | 2026-09-29 (commit `a8d028a`) |
| Foco de la V3 (2026-09-30) | El esfuerzo activo se concentra en el ciclo núcleo: cotizador (definidor de proyecto) → ficha de proyecto → contrato → seguimiento, más la primitiva UI agnóstica de selector/creador de entidad. **Decisión final tras auditoría de dependencias (no borrado masivo):** de 10 módulos candidatos, solo `gates` se elimina (cero entrelazamiento real, confirmado por auditoría — el supuesto acoplamiento contrato↔cronograma no existía en código, era duplicación de parámetros de negocio). Los otros 9 (`comercial`, `taller`, `compras`, `equipo`, `herramientas`, `pedidos-web`, `portafolio`, `catalogos/espacios-arquitectonicos`, `garantia`) son funcionales y algunos son backend real de funciones públicas vivas (`portafolio` y `garantia` alimentan el sitio público) — **quedan congelados, no se borran.** "Congelado" significa: no se planifica trabajo nuevo ahí sin pedido explícito del Supervisor, pero el código se queda tal cual, funcional, editable cuando haga falta. | `gates` eliminado (commit pendiente 2026-09-30, `app/erp/gates/` + link en `components/veta/erp-sidebar.tsx`) | 2026-09-30 |
| Módulo de finanzas | Se reemplaza el modelo actual (5 pantallas, una máquina de estados por tipo de movimiento) por un registro simple: entidad + entrada/salida + asociación opcional a proyecto/proveedor. **Implementación inicial 2026-10-17 (t-181):** libro de entradas/salidas sobre una sola “Caja principal”, comprobante opcional en R2, proyecto opcional en ambos tipos y proveedor opcional solo en salidas (`movimientos_financieros.proveedor_id`). Sin medio de pago en la UI. Las pantallas viejas siguen existiendo; la depuración de módulos/columnas huérfanas queda en t-182. | `app/erp/finanzas/page.tsx`, `app/erp/finanzas/caja/page.tsx`, `components/veta/movimiento-financiero-modal.tsx`, `lib/data/actions/f6.ts` | 2026-09-30 (decisión), 2026-10-17 (implementación inicial) |

## Cómo usar este archivo (para agentes)

1. Antes de tratar cualquier valor de negocio (precio, parámetro, regla) como "sin definir", busca aquí primero.
2. Si no está aquí, entonces sí puede estar genuinamente abierto — pregunta al Supervisor, no lo inventes ni lo dejes implícito en un archivo de planeación nuevo.
3. Si encuentras una decisión cerrada en un archivo histórico que NO está en esta tabla, agrégala aquí en vez de solo citarla — así se vuelve encontrable para el siguiente agente.

---

## Decisiones de ejecución y del asistente (migradas 2026-12-04)

Estas decisiones estaban en `decisiones_director_asistente.md` (2026-11-26) y `decisiones_ejecucion_total.md` (2026-11-30). Ambos archivos se retiraron en la consolidación de higiene (fase F2). El texto completo sigue en el historial: `git show 316e97c7:arnes/planes/<archivo>`.

Las decisiones vigentes que vivían en la bitácora anterior de `arnes/estado.md` (sección "Decisiones vigentes") están ahora en `arnes/estado.md` §7. El resto de esa bitácora (hasta 2026-09-29) está en `git show 316e97c7:arnes/estado.md`.

### Cerradas

**Asistente del ERP (de `decisiones_director_asistente.md`, 2026-11-26)**
- **D-01** — Trabajo en `feat/asistente-dev` desde `dev`, sin los commits de la rama de seguridad. La seguridad se mergea después, en rama propia.
- **D-02** — El chat usa tipos locales mínimos de permisos, sin depender de `lib/auth/accion.ts`. Se reemplaza cuando se mergee la seguridad.
- **D-03** — Se quitó la bandera de apagado por defecto (pedido del Supervisor).
- **D-04** — Sin topes de gasto configurados, el chat no llama al modelo. Los topes se configuran desde la pestaña Configuración.
- **D-05** — Migración del chat: verificar 0034–0037, luego 0038 idempotente, aplicada con el script del proyecto. El journal de Drizzle termina en 0033.
- **D-06** — Las escrituras de la capa de acciones pasan por propuesta. Ninguna se ejecuta directo.
- **D-07** — La cotización completa es función nueva dentro de una transacción. Las acciones existentes del cotizador no se refactorizan hasta tener pruebas de equivalencia. *Vigente; el refactor sigue pendiente.*
- **D-08** — Capa de acciones en tres niveles: mapa de dominios, operaciones por dominio y ejecución. Se descartaron las ~184 herramientas planas.
- **D-09** — Dominios de la primera versión: cotización, proyecto y finanzas. Se amplía cuando haya operaciones aprobadas.
- **D-10** — Base de conocimiento: tres documentos piloto con dueño por rol y fecha de revisión. El dueño está abierto (I-1).
- **D-11** — Push a `dev` solo tras: `tsc` en 0, tests en verde, `next build` sin errores ajenos a la base y migración verificada.
- **D-12** — La clave de OpenRouter va en archivo local o en Configuración, nunca en el chat.
- **No-decisiones (§2 del mismo documento):** (a) no mergear la rama de seguridad a `dev` sin revisión humana; (b) no refactorizar acciones existentes del cotizador (ver D-07); (c) no aplicar cambios en producción sin verificar antes en base de pruebas (ver D-05).

**Ejecución total (de `decisiones_ejecucion_total.md`, 2026-11-30)**
- **EJ-01 (§1)** — Incidente de la migración 0011 aceptado: se mantiene el valor actual de `parametros.transiciones_proyecto`. No se restaura el anterior sin decisión nueva. Evidencia: `arnes/planes/evidencia/F1.md`.
- **EJ-02 (§2.1)** — Una sola rama de integración para el plan y trabajo en serie por sub-agentes.
- **EJ-03 (§2.2)** — Un solo push a `dev`, al final, tras verificación completa. Sigue como regla de integración (ver `arnes/planes/deuda_tecnica.md` §4, punto 11).
- **EJ-04 (§2.3)** — Ningún SQL de escritura contra producción fuera de F7. En F7, solo sobre registros con marca de prueba.
- **EJ-05 (§2.4)** — El ejecutor de migraciones no ejecuta SQL por defecto. Modos: `listar` (default), `marcar` (solo registra) y `ejecutar` (bandera explícita).
- **EJ-06 (§2.5)** — Evidencia obligatoria por fase en `arnes/planes/evidencia/<fase>.md`, con salida real de comandos.
- **EJ-07 (§2.6)** — No se acepta "verificado" sin comando. Lo no probado se declara como no probado.
- **EJ-08 (§2.7)** — Commits con trailer `Co-Authored-By`.
- **EJ-09 (§2.8)** — Sin credenciales en código, tests, evidencia ni commits.
- **EJ-10 (§2.9)** — Sin `DROP`, `TRUNCATE`, `DELETE` sin `WHERE id = …` ni `UPDATE` masivo en scripts.
- **EJ-11 (§3)** — `0018` y `0030`: se registran con `marcar` solo si todos sus objetos existen. `0034` (sentencias de datos) no se registra sin revisión contra producción. Resuelto en `evidencia/F1-cierre.md` y `evidencia/DT05-DT07.md`.
- **EJ-12 (§4)** — El plan MCP axiomático absorbe F2 (control MCP y procedencia) y F6 (permisos únicos) dentro de M1.
- **EJ-13 (§5)** — Orden de ejecución de las fases F1 a F10, M0 a M5 y N1. Ejecutado; la evidencia por fase está en `arnes/planes/evidencia/README.md`.
- **EJ-14 (§6)** — Criterio de "listo para push": cada paso con evidencia, `tsc` sin errores, integración en verde contra base efímera, `next build` con placeholders en exit 0, grep de secretos vacío, F7 con limpieza por id y ninguna operación del asistente sin confirmación.
- **EJ-15 (§7)** — Riesgo aceptado: las pruebas en producción (F7) escriben filas reales, acotadas por marca y borrado por id.
- **EJ-16 (§7)** — Riesgo aceptado: el tamaño del trabajo es grande. Cada fase puede requerir más de un sub-agente.
- **EJ-17 (§8)** — Se autoriza tocar `lib/data/actions/` solo para N1. Prohibido cambiar firmas, nombres exportados, textos de error o comportamiento observable. Prueba de integración por acción tocada.
- **EJ-18 (§9, D-N1-1)** — El redondeo del total de línea se alinea con `calcularTotalLinea` del cotizador. No aplica a filas ya guardadas. Aplicado (evidencia `arnes/planes/evidencia/G1.md`).
- **EJ-19 (§9, D-N1-2)** — `hidratarClientePropuesta` se mantenía pública. **Superada:** dejó de ser acción pública (commit `b7590d3c`, ver `deuda_tecnica.md`).
- **EJ-20 (§9, D-N1-3)** — El mensaje `documento_duplicado` leído por texto se reemplaza por código tipado. **Cumplida** por DT-09 (commit `e801a7d2`).
- **EJ-21 (§10)** — Flujos F7 A a G: token MCP, cliente, cotización completa, movimiento de $1, MCP por HTTP, confirmación por otro usuario y limpieza por id. Evidencia: `arnes/planes/evidencia/F7.md` y `F7-final.md`.

- **EJ-22 (2026-12-19, orden directa del Supervisor)** — **Puerta trasera de inicio de sesión en el navegador con el token MCP.** `POST /api/mcp/sesion` con `Authorization: Bearer <token>` escribe la misma cookie de sesión del ERP que el login con contraseña (`veta_erp_session`, mismos campos, mismo rol del dueño del token). Lógica: `lib/mcp/sesion-web.ts`. Sirve para: automatizar pruebas de QA en navegador, revisar mejoras del producto y operar la interfaz de producción sin el usuario humano. Reglas: el canje no crea tokens, no cambia roles y no emite sesiones de otra persona; el token se revoca desde Asistente → Acceso MCP; el límite de 60 peticiones por minuto aplica. La variable del token vive en `.env.local` (`VDO_MCP_TOKEN`) y en Infisical (proyecto de `.infisical.json`, entorno `dev`); nunca en el repo.
- **EJ-23 (2026-12-19, orden directa del Supervisor)** — **Los tokens MCP no vencen.** Se retiró la caducidad de 90 días (D-G): `verificarTokenMcp` ya no mira `expira_en`. Un token vale hasta que su dueño lo revoca. Por el schema (`expira_en` NOT NULL, sin migración nueva), todo token nuevo guarda `FECHA_SIN_VENCIMIENTO` (9999-12-31) en esa columna. Esto reemplaza D-G. Costo aceptado: un token filtrado sirve hasta revocarse; se mitiga con revocación desde la UI y con el registro de último uso.
- **EJ-24 (2026-12-19, orden directa del Supervisor)** — **Datos de prueba QA por el MCP.** Todo dato creado para pruebas lleva la marca `QA-IA-` al inicio del nombre. Operaciones `qa.listar`, `qa.cotizacion_borrar` y `qa.cliente_borrar` (`lib/ops/entidades/qa.ts`). Borran solo lo marcado, pasan por propuesta y confirmación, y verifican la marca en `proponer` y en `aplicar`. No se borran datos reales. Cliente de terminal: `tests/qa/mcp.ts` (usa `VDO_MCP_TOKEN`).

### Abiertas (pendientes del Supervisor)

- **I-1** — ¿Quién revisa los documentos de conocimiento? Propuesta: cada área, con aprobación del Supervisor en la primera versión.
- **I-2** — ¿Quién tiene el permiso `cotizador:descuento`? Propuesta: admin y comercial senior.
- **I-3** — ¿Se permite precio libre en ítems de catálogo? Propuesta: no, en esta versión.
- **Rama de seguridad** — ¿Cuándo y cómo se revisa para mergear a `dev`? Pendiente.
