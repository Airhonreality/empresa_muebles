# Deuda técnica — registro vivo

**Actualizado:** 2026-12-04 (higiene, fase F2). **Cierre de referencia:** `tests/regresion/release-cero-deuda.md` §11.
**Regla:** un ítem está CERRADO solo con evidencia citada. Si el estado no es claro, está ABIERTO y se explica. "Deuda aceptada" o "riesgo aceptado" = ABIERTO con decisión registrada.

**Documentos reemplazados** (retirados en la consolidación; contenido original en el historial: `git show 316e97c7:<ruta>`):
- `arnes/planes/deuda_tecnica_2026-11-30.md` (registro: R5, R7, R10, R11, técnico pendiente)
- `arnes/planes/deuda_tecnica_plan_2026-11-30.md` (ítems DX-01..06, DT-06..15)
- `arnes/planes/plan_deuda_cero.md` (workstreams WS-A..WS-L y bitácora)
- Además, `tests/regresion/release-cero-deuda.md` §7 y §10 se retiraron por estar superados por §11; sus veredictos están en la sección 2.

---

## 1. Resumen

- **ABIERTOS:** 16 filas en la sección 2 (algunas agrupan varios sub-ítems). Ninguno es de código bloqueante para el release; la mayoría son verificaciones pendientes, decisiones del Supervisor o deuda aceptada.
- **CERRADOS:** el resto (sección 3). Cada uno con evidencia citada.
- **Decisiones pendientes del Supervisor:** sección 4.

---

## 2. ABIERTOS

| ID | Prio | Qué falta | Fuente / evidencia |
|---|---|---|---|
| **DX-01** | P0 | Credenciales en el historial de git (commit `445b9fb`). Rotarlas en cada servicio y decidir si se reescribe el historial. La rotación es responsabilidad del Supervisor. Fuera del alcance de la deuda de código. | release §10.1 (DX-01); higiene plan H1/D2 |
| **DX-02 (revisión)** | P1 | El código de DX-02 está cerrado (ver 3). Falta la revisión visual del Supervisor de la propuesta pública (pie, descripción, tarifas) y del panel de topes en navegador. Es checkpoint de pantalla, no deuda de código. | release §11; DEUDA-R §4 |
| **DT-06b** | P1 | `tokens_mcp.creado_en`, `ultimo_uso_en` y `revocado_en` siguen como `timestamp` sin zona. La migración `0048` está en `drizzle/v3/nuevas/` y el schema usa `withTimezone`. La release (§11) declara `0048` en `schema_migrations`, pero **no hay verificación de que las tres columnas sean `timestamptz` en la base real**. Acción: SELECT de solo lectura sobre `information_schema` para esas columnas. En la lectura local hubo desfase de 5 h. | DEUDA-R §2 (paso 5 no ejecutado); DEUDA-Q DX-06 |
| **DT-08** | P1 | Pantallas sobre el registro antiguo (N3). **Deuda aceptada** por el Supervisor (2026-12-04): cada pantalla se migra al tocarla, con prueba de equivalencia. No bloquea el release. | release §11 |
| **DT-10 · menores** | P2 | `inventarioDisponible` (stock) se expone en `listarProductosTiendaVisiblesAction` y en el detalle de producto. Sin decisión registrada. | DEUDA-P, hallazgos DT-10 (Menores) |
| **Riesgo 3 · editor de estancia** | P2 | Dos caminos vivos: catálogo → `EstanciaEditor`; cotizador → `VarianteContenido`. **Deuda aceptada** por el Supervisor (2026-12-04): unificar en un ciclo propio, con E2E antes y después. | release §5, §11 |
| **Riesgo 6 · smoke test** | P2 | Smoke test de las pantallas que no están en el E2E de plantillas ni en DX-02. El build pasa, pero no hay prueba de navegador del resto. | release §5, §11 |
| **Riesgo 9 · `.infisical.json` y `runs/`** | P2 | Sin versionar en la carpeta del Supervisor (contienen datos locales y de leads). No se commitean. Es higiene de la carpeta del Supervisor; no está en este clon. | release §5, §11 |
| **Riesgo 10 · SIGSEGV intermitente** | P1 | `m3-lote-concurrencia.integracion.ts` cayó con exit 139 en 1 de 5 corridas del lote 6. No se reprodujo después. **Riesgo aceptado**, causa no identificada. | release §5, §11 |
| **WS-E · formato del emisor** | P2 | El emisor es fuente única en código (`lib/negocio/emisor.ts`). Falta decidir el formato de dirección y de teléfono en los documentos. **Decisión de Javier.** | plan_deuda_cero §6 (bitácora WS-E) |
| **WS-G · acción transaccional de plantilla** | P2 | El registro pedía que `PlantillaEditorModal` (9 llamadas en secuencia) pasara a una acción transaccional. El componente se retiró en la fase 3 de modularización (release §2), pero no hay evidencia de que la secuencia de 9 llamadas no exista en el editor que lo reemplaza. Verificar. | deuda_tecnica_2026-11-30 R7; release §2 |
| **WS-H · TIPOS_PROYECTO duplicado** | P2 | `TIPOS_PROYECTO` sigue duplicado en `editar-proyecto-modal.tsx` (forma `{codigo,label}`). No hay evidencia de unificación en la bitácora de WS-H. | deuda_tecnica_2026-11-30 §3; plan_deuda_cero WS-H |
| **WS-H · prefijos R2 (R11)** | P2 | Hay 3 casos con prefijos inconsistentes (ver sección 5). Cambiar un prefijo mueve objetos existentes en R2: requiere checkpoint del Supervisor. | deuda_tecnica_2026-11-30 §6 |
| **WS-F · tamaño de `cotizador/[proyectoId]/page.tsx`** | P2 | Las tarifas ya están en `lib/cotizador/tarifas.ts` y los formularios salieron de la página (bitácora WS-F: 3.545 → 3.130 líneas). Sigue siendo una página de ~3.100 líneas. Falta un criterio de tamaño acordado para darlo por cerrado. | plan_deuda_cero WS-F; deuda_tecnica_2026-11-30 R5 |
| **WS-J · cotizador en modo mock (e2e)** | P2 | Decisión A (mock en las lecturas) o B (solo componentes). La recomendación del director era A. No hay decisión registrada ni `test.fixme` convertido. | plan_deuda_cero WS-J |
| **WS-L · formato de montos** | P1 | La coma decimal y el error ×100 de `MoneyInput` se corrigieron en código (commit `7bc34028`, evidencia `MONEYINPUT.md`). Sigue abierta la **política**: el campo emite centavos (`1250000.50`) y el servidor los rechaza por "pesos enteros" (política t-195). Y la ambigüedad `1.250` (miles) frente a `1.25` (decimal). **Decisión de Javier.** | plan_deuda_cero WS-L; evidencia `MONEYINPUT.md` |

---

## 3. CERRADOS (con evidencia)

### 3.1 Del cierre de release (§11, 2026-12-04)

| ID | Evidencia |
|---|---|
| DX-02 (código) | `tests/dx02/run.sh` 3/3; el guardado de topes usa `tests/dx02/catalogo-falso.mjs`. Ver DEUDA-R §4. |
| DT-10 · H-4 `hidratarClientePropuesta` pública | Dejó de ser acción pública (`b7590d3c`). Vive en `lib/propuesta/hidratacion-cliente.ts` sin `"use server"`. Cierre en release §11. **Desviación a confirmar:** la respuesta ya no es la propuesta completa sino la hidratación (DEUDA-R §1). |
| DT-10 · H-3 propuesta sin versión publicada | Riesgo aceptado por decisión del director (2026-11-30, `DEUDA-Q.md` §H-3). Release §11 lo cierra. **Confirmar por el Supervisor**, porque la decisión la tomó el director del proceso. |
| DT-13 · dueño de `eventos_conversion_offline` | Dueño: Supervisor, por la zona `arnes/lineas/` (AGENTS.md). Nota en `evidencia/DT13-origen-tablas.md`. Supersede "por asignar" de DEUDA-P. |
| DT-08 y editor de estancia | Ver sección 2 (aceptados, ABIERTOS). |
| Lint | `eslint .`: 0 errores y 0 avisos (antes 19 avisos en `scripts/`). Release §11. |
| Migraciones 0041–0049 en base real (riesgos 1 y 8) | Verificado en solo lectura: `schema_migrations` con 0041–0049 y `foto_url`/`foto_urls` en `jsonb`. Release §11. Para `0048` ver DT-06b. |
| Migrador no leía `drizzle/v3/nuevas/` | `scripts/migrar.ts` y `lib/db/migrador.ts` leen `baseline/` y `nuevas/` (`03226b93`). Release §11. |

### 3.2 DT y DX (auditoría de 2026-12-02 y evidencias de 11-30)

| ID | Estado | Evidencia |
|---|---|---|
| DX-03 concurrencia de lotes | CERRADO | `m3-lote-concurrencia.integracion.ts`; prueba negativa. DEUDA-Q. |
| DX-04 equivalencia del lote | CERRADO | `dx04-lote-equivalencia.integracion.ts`: 7 escenarios, 0 diferencias. DEUDA-Q. |
| DX-05 vencimiento y límite | CERRADO | `dx05-vencimiento-limite.integracion.ts`. DEUDA-Q. |
| DX-06 zona horaria | CERRADO para `timestamptz`. El hallazgo en `tokens_mcp` pasa a DT-06b (ABIERTO). | DEUDA-Q; release §10.1 |
| DT-06 cadena de migraciones | CERRADO | `lib/db/cadena-migraciones.test.ts`; prueba negativa. `drizzle/v3/meta/README.md`. DEUDA-P. |
| DT-09 documento duplicado por código | CERRADO | `lib/data/errors.ts` (`e801a7d2`); `errors.test.ts`. DEUDA-P y DEUDA-Q. |
| DT-10 · inventario de acciones públicas | CERRADO | `cobertura-acciones.test.ts`; prueba negativa. DEUDA-P. |
| DT-10 · H-1 portafolio sin `proyectoId` | CERRADO | `h1h2-exposicion-publica.integracion.ts`. DEUDA-Q. |
| DT-10 · H-2 testimonios sin `clienteId`/`proyectoId` | CERRADO | Mismo archivo. DEUDA-Q. |
| DT-11 fallo intermitente de `bucle.test.ts` | CERRADO | 50/50 corridas en verde. Causa no reproducida (DEUDA-P). |
| DT-12 tipos y lint | CERRADO | `tsc` exit 0; eslint sin errores (release §11). |
| DT-14 rotación de la clave de cifrado | CERRADO | `arnes/guias/reingreso-claves-proveedor.md`; `cifrado.test.ts` (9 casos). |
| DT-15 planes desactualizados | CERRADO | Notas de cabecera en planes superados (DEUDA-P). |
| DT-16 `produccion.ts` y `ASISTENTE_TOPE_*` en planes | CERRADO | `grep` sin resultados en planes vigentes; ver DEUDA-P. |
| DT-01 y DT-02 tarifas y propuestas publicadas | CERRADO | `evidencia/DT01-DT02.md`. |
| DT-05 y DT-07 deriva de schema y migraciones 0018/0030/0034 | CERRADO | `evidencia/DT05-DT07.md`. |
| Topes de movimiento en variables de entorno | CERRADO | Movidos a la configuración en base; `evidencia/TOPES.md`. |
| Fuga de datos del cliente en propuesta pública (G2) | CERRADO | `evidencia/G2.md`. |
| Redondeo del total de línea (G1, D-N1-1) | CERRADO | `evidencia/G1.md`. |
| Migración 0041 en producción | CERRADO | `evidencia/J-0041.md`. |
| Verificación de flujos reales en producción (F7) | CERRADO | `evidencia/F7-final.md`. |
| Build contra `next/font/google` (no compilaba) | CERRADO | WS-A: fuentes auto-alojadas; build exit 0. |
| Tipografía no idéntica | CERRADO | WS-A2: 0,0000 % de diferencia en 1280 y 390 px. WS-A3: sin cambio de código (`evidencia_deuda_cero/ws-a3/decision.md`). |
| Pruebas de autorización necesitan `SESSION_SECRET` | CERRADO | `npm run verify` con `SESSION_SECRET` efímero (WS-B). |

### 3.3 Workstreams de `plan_deuda_cero` (bitácora 2026-11-30 y release §8–§9)

| WS | Estado | Nota |
|---|---|---|
| WS-A / WS-A2 / WS-A3 | CERRADO | Ver 3.2. |
| WS-B `verify` en un comando | CERRADO | Bitácora. |
| WS-C migraciones de imágenes a `jsonb` (interno) | CERRADO | 0041–0046 aplicadas (release §11). |
| WS-D galerías públicas `jsonb` | CERRADO | 0047 aplicada (release §11). |
| WS-E emisor centralizado | CERRADO en código | Huella de documentos idéntica. Formato pendiente: sección 2. |
| WS-F cotizador (tarifas y formularios) | CERRADO en código | Tamaño residual: sección 2. |
| WS-G plantillas y reactividad | CERRADO | 13 acciones con hook; `CON_HOOK=153`, `PENDIENTE=0` (release §8–§9). Verificación de la secuencia del editor: sección 2. |
| WS-H estados de dominio y modales | CERRADO en parte | `lib/dominio/` y 20 modales a `components/negocio/`. Pendientes: sección 2. |
| WS-I lint de producto | CERRADO | 0 avisos. El aspecto impreso de contrato y cuenta sin verificar se queda en sección 4. |
| WS-K higiene y documentación | EN CURSO | Este documento y la consolidación de F2 del plan de higiene. |
| WS-L error ×100 de `MoneyInput` | CERRADO en código | Ver sección 2 para la política pendiente. |

### 3.4 Plantillas, reactividad y E2E

| Ítem | Estado | Evidencia |
|---|---|---|
| Long-poll bloquea escrituras (riesgo 2) | CERRADO | Lote 6: `GET /api/reactividad/longpoll`; `lib/auth/longpoll-permiso.test.ts`. Release §8. |
| Deuda registrada de plantillas (riesgo 7) | CERRADO | `ACCIONES_PENDIENTE_MIGRACION` vacía. Release §8. |
| E2E de plantillas (riesgo 5) | CERRADO | 10/10 contra Postgres efímero. Release §10.3. |
| Prueba de DT-09 con base real (riesgo 4) | CERRADO | `e801a7d2`. Release §10.2. |
| Dos caminos del editor, código muerto | CERRADO | Se retiraron 5 archivos muertos (lote 6). El duplicado en sí es ABIERTO (sección 2). |

---

## 4. Decisiones pendientes del Supervisor (no son deuda técnica)

1. **Matriz de permisos rol → permiso real.** Hoy es temporal: todos los permisos para todos los roles. Es decisión de diseño; no cuenta para cero deuda (plan_deuda_cero §1).
2. **Revisión visual de la propuesta pública y del panel de topes** (DX-02).
3. **Confirmar el riesgo aceptado de H-3** (sección 3.1).
4. **Política de montos de `MoneyInput`** (WS-L): centavos o solo pesos enteros; cómo tratar `1.250` y `1,000`.
5. **Formato de dirección y teléfono en documentos del emisor** (WS-E).
6. **Opción A o B del e2e del cotizador** (WS-J).
7. **Prefijos R2** por caso de uso (R11). Hay tres casos con dos rutas para la misma foto:
   - Fotos de espacio, diseño y referencia del cotizador: `FormDetallesEspacio` usa `cotizador/espacio|disenio|referencia`; `GrupoFotosUpload` usa `cotizador/grupos/espacio|diseno|referencia`.
   - Imagen de ficha de portafolio: `portafolio` en dos rutas, pero `portafolio/galeria` usa `renders-conceptuales`.
   - Foto de acabado: `catalogo/acabados/` repetido como literal en tres archivos.
   Cambiar un prefijo mueve objetos existentes en R2: requiere checkpoint.
8. **Revisión visual** del contrato y la cuenta de cobro tras `<img>` → `next/image` (WS-I).
9. **Aceptación de deuda** de DT-08 y del editor de estancia (ya registrada el 2026-12-04; confirmar que sigue vigente).
10. **Riesgos aceptados** (DT-11/SIGSEGV): confirmar que siguen aceptados.
11. **Integración de `release/cero-deuda` a `dev`.** Checkpoint del Supervisor. `dev` es la Production Branch de Vercel: cualquier push despliega. Release §7 (retirado) lo advertía; sigue vigente.

---

## 5. Para quien tome un ítem

1. Leer el ítem aquí y su fuente.
2. Trabajar en un clon nuevo desde `dev` (no en worktree), sin push a `dev` sin checkpoint.
3. Entregar evidencia con salida real. Un ítem se cierra solo con esa evidencia.
4. Registrar el cierre en esta tabla y en `tests/regresion/release-cero-deuda.md` §11.
