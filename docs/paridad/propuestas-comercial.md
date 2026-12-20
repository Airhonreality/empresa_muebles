# Paridad ERP ↔ MCP — área propuestas y comercial

Fecha: 2026-12-19. Rama: `mcp-agencia-ia`. Orden del Supervisor: la IA genera, versiona y revisa la propuesta que ve el cliente, y maneja los leads, con las mismas reglas que una persona en el ERP.

## Operaciones (lib/ops/entidades/propuestas-ia.ts)

Dominios: `propuesta_publica` (Propuesta pública) y `comercial` (Comercial). Todas se exponen en `chat` y `mcp`. Las escrituras no se aplican al proponerlas: quedan pendientes y se aplican con `propuestas.confirmar`.

| Operación | Tipo | Permiso | produce / consume | Qué hace |
|---|---|---|---|---|
| `propuesta_publica.versiones` | lectura | `cotizador:leer` | produce cotizaciones | Versiones publicadas de una cotización (número, nombre, fecha) y si hay una vigente. |
| `propuesta_publica.vista_previa` | lectura | `cotizador:leer` | produce cotizaciones | Cómo quedaría la propuesta si se publicara hoy, filtrada como la ve el cliente, con su firma (total, espacios, ítems). No escribe. |
| `propuesta_publica.ver_como_cliente` | lectura | `cotizador:leer` | produce cotizaciones | Lo que ve el cliente: una versión publicada (por número) o la vigente. Sin campos internos ni tarifas por hora. |
| `propuesta_publica.comparar_versiones` | lectura | `cotizador:leer` | produce cotizaciones | Diferencias de total, espacios e ítems entre dos versiones. |
| `propuesta_publica.comparar_variantes` | lectura | `cotizador:leer` | produce cotizaciones | Diferencias entre dos espacios (variantes) de la cotización, en la vigente o en una versión. |
| `propuesta_publica.publicar` | escritura | `cotizador:escribir` | consume cotizaciones | Publica una nueva versión. Si el total cambió entre la petición y la confirmación, no publica: devuelve la propuesta a pendiente con los datos nuevos. |
| `propuesta_publica.version_eliminar` | escritura | `cotizador:escribir` | consume cotizaciones | Retira una versión que no es la vigente. |
| `comercial.tablero` | lectura | `comercial:leer` | — | Conteos: proyectos por estado, leads por etapa y transiciones permitidas. Sin datos personales. |
| `comercial.leads_buscar` | lectura | `comercial:leer` | produce leads | Busca leads por nombre, teléfono o correo, o los de un cliente. `%` y `_` se buscan tal cual. |
| `comercial.lead_de_proyecto` | lectura | `cotizador:leer` | produce leads, clientes | Lead ligado a una cotización, con su cliente. |
| `comercial.lead_cambiar_etapa` | escritura | `comercial:escribir` | consume leads | Mueve la etapa con las reglas del ERP. Un lead con contrato firmado no baja de etapa. |
| `comercial.lead_convertir_cliente` | escritura | `comercial:escribir` | consume leads | Crea el cliente desde el lead y lo enlaza. |
| `comercial.lead_asociar_cliente` | escritura | `comercial:escribir` | consume leads, clientes | Enlaza el lead a un cliente existente. |
| `comercial.lead_vincular_proyecto` | escritura | `comercial:escribir` | consume leads, clientes, cotizaciones | Enlaza el lead a un cliente y a una cotización de ese cliente. Con proyecto y sin contrato, la etapa pasa a `cotizado`; con contrato, a `contrato_firmado`. |

## Reglas compartidas (una sola escritura por entidad)

- `lib/propuesta/publicacion-servidor.ts`: construye el snapshot, publica y retira versiones. La usan las acciones de `lib/data/actions/public.ts` y las operaciones `propuesta_publica.*`. El snapshot se construye dentro de la misma transacción que la inserción de la versión.
- `lib/modules/comercial/leads-operaciones.ts`: cambia etapa, convierte y asocia leads. La usan `lib/data/actions/leads.ts` y las operaciones `comercial.lead_*`.
- `lib/data/conversion-offline.ts`: `registrarConversionOfflineDeContrato(contrato, leadId?, ex?)` acepta una transacción externa y corre en un savepoint. Un fallo de la conversión offline no aborta la operación de lead que la llama.

## Cobertura del ERP

| Acción o pantalla del ERP | Archivo:función | Operación MCP | Estado |
|---|---|---|---|
| Vista previa de la propuesta | lib/data/actions/public.ts:previsualizarPropuestaPublicaAction | `propuesta_publica.vista_previa` | Cubierta |
| Lista de versiones | public.ts:listarVersionesPropuestaAction | `propuesta_publica.versiones` | Cubierta |
| Estado de publicación | public.ts:obtenerEstadoPublicacionPropuestaAction | `propuesta_publica.versiones` (`tieneVersionPublicada`, `ultimaVersion`, `publicadaEn`) | Cubierta |
| Publicar versión | public.ts:publicarPropuestaAction | `propuesta_publica.publicar` | Cubierta. Mismo camino: `publicarVersionPropuesta` en una transacción |
| Retirar versión | public.ts:eliminarVersionPropuestaAction | `propuesta_publica.version_eliminar` | Cubierta. Mismo camino: `eliminarVersionPropuesta` |
| Versión por número (link público) | public.ts:leerVersionPublica, obtenerVersionPropuestaPorNumeroAction | `propuesta_publica.ver_como_cliente` (con `version`) | Cubierta. La acción del ERP es pública (sin sesión); la operación exige sesión y `cotizador:leer` |
| Propuesta vigente por proyecto (link público) | public.ts:obtenerPropuestaPublicaAction | `propuesta_publica.ver_como_cliente` (sin `version`) | Cubierta |
| Comparar versiones | lib/propuesta/diff-versiones.ts:compararVersiones | `propuesta_publica.comparar_versiones` | Cubierta |
| Comparar espacios (variantes) | lib/propuesta/comparar-variantes.ts:compararVariantes (usada en `app/(publico)/propuesta/[proyectoId]/EspacioPropuestaSeccion.tsx`) | `propuesta_publica.comparar_variantes` | Cubierta |
| Tablero comercial | lib/data/actions/lecturas-comercial.ts:obtenerSnapshotComercialAction | `comercial.tablero` | Cubierta como resumen de conteos. La acción del ERP no tiene consumidor en pantalla (ver `lib/auth/inventario-acciones.json`) |
| Asociar lead a cliente | lib/data/actions/leads.ts:asociarLeadAClienteAction | `comercial.lead_asociar_cliente` (sin proyecto) y `comercial.lead_vincular_proyecto` (con proyecto) | Cubierta |
| Convertir lead en cliente | leads.ts:convertirLeadEnClienteAction | `comercial.lead_convertir_cliente` | Cubierta |
| Cambiar etapa de lead | leads.ts:cambiarEtapaLeadAction | `comercial.lead_cambiar_etapa` | Cubierta |
| Lead de un proyecto | leads.ts:obtenerLeadDeProyectoAction | `comercial.lead_de_proyecto` | Cubierta |
| Buscar leads (modal de asociación) | components/negocio/asociar-conversion-modal.tsx (filtra en el navegador sobre la lista de leads) | `comercial.leads_buscar` | Cubierta. Operación nueva: el ERP no tiene acción de búsqueda y la IA la necesita para encontrar el lead |
| Alta de lead | app/actions/lead-actions.ts:submitLeadAction (formulario público, con anti-spam) | — | Pendiente: el alta solo entra por el sitio público con anti-spam. No hay alta manual en el ERP; no se abre un camino nuevo sin decisión del Supervisor |
| Riesgo de lead | lib/modules/comercial/leads.ts:evaluarRiesgoLead | — | Pendiente: ninguna pantalla la llama (solo tests). Se expone cuando una pantalla la use |
| Plantillas de propuesta | — | — | No existen en el ERP. `plantillaEspacioId` es el catálogo de espacios, no una plantilla de propuesta |
| Portafolio, testimonios, galería | public.ts:listarPortafolioPublicadosAction, listarTestimoniosPublicadosAction, obtenerGaleriaEspacioAction | — | Pendiente: contenido del sitio público, fuera de propuestas y comercial |
| Cola de conversiones offline | lib/data/conversion-offline.ts (`eventos_conversion_offline`) | — | Pendiente: la escriben los contratos y las operaciones de asociación; no hay pantalla ni operación para leerla |
| Tarifas y condiciones comerciales | lib/propuesta/condiciones-comerciales.ts, tarifas-publicas.ts | — | Pendiente: su edición pertenece a la ficha/cotizador (otra área). La propuesta ya las muestra como las ve el cliente |

## Pruebas

| Prueba | Resultado |
|---|---|
| `lib/ops/__pruebas__/propuestas-ia.integracion.ts` (MCP real, base efímera) | 24 comprobaciones ok, EXIT=0 |
| `lib/data/__pruebas__/conversion-offline.integracion.ts` | ok, EXIT=0 |
| `lib/data/__pruebas__/leads-cliente.integracion.ts` | ok, EXIT=0 |
| `lib/data/__pruebas__/cambiar-etapa-lead.integracion.ts` | ok, EXIT=0 |
| `lib/db/__pruebas__/g2-cliente-propuesta.integracion.ts` | ok, EXIT=0 |
| `lib/db/__pruebas__/dt01-manoobra.integracion.ts` | ok, EXIT=0 |
| `lib/db/__pruebas__/h4-hidratacion-propuesta.integracion.ts` | 5 comprobaciones ok, EXIT=0 |
| `lib/data/leads-cliente.test.ts`, `leads-proyecto.test.ts`, `queries/conversiones.test.ts`, `modules/comercial/leads.test.ts` | EXIT=0 (sin salida en éxito) |
| `lib/leads/lead-action-honeypot.test.ts`, `anti-spam.test.ts`, `limite-formulario.test.ts` | EXIT=0 (sin salida en éxito) |
| `lib/auth/cobertura-acciones.test.ts` | 156 acciones marcadas, 0 pendientes de decisión, EXIT=0 |
| `lib/auth/longpoll-permiso.test.ts` | 7 comprobaciones ok, EXIT=0 |
| `tsc` acotado a los 7 archivos tocados y su grafo de imports (140 archivos) | 0 errores |
| `eslint` en los 7 archivos tocados | 0 problemas |

Notas de honestidad:

- Ninguna prueba llama a `publicarPropuestaAction` ni a `eliminarVersionPropuestaAction` directamente. Sus caminos de escritura se prueban por las operaciones MCP, que llaman a las mismas funciones dentro de la misma transacción. Sus `protegerAccion` los cubre `lib/auth/cobertura-acciones.test.ts`.
- No se corrió `tsc` completo (lo corre el coordinador).
