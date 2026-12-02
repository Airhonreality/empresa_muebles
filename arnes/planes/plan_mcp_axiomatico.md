# Plan — MCP y acciones del ERP sobre un núcleo axiomático de operaciones

**Fecha:** 2026-11-29
**Estado:** aprobado por el Supervisor en principio ("perfecto, sí"). Se ejecuta después de F0 y F1 del plan maestro (`plan_maestro_resolucion_conflictos.md`), que son independientes.
**Reemplaza y absorbe:** F2 (control MCP y procedencia) y F6 (permisos unificados) del plan maestro. F9 (nombres) pasa a la fase M5 de este plan.

---

## 1. Diagnóstico medido (2026-11-29)

| Medida | Valor |
|---|---|
| Acciones de servidor envueltas con `protegerAccion` | 186 |
| Archivos en `lib/data/actions/` | 21 |
| Líneas en `lib/data/actions/` | 4.849 |
| Bloques `db.transaction` escritos a mano | 67 |
| Operaciones que necesitan el chat y el MCP | ~30–40 (estimado, a confirmar en M0) |
| Pruebas de integración contra una base real | 0 |

Cuatro problemas concretos:

1. **Una operación se describe en cuatro sitios**: el registro, el envoltorio de la acción, la matriz de permisos del chat y los tests. Al agregar una operación, las cuatro piezas se repiten y pueden desalinearse.
2. **El ciclo de propuesta** (proponer, confirmar, cancelar, idempotencia, expiración) está reimplementado en cada escritura del asistente.
3. **La validación se mantiene a mano** en tres formas: el esquema Zod de la acción, el esquema que ve el modelo y las comprobaciones dentro de la función.
4. **Las pruebas verifican por mocks**. Un mock no reproduce restricciones, transacciones ni tipos de Postgres.

---

## 2. Principios

1. **Una definición, varios adaptadores.** Cada operación se define una vez. La interfaz, el chat y el MCP son adaptadores que solo traducen transporte y sesión.
2. **El framework escribe lo que se repite; cada operación escribe solo su regla de negocio.** Validación, autorización, ciclo de propuesta, procedencia, límites, errores y pruebas de contrato viven una vez en el núcleo.
3. **Un solo lugar por dato.** Un permiso en una matriz. Un cálculo de montos en un módulo. Una lista de operaciones en un registro.
4. **Estado de control separado de la auditoría.** Propuestas, procedencia y tokens en tablas de control. La auditoría solo inserta.
5. **Migración estrangulante, no reescritura.** Las acciones actuales siguen funcionando. Cada una pasa al núcleo solo cuando tiene pruebas de integración que demuestran que su comportamiento no cambió.
6. **Nada se da por verificado sin salida real.** Lo que no se probó contra la base, se declara como no probado.

---

## 3. Forma del núcleo

```
lib/ops/
  definir.ts            definir(): tipos y validación de una operación
  registro.ts           lista única de operaciones, por dominio
  autorizar.ts          un solo resolver: sesión + permiso + superficie
  escrituras.ts         ciclo propuesta → confirmar / cancelar (se escribe una vez)
  procedencia.ts        qué ids produce cada lectura, cuáles consume cada escritura
  errores.ts            errores tipados, mapeados a códigos HTTP en un solo lugar
  dinero.ts             único cálculo de montos
  entidades/            especificación declarativa de maestros (clientes, productos, proveedores, cuentas)
  adaptadores/
    mcp.ts              tres herramientas fijas, con el SDK oficial de MCP
    chat.ts             bucle del asistente sobre las mismas tres herramientas
    ui.ts                envoltorio fino para acciones de la interfaz
  __pruebas__/
    contrato.test.ts    pruebas generadas para TODAS las operaciones del registro
```

### 3.1 Definir una operación

```ts
const crearCliente = definir({
  nombre: 'clientes.crear',
  dominio: 'clientes',
  tipo: 'escritura',
  permiso: 'clientes:escribir',
  superficies: ['ui', 'chat', 'mcp'],
  entrada: z.object({ nombre: z.string().min(1).max(120), documento: z.string().max(30).optional() }),
  salida: z.object({ id: z.uuid(), etiqueta: z.string() }),
  produce: ['clientes'],           // ids que devuelve para procedencia
  proponer: async (entrada, ctx) => ({ resumen: `Crear cliente ${entrada.nombre}`, payload: entrada }),
  aplicar: async (payload, tx, ctx) => insertarCliente(tx, payload),
})
```

- `entrada` es la única fuente de validación. De ahí salen el tipo de TypeScript y el JSON Schema que ve el modelo (con `z.toJSONSchema`).
- `superficies` reemplaza la matriz del chat: una operación declara dónde se expone, y el resolver decide por permiso.
- `proponer` y `aplicar` son la regla de negocio. Todo lo demás lo hace el framework.

### 3.2 Lo que escribe el framework una sola vez

- **Autorización (`autorizar.ts`):** `puedeEjecutar(sesion, operacion, superficie)`. Un solo lugar, leyendo `lib/auth/permisos.ts`.
- **Ciclo de escritura (`escrituras.ts`):** crear propuesta, confirmar en una transacción, cancelar, expirar. Idempotencia por transición condicionada. Revalidación antes de aplicar.
- **Procedencia (`procedencia.ts`):** una lectura declara `produce`; una escritura declara lo que consume. El framework verifica que el id fue obtenido por búsqueda, dentro de su vencimiento, para el mismo usuario.
- **Límites y resultados:** límite de elementos, truncado y redacción de secretos en un único lugar.
- **Errores (`errores.ts`):** una clase por tipo de fallo, con su código HTTP. Ningún adaptador decide códigos por su cuenta.
- **Pruebas de contrato (`contrato.test.ts`):** para cada operación del registro se generan pruebas de entrada inválida, permiso denegado, superficie no permitida y esquema del modelo. Las pruebas de cada operación cubren solo sus reglas.

### 3.3 Adaptadores

- **MCP:** tres herramientas fijas (`dominios`, `operaciones`, `ejecutar`), registradas con el SDK oficial de MCP y sus esquemas Zod. Se verifica la API del SDK instalado antes de implementar, no se asume.
- **Chat:** el bucle usa las mismas tres herramientas. No conoce ninguna operación concreta.
- **Interfaz:** cada acción de servidor existente se vuelve una llamada fina a su operación cuando se migra. Hasta entonces, se queda como está.

---

## 4. Forma correcta de implementarlo

El riesgo principal no es el código nuevo. Es cambiar acciones que hoy usa la interfaz de producción sin una prueba que lo detecte. Por eso el orden importa.

### M0 — Infraestructura de pruebas de integración (prerrequisito)
- Base Postgres efímera para pruebas, con las migraciones reales aplicadas desde el ejecutor de F1. Opciones a verificar en M0: un Postgres local en contenedor o una base embebida compatible. Se elige la que funcione en este equipo, y se documenta.
- Cada prueba crea su propio conjunto de datos, lo usa y lo borra. Nunca toca producción.
- **Aceptación:** una prueba de integración que crea un cliente, lo busca y lo borra, corre en la base efímera; la misma prueba no encuentra ninguna credencial de producción en el entorno.
- **Nota:** las pruebas de producción acordadas en el plan maestro (F7) siguen vigentes para verificación final. M0 es para desarrollo, y evita que cada cambio dependa de producción.

### M1 — Núcleo
- `definir`, `registro`, `autorizar`, `escrituras`, `procedencia`, `errores`, `dinero`.
- Pruebas de contrato sobre dos operaciones de prueba.
- Absorbe F2 (control MCP y procedencia) y F6 (permisos unificados) del plan maestro.
- **Aceptación:** las pruebas de contrato corren sobre el registro; la matriz del chat ya no existe (grep = 0); la procedencia vive en `procedencia_asistente`.

### M2 — Portar operaciones del asistente
- Portar una por una las ~30–40 operaciones del chat y del MCP al núcleo, con sus reglas intactas.
- Cada una pasa con pruebas de integración en M0.
- **Aceptación por operación:** pruebas de contrato y de integración en verde; el resultado en base es idéntico al de la versión anterior para los mismos datos.

### M3 — Adaptadores
- Adaptadores MCP y chat sobre el registro. El bucle del chat deja de conocer operaciones concretas.
- **Aceptación:** el mismo registro sirve a las dos superficies; un cambio en una operación se refleja en ambas sin tocar adaptadores.

### M4 — Maestros declarativos y limpieza
- Especificación declarativa para clientes, productos, proveedores y cuentas, permitida por la regla B de `AGENTS.md`.
- Las cotizaciones y los movimientos se quedan definidos a mano.
- Las acciones de la interfaz que no son operaciones del asistente se migran de una en una, solo cuando tienen prueba de integración. Las que no se migran quedan documentadas como deuda.
- **Aceptación:** grep de los patrones duplicados = 0 en las operaciones migradas; ninguna acción de la interfaz cambia su comportamiento observable.

### M5 — Nombres y verificación final
- Aplicar F9 del plan maestro: nombres en español.
- Verificación final independiente, igual que F10 del plan maestro.

---

## 5. Riesgos

- **Regresión en la interfaz de producción.** Mitigado por M0: ninguna acción se migra sin prueba de integración que demuestre el mismo resultado.
- **Divergencia entre la versión nueva y la anterior durante la migración.** Mitigado por la migración de una operación a la vez, con su prueba de equivalencia.
- **Dependencia del SDK de MCP.** Mitigado por verificar su API antes de implementar, y por mantener las tres herramientas como contrato propio, independiente del SDK.
- **Costo de infraestructura de M0.** Es el único paso que no produce funcionalidad, pero sin él cualquier refactorización es una apuesta.
- **Tamaño.** Las 186 acciones no se migran todas. Solo las que el chat y el MCP necesitan, y las demás cuando se toquen por otra razón.

---

## 6. Secuencia y verificación

| Fase | Depende de | Salida verificable |
|---|---|---|
| M0 | F1 del plan maestro | pruebas de integración en base efímera |
| M1 | M0 | pruebas de contrato sobre el registro |
| M2 | M1 | operaciones portadas, cada una con prueba de integración |
| M3 | M2 | adaptadores MCP y chat sobre un solo registro |
| M4 | M3 | maestros declarativos; deuda documentada |
| M5 | M4 | nombres en español; verificación final |

Cada fase la ejecuta un sub-agente, se revisa su evidencia antes del push, y no se pasa a la siguiente sin la aceptación de la anterior.

---

## 7. Decisiones pendientes

- **Lote de movimientos (rama sin subir):** se porta en M2 como una operación más del núcleo. No se sube por separado.
- **Verificación de la API del SDK de MCP:** se hace al inicio de M3, no antes.

---

## 8. Niveles de calidad para las 186 acciones (añadido 2026-11-30)

No todas las acciones tienen que pasar por el mismo proceso. Hay tres niveles:

| Nivel | Qué incluye | Alcance | Riesgo |
|---|---|---|---|
| **N1 — transversal** | Permisos verificados contra la matriz única; cálculo de montos desde `dinero.ts`; errores tipados con código HTTP; pruebas de cobertura que comprueban que el permiso declarado existe | Las 186, con cambios pequeños en cada una | Bajo: no cambia la lógica de negocio |
| **N2 — operación** | Definición con `definir()`, ciclo de propuesta, procedencia, pruebas de contrato y de integración | Las ~40 del chat y del MCP | Medio: cambia la forma de llamar, no las reglas |
| **N3 — migración de pantalla** | Una acción de la interfaz se vuelve llamada fina a su operación | Solo cuando se toca la acción por otra razón, con prueba de integración | Alto si se hace sin prueba |

**Orden:** N1 primero, porque mejora todo sin tocar la lógica. Después N2 para las operaciones del asistente. N3 queda como deuda documentada y se paga por demanda.

**Lo que N1 resuelve de la auditoría:** la duplicación de la matriz de permisos y la falta de un único cálculo de montos. Las acciones de pantalla no necesitan el ciclo de propuesta para beneficiarse de eso.

**Criterio de aceptación de N1:** grep de cálculos de montos fuera de `dinero.ts` = 0 en acciones de escritura; grep de permisos inexistentes = 0; la prueba de cobertura falla si una acción usa un permiso que no está en la matriz.
