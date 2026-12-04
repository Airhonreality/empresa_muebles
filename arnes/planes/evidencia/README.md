# Índice de evidencia por fase

Una línea por fase. Cada archivo tiene la salida real de los comandos que la respaldan. Ningún archivo de esta carpeta se usa en código ni en pruebas; es registro histórico.

**Retirados en la consolidación de 2026-12-04 (higiene F2):** capturas PNG de comparación visual (tipografía WS-A2, portada WS-A, selector de imagen de t-200). No eran prueba viva. Recuperables con `git show 316e97c7:<ruta>`. Lista en la última sección.

| Fase / ítem | Archivo | Qué prueba |
|---|---|---|
| F0 | `F0.md` | Constancias y línea base (2026-11-29). |
| F1 | `F1.md`, `F1-linea-base.md`, `F1-cierre.md` | Migraciones: línea base contra producción y cierre del migrador en modos seguros. |
| F1 (0034) | `F1-0034-sentencias-datos.md` | Sentencias de datos de `0034`. Resuelto en `F1-cierre.md`. |
| Esquema | `esquema_produccion_2026-11-29.md` | Captura del esquema real de producción (solo lectura). |
| F3 | `F3.md` | Cifrado versionado y configuración validada al leer. |
| F4 | `F4.md` | Conocimiento como módulo generado. |
| F5 | `F5.md` | Equivalencia de subtotal entre cotizador y asistente. |
| F7 | `F7.md`, `F7-final.md` | Verificación en producción con marcas y limpieza por id. |
| G1 | `G1.md` | Decisiones D-N1-1 (redondeo) y D-N1-2 (propuesta pública). |
| G2 | `G2.md` | Fuga de datos del cliente en la propuesta pública (corregida). |
| J-0041 | `J-0041.md` | Aplicación de `0041_control_mcp` a producción. |
| M0 | `M0.md`, `M0-baseline.md` | Infraestructura de pruebas de integración y línea base contra base efímera. |
| M1 | `M1.md` | Núcleo `lib/ops`, control MCP (F2) y permisos únicos (F6). |
| M2 | `M2-inventario.md`, `M2.md` | Inventario y portado de operaciones del asistente a `lib/ops`. |
| M3 | `M3.md` | Adaptadores MCP y chat sobre un solo registro. |
| M4 | `M4.md` | Maestros declarativos (clientes, productos, proveedores, cuentas). |
| N1 | `N1.md` | Calidad transversal de las acciones: permisos, montos, errores, cobertura. |
| DT-01 y DT-02 | `DT01-DT02.md` | Tarifas fuera de la propuesta pública y regeneración de publicadas. |
| DT-05 y DT-07 | `DT05-DT07.md` | Deriva de schema y registro de `0018`, `0030` y `0034`. |
| DT-13 | `DT13-origen-tablas.md` | Origen de `eventos_conversion_offline`; dueño Supervisor. |
| Deuda (DT, DX, H) | `DEUDA-P.md` | DT-06 y DT-09 a DT-16. |
| Deuda (DT, DX, H) | `DEUDA-Q.md` | Exposición pública H-1 a H-4 y pruebas DX-03 a DX-06 y DX-02. |
| Deuda (DT, DX, H) | `DEUDA-R.md` | H-4 implementado, DT-06b (`tokens_mcp` sin zona horaria), DX-02. |
| MoneyInput | `MONEYINPUT.md` | Coma decimal en `MoneyInput` y corrección del error ×100. |
| Topes | `TOPES.md` | Topes de movimiento y lote en configuración guardada. |
| WS-A3 | `../evidencia_deuda_cero/ws-a3/decision.md` | Subconjuntos de fuente (cyrillic, greek, vietnamese): sin cambio de código. |
| t-200 (P0) | `../evidencia_t-200/RESULTADOS.md` | Medición de solapamiento y objetivo táctil: `ImagePicker` antiguo frente a `SlotImagen` en 360, 768 y 1280 px. |

Estado vivo de los ítems de deuda: `arnes/planes/deuda_tecnica.md`.

## Retirados (PNG, recuperables en el historial)

| Ruta | Qué mostraba |
|---|---|
| `arnes/planes/evidencia_t-200/*.png` (4 PNG) | Capturas del selector de imagen antiguo frente al slot nuevo, en móvil, tablet y escritorio. Las medidas siguen en `../evidencia_t-200/RESULTADOS.md`, que se conserva. |
| `arnes/planes/evidencia_deuda_cero/ws-a/` (2 PNG) | Portada antes y después del cambio de fuentes (WS-A). |
| `tests/regresion/tipografia/antes/` y `despues/` (12 PNG) | Encabezado, hero y hero sin imágenes en 1280x900 y 390x844 (WS-A2). Las genera `tests/regresion/tipografia/medicion.ts`. |
