'use server'
// Server Actions del cluster núcleo: proyectos, clientes, espacios, items, artefactos,
// catálogo, parámetros, contratos. Porta 1:1 la lógica de lib/data/mock-store.ts (73/73
// tests) a Drizzle/Postgres real. Ver plan_f10_migracion.md §3.1d.
import { eq, and, inArray, or, like, isNull } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { sanitizarUrlIndividual, sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { galeriaAGuardar } from '@/lib/imagen/galerias'

import { sanitizarCamposPersonalizados } from './mappers'
import { registrarConversionOfflineDeContrato } from '../conversion-offline'
import { crearContratoEnTx, actualizarContratoEnTx } from '../contratos-escritura'
import { generarCodigoCotizacion, prefijoCodigoFecha } from '../codigos-cotizacion'
import { generarSkuUnico } from '../skus'
import type { ResultadoCambioEstadoProyecto } from '../transiciones-proyecto'
import { exigirEstadoInicialProyecto, type DatosEdicionProyecto } from '../proyecto-edicion'
import { validarEntrada } from '@/lib/validacion/validar'
import { mensajeDocumentoDuplicado, verificarDocumentoUnicoBloqueado } from '@/lib/validacion/clientes-reglas'
import { MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN, validarPreciosProducto } from '@/lib/validacion/productos-reglas'
import { exigirDescuentoComercial } from '@/lib/validacion/descuento'
import {
  clienteCrearSchema, clienteActualizarSchema,
  plantillaCrearSchema, plantillaActualizarSchema, plantillaItemCrearSchema,
  plantillaGrupoActualizarSchema, plantillaItemActualizarSchema,
  type PlantillaGrupoActualizarInput, type PlantillaItemActualizarInput,
} from '@/lib/validacion/cotizador'
import { resolverNombrePrecioItem, validarItemPlantilla, type EntradaItemPlantilla } from '@/lib/cotizador/plantilla-items'
import { mensajeNombrePlantillaDuplicado, nombreDePlantillaDuplicado } from '@/lib/cotizador/plantilla-nombre'
import type {
  Proyecto, Cliente, EspacioVariante, ItemVariante, EspacioArtefacto,
  ProductoCatalogo, Parametro, Contrato, GrupoItem,
  EspacioVarianteAcabado, ContenedorDescriptivo,
  PlantillaEspacio, PlantillaGrupo, PlantillaItem,
  DatosContratoEdicion, DatosContratoNuevo,
} from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { cambiarEstadoProyectoEn } from '@/lib/data/cambio-estado-proyecto'
import { aplicarParametrosFinancieros } from '@/lib/cotizador/parametros-financieros'
import { crearEspacioEn, actualizarJornadasEn, actualizarEspacioEn, marcarActivaEspacioEn, duplicarEspacioEn, eliminarEspacioEn } from '@/lib/cotizador/espacios'
import { crearItemEn, actualizarItemEn, eliminarItemEn } from '@/lib/cotizador/items'
import { crearGrupoItemEn, actualizarGrupoItemEn, eliminarGrupoItemEn, duplicarGrupoEn } from '@/lib/cotizador/grupos'
import { fijarAcabadosEspacioEn } from '@/lib/cotizador/acabados'
import { crearArtefactoEn, actualizarArtefactoEn } from '@/lib/cotizador/artefactos'
import { leerDescripcionGrupoEn, actualizarDescripcionGrupoEn } from '@/lib/cotizador/descripcion-grupo'
import { guardarEspacioComoPlantillaEn, materializarPlantillaEn, insertarPlantillaEnVarianteEn } from '@/lib/cotizador/plantillas-espacio'
import { valoresNuevoProyecto, actualizarDatosProyectoEn, fijarVerificadorEn } from '@/lib/cotizador/proyectos'


export const actualizarEstadoProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarEstadoProyectoAction(id: string, estado: string): Promise<ResultadoCambioEstadoProyecto<Proyecto>> {
  // Regla única del cambio de estado (validación con la matriz + estado + historial): lib/data/cambio-estado-proyecto.ts.
  // La misma la usa el MCP (seguimiento.estado_cambiar), así la pantalla y la IA no pueden divergir.
  const resultado = await db.transaction((tx) => cambiarEstadoProyectoEn(tx, id, estado, { personaId: null }))
  return resultado as unknown as ResultadoCambioEstadoProyecto<Proyecto>
});

export const eliminarProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarProyectoAction(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [proyecto] = await tx.select().from(s.proyectos).where(eq(s.proyectos.id, id))
    if (!proyecto) return false
    // Solo se eliminan cotizaciones en estado lead (activa). Nunca las que ya
    // están en contrato ni las que tengan compromisos financieros.
    if (proyecto.estado !== 'activa') return false
    const contratosProyecto = await tx.select().from(s.contratos).where(eq(s.contratos.proyectoId, id))
    if (contratosProyecto.length > 0) return false
    const movimientos = await tx.select().from(s.movimientosFinancieros).where(eq(s.movimientosFinancieros.proyectoId, id))
    if (movimientos.length > 0) return false
    const obligaciones = await tx.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.proyectoId, id))
    if (obligaciones.length > 0) return false
    const ocs = await tx.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.proyectoId, id))
    if (ocs.length > 0) return false

    // ── Cascada de borrado (orden dependencias primero) ──
    // Contratos e hitos (defensivo: el guard ya bloquea cuando existe contrato).
    const contratoIds = contratosProyecto.map(c => c.id)
    if (contratoIds.length > 0) {
      await tx.delete(s.hitosPago).where(inArray(s.hitosPago.contratoId, contratoIds))
      await tx.delete(s.contratos).where(inArray(s.contratos.id, contratoIds))
    }

    // Garantía (hijos primero).
    await tx.delete(s.citasGarantia).where(eq(s.citasGarantia.proyectoId, id))
    await tx.delete(s.casosGarantia).where(eq(s.casosGarantia.proyectoId, id))

    // Producción.
    const moduloIds = (await tx.select({ id: s.modulos.id }).from(s.modulos).where(eq(s.modulos.proyectoId, id))).map(r => r.id)
    if (moduloIds.length > 0) {
      await tx.delete(s.reprocesos).where(inArray(s.reprocesos.moduloId, moduloIds))
      await tx.delete(s.modulosArtefactos).where(inArray(s.modulosArtefactos.moduloId, moduloIds))
      await tx.delete(s.modulos).where(inArray(s.modulos.id, moduloIds))
    }
    await tx.delete(s.reprocesos).where(eq(s.reprocesos.proyectoId, id))

    const ordenIds = (await tx.select({ id: s.ordenesTrabajo.id }).from(s.ordenesTrabajo).where(eq(s.ordenesTrabajo.proyectoId, id))).map(r => r.id)
    if (ordenIds.length > 0) {
      await tx.delete(s.tareasProduccion).where(inArray(s.tareasProduccion.ordenId, ordenIds))
      await tx.delete(s.ordenesTrabajo).where(inArray(s.ordenesTrabajo.id, ordenIds))
    }
    await tx.delete(s.citacionesCalidad).where(eq(s.citacionesCalidad.proyectoId, id))
    await tx.delete(s.instalaciones).where(eq(s.instalaciones.proyectoId, id))
    await tx.delete(s.actasEntrega).where(eq(s.actasEntrega.proyectoId, id))
    await tx.delete(s.estimaciones).where(eq(s.estimaciones.proyectoId, id))

    // Desarrollo / schema / control (hijos primero).
    const schemaIds = (await tx.select({ id: s.schemasProyecto.id }).from(s.schemasProyecto).where(eq(s.schemasProyecto.proyectoId, id))).map(r => r.id)
    if (schemaIds.length > 0) {
      await tx.delete(s.bomMaterial).where(inArray(s.bomMaterial.schemaId, schemaIds))
      await tx.delete(s.schemasProyecto).where(inArray(s.schemasProyecto.id, schemaIds))
    }
    await tx.delete(s.verificaciones).where(eq(s.verificaciones.proyectoId, id))
    await tx.delete(s.retomas).where(eq(s.retomas.proyectoId, id))
    await tx.delete(s.cambiosContrato).where(eq(s.cambiosContrato.proyectoId, id))

    // Cronograma y control (hijos primero).
    const cronogramaIds = (await tx.select({ id: s.cronogramas.id }).from(s.cronogramas).where(eq(s.cronogramas.proyectoId, id))).map(r => r.id)
    if (cronogramaIds.length > 0) {
      await tx.delete(s.cronogramaEtapas).where(inArray(s.cronogramaEtapas.cronogramaId, cronogramaIds))
      await tx.delete(s.cronogramas).where(inArray(s.cronogramas.id, cronogramaIds))
    }
    await tx.delete(s.desfasesCronograma).where(eq(s.desfasesCronograma.proyectoId, id))
    await tx.delete(s.checksProduccion).where(eq(s.checksProduccion.proyectoId, id))
    await tx.delete(s.novedadesCriticas).where(eq(s.novedadesCriticas.proyectoId, id))
    await tx.delete(s.comunicacionesProgreso).where(eq(s.comunicacionesProgreso.proyectoId, id))

    // Contenido y referencias.
    await tx.delete(s.documentosProyecto).where(eq(s.documentosProyecto.proyectoId, id))
    await tx.delete(s.portafolio).where(eq(s.portafolio.proyectoId, id))
    await tx.delete(s.testimonios).where(eq(s.testimonios.proyectoId, id))
    await tx.update(s.bitacoraArticulos).set({ proyectoRelacionadoId: null }).where(eq(s.bitacoraArticulos.proyectoRelacionadoId, id))
    await tx.update(s.pedidosWeb).set({ proyectoId: null }).where(eq(s.pedidosWeb.proyectoId, id))
    await tx.update(s.productosCatalogo).set({ proyectoOrigenId: null }).where(eq(s.productosCatalogo.proyectoOrigenId, id))

    // Espacios (hijos primero — el portafolio ya se borró arriba).
    const espacioIds = (await tx.select({ id: s.espacioVariantes.id }).from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, id))).map(r => r.id)
    if (espacioIds.length > 0) {
      await tx.delete(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, espacioIds))
      await tx.delete(s.espaciosArtefactos).where(inArray(s.espaciosArtefactos.espacioVarianteId, espacioIds))
      await tx.delete(s.espacioVariantes).where(inArray(s.espacioVariantes.id, espacioIds))
    }

    // Historial, auditoría y lineage.
    await tx.delete(s.proyectosEstadosHistorial).where(eq(s.proyectosEstadosHistorial.proyectoId, id))
    await tx.delete(s.eventos).where(or(
      eq(s.eventos.proyectoId, id),
      and(eq(s.eventos.entidad, 'proyecto'), eq(s.eventos.entidadId, id)),
    ))
    await tx.delete(s.procedencia).where(or(
      and(eq(s.procedencia.hijoEntidad, 'proyecto'), eq(s.procedencia.hijoId, id)),
      and(eq(s.procedencia.padreEntidad, 'proyecto'), eq(s.procedencia.padreId, id)),
    ))

    await tx.delete(s.proyectos).where(eq(s.proyectos.id, id))
    return true
  })
});

export const actualizarParametrosFinancierosAction = protegerAccion({ permiso: "finanzas:escribir" }, async function actualizarParametrosFinancierosAction(
  id: string,
  partial: Partial<Pick<Proyecto, 'aplicaIva' | 'porcentajeIva' | 'garantiaAnios' | 'costosOperativos' | 'imprevistosInstalacion' | 'descuentoComercial' | 'ajusteArbitrario'>>
): Promise<Proyecto | null> {
  // Import dinámico: el módulo de sesión exige SESSION_SECRET al cargarse, y no debe bloquear
  // la carga de este módulo en tests ni en contextos sin sesión. Regla: lib/cotizador/parametros-financieros.ts.
  const sesion = await import('@/lib/auth/session')
    .then((m) => m.getErpSession())
    .catch(() => null)
  return db.transaction((tx) => aplicarParametrosFinancieros(tx, id, partial, { usuarioId: sesion?.usuarioId ?? null, rol: sesion?.rol ?? null }))
});

export const actualizarVerificadorAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarVerificadorAction(id: string, verificadorId: string): Promise<Proyecto | null> {
  // La regla y la escritura viven en fijarVerificadorEn (lib/cotizador/proyectos.ts): el ERP y el MCP comparten una sola.
  return fijarVerificadorEn(db, id, verificadorId)
});

// t-143: edición de datos maestros de la cotización. Solo escribe los campos de la lista blanca
// (CAMPOS_EDITABLES_PROYECTO, lib/data/proyecto-edicion.ts). Cualquier otra clave con valor se
// rechaza con error: el estado sale por actualizarEstadoProyectoAction y los montos/IVA por
// actualizarParametrosFinancierosAction.
export const actualizarProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarProyectoAction(
  id: string,
  partial: DatosEdicionProyecto,
): Promise<Proyecto | null> {
  return actualizarDatosProyectoEn(db, id, partial)
});

export const crearProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearProyectoAction(
  data: Omit<Partial<Proyecto>, 'estado'> & { nombreProyecto: string },
): Promise<Proyecto> {
  // El estado inicial lo fija el servidor ('activa'); la entrada no lo lleva (ver exigirEstadoInicialProyecto).
  exigirEstadoInicialProyecto((data as { estado?: unknown }).estado)
  // Descuento comercial: porcentaje 0-100 (lib/validacion/descuento.ts). Se valida ANTES de generar
  // código o insertar: una entrada inválida no deja ninguna fila.
  const descuentoComercial = exigirDescuentoComercial(data.descuentoComercial ?? '0')
  // id opcional generado en el cliente (crypto.randomUUID()) para creación optimista (piloto
  // 2026-08-20, plan "optimistic create"): si no viene, Postgres sigue usando defaultRandom()
  // igual que antes. onConflictDoNothing hace que un reintento con el mismo id (retry de red,
  // o un doble-submit que se coló pese a usePendingGuard) sea idempotente en vez de duplicar.
  //
  // t-150: el codigo COT-AAAA-MM-DD-NN se genera SIEMPRE en el server (nunca acepta el del
  // cliente). Cuenta las cotizaciones del día (prefijo COT-AAAA-MM-DD) + 1 como secuencia.
  // Como dos creaciones simultáneas podrían calcular el mismo número, el insert se reintenta
  // unas veces si choca con la constraint única (código error Postgres 23505).
  for (let intento = 0; intento < 5; intento++) {
    const codigo = await siguienteCodigoCotizacion()
    try {
      const [nuevo] = await db.insert(s.proyectos).values(valoresNuevoProyecto(codigo, data, descuentoComercial)).onConflictDoNothing({ target: s.proyectos.id }).returning()

      if (!nuevo) {
        if (!data.id) throw new Error('crearProyectoAction: conflicto de id sin id de entrada')
        const [existente] = await db.select().from(s.proyectos).where(eq(s.proyectos.id, data.id))
        if (existente) return existente as unknown as Proyecto
        throw new Error('crearProyectoAction: conflicto de id sin fila existente')
      }
      return nuevo as unknown as Proyecto
    } catch (err) {
      // Violación de la constraint única del codigo (código con el que se generó ya tomado por
      // otra creación simultánea): reintentar con la secuencia siguiente.
      if (err instanceof Error && /23505/.test(err.message)) continue
      throw err
    }
  }
  throw new Error('crearProyectoAction: no se pudo asignar un codigo único tras 5 intentos')
});

/** t-150: cuenta las cotizaciones de HOY (prefijo `COT-AAAA-MM-DD`) y devuelve la siguiente secuencia. */
async function siguienteCodigoCotizacion(): Promise<string> {
  const hoy = new Date()
  const prefijo = prefijoCodigoFecha(hoy)
  const rows = await db.select({ codigo: s.proyectos.codigo }).from(s.proyectos).where(like(s.proyectos.codigo, `${prefijo}%`))
  return generarCodigoCotizacion(hoy, rows.length + 1)
}


export const crearClienteAction = protegerAccion({ permiso: "clientes:escribir" }, async function crearClienteAction(data: Partial<Cliente> & { nombre: string }): Promise<Cliente> {
  const validado = validarEntrada(clienteCrearSchema, data)
  return db.transaction(async (tx) => {
    // D3: documento único (misma regla que el MCP). Se comprueba dentro de la transacción, antes del insert.
    if (validado.documento) {
      const existente = await verificarDocumentoUnicoBloqueado(tx, validado.documento)
      if (existente) throw new Error(mensajeDocumentoDuplicado(existente))
    }
    const [nuevo] = await tx.insert(s.clientes).values({
      nombre: validado.nombre,
      documento: validado.documento ?? null,
      telefono: validado.telefono ?? null,
      email: validado.email ?? null,
      domicilio: validado.domicilio ?? null,
    }).returning()
    return nuevo as unknown as Cliente
  })
});

// t-143: edición de datos maestros del cliente. Actualiza solo los campos pasados
// (partial); no se puede cambiar el id.
export const actualizarClienteAction = protegerAccion({ permiso: "clientes:escribir" }, async function actualizarClienteAction(
  id: string,
  partial: Partial<Omit<Cliente, 'id'>>
): Promise<Cliente | null> {
  const validado = validarEntrada(clienteActualizarSchema, partial)
  return db.transaction(async (tx) => {
    // D3: si cambia el documento, no puede coincidir con el de otro cliente (el propio se excluye).
    if (validado.documento) {
      const existente = await verificarDocumentoUnicoBloqueado(tx, validado.documento, id)
      if (existente) throw new Error(mensajeDocumentoDuplicado(existente))
    }
    const [actualizado] = await tx.update(s.clientes)
      .set({ ...validado, updatedAt: new Date().toISOString() })
      .where(eq(s.clientes.id, id)).returning()
    return (actualizado as unknown as Cliente) ?? null
  })
});

export const crearEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearEspacioAction(data: Partial<EspacioVariante> & { proyectoId: string; nombreEspacio: string }): Promise<EspacioVariante> {
  return db.transaction((tx) => crearEspacioEn(tx, data));
});

export const actualizarJornadasAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarJornadasAction(
  id: string,
  jornadas: { jornadasDesarrolloTecnico: string; jornadasEnsamblajeTaller: string; jornadasInstalacionObra: string }
): Promise<EspacioVariante | null> {
  return actualizarJornadasEn(db, id, jornadas);
});

export const actualizarEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarEspacioAction(
  id: string,
  partial: Partial<Pick<EspacioVariante, 'nombreEspacio' | 'nombreVariante' | 'tipoEspacio' | 'descripcion' | 'activa' | 'visibleEnPropuestaPublica' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia' | 'imagenesEspacio' | 'imagenesDisenio' | 'imagenesReferencia'>>
): Promise<EspacioVariante | null> {
  return db.transaction((tx) => actualizarEspacioEn(tx, id, partial));
});

export const duplicarEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function duplicarEspacioAction(id: string, opciones: { vacio: boolean; nuevoNombreEspacio?: string }): Promise<EspacioVariante | null> {
  return db.transaction((tx) => duplicarEspacioEn(tx, id, opciones));
});

export const marcarActivaEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function marcarActivaEspacioAction(id: string): Promise<EspacioVariante | null> {
  return db.transaction((tx) => marcarActivaEspacioEn(tx, id));
});

export const crearItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearItemAction(data: Partial<ItemVariante> & { varianteId: string; catalogoId: string | null; cantidad: string }): Promise<ItemVariante> {
  return crearItemEn(db, data);
});

export const actualizarItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarItemAction(
  id: string,
  partial: Partial<Pick<ItemVariante, 'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'anulado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'comentario' | 'grupoItemId' | 'fotoUrl' | 'marca' | 'referencia' | 'color' | 'dimensiones' | 'acabado' | 'espesor' | 'camposPersonalizados' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra'>>
): Promise<ItemVariante | null> {
  return db.transaction((tx) => actualizarItemEn(tx, id, partial));
});

export const eliminarItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarItemAction(id: string): Promise<boolean> {
  return db.transaction((tx) => eliminarItemEn(tx, id));
});

// --- Grupos de ítems de cotización (t-157, 2026-09-10) — árbol Espacio → Grupo → Subgrupo →
// Ítems. Tabla NUEVA y SEPARADA de `modulos` (producción) — ver comentario de GrupoItem en
// contracts.ts y de gruposItem en lib/db/schema.ts.

export const crearGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearGrupoItemAction(espacioVarianteId: string, nombre: string, padreId: string | null = null): Promise<GrupoItem> {
  return db.transaction((tx) => crearGrupoItemEn(tx, espacioVarianteId, nombre, padreId));
});

export const actualizarGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarGrupoItemAction(
  id: string,
  cambios: Partial<Pick<GrupoItem, 'nombre' | 'padreId' | 'orden' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra' | 'estado'>>
): Promise<GrupoItem | null> {
  return db.transaction((tx) => actualizarGrupoItemEn(tx, id, cambios));
});

/**
 * Decisión de diseño (t-157): bloquea con `false` si el grupo tiene subgrupos hijos (evita
 * huérfanos recursivos silenciosos). Si no tiene subgrupos pero sí ítems asignados
 * directamente, los reasigna a "sin grupo" (`grupoItemId = null`) antes de borrar — la
 * agrupación es opcional, así que perder el grupo nunca debe perder el ítem.
 */
export const eliminarGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarGrupoItemAction(id: string): Promise<boolean> {
  return db.transaction((tx) => eliminarGrupoItemEn(tx, id));
});

/**
 * Duplicar un grupo completo (copia nombre, jornadas, contenedor descriptivo e items).
 * El grupo se inserta con orden = max(orden) + 1 y siempre en estado 'temporal'.
 * Los items copiados reciben nuevos ids automáticos.
 */
export const duplicarGrupoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function duplicarGrupoAction(grupoId: string): Promise<GrupoItem | null> {
  // Regla única en lib/cotizador/grupos.ts (duplicarGrupoEn): la misma usa el MCP (ficha.grupo_duplicar).
  return db.transaction((tx) => duplicarGrupoEn(tx, grupoId))
});

// --- Acabados asociados a un espacio de cotización (t-172, 2026-09-30) ---
// Puente INSTANCIA con texto libre de destino ("fachadas módulo X", "mesón de isla"),
// reemplaza a espacio_variantes.colores (jsonb). Tabla NUEVA y SEPARADA de `modulos`
// (producción) — ver comentario de EspacioVarianteAcabado en contracts.ts.

/**
 * Reemplazo completo (mismo patrón que el plan de pagos de contratos, t-166): se borra la
 * asociación anterior del espacio y se reinserta la nueva con `orden` reasignado — quitar un
 * acabado del medio no deja huecos en la numeración.
 */
export const reemplazarAcabadosEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function reemplazarAcabadosEspacioAction(
  espacioVarianteId: string,
  items: { acabadoId: string; descripcionUso: string }[],
): Promise<EspacioVarianteAcabado[]> {
  // Regla única en lib/cotizador/acabados.ts (fijarAcabadosEspacioEn): la misma usa el MCP (ficha.espacio_acabados_fijar).
  return db.transaction((tx) => fijarAcabadosEspacioEn(tx, espacioVarianteId, items))
});


/**
 * ZN-003 · P3: elimina una variante con Clean Delete protegido por Guardia de
 * Integridad. En una sola transacción:
 *  1. Verifica si algún ítem de la variante tiene BOM en `bom_material`
 *     (`itemVarianteId` apuntando a esos ítems) o si la variante tiene módulos
 *     propios en `modulos` (`espacioVarianteId`). Si existe alguna fila, LANZA
 *     `VarianteNoEliminableError` (variante ya entró a producción) y la
 *     transacción no toca nada.
 *  2. Si la guardia pasa (cotizaciones comerciales / variantes de comparación),
 *     hace cascada transaccional: borra `espacios_artefactos`, luego
 *     `items_variante` de esa variante, y por último `espacio_variantes`.
 * @returns true si la fila de `espacio_variantes` existía y fue eliminada.
 */
export const eliminarEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarEspacioAction(id: string): Promise<boolean> {
  return db.transaction((tx) => eliminarEspacioEn(tx, id));
});

export const crearArtefactoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearArtefactoAction(data: Partial<EspacioArtefacto> & { espacioVarianteId: string; categoria: EspacioArtefacto['categoria'] }): Promise<EspacioArtefacto> {
  // Regla única en lib/cotizador/artefactos.ts (crearArtefactoEn): la misma usa el MCP (ficha.artefacto_crear).
  return crearArtefactoEn(db, data)
});

export const actualizarArtefactoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarArtefactoAction(
  id: string,
  partial: Partial<Pick<EspacioArtefacto, 'dimensionesMm' | 'tipoSpecifique' | 'ubicacion' | 'descripcion' | 'fotoUrls' | 'archivosUrls'>>
): Promise<EspacioArtefacto | null> {
  // Regla única en lib/cotizador/artefactos.ts (actualizarArtefactoEn): la misma usa el MCP (ficha.artefacto_actualizar).
  return actualizarArtefactoEn(db, id, partial)
});

export const crearProductoCatalogoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function crearProductoCatalogoAction(data: Partial<Omit<ProductoCatalogo, 'id' | 'sku' | 'createdAt'>> & { descripcion: string; unidadMedida: string }): Promise<ProductoCatalogo | null> {
  return db.transaction(async (tx) => {
    // t-165: SKU autogenerado server-side (abreviatura descripción + YYMMDD + sufijo ante
    // colisión) contra los skus ya existentes — nunca lo manda el cliente.
    const existentes = await tx.select({ sku: s.productosCatalogo.sku }).from(s.productosCatalogo)
    const sku = generarSkuUnico(data.descripcion, new Date(), existentes.map((r) => r.sku))
    const precioDirecto = data.precioDirecto ?? null
    const precioPublico = data.precioPublico ?? null
    const stockActual = data.stockActual ?? 0
    // D2: reglas de precio y stock compartidas con el MCP (lib/validacion/productos-reglas.ts).
    if (validarPreciosProducto({ precioPublico, precioDirecto, stock: stockActual })) return null
    const publicadoWeb = data.publicadoWeb ?? false
    const imagenUrl = sanitizarUrlIndividual(data.imagenUrl)
    const galeriaImagenesUrl = galeriaAGuardar(data.galeriaImagenesUrl)
    const camposPersonalizados = sanitizarCamposPersonalizados(data.camposPersonalizados)
    // Ficha técnica: solo URLs de R2 (ley R2) — las sube el FilePicker al bucket.
    const fichaTecnicaUrls = sanitizarUrlsFotos(data.fichaTecnicaUrls, { permitirExternas: false }) ?? []
    // R5 (t-139): publicar exige precioPublico + (imagenUrl OR galería no vacía). Error explícito, no null mudo.
    if (publicadoWeb && (!precioPublico || !(imagenUrl || galeriaImagenesUrl.length > 0))) throw new Error(MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN)
    const [nuevo] = await tx.insert(s.productosCatalogo).values({
      sku, descripcion: data.descripcion, tipo: data.tipo ?? null, unidadMedida: data.unidadMedida,
      precioDirecto, precioPublico, stockActual, proveedorId: data.proveedorId ?? null, imagenUrl, galeriaImagenesUrl,
      camposPersonalizados, fichaTecnicaUrls,
      modelo3dUrl: data.modelo3dUrl ?? null, categoriaComercial: data.categoriaComercial ?? null,
      publicadoWeb, proyectoOrigenId: data.proyectoOrigenId ?? null, anulado: false,
    }).returning()
    return nuevo as unknown as ProductoCatalogo
  })
});

export const actualizarProductoCatalogoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function actualizarProductoCatalogoAction(id: string, partial: Partial<Omit<ProductoCatalogo, 'id' | 'sku' | 'createdAt'>>): Promise<ProductoCatalogo | null> {
  return db.transaction(async (tx) => {
    const [actual] = await tx.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, id))
    if (!actual) return null
    // t-165: SKU inmutable tras la creación — el estado final y el .set() fuerzan el sku original.
    const actualizado = { ...actual, ...partial, sku: actual.sku }
    // Sanitización efectiva: el .set() final usa setData (no el partial crudo) para que la
    // ley R2 / URLs externas no se puedan colar por el spread (bug latent corregido 2026-09-17).
    const setData: Partial<typeof actualizado> = { ...partial, sku: actualizado.sku, updatedAt: new Date().toISOString() }
    if (partial.imagenUrl !== undefined) {
      setData.imagenUrl = sanitizarUrlIndividual(partial.imagenUrl)
      actualizado.imagenUrl = setData.imagenUrl
    }
    if (partial.galeriaImagenesUrl !== undefined) {
      setData.galeriaImagenesUrl = galeriaAGuardar(partial.galeriaImagenesUrl)
      actualizado.galeriaImagenesUrl = setData.galeriaImagenesUrl
    }
    if (partial.camposPersonalizados !== undefined) {
      setData.camposPersonalizados = sanitizarCamposPersonalizados(partial.camposPersonalizados)
      actualizado.camposPersonalizados = setData.camposPersonalizados
    }
    if (partial.fichaTecnicaUrls !== undefined) {
      setData.fichaTecnicaUrls = sanitizarUrlsFotos(partial.fichaTecnicaUrls, { permitirExternas: false }) ?? []
      actualizado.fichaTecnicaUrls = setData.fichaTecnicaUrls
    }
    // D2: solo se valida si el parche toca precio o stock (un producto legado no bloquea ediciones de nombre).
    const tocaPrecios = partial.precioPublico !== undefined || partial.precioDirecto !== undefined || partial.stockActual !== undefined
    if (tocaPrecios && validarPreciosProducto({
      precioPublico: actualizado.precioPublico,
      precioDirecto: actualizado.precioDirecto,
      stock: actualizado.stockActual ?? 0,
    })) return null
    const galeriaLen = Array.isArray(actualizado.galeriaImagenesUrl) ? actualizado.galeriaImagenesUrl.length : 0
    // R5 (t-139): misma regla que en el alta; error explícito, no null mudo.
    if (actualizado.publicadoWeb && (!actualizado.precioPublico || !(actualizado.imagenUrl || galeriaLen > 0))) throw new Error(MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN)
    const [row] = await tx.update(s.productosCatalogo).set(setData).where(eq(s.productosCatalogo.id, id)).returning()
    return row as unknown as ProductoCatalogo
  })
});

export const eliminarProductoCatalogoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function eliminarProductoCatalogoAction(id: string): Promise<boolean> {
  const [actualizado] = await db.update(s.productosCatalogo).set({ anulado: true, updatedAt: new Date().toISOString() }).where(eq(s.productosCatalogo.id, id)).returning()
  return Boolean(actualizado)
});

export const actualizarParametroAction = protegerAccion({ permiso: "sistema:escribir" }, async function actualizarParametroAction(clave: string, datos: Partial<Parametro>): Promise<void> {
  const [actual] = await db.select().from(s.parametros).where(eq(s.parametros.clave, clave))
  if (actual) {
    await db.update(s.parametros).set({ ...datos, updatedAt: new Date().toISOString() }).where(eq(s.parametros.clave, clave))
  } else {
    await db.insert(s.parametros).values({
      clave, grupo: datos.grupo ?? 'finanzas', tipo: datos.tipo ?? 'texto',
      valorNumeric: datos.valorNumeric ?? null, valorTexto: datos.valorTexto ?? null, valorBooleano: datos.valorBooleano ?? null,
      unidad: datos.unidad ?? null, descripcion: datos.descripcion ?? `Parámetro ${clave} (generado automáticamente)`,
    })
  }
});

// Contrato del proyecto: la regla de guardado vive en lib/data/contratos-escritura.ts (la comparten el ERP y el MCP).
export const crearContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function crearContratoAction(data: DatosContratoNuevo): Promise<Contrato> {
  const nuevo = await db.transaction((tx) => crearContratoEnTx(tx, data))
  await registrarConversionOfflineDeContrato(nuevo)
  return nuevo as unknown as Contrato
});

/**
 * t-166: edita un contrato ya existente. Contrato y hitos se escriben en la misma transacción (ver
 * actualizarContratoEnTx). Devuelve `null` si el id no existe.
 */
export const actualizarContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function actualizarContratoAction(
  id: string,
  data: DatosContratoEdicion,
): Promise<Contrato | null> {
  const actualizado = await db.transaction((tx) => actualizarContratoEnTx(tx, id, data))
  // t-188: la cola es idempotente, así que re-editar el contrato no duplica el evento.
  if (actualizado) await registrarConversionOfflineDeContrato(actualizado)
  return actualizado as unknown as Contrato | null
});

// ── F-08-ext · Modo Presentación Comercial — Server Action (ZN-004) ──────
/**
 * Crea una nota de reunión vinculada a un proyecto.
 * Append-only: las notas no se editan ni se eliminan (audit trail comercial).
 */
export const crearNotaReunionAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearNotaReunionAction(data: {
  proyectoId: string
  espacioVarianteId?: string | null
  categoria: import('@/lib/data/contracts').CategoriaNotaReunion
  contenido: string
  creadoPor?: string | null
}): Promise<import('@/lib/data/contracts').NotaReunion> {
  const [nota] = await db
    .insert(s.notasReunion)
    .values({
      proyectoId: data.proyectoId,
      espacioVarianteId: data.espacioVarianteId ?? null,
      categoria: data.categoria,
      contenido: data.contenido.trim(),
      creadoPor: data.creadoPor ?? null,
    })
    .returning()
  return nota as unknown as import('@/lib/data/contracts').NotaReunion
});

// ── Fase 3.2 (2026-10-29) · Contenedores descriptivos con fotos ────────────
/**
 * Actualiza un contenedor descriptivo asociado a un grupo de items.
 * Sanitiza URLs de fotos automáticamente (R2 whitelist).
 */
/** Lee el contenedor descriptivo de un grupo (descripción + fotos). Devuelve null si el
 *  grupo todavía no tiene contenedor — el editor de descripción lo trata como texto vacío. */
export const obtenerContenedorDescriptivoGrupoAction = protegerAccion({ permiso: "proyectos:leer" }, async function obtenerContenedorDescriptivoGrupoAction(
  grupoItemId: string
): Promise<ContenedorDescriptivo | null> {
  // Regla única en lib/cotizador/descripcion-grupo.ts (leerDescripcionGrupoEn): la misma usa el MCP (ficha.grupo_descripcion_consultar).
  return leerDescripcionGrupoEn(db, grupoItemId)
});

export const actualizarContenedorDescriptivoGrupoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarContenedorDescriptivoGrupoAction(
  grupoItemId: string,
  cambios: Partial<Pick<import('@/lib/data/contracts').ContenedorDescriptivo, 'descripcion' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia'>>
): Promise<import('@/lib/data/contracts').ContenedorDescriptivo | null> {
  // Regla única en lib/cotizador/descripcion-grupo.ts (actualizarDescripcionGrupoEn): la misma usa el MCP (ficha.grupo_descripcion_actualizar).
  return db.transaction((tx) => actualizarDescripcionGrupoEn(tx, grupoItemId, cambios))
});

// ════════════════════════════════════════════════════════════════════════════════
// Solución 1 — Patrón Prototipo: Server Actions de Plantillas de Espacio
// ════════════════════════════════════════════════════════════════════════════════

/** CRUD de plantillas de espacio (clase/blueprint del catálogo). */
/** Plantilla nueva: el nombre no puede repetir el de otra plantilla (H3). Las plantillas no se fusionan. */
export const crearPlantillaEspacioAction = protegerAccion({ permiso: "catalogo:escribir" }, async function crearPlantillaEspacioAction(data: Partial<PlantillaEspacio> & { nombre: string }): Promise<PlantillaEspacio> {
  const validado = validarEntrada(plantillaCrearSchema, data)
  const existentes = await db.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
  if (nombreDePlantillaDuplicado(validado.nombre, existentes.map((e) => e.nombre))) {
    throw new Error(mensajeNombrePlantillaDuplicado(validado.nombre))
  }
  return crearVariantePlantillaAction(data)
});

/** Alta de una variante de una plantilla existente: lleva el mismo nombre que la plantilla, así que no
 *  verifica nombre repetido (repetirlo es lo que la hace variante). Usar crearPlantillaEspacioAction para plantillas nuevas. */
export const crearVariantePlantillaAction = protegerAccion({ permiso: "catalogo:escribir" }, async function crearVariantePlantillaAction(data: Partial<PlantillaEspacio> & { nombre: string }): Promise<PlantillaEspacio> {
  const validado = validarEntrada(plantillaCrearSchema, data)
  const [nuevo] = await db.insert(s.plantillasEspacio).values({
    id: validado.id,
    nombre: validado.nombre,
    nombreVariante: validado.nombreVariante ?? 'Inicial',
    tipoEspacio: validado.tipoEspacio,
    descripcion: validado.descripcion ?? null,
    icono: validado.icono ?? null,
    orden: validado.orden ?? 0,
    activa: validado.activa ?? true,
    jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
    jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
    jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
  }).returning()
  return nuevo as unknown as PlantillaEspacio
});


/** Cabecera de plantilla: el nombre agrupa las variantes, así que se escribe en todas las filas en una transacción. */
export const actualizarCabeceraPlantillaAction = protegerAccion({ permiso: "catalogo:escribir" }, async function actualizarCabeceraPlantillaAction(
  plantillaEspacioId: string,
  cabecera: { nombre: string; tipoEspacio: string },
): Promise<PlantillaEspacio[]> {
  const validado = validarEntrada(plantillaActualizarSchema, cabecera)
  return db.transaction(async (tx) => {
    const [origen] = await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaEspacioId))
    if (!origen) return []
    // Otra plantilla no puede quedar con este nombre (H3). Las filas propias (origen.nombre) no cuentan.
    const nombreNuevo = validado.nombre ?? cabecera.nombre
    const existentes = await tx.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
    if (nombreDePlantillaDuplicado(nombreNuevo, existentes.map((e) => e.nombre), origen.nombre)) {
      throw new Error(mensajeNombrePlantillaDuplicado(nombreNuevo))
    }
    const actualizadas = await tx.update(s.plantillasEspacio)
      .set({ nombre: validado.nombre, tipoEspacio: validado.tipoEspacio, updatedAt: new Date().toISOString() })
      .where(eq(s.plantillasEspacio.nombre, origen.nombre))
      .returning()
    return actualizadas as unknown as PlantillaEspacio[]
  })
});

export const eliminarPlantillaEspacioAction = protegerAccion({ permiso: "catalogo:escribir" }, async function eliminarPlantillaEspacioAction(id: string): Promise<boolean> {
  const eliminados = await db.delete(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id)).returning({ id: s.plantillasEspacio.id })
  return eliminados.length > 0
});

export const listarPlantillasEspacioAction = protegerAccion({ permiso: "catalogo:leer" }, async function listarPlantillasEspacioAction(): Promise<PlantillaEspacio[]> {
  const rows = await db.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.activa, true))
  return rows as unknown as PlantillaEspacio[]
});

/** Variantes de una plantilla = filas de plantillas_espacio con el mismo `nombre` (igual que
 *  espacio_variantes agrupa por nombre_espacio). La fila de referencia va primero. */
export const listarVariantesPlantillaAction = protegerAccion({ permiso: "catalogo:leer" }, async function listarVariantesPlantillaAction(plantillaEspacioId: string): Promise<PlantillaEspacio[]> {
  const [origen] = await db.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaEspacioId))
  if (!origen) return []
  const rows = await db.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.nombre, origen.nombre))
  return (rows as unknown as PlantillaEspacio[]).sort((a, b) => {
    if (a.id === origen.id) return -1
    if (b.id === origen.id) return 1
    return (a.nombreVariante ?? '').localeCompare(b.nombreVariante ?? '')
  })
});

export const crearPlantillaGrupoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function crearPlantillaGrupoAction(plantillaEspacioId: string, nombre: string, padreId: string | null = null): Promise<PlantillaGrupo> {
  return db.transaction(async (tx) => {
    if (padreId) await exigirGrupoDePlantilla(tx, padreId, plantillaEspacioId, 'El grupo padre no pertenece a esta plantilla')
    const hermanos = await tx.select().from(s.plantillaGrupos).where(
      padreId
        ? and(eq(s.plantillaGrupos.plantillaEspacioId, plantillaEspacioId), eq(s.plantillaGrupos.padreId, padreId))
        : and(eq(s.plantillaGrupos.plantillaEspacioId, plantillaEspacioId), isNull(s.plantillaGrupos.padreId))
    )
    const [nuevo] = await tx.insert(s.plantillaGrupos).values({
      plantillaEspacioId,
      nombre,
      padreId,
      orden: hermanos.length,
    }).returning()
    return nuevo as unknown as PlantillaGrupo
  })
});

export const crearPlantillaItemAction = protegerAccion({ permiso: "catalogo:escribir" }, async function crearPlantillaItemAction(
  plantillaEspacioId: string,
  plantillaGrupoId: string | null,
  data: { nombrePersonalizado: string; catalogoId?: string | null; cantidad?: string; precioUnitario?: string; esReferencial?: boolean; fuenteReferencial?: 'electrodomestico' | 'obra_civil' | 'servicio_tercero' | 'otro' | null; grupoReferencial?: string | null; orden?: number }
): Promise<PlantillaItem> {
  return db.transaction(async (tx) => {
    const validado = validarEntrada(plantillaItemCrearSchema, {
      plantillaEspacioId,
      plantillaGrupoId,
      catalogoId: data.catalogoId ?? null,
      nombrePersonalizado: data.nombrePersonalizado,
      cantidad: data.cantidad ?? '1',
      precioUnitario: data.precioUnitario ?? '0',
      esReferencial: data.esReferencial ?? false,
      fuenteReferencial: data.fuenteReferencial ?? null,
      grupoReferencial: data.grupoReferencial ?? null,
      orden: data.orden,
    })
    const catalogoId = validado.catalogoId?.trim() || null
    const esReferencial = validado.esReferencial ?? false
    const fuenteReferencial = validado.fuenteReferencial ?? null
    exigirItemPlantillaValido({ catalogoId, esReferencial, fuenteReferencial })
    if (validado.plantillaGrupoId) {
      await exigirGrupoDePlantilla(tx, validado.plantillaGrupoId, validado.plantillaEspacioId, 'El grupo del ítem no pertenece a esta plantilla')
    }
    const [nuevo] = await tx.insert(s.plantillaItems).values({
      id: undefined,
      plantillaEspacioId: validado.plantillaEspacioId,
      plantillaGrupoId: validado.plantillaGrupoId ?? null,
      catalogoId,
      nombrePersonalizado: validado.nombrePersonalizado,
      cantidad: validado.cantidad,
      // Precio propio solo para referencial; en ítem de catálogo el precio se lee vivo del producto.
      precioUnitario: esReferencial ? validado.precioUnitario : '0',
      esReferencial,
      fuenteReferencial,
      grupoReferencial: validado.grupoReferencial,
      orden: validado.orden ?? 0,
    }).returning()
    return nuevo as unknown as PlantillaItem
  })
});

type TransaccionDb = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Un grupo referenciado (padre o grupo de ítem) debe pertenecer a la misma plantilla (H7). */
async function exigirGrupoDePlantilla(tx: TransaccionDb, grupoId: string, plantillaEspacioId: string, mensaje: string): Promise<void> {
  const [grupo] = await tx.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId })
    .from(s.plantillaGrupos)
    .where(eq(s.plantillaGrupos.id, grupoId))
  if (!grupo || grupo.plantillaEspacioId !== plantillaEspacioId) throw new Error(mensaje)
}

/** Reglas de ítem de plantilla (catálogo o referencial con fuente) antes de tocar la DB. */
function exigirItemPlantillaValido(entrada: EntradaItemPlantilla): void {
  const resultado = validarItemPlantilla(entrada)
  if (!resultado.ok) throw new Error(resultado.error)
}

/** Edita nombre, padre u orden de un grupo de plantilla. Rechaza ciclos y padres de otra plantilla. */
export const actualizarPlantillaGrupoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function actualizarPlantillaGrupoAction(id: string, patch: PlantillaGrupoActualizarInput): Promise<PlantillaGrupo | null> {
  const validado = validarEntrada(plantillaGrupoActualizarSchema, patch)
  return db.transaction(async (tx) => {
    // H8: validar el árbol (ciclos) lee todos los grupos de la plantilla. Dos ediciones concurrentes podían
    // validar contra un árbol viejo y crear un ciclo. Bloquear la fila de la plantilla dueña con
    // SELECT ... FOR UPDATE serializa las ediciones de grupos de esa plantilla. Soportado por drizzle 0.36
    // (`.for('update')`) con el driver postgres-js de lib/db/client.ts.
    const [dueno] = await tx.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId })
      .from(s.plantillaGrupos)
      .where(eq(s.plantillaGrupos.id, id))
    if (!dueno) return null
    await tx.select({ id: s.plantillasEspacio.id })
      .from(s.plantillasEspacio)
      .where(eq(s.plantillasEspacio.id, dueno.plantillaEspacioId))
      .for('update')
    const [actual] = await tx.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id))
    if (!actual) return null
    const padreId = validado.padreId === undefined ? actual.padreId : (validado.padreId?.trim() || null)
    if (padreId !== null && padreId !== actual.padreId) {
      const hermanosYAncestros = await tx.select({ id: s.plantillaGrupos.id, padreId: s.plantillaGrupos.padreId })
        .from(s.plantillaGrupos)
        .where(eq(s.plantillaGrupos.plantillaEspacioId, actual.plantillaEspacioId))
      const padrePorId = new Map(hermanosYAncestros.map((g) => [g.id, g.padreId]))
      if (!padrePorId.has(padreId)) throw new Error('El grupo padre no pertenece a esta plantilla')
      const visitados = new Set<string>()
      for (let cursor: string | null = padreId; cursor !== null && !visitados.has(cursor); cursor = padrePorId.get(cursor) ?? null) {
        if (cursor === id) throw new Error('Un grupo no puede quedar dentro de sus propios subgrupos')
        visitados.add(cursor)
      }
    }
    const [actualizado] = await tx.update(s.plantillaGrupos)
      .set({
        nombre: validado.nombre ?? actual.nombre,
        padreId,
        orden: validado.orden ?? actual.orden,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(s.plantillaGrupos.id, id))
      .returning()
    return (actualizado as unknown as PlantillaGrupo) ?? null
  })
});

/** Edita un ítem de plantilla. La regla de clase se evalúa sobre el estado RESULTANTE, no sobre el parche. */
export const actualizarPlantillaItemAction = protegerAccion({ permiso: "catalogo:escribir" }, async function actualizarPlantillaItemAction(id: string, patch: PlantillaItemActualizarInput): Promise<PlantillaItem | null> {
  const validado = validarEntrada(plantillaItemActualizarSchema, patch)
  return db.transaction(async (tx) => {
    const [actual] = await tx.select().from(s.plantillaItems).where(eq(s.plantillaItems.id, id))
    if (!actual) return null
    if (validado.plantillaGrupoId?.trim()) {
      await exigirGrupoDePlantilla(tx, validado.plantillaGrupoId.trim(), actual.plantillaEspacioId, 'El grupo del ítem no pertenece a esta plantilla')
    }
    const esReferencial = validado.esReferencial ?? actual.esReferencial
    const catalogoId = validado.catalogoId === undefined ? actual.catalogoId : (validado.catalogoId?.trim() || null)
    const fuenteReferencial = esReferencial
      ? (validado.fuenteReferencial === undefined ? actual.fuenteReferencial : validado.fuenteReferencial)
      : null
    exigirItemPlantillaValido({ catalogoId, esReferencial, fuenteReferencial })
    if (validado.precioUnitario !== undefined && !esReferencial) {
      throw new Error('El precio propio solo aplica a ítems referenciales; el precio de un ítem de catálogo viene del producto.')
    }
    const [actualizado] = await tx.update(s.plantillaItems)
      .set({
        catalogoId,
        esReferencial,
        fuenteReferencial,
        grupoReferencial: esReferencial ? (validado.grupoReferencial === undefined ? actual.grupoReferencial : validado.grupoReferencial) : null,
        nombrePersonalizado: validado.nombrePersonalizado ?? actual.nombrePersonalizado,
        cantidad: validado.cantidad ?? actual.cantidad,
        precioUnitario: esReferencial ? (validado.precioUnitario ?? actual.precioUnitario) : '0',
        plantillaGrupoId: validado.plantillaGrupoId === undefined ? actual.plantillaGrupoId : (validado.plantillaGrupoId?.trim() || null),
        orden: validado.orden ?? actual.orden,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(s.plantillaItems.id, id))
      .returning()
    return (actualizado as unknown as PlantillaItem) ?? null
  })
});

export const eliminarPlantillaItemAction = protegerAccion({ permiso: "catalogo:escribir" }, async function eliminarPlantillaItemAction(id: string): Promise<boolean> {
  const eliminados = await db.delete(s.plantillaItems).where(eq(s.plantillaItems.id, id)).returning({ id: s.plantillaItems.id })
  return eliminados.length > 0
});

/** Grupos e ítems de UNA variante de plantilla (sin el árbol), con nombre y precio vivos del catálogo.
 *  El editor de estancia necesita la lista plana: los ítems sin grupo no caben en el árbol de grupos. */
export const listarContenidoPlantillaAction = protegerAccion({ permiso: "catalogo:leer" }, async function listarContenidoPlantillaAction(plantillaEspacioId: string): Promise<{ grupos: PlantillaGrupo[]; items: PlantillaItem[] }> {
  const grupos = await db.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, plantillaEspacioId))
  const itemsGuardados = await db.select().from(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, plantillaEspacioId))
  const idsCatalogo = [...new Set(itemsGuardados.flatMap((it) => (it.catalogoId ? [it.catalogoId] : [])))]
  const productosVivos = idsCatalogo.length === 0 ? [] : await db.select({
    id: s.productosCatalogo.id,
    descripcion: s.productosCatalogo.descripcion,
    precioPublico: s.productosCatalogo.precioPublico,
  }).from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, idsCatalogo))
  const mapaProductos = new Map(productosVivos.map((p) => [p.id, p]))
  const items = itemsGuardados.map((it) => ({ ...it, ...resolverNombrePrecioItem(it, it.catalogoId ? mapaProductos.get(it.catalogoId) : undefined) }))
  return {
    grupos: grupos as unknown as PlantillaGrupo[],
    items: items as unknown as PlantillaItem[],
  }
});

/** Borra una variante completa de plantilla (sus ítems, sus grupos y la fila) en una transacción.
 *  Las variantes de otras plantillas y los espacios de proyectos que la materializaron no se tocan. */
export const eliminarPlantillaVarianteAction = protegerAccion({ permiso: "catalogo:escribir" }, async function eliminarPlantillaVarianteAction(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [variante] = await tx.select({ id: s.plantillasEspacio.id }).from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id))
    if (!variante) return false
    await tx.delete(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, id))
    await tx.delete(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, id))
    const eliminadas = await tx.delete(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id)).returning({ id: s.plantillasEspacio.id })
    return eliminadas.length > 0
  })
});

export const guardarEspacioComoPlantillaAction = protegerAccion({ permiso: "catalogo:escribir" }, async function guardarEspacioComoPlantillaAction(espacioId: string, nombre: string): Promise<PlantillaEspacio> {
  // Regla única en lib/cotizador/plantillas-espacio.ts (guardarEspacioComoPlantillaEn): la misma usa el MCP (ficha.espacio_guardar_plantilla).
  const { plantilla } = await db.transaction((tx) => guardarEspacioComoPlantillaEn(tx, espacioId, nombre))
  return plantilla
});

/** Materializa TODAS las variantes de la plantilla como variantes del mismo espacio en el proyecto
 *  (mismo nombre_espacio). Snapshot: los ítems de catálogo toman nombre y precio vigentes del
 *  producto en este momento; la copia no queda enlazada a la plantilla. Devuelve el id del espacio
 *  de la variante de referencia (la que queda activa). */
export const materializarPlantillaAction = protegerAccion({ permiso: "cotizador:escribir" }, async function materializarPlantillaAction(plantillaEspacioId: string, proyectoId: string): Promise<string> {
  // Regla única en lib/cotizador/plantillas-espacio.ts (materializarPlantillaEn): la misma usa el MCP (ficha.espacio_desde_plantilla).
  const { espacioOrigenId } = await db.transaction((tx) => materializarPlantillaEn(tx, plantillaEspacioId, proyectoId))
  return espacioOrigenId
})

/** Inserta el contenido de una variante de plantilla dentro de una variante de espacio existente.
 *  Devuelve el número de grupos e ítems creados. */
export const insertarPlantillaEnVarianteAction = protegerAccion({ permiso: "cotizador:escribir" }, async function insertarPlantillaEnVarianteAction(plantillaEspacioId: string, espacioVarianteId: string): Promise<{ gruposCreados: number; itemsCreados: number }> {
  // Regla única en lib/cotizador/plantillas-espacio.ts (insertarPlantillaEnVarianteEn): la misma usa el MCP (ficha.espacio_desde_plantilla variant).
  return await db.transaction((tx) => insertarPlantillaEnVarianteEn(tx, plantillaEspacioId, espacioVarianteId))
})

/** Guarda TODAS las variantes del espacio (mismo proyecto y nombre_espacio que la variante origen)
 *  como variantes de una plantilla con el mismo nombre. Conserva catalogo_id de cada ítem; el precio
 *  de ítems de catálogo NO se copia (la plantilla lo lee del catálogo), el de referenciales sí.
 *  Grupos y subgrupos se remapean por variante. Los ítems anulados no se copian. */
export const actualizarPlantillaEspacioAction = protegerAccion({ permiso: "catalogo:escribir" }, async function actualizarPlantillaEspacioAction(id: string, patch: Partial<PlantillaEspacio>): Promise<PlantillaEspacio | null> {
  const validado = validarEntrada(plantillaActualizarSchema, patch)
  const [actualizado] = await db.update(s.plantillasEspacio)
    .set({ ...validado, updatedAt: new Date().toISOString() })
    .where(eq(s.plantillasEspacio.id, id))
    .returning()
  return (actualizado as unknown as PlantillaEspacio) ?? null
});

export const eliminarPlantillaGrupoAction = protegerAccion({ permiso: "catalogo:escribir" }, async function eliminarPlantillaGrupoAction(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [grupo] = await tx.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id))
    if (!grupo) return false

    const [subgrupo] = await tx.select({ id: s.plantillaGrupos.id }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.padreId, id)).limit(1)
    if (subgrupo) return false

    await tx.update(s.plantillaItems).set({ plantillaGrupoId: null }).where(eq(s.plantillaItems.plantillaGrupoId, id))

    const [eliminado] = await tx.delete(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id)).returning({ id: s.plantillaGrupos.id })
    return Boolean(eliminado)
  })
});




