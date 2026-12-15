# QA — Propuesta pública y cotizador: observaciones y checklist de verificación

**Estado:** abierto · **Fecha de registro:** 2026-12-15 · **Alcance:** propuesta pública, cotizador, lista de cotizaciones, impresión.
**Criterio de diseño transversal:** reducir carga cognitiva, reducir clics, y que todo funcione con el mismo nivel de calidad en celular y en PC.

---

## Observaciones

### O1. La propuesta pública no permite elegir versión desde el cliente
**Hoy:** la versión solo es visible en la URL. El cliente no tiene forma de ver cuántas versiones existen ni de cambiar entre ellas.
**Necesidad:** el cliente debe ver una lista de versiones, elegir una para verla y poder abrir la vista de cambios/diferencias entre versiones.
**Criterios de aceptación:**
- La propuesta pública muestra una lista de versiones (fecha, valor total, versión vigente marcada). [~]
- Al seleccionar una versión se muestra su contenido completo. [~]
- Existe una vista de cambios entre dos versiones (qué espacios, ítems, cantidades o montos cambiaron). [~]
- La versión vigente es la que se abre por defecto. [x]
- Funciona en celular sin scroll horizontal. [~]

### O2. El cotizador no puede actualizar una versión publicada ni abrir una versión antigua
**Hoy:** solo se puede crear una versión nueva. No hay forma de corregir una versión ya creada, ni de entrar a una versión anterior dentro del cotizador.
**Necesidad:** poder (a) actualizar una versión existente sin crear otra y (b) abrir cualquier versión anterior desde el cotizador para consultarla.
**Criterios de aceptación:**
- Desde una versión publicada se puede "Actualizar esta versión" sin generar un número nuevo. [ ]
- Desde el cotizador se puede listar y abrir versiones anteriores. [~]
- Una versión antigua se abre en modo lectura, con un aviso claro de que no es la vigente. [~]
- Antes de sobrescribir se confirma la acción. [ ]

### O3. Los espacios con muchos detalles son inmanejables
**Hoy:** al desplegar un espacio se abren todas sus subsecciones a la vez (imágenes, que ocupan unas tres pantallas de alto, e ítems al final). El detalle en texto queda al final.
**Necesidad:** cada subsección colapsada por defecto; se despliega solo la que se quiere editar. El "detalle de espacio en texto" va primero y es la única sección abierta por defecto.
**Criterios de aceptación:**
- Al desplegar un espacio, solo queda abierto "Detalle de espacio (texto)". [~]
- Imágenes, ítems y demás subsecciones aparecen colapsadas. [~]
- Abrir una subsección no abre las demás. [~]
- El orden de subsecciones es: texto, ítems, imágenes (o el que se confirme). [x]

### O4. El menú de acciones del cotizador está desorganizado
**Hoy:** no muestra en qué versión se está trabajando. Al desplegar "costos" el formulario es muy grande para los pocos campos que tiene. No hay íconos. El menú de tres puntos mezcla responsabilidades. Las acciones importantes (versión, publicar nueva versión, actualizar versión) están dentro de un modal, cuando deberían ser directas.
**Necesidad:**
- Mostrar siempre la versión activa (número, fecha, estado publicada/borrador).
- Acciones principales visibles fuera de modales: **Publicar nueva versión**, **Actualizar versión**, **Compartir**.
- "Compartir" copia directamente el enlace de la versión al portapapeles. Si la versión es borrador, la secuencia es: publicar, luego copiar enlace.
- Íconos en las acciones.
**Criterios de aceptación:**
- La versión activa es visible en el encabezado del cotizador. [x]
- "Publicar nueva versión", "Actualizar versión" y "Compartir" son accesibles en un clic desde la vista principal. [ ]
- "Compartir" copia el enlace al portapapeles y muestra confirmación breve. [~]
- El menú de tres puntos solo contiene acciones secundarias. [x]
- Cada acción tiene ícono y etiqueta. [x]

### O5. El formulario de costos operativos está mezclado con el menú de acciones
**Hoy:** el formulario de costos operativos vive dentro del menú de acciones.
**Necesidad:** separarlo como sección o panel propio, con un formulario compacto acorde a sus pocos campos.
**Criterios de aceptación:**
- Costos operativos tiene su propio punto de acceso, fuera del menú de acciones. [x]
- El formulario muestra solo los campos necesarios, sin espacios vacíos innecesarios. [x]

### O6. Falta un resumen claro de costos dentro del cotizador
**Hoy:** la propuesta pública muestra un cuadro de costos claro. El cotizador no tiene un equivalente.
**Necesidad:** reutilizar ese cuadro (o una versión resumida) dentro del cotizador, con totales por espacio y totales generales de materiales, mano de obra y total.
**Criterios de aceptación:**
- El cotizador muestra el resumen de costos con el mismo formato de la propuesta pública. [~]
- El resumen incluye totales por espacio: materiales, mano de obra y total. [~]
- El resumen incluye totales generales. [~]
- Los valores del resumen coinciden con los de la propuesta pública para la misma versión. [x]

### O7. Revisar el comportamiento completo en PC y en móvil
**Necesidad:** verificar cada flujo en ambos formatos, no solo en escritorio.
**Criterios de aceptación:**
- Todos los flujos de O1 a O6 se verifican en PC y en móvil. [ ]
- No hay scroll horizontal en ninguna pantalla de móvil. [~]
- Los botones de acción tienen tamaño táctil adecuado. [x]

### O8. En móvil no se pueden editar cantidades de ítems ni ingresar números
**Hoy:** en la vista móvil del cotizador no se pueden editar las cantidades de los ítems ni escribir números. No es funcional.
**Criterios de aceptación:**
- En móvil se pueden editar cantidades de ítems. [~]
- Los campos numéricos aceptan entrada numérica (teclado numérico en móvil). [~]
- Los cambios se guardan y se reflejan en el resumen de costos. [~]

### O9. La lista de cotizaciones del sidebar no es útil
**Hoy:** la lista muestra el código de la cotización, que no le sirve a nadie. No es posible ver la propuesta desde la lista; hay que entrar a la cotización y luego a la propuesta.
**Necesidad:** mostrar información útil y acciones directas.
**Criterios de aceptación:**
- Cada fila muestra: nombre de la cotización, valor de la última versión, fecha de la última versión. [x]
- El código deja de mostrarse en la lista. [x]
- Íconos de acción por fila: **Editar**, **Ver propuesta**, **Eliminar** (con confirmación). [x]
- "Ver propuesta" abre la propuesta pública de la última versión sin pasar por la cotización. [x]

### O10. El badge "lead" debe ser un desplegable de estado de flujo
**Hoy:** muestra un badge fijo que dice "lead".
**Necesidad:** un desplegable que permita asignar la cotización a otro estado del flujo del proyecto.
**Criterios de aceptación:**
- El estado actual se ve en el desplegable. [x]
- Al cambiar el estado se guarda y se refleja en la lista. [~]
- Solo se ofrecen los estados válidos del flujo del proyecto. [x]
- Cambiar estado respeta las reglas de negocio (transiciones permitidas), no escribe directo en la tabla. [x]

### O11. Observación pendiente de definir: campo "Ajuste"
**Hoy:** el "Ajuste" de la cotización aparece solo como monto, sin concepto.
**Necesidad:** poder escribir un concepto junto al monto. Requiere cambio de schema (columna de texto), que necesita checkpoint del Supervisor.
**Criterios de aceptación:**
- Decisión de schema aprobada por el Supervisor. [ ]
- El concepto se muestra junto al monto en cotizador, propuesta pública, impresión y ficha de proyecto. [ ]

---

## Checklist de verificación final

**Funcional**
- O1 · Lista de versiones y comparación en propuesta pública [~]
- O2 · Actualizar versión existente y abrir versiones antiguas en cotizador [ ]
- O3 · Subsecciones de espacio colapsadas; texto como única abierta por defecto [~]
- O4 · Acciones principales visibles y compartir copia enlace [ ]
- O5 · Costos operativos fuera del menú [x]
- O6 · Resumen de costos por espacio y total en cotizador [~]
- O8 · Edición de cantidades y números en móvil [~]
- O9 · Lista de cotizaciones con nombre, valor, fecha, acciones con confirmación [x]
- O10 · Estado de flujo como desplegable con transiciones válidas [~]
- O11 · Concepto de ajuste (solo tras checkpoint de schema) [ ]

**Consistencia de datos**
- Valores de propuesta pública = valores de cotizador para la misma versión [x]
- Versiones antiguas no cambian al editar la vigente [x]

**Dispositivos**
- PC: todos los flujos anteriores [ ]
- Móvil: todos los flujos anteriores, sin scroll horizontal, con táctil adecuado [ ]

**Calidad técnica**
- `npx tsc --noEmit` sin errores [x]
- `npx eslint .` sin errores nuevos [x]
- Tests del módulo tocado pasan (`npx tsx <archivo>.test.ts`) [ ]
- `npx next build` sin errores distintos a conexión a base de datos [~]

---

## Pendientes para el Supervisor

1. C1: editar versión in-place (O2, "Actualizar versión" sin número nuevo). No implementado a propósito; requiere checkpoint.
2. C2: borrado de versiones. `eliminarVersionPropuestaAction` hace DELETE pese al diseño insert-only; decidir si se mantiene, se restringe o se reemplaza por anulación.
3. C4: columna `ajuste_concepto` (O11). Requiere decisión de schema aprobada por el Supervisor.
4. El total general del cotizador ahora excluye espacios con `visibleEnPropuestaPublica=false`. Es un cambio de número visible; confirmar que es el comportamiento esperado.
5. Validar en navegador a 390px y en PC todos los ítems marcados [~].
6. Ejecutar el test de integración `lib/db/__pruebas__` con Postgres efímero (no ejecutado todavía).
