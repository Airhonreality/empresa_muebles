# Plan t-201 — Capa semántica del asistente y servidor MCP

**Estado:** aprobado por delegación del Supervisor (2026-11-27). El director ejecuta de punta a punta y resuelve las decisiones de este documento.
**Depende de:** `dev` remoto en `1638f57` (incluye la rama de seguridad) y el chat ya fusionado (commits del asistente).
**Reemplaza y extiende:** `diseno_capa_acciones_asistente.md` (niveles 0–2) y la pieza II de `plan_t-199`.

---

## 0. Problema

Hoy el modelo puede escribir a mano el nombre de un cliente, el id de un producto o el tipo de un espacio. Eso produce tres fallas: identificadores que no existen, productos equivocados con precio correcto para otro producto, y cotizaciones que nadie puede auditar. La solución no es mejorar el prompt. Es que **el modelo nunca escriba identificadores: los obtiene de herramientas de búsqueda que devuelven ids exactos y etiquetas legibles**, y que las escrituras solo acepten ids y valores de listas cerradas.

## 1. Principios

1. **Ids opacos, etiquetas humanas.** Cada entidad tiene `id` (uuid) y `etiqueta` (texto para mostrar). El modelo recibe ambos y solo usa el id al escribir.
2. **Listas cerradas.** Todo valor con conjunto finito (estado, tipo de movimiento, tipo de espacio, moneda, unidad) es un enum validado en Zod. Ningún campo de texto libre, salvo nombres de entidades nuevas y observaciones.
3. **Búsqueda antes que escritura.** Una escritura que referencia una entidad exige que el modelo haya obtenido ese id con una búsqueda en la misma conversación. El servidor no confía en el historial: revalida el id al crear la propuesta y de nuevo al confirmar.
4. **Escrituras = propuesta.** Ninguna escritura se ejecuta sin confirmación del empleado. Al confirmar se revalida todo (existencia, permiso, precio vigente).
5. **Un solo registro.** Las operaciones viven en un único registro. El chat interno y el servidor MCP lo consumen igual.
6. **Permisos de una sola fuente.** Se usa `lib/auth/permisos.ts` (protocolo de seguridad). Se elimina la matriz local `lib/asistente/permisos.ts`.

## 2. Modelo de entidades semánticas

| Entidad | Id | Etiqueta | Fuente de búsqueda | Permiso lectura |
|---|---|---|---|---|
| Cliente | `clientes.id` | nombre + documento | `clientes` | `clientes:leer` |
| Cotización (proyecto) | `proyectos.id` | código `COT-…` + cliente | `proyectos` | `proyectos:leer` |
| Producto de catálogo | `catalogo_productos.id` | nombre + categoría + precio público | catálogo | `catalogo:leer` |
| Tipo de espacio | valor de enum `tipoEspacio` | nombre visible | catálogo de espacios | `catalogo:leer` |
| Cuenta financiera | `cuentas_financieras.id` | nombre + tipo | `cuentas_financieras` | `finanzas:leer` |

Los valores de enum de tipo de espacio y de categoría de movimiento se toman de los catálogos reales del código y de la base. **Antes de implementar, el sub-agente verifica cada enum contra `lib/db/schema.ts` y lo documenta en el informe. Nada se inventa.**

## 3. Registro de operaciones (lo que el modelo ve)

Operaciones con nombre estable `dominio.verbo`. Nivel 1 (`operaciones(dominio)`) y nivel 2 (`ejecutar(dominio, operacion, argumentos)`).

### 3.1 Dominio `clientes`
| Operación | Tipo | Entrada | Salida |
|---|---|---|---|
| `clientes.buscar` | lectura | `texto` (1–80), `limite` enum `5 | 10 | 20` | `[{ id, etiqueta, documento?, telefono? }]` |
| `clientes.crear` | escritura | `nombre` (1–120), `documento?`, `telefono?`, `email?`, `domicilio?` | propuesta |

### 3.2 Dominio `catalogo`
| Operación | Tipo | Entrada | Salida |
|---|---|---|---|
| `catalogo.espacios` | lectura | — | `[{ valor (enum), etiqueta }]` |
| `catalogo.productos_buscar` | lectura | `texto` (1–80), `tipoEspacio?` (enum), `limite` enum `5 | 10 | 20` | `[{ id, etiqueta, categoria, precioPublico, unidad }]` |

### 3.3 Dominio `cotizacion`
| Operación | Tipo | Entrada | Salida |
|---|---|---|---|
| `cotizacion.buscar` | lectura | `texto?` (1–80), `estado?` (enum de estados reales), `limite` | `[{ id, codigo, cliente, estado, total }]` |
| `cotizacion.consultar` | lectura | `id` (uuid) | espacios, ítems con `productoId`, totales calculados |
| `cotizacion.crear_completa` | escritura | `clienteId` (uuid, obligatorio), `nombreProyecto` (1–120), `direccionObra?`, `espacios[]` con `tipoEspacio` (enum), `nombre` (1–80), `items[]` con `productoId` (uuid obligatorio, sin precio libre), `cantidad` (decimal positivo), `aplicaIva?` | propuesta con resumen y total calculado |

Reglas: `clienteId` y `productoId` deben haberse obtenido de una búsqueda (ver §5). Sin precio libre: el precio sale del catálogo al confirmar. `cotizacion.crear_completa` NO acepta `clienteNuevo`; la creación de cliente es una propuesta separada (`clientes.crear`) que se confirma primero.

### 3.4 Dominio `finanzas`
| Operación | Tipo | Entrada | Salida |
|---|---|---|---|
| `finanzas.cuentas` | lectura | — | `[{ id, etiqueta, tipo (enum), saldo }]` |
| `finanzas.movimiento_registrar` | escritura | `cuentaId` (uuid), `tipo` enum `entrada | salida`, `monto` (decimal > 0, tope configurable), `fecha` (ISO), `categoria` (enum real), `descripcion` (1–200) | propuesta |

### 3.5 Dominio `ayuda`
| Operación | Tipo | Entrada | Salida |
|---|---|---|---|
| `ayuda.procedimiento` | lectura | `tema` (enum de documentos del índice) | documento completo, truncado a 12.000 caracteres |

Se cambia el campo `tema` de texto libre a enum generado desde el índice de `conocimiento/asistente/`. Eso elimina la búsqueda por texto del modelo.

### 3.6 Propuestas (dominio `propuestas`, solo servidor MCP y chat)
| Operación | Tipo | Entrada |
|---|---|---|
| `propuestas.listar` | lectura | `estado` enum `pendiente | ejecutada | cancelada | fallida` |
| `propuestas.confirmar` | acción | `id` (uuid) |
| `propuestas.cancelar` | acción | `id` (uuid) |

En el chat, confirmar/cancelar sigue siendo botones de la UI. En MCP, son estas operaciones.

## 4. Contrato técnico de cada operación

```ts
interface Operacion<E extends z.ZodType, S extends z.ZodType> {
  dominio: 'clientes' | 'catalogo' | 'cotizacion' | 'finanzas' | 'ayuda' | 'propuestas'
  nombre: string                  // p. ej. 'cotizacion.crear_completa'
  descripcion: string             // español, orientada al modelo, con ejemplos de uso
  permiso: Permiso                // de lib/auth/permisos.ts
  esEscritura: boolean
  entrada: E                      // Zod 4; se convierte a JSON Schema con z.toJSONSchema
  salida: S
  // Lecturas: ejecutar(entrada, sesion) -> salida
  // Escrituras: preparar(entrada, sesion) -> { resumen, datosValidados }; confirmar(datosValidados, sesion) -> resultado
  preparar?: (entrada: z.infer<E>, sesion: SesionEmpleado) => Promise<{ resumen: string; datos: unknown }>
  ejecutar: (entrada: z.infer<E>, sesion: SesionEmpleado) => Promise<z.infer<S>>
}
```

Las escrituras separan **preparar** (valida ids, calcula totales, arma resumen, guarda propuesta) de **confirmar** (revalida y escribe en transacción). Así nunca se escribe desde el bucle.

## 5. Reglas de validación de referencias

1. **Procedencia.** Una escritura que referencia `clienteId` o `productoId` exige que esa conversación tenga una búsqueda previa que devolvió ese id. Si no, el servidor rechaza con error "primero busca el cliente/producto". Se registra en `llamadas_herramienta_asistente`.
2. **Existencia.** Al preparar y al confirmar: el id debe existir y el permiso de lectura de esa entidad debe estar en la sesión.
3. **Estado.** Un cliente o producto desactivado no puede usarse. Una cotización cerrada no puede modificarse por esta vía.
4. **Vigencia de precio.** El total se recalcula al confirmar con el precio vigente; si cambió respecto del resumen, la confirmación se rechaza con el nuevo total y la propuesta queda `pendiente` para que el empleado la vea de nuevo.
5. **Duplicados.** Un `clientes.crear` con el mismo documento que un cliente existente se rechaza y devuelve el id existente.

## 6. Servidor MCP

### 6.1 Forma
- Ruta `app/api/mcp/route.ts`, transporte HTTP (Streamable HTTP) según el SDK oficial de MCP. **Verificar la versión del SDK en npm antes de instalar** (`npm view @modelcontextprotocol/sdk version license`).
- Tres herramientas MCP expuestas, siempre las mismas, para que el modelo cliente no se sature:
  - `dominios()` → lista de dominios permitidos al usuario.
  - `operaciones(dominio)` → operaciones permitidas, con JSON Schema.
  - `ejecutar(dominio, operacion, argumentos)` → ejecuta la operación; las escrituras devuelven la propuesta.

### 6.2 Autenticación
- Token personal por usuario, generado desde la pantalla de Configuración del ERP (solo el propio usuario). Se muestra una sola vez; en base solo se guarda su hash SHA-256.
- Tabla nueva `tokens_mcp` (id, usuario_id, etiqueta, hash, creado_en, ultimo_uso_en, revocado_en).
- Cada llamada resuelve el usuario y sus permisos desde la base en ese momento. Un token revocado se rechaza al instante.
- El token nunca se loguea ni se devuelve de nuevo.

### 6.3 Confirmación en MCP
Las escrituras devuelven una propuesta con `id` y resumen. El cliente debe llamar `ejecutar('propuestas', 'confirmar', { id })` para que se escriba. No hay confirmación implícita.

### 6.4 Límites
- Máximo 8 llamadas por petición del cliente MCP (la misma regla del bucle).
- Resultados de lectura: máximo 20 elementos y 8.000 caracteres.

## 7. Cambios en el chat interno

- El bucle usa las mismas tres herramientas del registro (`dominios`, `operaciones`, `ejecutar`), no 184 ni una lista ad hoc.
- El prompt del sistema incluye el mapa de dominios y la regla: "No inventes identificadores. Busca primero."
- La configuración de herramientas habilitadas (`herramientasHabilitadas`) lista operaciones del registro; el servidor valida que existan.

## 8. Migraciones

- `tokens_mcp`: tabla nueva, aditiva. Se escribe como migración idempotente con el script de este proyecto, verificada primero en pruebas y después en producción.
- Sin cambios a tablas existentes. Sin cambios a `lib/data/actions/`.
- Todo el trabajo de esta fase requiere que la migración corra antes del despliegue; el orden queda en §10.

## 9. Pruebas

- **Unitarias por operación:** entrada inválida no ejecuta; enum fuera de lista rechazado; permiso denegado no aparece en `operaciones()` y `ejecutar` la rechaza.
- **Procedencia:** escritura con id no buscado → rechazo.
- **Revalidación:** cambio de precio entre preparar y confirmar → rechazo con nuevo total.
- **Atomicidad:** `cotizacion.crear_completa` con fallo en el último ítem → cero filas (transacción simulada, igual que t-199).
- **MCP:** token inválido → 401; token revocado → 401; permisos por usuario; llamada fuera de permiso → error.
- **E2E local:** servidor MCP levantado con base de pruebas y un token de prueba; flujo completo buscar → crear propuesta → confirmar → verificar filas. Requiere base de pruebas reconciliada (ver riesgos).

## 10. Orden de ejecución

| Paso | Qué | Verificación |
|---|---|---|
| 0 | Terminar y reconciliar la configuración de selectores (sub-agente en curso), rebasar sobre `dev` 1638f57 | tsc, tests, build, push a `dev` |
| 1 | Unificar permisos: eliminar `lib/asistente/permisos.ts`, usar `lib/auth/permisos.ts` | tests de matriz |
| 2 | Registro de operaciones con `preparar/confirmar`, enums verificados, `ayuda.procedimiento` con enum | tests §9 |
| 3 | Operaciones de búsqueda (`clientes.buscar`, `catalogo.productos_buscar`, `catalogo.espacios`, `cotizacion.buscar`, `cotizacion.consultar`, `finanzas.cuentas`) | tests de permiso y de salida |
| 4 | Operaciones de escritura con procedencia y revalidación (`clientes.crear`, `cotizacion.crear_completa`, `finanzas.movimiento_registrar`) | tests §9 |
| 5 | Propuestas en el registro (`propuestas.*`) | tests de idempotencia |
| 6 | Integrar el bucle con el registro de tres herramientas y prompt de procedencia | test con modelo simulado: no inventa ids |
| 7 | Tabla `tokens_mcp`, migración idempotente, verificación en pruebas y producción | verificación de objetos |
| 8 | Servidor MCP `app/api/mcp/route.ts` y pantalla de tokens en Configuración | tests de autenticación |
| 9 | Build, tests completos, push a `dev`, verificación en el sitio | 401 sin token; respuesta válida con token |

## 11. Decisiones del director (resueltas aquí)

| # | Decisión | Razón |
|---|---|---|
| S-1 | Ids uuid y etiquetas, nunca texto del modelo como id | Elimina referencias inexistentes |
| S-2 | Permisos únicos de `lib/auth/permisos.ts` | Dos matrices divergen y una vulnerabilidad aparece en la que no se mira |
| S-3 | Escrituras siempre por propuesta, con revalidación al confirmar | Principio de confirmación del empleado y precios vigentes |
| S-4 | Tres herramientas MCP fijas, operaciones detrás de `ejecutar` | Escala a decenas de operaciones sin saturar el contexto |
| S-5 | Tokens MCP por usuario, guardados como hash, revocables | Un token compartido no permite auditar ni revocar |
| S-6 | Cliente obligatorio existente para cotizar; alta de cliente en propuesta aparte | Evita duplicados y cotizaciones sin cliente identificable |
| S-7 | Precio del catálogo siempre del servidor | Un precio enviado por el modelo nunca llega a la base |

## 12. Riesgos

- **Base de pruebas no fiel:** `leads` tiene drift frente a producción; la 0035 no aplica allí. El E2E necesita una base reconciliada. Mitigación: reconstruir el esquema de pruebas desde el de producción (solo lectura del esquema) antes del E2E, o hacer el E2E en producción con cliente de prueba explícito, bajo aprobación.
- **Enums desconocidos:** si un enum de categoría no está en el código, se marca como pendiente y no se expone.
- **Costo:** cada búsqueda cuenta como paso. El tope de 8 pasos se mantiene.
