# Paridad ERP ↔ MCP: equipo, marketing y catálogos de espacios

Área: personas y roles (`lib/modules/equipo/personas.ts`), marketing (`lib/modules/marketing/`: portafolio, testimonios,
bitácora, atributos técnicos) y plantillas de espacio (`lib/modules/catalogo/plantillas.ts`). Operaciones MCP:
`lib/ops/entidades/equipo-catalogos.ts` (equipo, marketing y `catalogo.espacios_arquitectonicos`) y
`lib/ops/entidades/equipo-catalogos-plantillas.ts` (plantillas). Prueba: `lib/ops/__pruebas__/equipo-catalogos.integracion.ts`
(26 comprobaciones por MCP real, base efímera con migraciones reales).

Total: **40 operaciones** nuevas (equipo 9 · marketing 17 · catálogo de espacios 1 · plantillas 13).

Leyenda: **cubierta** = la IA hace lo mismo que la pantalla, con las mismas reglas · **parcial** = hace una parte o con
otra regla (se indica cuál) · **pendiente** = no está en el MCP, con el motivo · **no aplica** = lectura pública del sitio.

Reglas compartidas: `lib/data/actions/f3.ts` (personas y roles), `portafolio.ts` y `atributos-tecnicos.ts` llaman a las
mismas funciones de `lib/modules/` que las operaciones MCP. Hay una sola fuente de reglas para esas tres áreas. Las
acciones de plantillas de `core.ts` usan funciones compartidas (`lib/cotizador/plantillas-espacio`, `plantilla-items`, `plantilla-nombre`), pero conservan parte de su validación propia (nombre repetido, variantes). Pendiente unificarla.

## Personas y roles

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/f3.ts:crearPersonaAction` | `equipo.persona_crear` | cubierta | Documento único. Si ya existe, la propuesta lo rechaza y devuelve el id de la persona que lo usa. Fotos: el MCP las acepta (hasta 30, de archivos.subir con destino persona_foto) y las guarda con la misma normalización del ERP. |
| `f3.ts:actualizarPersonaAction` | `equipo.persona_actualizar` | cubierta | Pasar a un documento ajeno se rechaza; sin cambios también. Requiere buscar a la persona antes (procedencia). Fotos: la lista enviada reemplaza la anterior; una lista vacía las quita. |
| `f3.ts:desactivarPersonaAction` | `equipo.persona_desactivar` | cubierta | Baja lógica con revocación de todos sus roles activos. Desactivar dos veces se rechaza. |
| `f3.ts:reactivarPersonaAction` | `equipo.persona_reactivar` | cubierta | Solo reactiva a la persona; no devuelve los roles revocados (igual que el ERP). Reactivar dos veces se rechaza. |
| `f3.ts:asignarRolAction` | `equipo.rol_asignar` | parcial | El ERP acepta asignar a una persona desactivada y, si el rol ya está activo, devuelve el existente en silencio. El MCP rechaza ambos casos con un mensaje. |
| `f3.ts:desasignarRolAction` | `equipo.rol_desasignar` | parcial | El MCP rechaza revocar un rol que no está activo; el ERP devuelve nulo en silencio. |
| — (no hay acción de lectura de personas en `lib/data/actions/`) | `equipo.personas_buscar` · `equipo.persona_consultar` | cubierta | Nuevas para la IA. Buscar produce los ids que luego se usan para editar. Consultar devuelve también las fotos. |
| — | `equipo.roles_listar` | cubierta | Roles canónicos con su etiqueta. |

## Portafolio, testimonios y bitácora

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/portafolio.ts:crearPortafolioAction` | `marketing.portafolio_crear` | cubierta | El slug se genera (base, luego -2, -3…). Portada y galería: fotos ya subidas con archivos.subir (destino portafolio_imagen); una misma foto no puede repetirse y la galería admite hasta 30 fotos (tope del MCP). Enlaces a proyecto y variante por existencia. |
| `portafolio.ts:actualizarPortafolioAction` | `marketing.portafolio_actualizar` | cubierta | El slug no cambia nunca. Sin cambios se rechaza. La galería, si se indica, reemplaza la anterior completa (una lista vacía la vacía). La portada se cambia con una foto subida o se quita con null. Requiere una lectura reciente de la entrada (portafolio_listar). |
| `portafolio.ts:publicarPortafolioAction` | `marketing.portafolio_publicar` | cubierta | Publicar una entrada ya publicada se rechaza. |
| `portafolio.ts:despublicarPortafolioAction` | `marketing.portafolio_despublicar` | cubierta | Despublicar una entrada no publicada se rechaza. |
| `portafolio.ts:eliminarPortafolioAction` | `marketing.portafolio_eliminar` | parcial | El ERP devuelve `true` aunque la entrada ya no exista; el MCP rechaza con «ya no existe». Ninguno toca el proyecto ni la variante. |
| `lib/data/actions/lecturas-portafolio.ts:obtenerSnapshotPortafolioAction` | `marketing.portafolio_listar` | cubierta | Lista hasta el límite pedido (por defecto 10) y busca por texto. |
| `portafolio.ts:listarTestimoniosAction` | `marketing.testimonios_listar` | cubierta | Publicados y sin publicar. Busca en contenido, autor y barrio. |
| `portafolio.ts:crearTestimonioAction` | `marketing.testimonio_crear` | cubierta | Nace sin publicar. Cliente y proyecto enlazados se validan por existencia, no por procedencia. |
| `portafolio.ts:actualizarTestimonioAction` | `marketing.testimonio_actualizar` | cubierta | Sin cambios se rechaza. No cambia id ni fecha de creación (también en el módulo). |
| `portafolio.ts:publicarTestimonioAction` | `marketing.testimonio_publicar` | cubierta | Publica, aprueba y cura a la vez (regla compartida). Publicar dos veces se rechaza. |
| `portafolio.ts:despublicarTestimonioAction` | `marketing.testimonio_despublicar` | cubierta | Solo lo quita del sitio; aprobado y curado se quedan como estaban. |
| `portafolio.ts:crearBitacoraArticuloAction` | `marketing.bitacora_crear` | parcial | El MCP valida el formato del slug (minúsculas, números y guiones) y que no esté repetido. El ERP no lo valida. |
| `portafolio.ts:listarBitacoraAction` · `obtenerBitacoraPorSlugAction` | `marketing.bitacora_listar` | parcial | En el ERP solo hay lectura pública (publicados). El MCP lista publicados y borradores. |
| `portafolio.ts:obtenerPortafolioPorSlugAction` (página pública) | — | no aplica | Lectura del sitio público, solo publicados. |

## Atributos técnicos

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/atributos-tecnicos.ts:crearAtributoTecnicoAction` | `marketing.atributo_crear` | cubierta | Va al final del orden y queda visible. El tipo de espacio solo acepta códigos del catálogo. |
| `atributos-tecnicos.ts:actualizarAtributoTecnicoAction` | `marketing.atributo_actualizar` | cubierta | Sin cambios se rechaza. |
| `atributos-tecnicos.ts:eliminarAtributoTecnicoAction` | `marketing.atributo_eliminar` | cubierta | Eliminar uno que ya no existe se rechaza. |
| `atributos-tecnicos.ts:obtenerAtributosTecnicosAdminAction` | `marketing.atributos_listar` | cubierta | Todos los tipos de espacio. |
| Lectura pública del slider (`obtenerAtributosTecnicosAction`, `lib/data/actions/public.ts`) | — | no aplica | Sitio público. |

## Catálogo de espacios arquitectónicos

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/lecturas-portafolio.ts:obtenerSnapshotPortafolioAction` (lee `catalogo_espacios_arquitectonicos`) | `catalogo.espacios_arquitectonicos` | cubierta | Solo lectura. El ERP tampoco escribe esa tabla. |

## Plantillas de espacio

Las pantallas `app/erp/(modern)/catalogo/page.tsx` y `app/erp/(modern)/cotizador/[proyectoId]/page.tsx` usan estas acciones.

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `lib/data/actions/core.ts:listarPlantillasEspacioAction` | `catalogo.plantillas_listar` | cubierta | Con `soloActivas`, como la pantalla. |
| `core.ts:listarVariantesPlantillaAction` | `catalogo.plantillas_listar` | parcial | No hay filtro por familia: buscar por el nombre de la plantilla trae su familia y también nombres que lo contengan. |
| `core.ts:listarContenidoPlantillaAction` | `catalogo.plantilla_contenido` | cubierta | Grupos e ítems. El precio de un ítem de catálogo sale del producto en vivo. |
| `core.ts:crearPlantillaEspacioAction` | `catalogo.plantilla_crear` | cubierta | Nombre único, sin distinguir mayúsculas ni acentos. |
| `core.ts:crearVariantePlantillaAction` | `catalogo.plantilla_variante_crear` | cubierta | Comparte el nombre de la familia. |
| `core.ts:actualizarCabeceraPlantillaAction` | `catalogo.plantilla_cabecera_actualizar` | cubierta | Cambia el nombre de todas las variantes; un nombre ajeno se rechaza. |
| `core.ts:actualizarPlantillaEspacioAction` | `catalogo.plantilla_actualizar` | cubierta | Sin cambios se rechaza. |
| `core.ts:eliminarPlantillaVarianteAction` | `catalogo.plantilla_variante_eliminar` | cubierta | Borra ítems y grupos de la variante en la misma transacción. |
| `core.ts:eliminarPlantillaEspacioAction` | `catalogo.plantilla_variante_eliminar` | parcial | La acción del ERP borra solo la fila de la plantilla y no limpia ítems ni grupos. El MCP sí. Revisar en el ERP si la base no tiene borrado en cascada (no verificado). |
| `core.ts:crearPlantillaGrupoAction` | `catalogo.plantilla_grupo_crear` | cubierta | El padre debe ser de la misma plantilla. No se admiten ciclos. |
| `core.ts:actualizarPlantillaGrupoAction` | `catalogo.plantilla_grupo_actualizar` | cubierta | Mismas reglas de padre y ciclos. Sacar un grupo al nivel raíz es válido. |
| `core.ts:eliminarPlantillaGrupoAction` | `catalogo.plantilla_grupo_eliminar` | cubierta | Rechaza si el grupo tiene subgrupos. Los ítems quedan sin grupo. |
| `core.ts:crearPlantillaItemAction` | `catalogo.plantilla_item_crear` | cubierta | De catálogo (exige búsqueda previa de productos) o referencial (exige fuente). El precio propio solo aplica a referenciales. |
| `core.ts:actualizarPlantillaItemAction` | `catalogo.plantilla_item_actualizar` | cubierta | Valida la clase resultante (de catálogo o referencial) antes de confirmar. |
| `core.ts:eliminarPlantillaItemAction` | `catalogo.plantilla_item_eliminar` | cubierta | |
| `core.ts:guardarEspacioComoPlantillaAction` | `ficha.espacio_guardar_plantilla` | cubierta | Crea una plantilla desde un espacio de un proyecto (nombre único). La operación vive en la ficha (`ficha.md`). Verificado en `ficha.integracion.ts`, bloque 14. |
| `core.ts:materializarPlantillaAction` | `ficha.espacio_desde_plantilla` | cubierta | Aplica una plantilla a un espacio de la cotización, con sus ítems de catálogo. La operación vive en la ficha. Verificado en `ficha.integracion.ts`, bloque 14. |

## Acabados del espacio

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `core.ts:reemplazarAcabadosEspacioAction` | `ficha.espacio_acabados_fijar` | cubierta | Solo acabados que devolvió `tienda.acabados_listar`; lista vacía quita todos. La operación vive en la ficha. Verificado en `ficha.integracion.ts`, bloque 11. Los `tienda.acabado_*` son el catálogo de la tienda, otro alcance. |

## Pendientes y límites

1. **Funciones sin pantalla.** Nada en `app/` ni `components/` llama a las acciones de personas y roles (`f3.ts`). Portafolio, testimonios y atributos técnicos tienen hooks en `lib/data/queries/usePortafolioQueries.ts`, pero ninguna pantalla los usa. El MCP los expone igual.
2. **Fotos y galerías.** El MCP sube archivos con `archivos.subir` (JPEG, PNG, WebP o PDF; máximo 3 MB) y devuelve la URL. Las fotos de personas las reciben las operaciones de alta y edición (`equipo.persona_crear` y `equipo.persona_actualizar`, destino `persona_foto`). La galería del portafolio sí la reciben las operaciones de alta y edición (`marketing.portafolio_crear` y `marketing.portafolio_actualizar`). Ver `catalogo-clientes.md`.
3. **Bitácora.** El ERP solo crea y lee. El MCP lista y crea. Editar, publicar y borrar artículos no existe en ninguno de los dos (pendiente).
4. **Reglas duplicadas en plantillas.** `core.ts` conserva su propia lógica de plantillas. Las reglas nuevas viven en `lib/modules/catalogo/plantillas.ts`. Delegar `core.ts` queda pendiente porque ese archivo lo edita otro agente.
5. **Procedencia.** Tras crear un registro, la IA debe buscarlo antes de editarlo (vigencia de 60 minutos). La prueba lo comprueba.
6. **Enlaces opcionales.** Cliente, proyecto y variante en testimonios y portafolio se validan por existencia, no por procedencia.
7. **Dependencia.** Los ítems de plantilla de catálogo dependen de `catalogo.productos_buscar` (área de catálogo).
8. **Verificación.** La prueba ejecuta las operaciones MCP contra Postgres 18 efímero con migraciones reales, y pasa. Las acciones del ERP (`f3.ts`, `portafolio.ts`, `atributos-tecnicos.ts`) pasan tipos y lint, y usan las mismas funciones que la prueba. No se han ejecutado en navegador, porque requieren sesión.
9. **Límite de peticiones.** La prueba cambia de token MCP cada 40 llamadas. El límite de producción (60 por minuto y token, `lib/mcp/limites.ts`) no se tocó.

## Renders conceptuales

Imágenes conceptuales por tipo de espacio (galería pública). Estado revisado el 2026-12-19.

| Acción ERP (archivo:función) | Equivalente MCP | Estado | Nota |
|---|---|---|---|
| `renders.ts:crearRenderConceptualAction` | `marketing.render_crear` | cubierta | Dos pasos, como en el ERP: `archivos.subir` (destino `render_imagen`) y luego `marketing.render_crear` con la URL. La URL debe ser del bucket de R2 (host exacto); una URL de fuera se rechaza, y el ERP la guardaba vacía en silencio. La URL se verificó en `equipo-catalogos.integracion.ts`, sección D; la subida, en `archivos.test.ts`. |
| `renders.ts:actualizarRenderConceptualAction` | `marketing.render_actualizar` | cubierta | Cambia tipo, título, visibilidad, orden o imagen. La imagen nueva se sube con `archivos.subir` (destino `render_imagen`) o se usa una URL del bucket ya existente. Verificado en la sección D. |
| `renders.ts:eliminarRenderConceptualAction` | `marketing.render_eliminar` | cubierta | Verificado en la sección D. |
| `renders.ts:listarRendersConceptualesAction` | `marketing.renders_listar` | cubierta | Lista todos los renders, el más reciente primero (igual que el ERP). Verificado en la sección D. |
