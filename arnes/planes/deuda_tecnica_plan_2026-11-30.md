# Deuda técnica — estado actual (2026-11-30)

**Reemplaza** la versión anterior de este documento, que mezclaba ítems ya cerrados con ítems vigentes.
**Regla:** cada ítem abierto tiene criterio de aceptación verificable y evidencia requerida. Un ítem se cierra solo con evidencia.

---

## 1. Cerrado en esta sesión (no requiere acción)

| Ítem | Qué se resolvió | Evidencia |
|---|---|---|
| Tarifas por hora en la propuesta pública | Fuera de la respuesta pública; el monto de mano de obra se calcula en el servidor con la misma fórmula del cotizador | `arnes/planes/evidencia/DT01-DT02.md` |
| Propuestas publicadas con campos internos | Regeneradas en el mismo registro: 72 versiones, ids y enlaces intactos | `DT01-DT02.md`, sección del incidente |
| Topes de movimiento en variables de entorno | Movidos a la configuración del asistente en base de datos; valores 20.000.000 y 100.000.000 escritos y verificados en producción | `arnes/planes/evidencia/TOPES.md` |
| Matriz de permisos abierta | Decisión de diseño del Supervisor, vigente al menos seis meses. No es deuda técnica. | — |
| Migraciones 0018, 0030, 0034 | Registradas en producción tras comprobar su efecto de datos; sin pendientes | `arnes/planes/evidencia/DT05-DT07.md` |
| Diferencias de esquema | Auditoría corregida: compara por estructura; cinco claves foráneas del código alineadas a producción; huérfanas documentadas | `DT05-DT07.md` |
| Fuga de datos del cliente en la propuesta pública | Corregida: el cliente se toma solo del proyecto | `G2.md` |
| Redondeo del total de línea | Alineado con el cotizador | `G1.md` |
| Migración 0041 en producción | Aplicada con verificación | `J-0041.md` |
| Verificación de flujos reales en producción (F7) | Ejecutada y limpiada por identificador; conteos en cero | `F7-final.md` |

## 2. Abierto — requiere acción del Supervisor

### DX-01 · P0 · Credenciales en el historial de git
- **Problema:** el commit `445b9fb` quitó credenciales de dos archivos versionados, pero el historial de git las conserva.
- **Acción:** rotar las credenciales afectadas en cada servicio. Después, decidir si se reescribe el historial (riesgo alto: afecta a todos los clones).
- **Criterio:** credenciales rotadas y confirmadas como inválidas; decisión sobre historial escrita.

## 3. Abierto — verificación pendiente

### DX-02 · P1 · Verificar en navegador la pantalla de topes y la propuesta pública
- **Problema:** las pruebas cubren lógica y tipos; no se abrió la pantalla de Configuración del asistente ni la propuesta pública en un navegador con datos reales.
- **Criterio:** descripción de cada pantalla con el resultado esperado, registrada en evidencia.

### DX-03 · P1 · Concurrencia en confirmación de lotes
- **Problema:** no hay prueba de dos confirmaciones simultáneas del mismo lote.
- **Criterio:** prueba de integración con dos confirmaciones concurrentes: una escribe, la otra no duplica.

### DX-04 · P1 · Equivalencia del lote de movimientos contra la base
- **Problema:** la equivalencia de `finanzas.lote_movimientos` se verificó sobre reglas puras, no ejecutando la versión anterior contra la base.
- **Criterio:** prueba de integración que ejecute la versión de la rama anterior y la nueva sobre la misma entrada y compare efectos en base.

### DX-05 · P2 · Vencimiento real y límite de peticiones
- **Problema:** el vencimiento de tokens se forzó en la base; el límite de 60 por minuto se probó con concurrencia, no con tráfico secuencial.
- **Criterio:** prueba con reloj simulado para vencimiento; prueba secuencial de 61 peticiones en un minuto.

### DX-06 · P2 · Zona horaria de procedencia
- **Problema:** en F7 las marcas de procedencia y de tokens se leyeron con cinco horas de diferencia. Lo más probable es que sea solo la zona de visualización, pero no está comprobado.
- **Criterio:** prueba de integración que verifique que ambas columnas son el mismo instante absoluto.

## 4. Abierto — deuda de código

### DT-06 · P1 · Cadena de migraciones sin regla en el repo
- **Acción:** prueba que falle si aparece un archivo nuevo en `drizzle/v3/` fuera de `nuevas/` o `baseline/`. Documentar el flujo en `drizzle/v3/meta/README.md`.
- **Criterio:** la prueba falla con un archivo en carpeta incorrecta y pasa con el estado actual.

### DT-08 · P1 · Pantallas sobre el registro antiguo (N3)
- **Acción:** migrar una acción de pantalla por vez, solo cuando se toque por otra razón, con prueba de equivalencia de integración.
- **Criterio:** cada migración con prueba de equivalencia en verde; sin cambio de firmas ni textos de error.

### DT-09 · P1 · Error de documento duplicado leído por texto en `equipo`
- **Acción:** código de error tipado en `lib/ops/errores.ts`; las dos pantallas comparan el código, no el texto.
- **Criterio:** mismo mensaje visible; ninguna comparación por texto.

### DT-10 · P1 · Cobertura de acciones públicas
- **Acción:** inventario de acciones públicas con motivo y revisión de datos expuestos; la prueba falla si aparece una acción pública sin entrada.
- **Criterio:** prueba que falla con una acción pública nueva sin motivo.

### DT-11 · P1 · Fallo intermitente en `lib/asistente/bucle.test.ts`
- **Problema:** una ejecución dio "Violación de segmento"; tres ejecuciones seguidas pasaron.
- **Acción:** reproducir en bucle de 50 ejecuciones y aislar la causa.
- **Criterio:** 50 ejecuciones seguidas en verde, o causa identificada y corregida.

### DT-12 · P2 · Errores preexistentes de tipos y lint fuera del alcance
- **Acción:** corregir o excluir con justificación escrita.
- **Criterio:** `tsc` y `eslint` sin errores en el alcance del proyecto.

### DT-13 · P2 · Origen de tablas huérfanas en la línea base
- **Acción:** documentar el origen y el dueño funcional de `eventos_conversion_offline`.
- **Criterio:** nota en `arnes/planes/evidencia/`.

### DT-14 · P2 · Rotación de la clave de cifrado
- **Problema:** si cambia `SESSION_SECRET`, las claves guardadas dejan de descifrarse; el procedimiento solo aparece en el mensaje de error.
- **Acción:** guía de re-ingreso para administradores y prueba del mensaje.
- **Criterio:** guía escrita y prueba del mensaje.

### DT-15 · P2 · Planes desactualizados en `arnes/planes/`
- **Acción:** marcar como superados los planes de etapas anteriores o enlazarlos al plan vigente.
- **Criterio:** `grep` de nombres superados en planes activos sin resultados, o cada uno marcado.

---

## 5. Cómo tomar un ítem

1. Leer el ítem completo en este documento.
2. Trabajar en una rama desde `dev`.
3. Entregar evidencia con salida real según el criterio.
4. Verificación independiente antes de cerrar.
