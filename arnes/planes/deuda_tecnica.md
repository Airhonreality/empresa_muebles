# Deuda técnica — registro vivo

**Actualizado:** 2026-12-05 (cierre de la línea cero deuda, integración `integracion/cero-deuda`).
**Regla:** un ítem está CERRADO solo con evidencia citada. Lo que depende de una decisión o de una acción humana queda ABIERTO con su dueño.

## 1. ABIERTOS (requieren persona)

| ID | Prio | Qué falta | Dueño |
|---|---|---|---|
| DX-01 | P0 | Credenciales expuestas en el historial (`445b9fb`, alcanzable desde `dev`). Rotar en Neon, R2, GitHub y Google. No reescribir historial. | Humano con acceso a los servicios |
| DX-02 / WS-I | P1 | Revisión visual: propuesta pública, panel de topes, contrato y cuenta de cobro tras `next/image`. Checklist por hacer. | Humano |
| WS-J | P2 | Se aprobó la opción A (mock de lecturas). El agente encontró que la lectura del cotizador corre en servidor y no se intercepta; el test usa base efímera con datos sembrados. **Confirmar la variante.** | Supervisor |
| Matriz permisos | P1 | Matriz rol→permiso implementada (`evidencia/DT-SEC-2.md`). Confirmar: `desarrollador` con todo; `comercial` con `proyectos:escribir` (incluye `eliminarProyecto`). Hoy no hay usuarios de esos roles. | Supervisor |
| Riesgo formulario | P2 | Sin límite de peticiones por IP en el formulario público (requiere almacén compartido y migración). Honeypot y deduplicación por teléfono sí están. | Supervisor (decidir si migración) |
| Fuga LISTEN | P1 | Cada long-poll sostiene una conexión `LISTEN`. Se agregó cierre al abortar la petición, pero en `next start` la señal no siempre llega. Con 100 conexiones en la base de pruebas se agota el pool. Mitigado subiendo `max_connections` **solo** en la base de pruebas local. Falta reproducir y arreglar. | Código (siguiente tarea) |
| Memoria E2E | P2 | El proceso `next-server` lo mata el kernel en esta máquina compartida (15 GB). La suite se corre por grupos. No se diagnosticó la fuga de memoria del servidor. | Código / entorno |
| Plantillas E2E | P2 | Pasó 10/10 en varias corridas; un agente reportó 9/10 en otro entorno. Sin reproducir allí. | Verificar |

## 2. CERRADOS (con evidencia)

| ID | Qué | Evidencia |
|---|---|---|
| DT-06b | Columnas `tokens_mcp` en `timestamptz` en producción; migración 0048 registrada (solo lectura) | `evidencia/DT-06b.md` |
| Riesgo 10 | Prueba de concurrencia SIGSEGV: 50/50 corridas exit 0 (no se reprodujo la caída original) | `evidencia/V-SIGSEGV.md` |
| DT-SEC-1 | Honeypot (`sitio_web`), deduplicación por teléfono 24 h, cobertura de `app/actions/` | `evidencia/DT-SEC-1.md` |
| DT-SEC-2 | Matriz rol→permiso real reemplaza la temporal; cobertura 187 acciones sin pendientes | `evidencia/DT-SEC-2.md` |
| WS-L | `MoneyInput` solo pesos enteros; mensaje único "Ingresa pesos enteros, sin centavos" | `evidencia/WS-L.md` |
| Tarifas | Tarifas por hora solo pesos enteros; errores visibles en cotizador y parámetros | `evidencia/TARIFAS-ENTEROS.md` |
| Propuesta pública | Tarifa inválida guardada no cae al default en silencio (error explícito) | `evidencia/PUBLICO-TARIFAS.md` |
| Precedencia | Propuesta y cotizador leen `valorTexto` primero (igual que el escritor del panel) | prueba en `tarifas-publicas.test.ts` |
| WS-H | Prefijos R2 centralizados en `lib/r2/prefijos.ts`; ninguna ruta efectiva cambió; `GrupoFotosUpload` no existe en el código | `evidencia/WS-H-R2.md` |
| WS-E | Formato del emisor: se mantiene el impreso hoy (`lib/negocio/emisor.ts`) | decisión del humano |
| WS-F | Página del cotizador 3.199 → 794 líneas; desbordamiento a 768 px corregido en su causa | `evidencia/WS-F.md` |
| Partición cotizador | `VarianteContenido` 1.621 → 446 en el orquestador, 7 archivos ≤ 343 líneas | `evidencia/VARCONT.md` |
| WS-G | Editor de plantillas: componente retirado, sin secuencia de 9 llamadas, cola de migración vacía | `ACCIONES_PENDIENTE_MIGRACION` vacía |
| WS-H tipos | `TIPOS_PROYECTO` unificado vía `opcionesTipoProyectoEditable` | grep en `dev` |
| Riesgo 6 | Suite de humo (rutas públicas y ERP), diseño y plantillas en Playwright | `evidencia/DT-E2E.md` |
| Riesgo 9 | `.infisical.json` y `runs/` ignorados en `dev` | `.gitignore` |
| DT-08 | Aceptada por el humano: se migra al tocar cada pantalla | decisión registrada |
| Editor de estancia | Aceptada con fecha ligada a la descomposición del cotizador | decisión registrada |
| Decisión 11 | `release/cero-deuda` ya contenida en `dev` | `git merge-base` |

## 3. Pendiente de limpieza (no bloquea)
- `parseMontoEstricto` (`lib/utils/parseo-montos.ts`) ya no lo usa producción; candidato a borrar.
- Los dos mensajes de `Parametros` y `monto-entrada` quedaron unificados; revisar que no queden variantes.
