# Plan maestro — resolución de conflictos de arquitectura (asistente, MCP, acciones del ERP)

**Fecha:** 2026-11-29
**Autoridad:** Supervisor (decisiones registradas abajo). El director ejecuta y verifica.
**Alcance:** todo lo abierto en la auditoría del 2026-11-28 (puntos 1–14).

---

## 0. Decisiones del Supervisor (registro)

| # | Decisión | Estado |
|---|---|---|
| D-A | Matriz de permisos del ERP temporal (todos los roles, todos los permisos) | **Aprobada** |
| D-B | Migraciones: resolver la numeración sin renumerar archivos ya aplicados | **Aprobada** (ver F1) |
| D-C | El MCP se conecta a la base real. Las pruebas se hacen en **producción**. Se crean y borran registros de prueba. No hay acciones destructivas globales. | **Aprobada** (ver §0.1) |
| D-D | Entorno de pruebas separado: se abandona. `dev-local` no es fiel y no se reconcilia | **Aprobada** (consecuencia de D-C) |
| D-E | Regla de `AGENTS.md`: opción B | **Aprobada**; cambio en `docs/agents-regla-esquemas` (commit 61d55cc), pendiente de subir |
| D-F | Matriz única de permisos; el chat y el MCP no tienen matriz propia, sino una bandera de superficie por operación | **Decisión del director** (consecuencia de D-A) |
| D-G | Tokens MCP: vencen a los 90 días; límite de 60 peticiones por minuto por token | **Decisión del director** (el Supervisor pidió resolver el punto 5) |
| D-H | Procedencia en tabla propia con vencimiento, separada de la auditoría | **Decisión del director** (punto 6) |
| D-I | Cifrado de claves versionado; si cambia `SESSION_SECRET`, las claves se vuelven a ingresar, sin re-cifrado automático | **Decisión del director** (punto 9) |
| D-J | Configuración validada al leer, no solo al guardar | **Decisión del director** (punto 11) |
| D-K | Documentos de conocimiento como módulo TypeScript generado, sin lectura de disco en tiempo de ejecución | **Decisión del director** (punto 12) |
| D-L | Nombres de dominios y verbos en español | **Decisión del director** (punto 13) |

### 0.1 Constancia sobre las pruebas en producción

Registrado por el Supervisor el 2026-11-29: las pruebas se hacen contra la base de producción porque las escrituras de prueba no son destructivas. Se acepta que se creen filas de prueba y que se borren después. Condiciones que el director exige, aunque el Supervisor no las haya pedido, porque protegen a las filas reales:

1. Cada registro de prueba lleva la marca `PRUEBA-MCP-<AAAAMMDD>-<n>` en un campo de texto (nombre o descripción).
2. Cada identificador creado se anota en `arnes/planes/registro_pruebas_produccion_2026-11-29.md` **antes** de confirmar la siguiente operación.
3. La limpieza borra **solo** por identificador de esa lista, nunca por filtro (`WHERE nombre LIKE ...` está prohibido).
4. Ningún script de prueba contiene `DROP`, `TRUNCATE`, `DELETE` sin `WHERE id = …`, ni `UPDATE` masivo.
5. Antes de borrar, se verifica que la fila tiene la marca; si no la tiene, no se borra y se reporta.

---

## 1. Principios axiomáticos que gobiernan la ejecución

1. **Una definición, varios adaptadores.** Cada operación se define una vez. El ERP, el chat y el MCP son adaptadores finos.
2. **Estado de control separado de la auditoría.** Procedencia, propuestas y tokens viven en tablas de control. La auditoría es solo de inserción.
3. **Una fuente de verdad por dato.** Un permiso, un cálculo de montos, una lista de operaciones, un esquema de migraciones.
4. **Nada se verifica por presencia.** Se verifica por comportamiento, con evidencia.
5. **Sin SQL manual fuera del ejecutor de migraciones.**

---

## 2. Fases y criterios de aceptación

Las fases son secuenciales. Cada fase termina con su evidencia en `arnes/planes/evidencia/<fase>.md`.

### F0 — Constancias y línea base (solo lectura)
- Subir a `dev` el cambio de `AGENTS.md` (rama `docs/agents-regla-esquemas`) **después** de verificar que solo cambia esa regla.
- Crear `arnes/planes/registro_pruebas_produccion_2026-11-29.md` (vacío, con el formato de §0.1).
- Capturar el esquema real de producción en solo lectura: tablas, columnas y tipos de `public`. Guardar en `arnes/planes/evidencia/esquema_produccion_2026-11-29.md`.
- **Aceptación:** la evidencia existe; el esquema documentado coincide con las consultas.

### F1 — Migraciones (punto 2)
Problema: el journal de Drizzle termina en `0033`; `0034`–`0039` se aplicaron a mano; producción tiene tablas sin migración en el repo.

Solución (D-B):
- **No renumerar** archivos ya aplicados. La numeración histórica queda como está.
- Crear `lib/db/migrador.ts` y `scripts/migrar.ts`: un ejecutor que lee `drizzle/v3/*.sql` en orden, registra cada uno en una tabla nueva `schema_migrations(version text primary key, nombre text, sha256 text, aplicado_en timestamptz)`, ejecuta cada archivo en una transacción, y por defecto **no escribe** (modo listar pendientes). Escribir exige `--aplicar`.
- **Línea base:** para cada archivo `0000`–`0039`, verificar contra producción que sus objetos existen (los verificadores ya existen para 0038 y 0039; el sub-agente debe escribir los que falten). Los que estén completos se registran como aplicados con su hash. Los que no estén completos se reportan **sin aplicar** y se deciden con el Supervisor.
- Tablas sin migración (`bancos`, `eventos_conversion_offline`): crear `drizzle/v3/0040_baseline_tablas_huerfanas.sql` solo si el esquema de producción permite reconstruir su definición exacta; si no, se documentan como huérfanas y no se tocan.
- El journal de Drizzle queda marcado como obsoleto en `drizzle/v3/meta/README.md`.
- **Aceptación:** `scripts/migrar.ts` (sin `--aplicar`) reporta cero pendientes en producción; los verificadores pasan; el hash de cada archivo registrado coincide con el archivo del repo.

### F2 — Seguridad del MCP y control de procedencia (puntos 5 y 6)
- Migración `0041_control_mcp.sql` (idempotente, vía el nuevo ejecutor):
  - `tokens_mcp`: agregar `expira_en timestamptz not null default now() + interval '90 days'` (para los tokens existentes, fijar vencimiento desde la fecha de aplicación), y `dominios text[]` nullable (null = todos los dominios permitidos al usuario).
  - `procedencia_asistente(id uuid pk, usuario_id uuid fk, tipo text, valor uuid, creado_en timestamptz, vence_en timestamptz)` con índice `(usuario_id, valor)` y `(vence_en)`.
  - `limite_uso_mcp(token_id uuid, ventana timestamptz, cuenta int, primary key (token_id, ventana))`. La ventana es el minuto. Límite de 60 por minuto, resuelto con `INSERT … ON CONFLICT DO UPDATE` y verificación del conteo.
- Mover la procedencia de `llamadas_herramienta_asistente` a `procedencia_asistente`. Las filas antiguas de procedencia en `llamadas_herramienta_asistente` **no se borran**; quedan como auditoría histórica.
- Token vencido o revocado → 401. Límite superado → 429 con `Retry-After`.
- **Aceptación:** tests de vencimiento, de límite y de alcance por dominio; verificación en producción con un token de prueba (ver F7).

### F3 — Cifrado y configuración (puntos 9 y 11)
- Formato de texto cifrado: `v1:<base64>`. La clave de la versión 1 se deriva de `SESSION_SECRET` con HKDF, como hoy. Un texto sin prefijo se rechaza con mensaje claro.
- Si `SESSION_SECRET` cambia, el descifrado falla con un mensaje que dice "vuelva a ingresar las claves de proveedor". No hay re-cifrado automático.
- Configuración: esquema Zod estricto aplicado **al leer**. Si el valor guardado es inválido, el asistente responde "configuración inválida: <campo>" y no llama al modelo.
- **Aceptación:** tests de formato, de rechazo sin prefijo, de configuración inválida al leer.

### F4 — Conocimiento sin lectura de disco (punto 12)
- Script `scripts/generar-conocimiento.ts` que lee `conocimiento/asistente/**/*.md` y genera `lib/asistente/conocimiento-generado.ts` con los contenidos como constantes.
- Test: el archivo generado coincide con los `.md` (si no, el test falla y pide regenerar).
- Se elimina cualquier `process.cwd()` o `fs` en la ruta de conocimiento.
- **Aceptación:** `next build` no depende de archivos fuera del código; test de coincidencia pasa.

### F5 — Dinero (punto 9)
- Una sola función de subtotal de materiales, usada por el cotizador y por el asistente.
- Test de equivalencia: para los mismos datos de entrada, el subtotal del asistente y el del cotizador son iguales. La etiqueta `Subtotal materiales (sin mano de obra)` se mantiene.
- Lote de movimientos: se mantiene la regla de pesos enteros (`montoPositivoTexto`). Sin decimales. El monto total del lote es la suma bruta.
- **Aceptación:** test de equivalencia; test de etiqueta.

### F6 — Permisos unificados (punto 7, consecuencia de D-A y D-F)
- Una sola matriz: `lib/auth/permisos.ts`. Se elimina `lib/asistente/matriz-chat.ts`. *(Ejecutado: el archivo ya no existe; verificado 2026-12-02, DT-15.)*
- Cada operación declara `superficies: ('ui' | 'chat' | 'mcp')[]`. El resolver decide por sesión y por superficie.
- **Aceptación:** no existe segunda matriz (grep); tests de superficie; la lista de operaciones del MCP sale del mismo registro que el chat.

### F7 — Verificación real en producción (punto 3 y D-C)
Los flujos se ejecutan contra producción, con la constancia de §0.1:
1. Crear un cliente de prueba (`PRUEBA-MCP-…`). Buscarlo. Anotar el id.
2. Crear una cotización de prueba para ese cliente con un producto del catálogo real. Confirmar la propuesta. Verificar en la base que existen proyecto, espacios e ítems con esos ids. Verificar que el total del servidor coincide con el del cotizador para los mismos datos.
3. Crear un movimiento de prueba (entrada de $1). Verificar en la base.
4. Repetir 2 y 3 **por el MCP**, con un token de prueba creado para el usuario del Supervisor. Verificar 401 sin token, 401 con token revocado, 401 con token vencido (forzando la fecha en la base, solo sobre el token de prueba), 429 al superar el límite.
5. Limpieza: borrar por identificador. Cada id se borra con `DELETE … WHERE id = $1` después de verificar la marca. Los movimientos y proyectos se borran; cuando una relación lo impide, se borra en el orden de dependencia. Registrar cada borrado en el registro de §0.1.
6. Verificar que la limpieza dejó cero filas con la marca.
- **Aceptación:** el registro de pruebas tiene todas las filas creadas y todas borradas, con la verificación de cero filas marcadas.

### F8 — Cobertura real de protección (punto 10)
- La prueba de cobertura verifica, para cada acción protegida: que su permiso existe en `permisos.ts`, que la lista de públicas es explícita con motivo, y que cada acción pública tiene su motivo escrito.
- **Aceptación:** la prueba falla si se introduce un permiso inexistente.

### F9 — Nombres (punto 13, D-L)
- Dominios: `clientes`, `catalogo`, `cotizacion`, `finanzas`, `ayuda`, `propuestas` (ya son esos).
- Verbos en español: `buscar`, `crear`, `consultar`, `proponer` (antes `preparar`), `confirmar`, `cancelar`, `listar`.
- Herramientas MCP: `dominios`, `operaciones`, `ejecutar` (ya son esos).
- Renombrar en código, tests, conocimiento y prompt en un solo commit, con grep de los nombres viejos en cero.
- **Aceptación:** grep de nombres viejos = 0; tests pasan.

### F10 — Verificación final independiente
Lo ejecuta el director, no el sub-agente que implementó:
- `npx tsc --noEmit` (solo el error preexistente de `imagen.ct.spec.tsx`).
- `npx eslint` sobre los archivos tocados.
- Todos los tests de `lib/asistente`, `lib/mcp`, `lib/auth`.
- `npx next build` con variables de placeholder.
- `grep` de secretos en código, tests y `conocimiento`.
- Verificación de la base de producción: `scripts/migrar.ts` sin pendientes; objetos de F2 presentes.
- Revisión de cada evidencia de §2 contra lo que el informe del sub-agente afirma.

---

## 3. Protocolo de ejecución

- Un sub-agente por fase, en serie. Cada uno trabaja en una rama `feat/plan-maestro-Fx` desde la rama de la fase anterior.
- Cada sub-agente entrega: commits, evidencia en `arnes/planes/evidencia/`, salida real de los comandos, y una lista de lo que **no** verificó.
- El director revisa la evidencia antes de aprobar el push. No se acepta una afirmación sin salida.
- Push a `dev` por fase, después de F10 de esa fase. Un push a `dev` despliega a producción; se hace en cuanto la fase pasa su verificación.
- Ningún sub-agente toca `lib/data/actions/` sin una decisión explícita del director.
- Ningún sub-agente ejecuta comandos contra producción fuera de F0, F1 y F7.

## 4. Riesgos aceptados

- Las pruebas en producción escriben filas reales. Mitigado por §0.1.
- El límite de 60 por minuto se resuelve en la base, así que tiene un costo de escritura por petición. Aceptado.
- Renombrar verbos en F9 puede romper el prompt de un modelo ya en uso. Mitigado por la regla de grep y por las pruebas de F9.
