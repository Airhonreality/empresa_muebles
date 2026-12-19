'use server'
// Server Actions del cluster núcleo: proyectos, clientes, espacios, items, artefactos,
// catálogo, parámetros, contratos. Porta 1:1 la lógica de lib/data/mock-store.ts (73/73
// tests) a Drizzle/Postgres real. Ver plan_f10_migracion.md §3.1d.
import { calcularTotalLinea } from '@/lib/dinero/calculo'
import { eq, and, inArray, or, like, isNull } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { sanitizarUrlIndividual, sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { leerImagenes, sanitizarGuardadas, urlsDe } from '@/lib/imagen/persistencia'
import { fotosInternas } from '@/lib/imagen/interno'
import { galeriaAGuardar } from '@/lib/imagen/galerias'

/** Forma a guardar en la columna jsonb: prefiere `imagenes` (forma nueva) y cae a la lista vieja. */
function fotosAGuardar(imagenes: unknown, fotosLegacy: unknown) {
  const origen = imagenes !== undefined ? imagenes : fotosLegacy
  return sanitizarGuardadas(origen, (u) => sanitizarUrlsFotos([u])?.[0] ?? null)
}
import { exigirVerificadorValido } from '@/lib/auth/verificadores'
import { sanitizarCamposPersonalizados } from './mappers'
import { registrarConversionOfflineDeContrato } from '../conversion-offline'
import { generarCodigoCotizacion, prefijoCodigoFecha } from '../codigos-cotizacion'
import { generarSkuUnico } from '../skus'
import { destinosProyectoValidos, type ResultadoCambioEstadoProyecto } from '../transiciones-proyecto'
import { filtrarEdicionProyecto, exigirEstadoInicialProyecto, type DatosEdicionProyecto } from '../proyecto-edicion'
import { requisitosPendientes, derivarEntradaHitos, type HitoParaValidar } from '../contrato-validacion'
import { ETIQUETA_ESTADO_PROYECTO_ERP } from '@/lib/dominio/estados-proyecto'
import { validarEntrada } from '@/lib/validacion/validar'
import { mensajeDocumentoDuplicado, verificarDocumentoUnicoBloqueado } from '@/lib/validacion/clientes-reglas'
import { MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN, validarPreciosProducto } from '@/lib/validacion/productos-reglas'
import { exigirDescuentoComercial, exigirDescuentoContraSubtotal } from '@/lib/validacion/descuento'
import { subtotalConceptosProyecto } from '../subtotal-conceptos'
import {
  itemCrearSchema, itemActualizarSchema, espacioCrearSchema, espacioActualizarSchema,
  jornadasSchema, parametrosFinancierosSchema, clienteCrearSchema, clienteActualizarSchema,
  plantillaCrearSchema, plantillaActualizarSchema, plantillaItemCrearSchema,
  plantillaGrupoActualizarSchema, plantillaItemActualizarSchema,
  type PlantillaGrupoActualizarInput, type PlantillaItemActualizarInput,
} from '@/lib/validacion/cotizador'
import { normalizarItemParaPlantilla, resolverNombrePrecioItem, validarItemPlantilla, type EntradaItemPlantilla } from '@/lib/cotizador/plantilla-items'
import { mensajeNombrePlantillaDuplicado, nombreDePlantillaDuplicado } from '@/lib/cotizador/plantilla-nombre'
import type {
  Proyecto, EstadoProyecto, Cliente, EspacioVariante, ItemVariante, EspacioArtefacto,
  ProductoCatalogo, Parametro, Contrato, GrupoItem, HitoPagoInput,
  EspacioVarianteAcabado, ContenedorDescriptivo,
  PlantillaEspacio, PlantillaGrupo, PlantillaItem,
} from '../contracts'
// VarianteNoEliminableError vive en errors.ts (no en 'use server':
// Next.js prohíbe exportar clases desde archivos 'use server').
import { VarianteNoEliminableError } from '../errors'
import { protegerAccion } from '@/lib/auth/accion'

const etiquetaEstado = (e: string) => ETIQUETA_ESTADO_PROYECTO_ERP[e] ?? e

export const actualizarEstadoProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarEstadoProyectoAction(id: string, estado: string): Promise<ResultadoCambioEstadoProyecto<Proyecto>> {
  return db.transaction(async (tx): Promise<ResultadoCambioEstadoProyecto<Proyecto>> => {
    const [actual] = await tx.select().from(s.proyectos).where(eq(s.proyectos.id, id))
    if (!actual) return { ok: false, motivo: 'La cotización no existe o ya fue eliminada.' }
    const estadoAnterior = actual.estado

    if (estadoAnterior === estado) {
      return { ok: false, motivo: `La cotización ya está en ${etiquetaEstado(estado)}.` }
    }
    const [paramTransiciones] = await tx.select().from(s.parametros).where(eq(s.parametros.clave, 'transiciones_proyecto'))
    // Si el parámetro no existe o quedó roto, cae en la matriz default: antes devolvía
    // null para CUALQUIER transición y los proyectos quedaban congelados en Lead.
    const estadosValidos = destinosProyectoValidos(estadoAnterior, paramTransiciones?.valorTexto)
    if (!estadosValidos.includes(estado)) {
      return {
        ok: false,
        motivo: `No se puede pasar de ${etiquetaEstado(estadoAnterior)} a ${etiquetaEstado(estado)}.`,
      }
    }

    const [actualizado] = await tx.update(s.proyectos)
      .set({ estado: estado as EstadoProyecto, updatedAt: new Date().toISOString() })
      .where(eq(s.proyectos.id, id))
      .returning()
    await tx.insert(s.proyectosEstadosHistorial).values({
      proyectoId: id, estadoAnterior: estadoAnterior as EstadoProyecto, estadoNuevo: estado as EstadoProyecto, cambiadoPor: null, razon: null,
    })
    return { ok: true, proyecto: actualizado as unknown as Proyecto }
  })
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
  // porcentaje_iva es numeric(5,2) — un valor fuera de [0,100] rompe la constraint de Postgres
  // con "numeric field overflow" (incidente real en producción, 2026-09-11, causado por un
  // input sin tope en el cliente). Server-side es la defensa que no se puede saltar.
  // t-172: validarEntrada rechaza ahora cualquier campo no-numérico/negativo ANTES del clamp de
  // abajo (que sigue intacto — el clamp resuelve el rango, Zod resuelve la forma/tipo).
  const datos = { ...validarEntrada(parametrosFinancierosSchema, partial) }
  if (datos.porcentajeIva !== undefined) {
    const n = Math.min(Math.max(Number(datos.porcentajeIva) || 0, 0), 100)
    datos.porcentajeIva = String(n)
  }
  // t-195: cada cambio de monto queda en audit_logs (antes/después, usuario, fecha) en la MISMA
  // transacción que el UPDATE: no puede quedar un monto cambiado sin rastro.
  const [previo] = await db.select().from(s.proyectos).where(eq(s.proyectos.id, id)).limit(1)
  if (!previo) return null
  // Total no negativo (decisión 2026-12-19): si la llamada trae descuento, este no puede superar el
  // subtotal de conceptos con los montos que quedarían guardados. Sin conceptos, solo cuenta la forma.
  if (datos.descuentoComercial !== undefined) {
    const subtotal = await subtotalConceptosProyecto(id, {
      costosOperativos: datos.costosOperativos ?? previo.costosOperativos,
      imprevistosInstalacion: datos.imprevistosInstalacion ?? previo.imprevistosInstalacion,
      ajusteArbitrario: datos.ajusteArbitrario ?? previo.ajusteArbitrario,
    })
    exigirDescuentoContraSubtotal(datos.descuentoComercial, subtotal)
  }
  const cambios: Record<string, { antes: string | null; despues: string }> = {}
  for (const campo of CAMPOS_MONTO_PROYECTO) {
    const nuevo = datos[campo]
    if (nuevo === undefined) continue
    const antes = previo[campo] === null || previo[campo] === undefined ? null : String(previo[campo])
    // Comparación numérica: el descuento es porcentaje con decimales (12.5), y la parte entera
    // ocultaría un cambio de 12.5 a 12. Para pesos enteros el resultado no cambia.
    if (antes === null || Number(antes) !== Number(nuevo)) {
      cambios[campo] = { antes, despues: String(nuevo) }
    }
  }
  // Import dinámico: el módulo de sesión exige SESSION_SECRET al cargarse, y no debe bloquear
  // la carga de este módulo en tests ni en contextos sin sesión.
  const sesion = await import('@/lib/auth/session')
    .then((m) => m.getErpSession())
    .catch(() => null)
  return db.transaction(async (tx) => {
    const [actualizado] = await tx.update(s.proyectos).set({ ...datos, updatedAt: new Date().toISOString() }).where(eq(s.proyectos.id, id)).returning()
    if (Object.keys(cambios).length > 0) {
      await tx.insert(s.auditLogs).values({
        accion: 'actualizar_montos_proyecto',
        entidadTipo: 'proyecto',
        entidadId: id,
        actorId: sesion?.usuarioId ?? null,
        actorRol: sesion?.rol ?? null,
        cambiosJson: cambios,
      })
    }
    return (actualizado as unknown as Proyecto) ?? null
  })
});

/** Campos monetarios de proyecto que se auditan al cambiar (t-195). */
const CAMPOS_MONTO_PROYECTO = ['costosOperativos', 'imprevistosInstalacion', 'descuentoComercial', 'ajusteArbitrario'] as const

export const actualizarVerificadorAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarVerificadorAction(id: string, verificadorId: string): Promise<Proyecto | null> {
  // El verificador debe ser un empleado activo con rol de verificador (D3/I-035). Si no, lanza.
  await exigirVerificadorValido(verificadorId)
  // Solo cambia el verificador: el comercial vendedor (comercial_vendedor_id) es otro dato y no se toca aquí.
  const [actualizado] = await db.update(s.proyectos)
    .set({ verificadorId, updatedAt: new Date().toISOString() })
    .where(eq(s.proyectos.id, id)).returning()
  return (actualizado as unknown as Proyecto) ?? null
});

// t-143: edición de datos maestros de la cotización. Solo escribe los campos de la lista blanca
// (CAMPOS_EDITABLES_PROYECTO, lib/data/proyecto-edicion.ts). Cualquier otra clave con valor se
// rechaza con error: el estado sale por actualizarEstadoProyectoAction y los montos/IVA por
// actualizarParametrosFinancierosAction.
export const actualizarProyectoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarProyectoAction(
  id: string,
  partial: DatosEdicionProyecto,
): Promise<Proyecto | null> {
  const cambios = filtrarEdicionProyecto(partial)
  const [actualizado] = await db.update(s.proyectos)
    .set({ ...cambios, tipoProyecto: cambios.tipoProyecto as 'personalizado' | 'producto_fijo' | undefined, updatedAt: new Date().toISOString() })
    .where(eq(s.proyectos.id, id)).returning()
  return (actualizado as unknown as Proyecto) ?? null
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
      const [nuevo] = await db.insert(s.proyectos).values({
        id: data.id,
        codigo,
        nombreProyecto: data.nombreProyecto,
        estado: 'activa',
        tipoProyecto: (data.tipoProyecto as 'personalizado' | 'producto_fijo') ?? 'personalizado',
        direccionObra: data.direccionObra ?? null,
        costosOperativos: data.costosOperativos ?? '0',
        imprevistosInstalacion: data.imprevistosInstalacion ?? '0',
        descuentoComercial,
        ajusteArbitrario: data.ajusteArbitrario ?? '0',
        aplicaIva: data.aplicaIva ?? false,
        porcentajeIva: data.porcentajeIva ?? '19',
        garantiaAnios: data.garantiaAnios ?? 2,
        diasEntregaEstimados: data.diasEntregaEstimados ?? null,
        descripcionSemantica: data.descripcionSemantica ?? null,
        clienteId: data.clienteId ?? null,
        comercialId: data.comercialId ?? null,
        verificadorId: data.verificadorId ?? null,
        fechaEntradaDesarrollo: data.fechaEntradaDesarrollo ?? null,
        comercialVendedorId: data.comercialVendedorId ?? null,
      }).onConflictDoNothing({ target: s.proyectos.id }).returning()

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
  const validado = validarEntrada(espacioCrearSchema, data)
  return db.transaction(async (tx) => {
    let orden = validado.orden
    if (orden === undefined) {
      const existentes = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, validado.proyectoId))
      orden = existentes.length
    }

    // DEC-7 (2026-09-05, plan_cotizador_tanstack_query.md): mismo contrato idempotente que
    // crearItemAction — id opcional cliente-generado + onConflictDoNothing ante reintentos.
    const [nuevo] = await tx.insert(s.espacioVariantes).values({
      id: validado.id,
      proyectoId: validado.proyectoId,
      nombreEspacio: validado.nombreEspacio,
      nombreVariante: validado.nombreVariante ?? 'Inicial',
      tipoEspacio: validado.tipoEspacio ?? null,
      activa: validado.activa ?? true,
      visibleEnPropuestaPublica: validado.visibleEnPropuestaPublica ?? true,
      orden,
      jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
      jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
      jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
    }).onConflictDoNothing({ target: s.espacioVariantes.id }).returning()

    if (nuevo) return nuevo as unknown as EspacioVariante
    if (!validado.id) throw new Error('crearEspacioAction: conflicto de id sin id de entrada')
    const [existente] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, validado.id))
    if (existente) return existente as unknown as EspacioVariante
    throw new Error('crearEspacioAction: conflicto de id sin fila existente')
  })
});

export const actualizarJornadasAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarJornadasAction(
  id: string,
  jornadas: { jornadasDesarrolloTecnico: string; jornadasEnsamblajeTaller: string; jornadasInstalacionObra: string }
): Promise<EspacioVariante | null> {
  const validado = validarEntrada(jornadasSchema, jornadas)
  const [actualizado] = await db.update(s.espacioVariantes).set(validado).where(eq(s.espacioVariantes.id, id)).returning()
  return (actualizado as unknown as EspacioVariante) ?? null
});

export const actualizarEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarEspacioAction(
  id: string,
  partial: Partial<Pick<EspacioVariante, 'nombreEspacio' | 'nombreVariante' | 'tipoEspacio' | 'descripcion' | 'activa' | 'visibleEnPropuestaPublica' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia' | 'imagenesEspacio' | 'imagenesDisenio' | 'imagenesReferencia'>>
): Promise<EspacioVariante | null> {
  return db.transaction(async (tx) => {
    const sanitized = { ...validarEntrada(espacioActualizarSchema, partial) };

    // Separar campos de metadata de campos descriptivos
    const { descripcion, fotosEspacio, fotosDisenio, fotosReferencia, imagenesEspacio, imagenesDisenio, imagenesReferencia, ...metadataFields } = sanitized;

    // 2026-10-29 (bug real "Guardar detalles no guarda nada"): "Detalles del espacio"
    // manda SOLO campos descriptivos, así que `metadataFields` viene vacío y Drizzle lanza
    // "No values to set" con `.set({})` — eso revertía la transacción COMPLETA y ni siquiera
    // se escribía el contenedor. Solo se actualiza la fila cuando hay algo que actualizar;
    // si no, se lee tal cual para poder devolver el espacio (hidratado) al cliente.
    let base: typeof s.espacioVariantes.$inferSelect;
    if (Object.keys(metadataFields).length > 0) {
      const [actualizado] = await tx.update(s.espacioVariantes).set(metadataFields).where(eq(s.espacioVariantes.id, id)).returning();
      if (!actualizado) return null;
      base = actualizado;
    } else {
      const [existente] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id));
      if (!existente) return null;
      base = existente;
    }

    // Actualizar/crear contenedor descriptivo
    let contenedor: typeof s.contenedoresDescriptivos.$inferSelect | null = null;
    const hayFotos = [fotosEspacio, imagenesEspacio, fotosDisenio, imagenesDisenio, fotosReferencia, imagenesReferencia].some((v) => v !== undefined);
    if (descripcion !== undefined || hayFotos) {
      const patch: Partial<typeof s.contenedoresDescriptivos.$inferInsert> = { updatedAt: new Date().toISOString() };
      if (descripcion !== undefined) patch.descripcion = descripcion;
      if (fotosEspacio !== undefined || imagenesEspacio !== undefined) patch.fotosEspacio = fotosAGuardar(imagenesEspacio, fotosEspacio);
      if (fotosDisenio !== undefined || imagenesDisenio !== undefined) patch.fotosDisenio = fotosAGuardar(imagenesDisenio, fotosDisenio);
      if (fotosReferencia !== undefined || imagenesReferencia !== undefined) patch.fotosReferencia = fotosAGuardar(imagenesReferencia, fotosReferencia);

      const [existente] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id));

      if (existente) {
        const [actualizado] = await tx.update(s.contenedoresDescriptivos).set(patch).where(eq(s.contenedoresDescriptivos.id, existente.id)).returning();
        contenedor = actualizado ?? existente;
      } else {
        const [insertado] = await tx.insert(s.contenedoresDescriptivos).values({
          espacioVarianteId: id,
          grupoItemId: null,
          descripcion: descripcion ?? null,
          fotosEspacio: fotosAGuardar(imagenesEspacio, fotosEspacio),
          fotosDisenio: fotosAGuardar(imagenesDisenio, fotosDisenio),
          fotosReferencia: fotosAGuardar(imagenesReferencia, fotosReferencia),
        }).returning();
        contenedor = insertado ?? null;
      }
    }

    // Devuelve el espacio con los campos descriptivos proyectados: la UI los lee de acá
    // (EspacioVariante.descripcion/fotos* son "cargados opcionalmente") y `upsertEspacio`
    // reemplaza la fila completa en el cache al reconciliar la mutación optimista.
    return {
      ...(base as unknown as EspacioVariante),
      ...(contenedor
        ? {
            descripcion: contenedor.descripcion,
            fotosEspacio: urlsDe(contenedor.fotosEspacio),
            fotosDisenio: urlsDe(contenedor.fotosDisenio),
            fotosReferencia: urlsDe(contenedor.fotosReferencia),
            imagenesEspacio: leerImagenes(contenedor.fotosEspacio),
            imagenesDisenio: leerImagenes(contenedor.fotosDisenio),
            imagenesReferencia: leerImagenes(contenedor.fotosReferencia),
          }
        : {}),
    };
  });
});

export const duplicarEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function duplicarEspacioAction(id: string, opciones: { vacio: boolean; nuevoNombreEspacio?: string }): Promise<EspacioVariante | null> {
  return db.transaction(async (tx) => {
    const [origen] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    if (!origen) return null

    const esGrupoNuevo = Boolean(opciones.nuevoNombreEspacio)
    const nombreEspacio = opciones.nuevoNombreEspacio ?? origen.nombreEspacio
    const nombreVariante = esGrupoNuevo ? origen.nombreVariante : `${origen.nombreVariante} (copia)`
    const hermanos = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, origen.proyectoId))
    const nuevoOrden = hermanos.length

    const [nuevo] = await tx.insert(s.espacioVariantes).values({
      proyectoId: origen.proyectoId, nombreEspacio, nombreVariante, tipoEspacio: origen.tipoEspacio,
      activa: esGrupoNuevo, visibleEnPropuestaPublica: true, orden: nuevoOrden,
      jornadasDesarrolloTecnico: opciones.vacio ? '0' : origen.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: opciones.vacio ? '0' : origen.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: opciones.vacio ? '0' : origen.jornadasInstalacionObra,
    }).returning()

    if (!opciones.vacio) {
      // Copiar contenedor descriptivo
      const [contenedorOrigen] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id))
      if (contenedorOrigen) {
        await tx.insert(s.contenedoresDescriptivos).values({
          espacioVarianteId: nuevo.id,
          grupoItemId: null,
          descripcion: contenedorOrigen.descripcion,
          fotosEspacio: contenedorOrigen.fotosEspacio,
          fotosDisenio: contenedorOrigen.fotosDisenio,
          fotosReferencia: contenedorOrigen.fotosReferencia,
        })
      }

      // Copiar items
      const itemsOrigen = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))
      if (itemsOrigen.length > 0) {
        await tx.insert(s.itemsVariante).values(itemsOrigen.map(i => ({ ...i, id: undefined, varianteId: nuevo.id })))
      }

      // Copiar grupos (sin artefactos legacy, que pasan a contenedoresArtefactos)
      const gruposOrigen = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, id))
      const mapaGruposOld2New = new Map<string, string>()
      for (const grupo of gruposOrigen) {
        const [grupoNuevo] = await tx.insert(s.gruposItem).values({
          espacioVarianteId: nuevo.id,
          nombre: grupo.nombre,
          padreId: null, // Se actualiza después
          orden: grupo.orden,
        }).returning()
        mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
      }
      // Actualizar padreId de subgrupos
      for (const grupo of gruposOrigen) {
        if (grupo.padreId && mapaGruposOld2New.has(grupo.padreId)) {
          const nuevoGrupoId = mapaGruposOld2New.get(grupo.id)
          if (nuevoGrupoId) {
            await tx.update(s.gruposItem).set({ padreId: mapaGruposOld2New.get(grupo.padreId) }).where(eq(s.gruposItem.id, nuevoGrupoId))
          }
        }
      }
    }

    return nuevo as unknown as EspacioVariante
  })
});

export const marcarActivaEspacioAction = protegerAccion({ permiso: "proyectos:escribir" }, async function marcarActivaEspacioAction(id: string): Promise<EspacioVariante | null> {
  return db.transaction(async (tx) => {
    const [objetivo] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    if (!objetivo) return null
    const hermanos = await tx.select().from(s.espacioVariantes).where(and(
      eq(s.espacioVariantes.proyectoId, objetivo.proyectoId),
      eq(s.espacioVariantes.nombreEspacio, objetivo.nombreEspacio),
    ))
    for (const h of hermanos) {
      const deberiaEstarActiva = h.id === id
      if (h.activa !== deberiaEstarActiva) {
        await tx.update(s.espacioVariantes).set({ activa: deberiaEstarActiva }).where(eq(s.espacioVariantes.id, h.id))
      }
    }
    const [actualizado] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    return (actualizado as unknown as EspacioVariante) ?? null
  })
});

export const crearItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearItemAction(data: Partial<ItemVariante> & { varianteId: string; catalogoId: string | null; cantidad: string }): Promise<ItemVariante> {
  const validado = validarEntrada(itemCrearSchema, data)
  const precioUnitario = validado.precioUnitario ?? '0'
  // DEC-1 (2026-09-05, plan_cotizador_tanstack_query.md): id opcional cliente-generado
  // (crypto.randomUUID()) para la mutation optimista de TanStack Query. onConflictDoNothing
  // hace que un reintento con el mismo id (retry de red, doble-submit, re-run del onMutate)
  // sea idempotente en vez de duplicar la línea — mismo patrón que crearProyectoAction.
  const [nuevo] = await db.insert(s.itemsVariante).values({
    id: validado.id,
    varianteId: validado.varianteId,
    catalogoId: validado.catalogoId,
    nombrePersonalizado: validado.nombrePersonalizado ?? null,
    cantidad: validado.cantidad,
    precioUnitario,
    totalLinea: String(calcularTotalLinea(validado.cantidad, precioUnitario)),
    anulado: validado.anulado ?? false,
    esReferencial: validado.esReferencial ?? false,
    fuenteReferencial: validado.fuenteReferencial ?? null,
    grupoReferencial: validado.grupoReferencial ?? null,
    comentario: validado.comentario ?? null,
    grupoItemId: validado.grupoItemId ?? null,
    fotoUrl: validado.fotoUrl ? (sanitizarUrlsFotos([validado.fotoUrl])?.[0] ?? null) : null,
    marca: validado.marca ?? null,
    referencia: validado.referencia ?? null,
    color: validado.color ?? null,
    dimensiones: validado.dimensiones ?? null,
    acabado: validado.acabado ?? null,
    espesor: validado.espesor ?? null,
    camposPersonalizados: sanitizarCamposPersonalizados(validado.camposPersonalizados),
    // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
    jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
    jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
    jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
  }).onConflictDoNothing({ target: s.itemsVariante.id }).returning()

  if (!nuevo) {
    if (!validado.id) throw new Error('crearItemAction: conflicto de id sin id de entrada')
    const [existente] = await db.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, validado.id))
    if (existente) return existente as unknown as ItemVariante
    throw new Error('crearItemAction: conflicto de id sin fila existente')
  }
  return nuevo as unknown as ItemVariante
});

export const actualizarItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarItemAction(
  id: string,
  partial: Partial<Pick<ItemVariante, 'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'anulado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'comentario' | 'grupoItemId' | 'fotoUrl' | 'marca' | 'referencia' | 'color' | 'dimensiones' | 'acabado' | 'espesor' | 'camposPersonalizados' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra'>>
): Promise<ItemVariante | null> {
  const validado = validarEntrada(itemActualizarSchema, partial)
  return db.transaction(async (tx) => {
    const [actual] = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, id))
    if (!actual) return null
    const cantidad = validado.cantidad ?? actual.cantidad
    const precioUnitario = validado.precioUnitario ?? actual.precioUnitario
    const [actualizado] = await tx.update(s.itemsVariante).set({
      ...validado,
      ...(validado.camposPersonalizados !== undefined
        ? { camposPersonalizados: sanitizarCamposPersonalizados(validado.camposPersonalizados) }
        : {}),
      fotoUrl: validado.fotoUrl !== undefined ? (validado.fotoUrl ? (sanitizarUrlsFotos([validado.fotoUrl])?.[0] ?? null) : null) : undefined,
      totalLinea: String(calcularTotalLinea(cantidad, precioUnitario)),
      updatedAt: new Date().toISOString(),
    }).where(eq(s.itemsVariante.id, id)).returning()
    return actualizado as unknown as ItemVariante
  })
});

export const eliminarItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarItemAction(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [item] = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, id))
    if (!item) return false

    // Verificar si el ítem está referenciado en BOM (producción)
    const [bom] = await tx
      .select({ id: s.bomMaterial.id })
      .from(s.bomMaterial)
      .where(eq(s.bomMaterial.itemVarianteId, id))
      .limit(1)

    // Verificar si el proyecto padre ya tiene contrato emitido
    let tieneContrato = false
    const [variante] = await tx
      .select({ proyectoId: s.espacioVariantes.proyectoId })
      .from(s.espacioVariantes)
      .where(eq(s.espacioVariantes.id, item.varianteId))
      .limit(1)

    if (variante?.proyectoId) {
      const [contrato] = await tx
        .select({ id: s.contratos.id })
        .from(s.contratos)
        .where(eq(s.contratos.proyectoId, variante.proyectoId))
        .limit(1)
      tieneContrato = Boolean(contrato)
    }

    if (bom || tieneContrato) {
      // Soft delete si hay contrato o BOM (auditoría / trazabilidad)
      const [actualizado] = await tx
        .update(s.itemsVariante)
        .set({ anulado: true, updatedAt: new Date().toISOString() })
        .where(eq(s.itemsVariante.id, id))
        .returning()
      return Boolean(actualizado)
    }

    // Hard delete en borrador (cero registros fantasmas en Neon)
    const [eliminado] = await tx
      .delete(s.itemsVariante)
      .where(eq(s.itemsVariante.id, id))
      .returning({ id: s.itemsVariante.id })
    return Boolean(eliminado)
  })
});

// --- Grupos de ítems de cotización (t-157, 2026-09-10) — árbol Espacio → Grupo → Subgrupo →
// Ítems. Tabla NUEVA y SEPARADA de `modulos` (producción) — ver comentario de GrupoItem en
// contracts.ts y de gruposItem en lib/db/schema.ts.

export const crearGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearGrupoItemAction(espacioVarianteId: string, nombre: string, padreId: string | null = null): Promise<GrupoItem> {
  return db.transaction(async (tx) => {
    const hermanos = await tx.select().from(s.gruposItem).where(
      padreId
        ? and(eq(s.gruposItem.espacioVarianteId, espacioVarianteId), eq(s.gruposItem.padreId, padreId))
        : and(eq(s.gruposItem.espacioVarianteId, espacioVarianteId), isNull(s.gruposItem.padreId))
    )
    const [nuevo] = await tx.insert(s.gruposItem).values({
      espacioVarianteId,
      nombre,
      padreId,
      orden: hermanos.length,
    }).returning()
    return nuevo as unknown as GrupoItem
  })
});

export const actualizarGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarGrupoItemAction(
  id: string,
  cambios: Partial<Pick<GrupoItem, 'nombre' | 'padreId' | 'orden' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra' | 'estado'>>
): Promise<GrupoItem | null> {
  return db.transaction(async (tx) => {
    const [actualizado] = await tx.update(s.gruposItem).set({
      ...cambios,
      updatedAt: new Date().toISOString(),
    }).where(eq(s.gruposItem.id, id)).returning()
    return (actualizado as unknown as GrupoItem) ?? null
  })
});

/**
 * Decisión de diseño (t-157): bloquea con `false` si el grupo tiene subgrupos hijos (evita
 * huérfanos recursivos silenciosos). Si no tiene subgrupos pero sí ítems asignados
 * directamente, los reasigna a "sin grupo" (`grupoItemId = null`) antes de borrar — la
 * agrupación es opcional, así que perder el grupo nunca debe perder el ítem.
 */
export const eliminarGrupoItemAction = protegerAccion({ permiso: "proyectos:escribir" }, async function eliminarGrupoItemAction(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [grupo] = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.id, id))
    if (!grupo) return false

    const [subgrupo] = await tx.select({ id: s.gruposItem.id }).from(s.gruposItem).where(eq(s.gruposItem.padreId, id)).limit(1)
    if (subgrupo) return false

    await tx.update(s.itemsVariante).set({ grupoItemId: null, updatedAt: new Date().toISOString() }).where(eq(s.itemsVariante.grupoItemId, id))

    // 2026-10-29: el contenedor descriptivo del grupo tiene FK sin cascade — hay que
    // borrar sus artefactos y el contenedor antes del grupo, o el DELETE falla.
    const contenedores = await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.grupoItemId, id))
    if (contenedores.length > 0) {
      const ids = contenedores.map((c) => c.id)
      await tx.delete(s.contenedoresArtefactos).where(inArray(s.contenedoresArtefactos.contenedorDescriptivoId, ids))
      await tx.delete(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.id, ids))
    }

    const [eliminado] = await tx.delete(s.gruposItem).where(eq(s.gruposItem.id, id)).returning({ id: s.gruposItem.id })
    return Boolean(eliminado)
  })
});

/**
 * Duplicar un grupo completo (copia nombre, jornadas, contenedor descriptivo e items).
 * El grupo se inserta con orden = max(orden) + 1 y siempre en estado 'temporal'.
 * Los items copiados reciben nuevos ids automáticos.
 */
export const duplicarGrupoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function duplicarGrupoAction(grupoId: string): Promise<GrupoItem | null> {
  return db.transaction(async (tx) => {
    const [grupoOrigen] = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.id, grupoId))
    if (!grupoOrigen) return null

    // Obtener hermanos para calcular nuevo orden
    const hermanos = await tx.select().from(s.gruposItem).where(
      grupoOrigen.padreId
        ? and(eq(s.gruposItem.espacioVarianteId, grupoOrigen.espacioVarianteId), eq(s.gruposItem.padreId, grupoOrigen.padreId))
        : and(eq(s.gruposItem.espacioVarianteId, grupoOrigen.espacioVarianteId), isNull(s.gruposItem.padreId))
    )

    // Crear el grupo duplicado
    const [grupoNuevo] = await tx.insert(s.gruposItem).values({
      espacioVarianteId: grupoOrigen.espacioVarianteId,
      nombre: `${grupoOrigen.nombre} (copia)`,
      padreId: grupoOrigen.padreId,
      orden: hermanos.length,
      jornadasDesarrolloTecnico: grupoOrigen.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: grupoOrigen.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: grupoOrigen.jornadasInstalacionObra,
      estado: 'temporal',
      productoCatalogoId: null,
    }).returning()

    if (!grupoNuevo) return null

    // Copiar contenedor descriptivo si existe
    const [contenedorOrigen] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.grupoItemId, grupoId))
    if (contenedorOrigen) {
      await tx.insert(s.contenedoresDescriptivos).values({
        espacioVarianteId: null,
        grupoItemId: grupoNuevo.id,
        descripcion: contenedorOrigen.descripcion,
        fotosEspacio: contenedorOrigen.fotosEspacio,
        fotosDisenio: contenedorOrigen.fotosDisenio,
        fotosReferencia: contenedorOrigen.fotosReferencia,
      })
    }

    // Copiar items del grupo (id nuevo: el de la fila origen no se reutiliza)
    const itemsOrigen = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.grupoItemId, grupoId))
    if (itemsOrigen.length > 0) {
      const copias: (typeof s.itemsVariante.$inferInsert)[] = itemsOrigen.map((item) => ({
        ...item,
        id: undefined,
        grupoItemId: grupoNuevo.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }))
      await tx.insert(s.itemsVariante).values(copias)
    }

    return grupoNuevo as unknown as GrupoItem
  })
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
  return db.transaction(async (tx) => {
    await tx.delete(s.espacioVarianteAcabados).where(eq(s.espacioVarianteAcabados.espacioVarianteId, espacioVarianteId))
    if (items.length === 0) return []
    const filas = await tx.insert(s.espacioVarianteAcabados).values(
      items.map((item, orden) => ({
        espacioVarianteId,
        acabadoId: item.acabadoId,
        descripcionUso: item.descripcionUso,
        orden,
      }))
    ).returning()
    return filas as unknown as EspacioVarianteAcabado[]
  })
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
  return db.transaction(async (tx) => {
    const items = await tx.select({ id: s.itemsVariante.id }).from(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))

    if (items.length > 0) {
      const idsItems = items.map((it) => it.id)
      const bomVinculado = await tx.select({ id: s.bomMaterial.id }).from(s.bomMaterial).where(inArray(s.bomMaterial.itemVarianteId, idsItems))
      if (bomVinculado.length > 0) {
        throw new VarianteNoEliminableError(
          'Esta variante ya tiene lista de materiales (BOM) y no puede eliminarse: cuenta en producción.',
        )
      }
    }

    const modulosVinculados = await tx.select({ id: s.modulos.id }).from(s.modulos).where(eq(s.modulos.espacioVarianteId, id))
    if (modulosVinculados.length > 0) {
      throw new VarianteNoEliminableError(
        'Esta variante tiene módulos asociados y no puede eliminarse: cuenta en producción.',
      )
    }

    // t-172: los acabados de un espacio se guardan en `espacio_variante_acabados`
    // (puente INSTANCIA) — tabla separada creada para la cotización. Debe borrarse
    // en cascada al eliminar la variante, igual que artefactos e ítems; de lo
    // contrario la FK puede impedir el DELETE o, en este caso concreto, puede
    // haber datos antiguos que bloquean la eliminación por integridad si no
    // limpiamos primero.
    await tx.delete(s.espacioVarianteAcabados).where(eq(s.espacioVarianteAcabados.espacioVarianteId, id))
    await tx.delete(s.espaciosArtefactos).where(eq(s.espaciosArtefactos.espacioVarianteId, id))
    await tx.delete(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))

    // 2026-10-29 (Fase 2/3): grupos_item y contenedores_descriptivos tienen FK SIN cascade
    // hacia espacio_variantes/grupos_item, así que sin esta limpieza el DELETE del espacio
    // revienta con violación de FK (y deja el espacio imposible de borrar). Se borran primero
    // los hijos de los contenedores (contenedores_artefactos) y luego los contenedores.
    const grupos = await tx.select({ id: s.gruposItem.id }).from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, id))
    const idsGrupos = grupos.map((g) => g.id)
    const contenedoresEspacio = await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id))
    const contenedoresGrupo = idsGrupos.length > 0
      ? await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.grupoItemId, idsGrupos))
      : []
    const idsContenedores = [...contenedoresEspacio, ...contenedoresGrupo].map((c) => c.id)
    if (idsContenedores.length > 0) {
      await tx.delete(s.contenedoresArtefactos).where(inArray(s.contenedoresArtefactos.contenedorDescriptivoId, idsContenedores))
      await tx.delete(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.id, idsContenedores))
    }
    if (idsGrupos.length > 0) {
      await tx.delete(s.gruposItem).where(inArray(s.gruposItem.id, idsGrupos))
    }

    const [eliminado] = await tx.delete(s.espacioVariantes).where(eq(s.espacioVariantes.id, id)).returning({ id: s.espacioVariantes.id })
    return Boolean(eliminado)
  })
});

export const crearArtefactoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function crearArtefactoAction(data: Partial<EspacioArtefacto> & { espacioVarianteId: string; categoria: EspacioArtefacto['categoria'] }): Promise<EspacioArtefacto> {
  // DEC-8 (plan_cotizador_tanstack_query.md): mismo contrato idempotente que crearItemAction/
  // crearEspacioAction — id opcional cliente-generado + onConflictDoNothing ante reintentos.
  const [nuevo] = await db.insert(s.espaciosArtefactos).values({
    id: data.id,
    espacioVarianteId: data.espacioVarianteId,
    categoria: data.categoria,
    dimensionesMm: data.dimensionesMm ?? null,
    tipoSpecifique: data.tipoSpecifique ?? null,
    ubicacion: data.ubicacion ?? null,
    descripcion: data.descripcion ?? null,
    fotoUrls: fotosInternas(data.fotoUrls),
    archivosUrls: sanitizarUrlsFotos(data.archivosUrls, { permitirExternas: false }) ?? [],
    requiereVerificacion: data.requiereVerificacion ?? true,
    validadoPor: data.validadoPor ?? null,
    validadoEn: data.validadoEn ?? null,
  }).onConflictDoNothing({ target: s.espaciosArtefactos.id }).returning()

  if (!nuevo) {
    if (!data.id) throw new Error('crearArtefactoAction: conflicto de id sin id de entrada')
    const [existente] = await db.select().from(s.espaciosArtefactos).where(eq(s.espaciosArtefactos.id, data.id))
    if (existente) return existente as unknown as EspacioArtefacto
    throw new Error('crearArtefactoAction: conflicto de id sin fila existente')
  }
  return nuevo as unknown as EspacioArtefacto
});

export const actualizarArtefactoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarArtefactoAction(
  id: string,
  partial: Partial<Pick<EspacioArtefacto, 'dimensionesMm' | 'tipoSpecifique' | 'ubicacion' | 'descripcion' | 'fotoUrls' | 'archivosUrls'>>
): Promise<EspacioArtefacto | null> {
  const sanitizado = { ...partial }
  if (sanitizado.fotoUrls !== undefined) sanitizado.fotoUrls = fotosInternas(sanitizado.fotoUrls)
  if (sanitizado.archivosUrls !== undefined) sanitizado.archivosUrls = sanitizarUrlsFotos(sanitizado.archivosUrls, { permitirExternas: false }) ?? []
  const [actualizado] = await db.update(s.espaciosArtefactos).set({ ...sanitizado, updatedAt: new Date().toISOString() }).where(eq(s.espaciosArtefactos.id, id)).returning()
  return (actualizado as unknown as EspacioArtefacto) ?? null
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

/** Columnas del contrato que se escriben en alta y en edición. `proyectoId` y
 *  `codigoContrato` quedan AFUERA a propósito: son inmutables una vez creado el contrato
 *  (cambiar el código rompería el UNIQUE y la referencia del cliente ya emitido). */
function columnasContrato(data: {
  valorTotal: string
  fechaContrato?: string | null
  plazoSemanas?: number | null
  plazoEjecucionTexto?: string
  fechaEntregaMaxima?: string | null
  holguraDias?: number
  garantiaAnios?: number
  objetoItems?: string | null
  alcanceSuministros?: string | null
  anexoPropuestaIdentificacion?: string | null
  especificacionesEstructura?: string | null
  especificacionesHerrajes?: string | null
  especificacionesMesones?: string | null
  especificacionesDesmonte?: string | null
  contratanteDomicilio?: string | null
  emailAsunto?: string | null
  emailCuerpo?: string | null
  aplicaClausulaPenalidad?: boolean
  aplicaPenalidadDefinitiva?: boolean
  incluyeIVA?: boolean
}) {
  return {
    valorTotal: data.valorTotal,
    fechaContrato: data.fechaContrato ?? null,
    plazoSemanas: data.plazoSemanas ?? null,
    plazoEjecucionTexto: data.plazoEjecucionTexto ?? '4 a 5',
    fechaEntregaMaxima: data.fechaEntregaMaxima ?? null,
    holguraDias: data.holguraDias ?? 8,
    garantiaAnios: data.garantiaAnios ?? 2,
    objetoItems: data.objetoItems ?? null,
    alcanceSuministros: data.alcanceSuministros ?? null,
    anexoPropuestaIdentificacion: data.anexoPropuestaIdentificacion ?? null,
    especificacionesEstructura: data.especificacionesEstructura ?? null,
    especificacionesHerrajes: data.especificacionesHerrajes ?? null,
    especificacionesMesones: data.especificacionesMesones ?? null,
    especificacionesDesmonte: data.especificacionesDesmonte ?? null,
    contratanteDomicilio: data.contratanteDomicilio ?? null,
    emailAsunto: data.emailAsunto ?? null,
    emailCuerpo: data.emailCuerpo ?? null,
    // t-170: `?? true` y no `?? false`. Un UPDATE que no mencione el campo tiene que dejar el
    // numeral SEXTA como estaba; si el default fuera `false`, reabrir el modal para cambiar otra
    // cosa borraría en silencio la cláusula de penalidad de un contrato ya firmado.
    aplicaClausulaPenalidad: data.aplicaClausulaPenalidad ?? true,
    aplicaPenalidadDefinitiva: data.aplicaPenalidadDefinitiva ?? true,
    incluyeIVA: data.incluyeIVA ?? false,
  }
}

/** t-166: `orden` en base 1. Antes `crearContratoAction` insertaba `i` (base 0) mientras el
 *  mock usaba `i + 1` (base 1) — la UI numera los hitos desde 1, así que base 1 es la
 *  correcta y la divergencia queda cerrada. */
function filasHitos(contratoId: string, hitos: HitoPagoInput[]) {
  return hitos.map((h, i) => ({
    contratoId,
    orden: i + 1,
    tipo: h.tipo,
    montoOPorcentaje: h.monto,
    razon: h.razon,
  }))
}

/** Campos del contrato que mira la validación, tal como quedan guardados al escribir. */
type CamposValidablesContrato = {
  valorTotal: string
  plazoSemanas?: number | null
  fechaEntregaMaxima?: string | null
  anexoPropuestaIdentificacion?: string | null
}

/**
 * Valida el contrato con la MISMA función que usa la pantalla (requisitosPendientes, en
 * lib/data/contrato-validacion.ts): 0 hitos, suma de porcentajes distinta de 100, fecha o anexo
 * vacíos, plazo inválido o contratante sin nombre se rechazan aquí también.
 * Lo que la pantalla trae consigo se completa desde el proyecto: el cliente vinculado.
 * Corre dentro de la misma transacción que escribe, así que un rechazo no deja filas. No marca
 * el contrato como firmado: solo valida que esté completo.
 */
async function exigirContratoCompleto(
  tx: TransaccionDb,
  proyectoId: string,
  campos: CamposValidablesContrato,
  hitos: readonly HitoParaValidar[],
): Promise<void> {
  const [proyecto] = await tx.select({ clienteId: s.proyectos.clienteId }).from(s.proyectos).where(eq(s.proyectos.id, proyectoId))
  if (!proyecto) throw new Error('El contrato no se guarda: la cotización no existe.')
  let nombreCliente = ''
  if (proyecto.clienteId) {
    const [cliente] = await tx.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, proyecto.clienteId))
    nombreCliente = cliente?.nombre ?? ''
  }
  const pendientes = requisitosPendientes({
    tieneCliente: proyecto.clienteId !== null,
    nombreCliente,
    valorTotal: campos.valorTotal,
    plazoSemanas: campos.plazoSemanas == null ? '' : String(campos.plazoSemanas),
    fechaEntregaMaxima: campos.fechaEntregaMaxima ?? '',
    anexoPropuestaIdentificacion: campos.anexoPropuestaIdentificacion ?? '',
    ...derivarEntradaHitos(campos.valorTotal, hitos),
  })
  if (pendientes.length > 0) {
    throw new Error(`El contrato no se guarda. ${pendientes.map((r) => r.mensaje).join(' ')}`)
  }
}

export const crearContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function crearContratoAction(data: import('@/lib/data/contracts').DatosContratoNuevo): Promise<Contrato> {
  const nuevo = await db.transaction(async (tx) => {
    await exigirContratoCompleto(tx, data.proyectoId, data, data.hitos ?? [])
    const [creado] = await tx
      .insert(s.contratos)
      .values({ proyectoId: data.proyectoId, codigoContrato: data.codigoContrato, ...columnasContrato(data) })
      .returning()
    const hitos = data.hitos ?? []
    if (hitos.length > 0) {
      await tx.insert(s.hitosPago).values(filasHitos(creado.id, hitos))
    }
    return creado as unknown as Contrato
  })

  await registrarConversionOfflineDeContrato(nuevo)
  return nuevo
});

/**
 * t-166: edita un contrato ya existente — el mecanismo que hacía falta para poder corregir
 * o reemitir un contrato sin que el segundo guardado fallara por el UNIQUE de
 * `codigo_contrato` (el código es determinista por proyecto, así que una segunda fila
 * nunca podía existir).
 *
 * Contrato y hitos se escriben en la MISMA transacción: si el plan de pagos quedara a medias
 * con el encabezado actualizado, el contrato impreso ya no cuadraría con los hitos.
 * Devuelve `null` si el id no existe.
 */
export const actualizarContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function actualizarContratoAction(
  id: string,
  data: import('@/lib/data/contracts').DatosContratoEdicion,
): Promise<Contrato | null> {
  const actualizado = await db.transaction(async (tx) => {
    const [previo] = await tx.select({ proyectoId: s.contratos.proyectoId }).from(s.contratos).where(eq(s.contratos.id, id))
    if (!previo) return null
    // Sin `hitos` en la entrada, el plan que queda es el que ya existe: se valida contra ese.
    const hitosQueQuedan: HitoParaValidar[] = data.hitos ?? (await tx
      .select({ tipo: s.hitosPago.tipo, monto: s.hitosPago.montoOPorcentaje })
      .from(s.hitosPago)
      .where(eq(s.hitosPago.contratoId, id)))
    await exigirContratoCompleto(tx, previo.proyectoId, data, hitosQueQuedan)
    const [fila] = await tx
      .update(s.contratos)
      .set({ ...columnasContrato(data), updatedAt: new Date().toISOString() })
      .where(eq(s.contratos.id, id))
      .returning()
    if (!fila) return null

    if (data.hitos !== undefined) {
      // Reemplazo completo del plan de pagos: se borra el anterior y se reinserta el nuevo
      // con `orden` reasignado, para que quitar un hito medio no deje huecos en la numeración.
      await tx.delete(s.hitosPago).where(eq(s.hitosPago.contratoId, id))
      if (data.hitos.length > 0) {
        await tx.insert(s.hitosPago).values(filasHitos(id, data.hitos))
      }
    }
    return fila as unknown as Contrato
  })

  // t-188: la cola es idempotente, así que re-editar el contrato no duplica el evento.
  if (actualizado) await registrarConversionOfflineDeContrato(actualizado)
  return actualizado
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
  const [contenedor] = await db
    .select()
    .from(s.contenedoresDescriptivos)
    .where(eq(s.contenedoresDescriptivos.grupoItemId, grupoItemId))
    .limit(1)
  return (contenedor as unknown as ContenedorDescriptivo) ?? null
});

export const actualizarContenedorDescriptivoGrupoAction = protegerAccion({ permiso: "proyectos:escribir" }, async function actualizarContenedorDescriptivoGrupoAction(
  grupoItemId: string,
  cambios: Partial<Pick<import('@/lib/data/contracts').ContenedorDescriptivo, 'descripcion' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia'>>
): Promise<import('@/lib/data/contracts').ContenedorDescriptivo | null> {
  return db.transaction(async (tx) => {
    // Sanitizar URLs de fotos
    const sanitized = {
      descripcion: cambios.descripcion,
      fotosEspacio: cambios.fotosEspacio ? fotosAGuardar(undefined, cambios.fotosEspacio) : undefined,
      fotosDisenio: cambios.fotosDisenio ? fotosAGuardar(undefined, cambios.fotosDisenio) : undefined,
      fotosReferencia: cambios.fotosReferencia ? fotosAGuardar(undefined, cambios.fotosReferencia) : undefined,
    }

    // Buscar contenedor existente
    const [contenedor] = await tx
      .select()
      .from(s.contenedoresDescriptivos)
      .where(eq(s.contenedoresDescriptivos.grupoItemId, grupoItemId))

    if (!contenedor) {
      // Crear contenedor nuevo si no existe
      const [nuevo] = await tx
        .insert(s.contenedoresDescriptivos)
        .values({
          grupoItemId,
          espacioVarianteId: null,
          ...Object.fromEntries(
            Object.entries(sanitized).filter(([, v]) => v !== undefined)
          ),
        })
        .returning()
      return nuevo as unknown as import('@/lib/data/contracts').ContenedorDescriptivo
    }

    // Actualizar existente
    const [actualizado] = await tx
      .update(s.contenedoresDescriptivos)
      .set({
        ...Object.fromEntries(
          Object.entries(sanitized).filter(([, v]) => v !== undefined)
        ),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(s.contenedoresDescriptivos.id, contenedor.id))
      .returning()

    return actualizado as unknown as import('@/lib/data/contracts').ContenedorDescriptivo
  })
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
  const [origen] = await db.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, espacioId))
  if (!origen) throw new Error(`Espacio no encontrado: ${espacioId}`)

  return db.transaction(async (tx) => {
    // Otra plantilla no puede llamarse igual (H3): se rechaza antes de copiar nada.
    const existentes = await tx.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
    if (nombreDePlantillaDuplicado(nombre, existentes.map((e) => e.nombre))) {
      throw new Error(mensajeNombrePlantillaDuplicado(nombre))
    }
    const variantesEspacio = (await tx.select().from(s.espacioVariantes).where(and(
      eq(s.espacioVariantes.proyectoId, origen.proyectoId),
      eq(s.espacioVariantes.nombreEspacio, origen.nombreEspacio),
    ))).sort(ordenarVariantesOrigenPrimero(origen.id))

    let plantillaOrigen: PlantillaEspacio | null = null

    for (const variante of variantesEspacio) {
      const [plantilla] = await tx.insert(s.plantillasEspacio).values({
        nombre: nombre,
        nombreVariante: variante.nombreVariante || 'Inicial',
        tipoEspacio: variante.tipoEspacio ?? '',
        orden: 0,
        activa: true,
        jornadasDesarrolloTecnico: variante.jornadasDesarrolloTecnico ?? '0',
        jornadasEnsamblajeTaller: variante.jornadasEnsamblajeTaller ?? '0',
        jornadasInstalacionObra: variante.jornadasInstalacionObra ?? '0',
      }).returning()
      if (!plantilla) throw new Error('No se pudo crear la plantilla')
      if (variante.id === origen.id) plantillaOrigen = plantilla as unknown as PlantillaEspacio

      const grupos = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, variante.id))
      const items = await tx.select().from(s.itemsVariante).where(and(
        eq(s.itemsVariante.varianteId, variante.id),
        eq(s.itemsVariante.anulado, false),
      ))

      // Reglas de ítem de plantilla al copiar (normalizarItemParaPlantilla): catálogo sin referencial ni
      // fuente; referencial sin producto con fuente por defecto. Lo no copiable se rechaza antes de insertar.
      const itemsPlantilla = items.map((it) => {
        const normalizado = normalizarItemParaPlantilla({ catalogoId: it.catalogoId, esReferencial: it.esReferencial, fuenteReferencial: it.fuenteReferencial })
        if (!normalizado) {
          throw new Error(`El ítem "${it.nombrePersonalizado ?? ''}" no tiene producto de catálogo ni es referencial con fuente válida; no se puede guardar como plantilla.`)
        }
        const copia = { ...it, ...normalizado }
        exigirItemPlantillaValido({ catalogoId: copia.catalogoId, esReferencial: copia.esReferencial, fuenteReferencial: copia.fuenteReferencial })
        return copia
      })

      const mapaGruposOld2New = new Map<string, string>()
      const gruposOrdenados = [...grupos].sort((a, b) => {
        const depth = (g: typeof grupos[0], visited = new Set<string>()): number => {
          if (!g.padreId || visited.has(g.id)) return 0
          visited.add(g.id)
          const padre = grupos.find((x) => x.id === g.padreId)
          return padre ? 1 + depth(padre, visited) : 0
        }
        return depth(a) - depth(b)
      })
      for (const grupo of gruposOrdenados) {
        const nuevoPadreId = grupo.padreId ? mapaGruposOld2New.get(grupo.padreId) ?? null : null
        const [grupoNuevo] = await tx.insert(s.plantillaGrupos).values({
          plantillaEspacioId: plantilla.id,
          nombre: grupo.nombre,
          padreId: nuevoPadreId,
          orden: grupo.orden,
          jornadasDesarrolloTecnico: grupo.jornadasDesarrolloTecnico,
          jornadasEnsamblajeTaller: grupo.jornadasEnsamblajeTaller,
          jornadasInstalacionObra: grupo.jornadasInstalacionObra,
        }).returning()
        if (grupoNuevo) mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
      }

      if (itemsPlantilla.length > 0) {
        await tx.insert(s.plantillaItems).values(itemsPlantilla.map((it) => ({
          id: undefined,
          plantillaEspacioId: plantilla.id,
          plantillaGrupoId: it.grupoItemId ? mapaGruposOld2New.get(it.grupoItemId) ?? null : null,
          catalogoId: it.catalogoId ?? null,
          nombrePersonalizado: it.nombrePersonalizado ?? '',
          cantidad: it.cantidad,
          precioUnitario: it.catalogoId ? '0' : it.precioUnitario,
          esReferencial: it.esReferencial,
          fuenteReferencial: it.fuenteReferencial,
          grupoReferencial: it.grupoReferencial,
        })))
      }
    }

    if (!plantillaOrigen) throw new Error('No se pudo crear la plantilla de la variante origen')
    return plantillaOrigen
  })
});

/** Orden de variantes: la fila de referencia primero, el resto por nombreVariante. */
function ordenarVariantesOrigenPrimero<T extends { id: string; nombreVariante: string | null }>(origenId: string) {
  return (a: T, b: T): number => {
    if (a.id === origenId) return -1
    if (b.id === origenId) return 1
    return (a.nombreVariante ?? '').localeCompare(b.nombreVariante ?? '')
  }
}

/** Materializa TODAS las variantes de la plantilla como variantes del mismo espacio en el proyecto
 *  (mismo nombre_espacio). Snapshot: los ítems de catálogo toman nombre y precio vigentes del
 *  producto en este momento; la copia no queda enlazada a la plantilla. Devuelve el id del espacio
 *  de la variante de referencia (la que queda activa). */
export const materializarPlantillaAction = protegerAccion({ permiso: "cotizador:escribir" }, async function materializarPlantillaAction(plantillaEspacioId: string, proyectoId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [origen] = await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaEspacioId))
    if (!origen) throw new Error(`Plantilla no encontrada: ${plantillaEspacioId}`)

    const variantes = (await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.nombre, origen.nombre)))
      .sort(ordenarVariantesOrigenPrimero(origen.id))

    // Carga previa de grupos e ítems de todas las variantes para resolver catálogo en una sola consulta.
    const datos = []
    for (const v of variantes) {
      const grupos = await tx.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, v.id))
      const items = await tx.select().from(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, v.id))
      datos.push({ v, grupos, items })
    }
    const idsCatalogo = [...new Set(datos.flatMap((d) => d.items.flatMap((it) => (it.catalogoId ? [it.catalogoId] : []))))]
    const productos = idsCatalogo.length === 0 ? [] : await tx.select({
      id: s.productosCatalogo.id,
      descripcion: s.productosCatalogo.descripcion,
      precioPublico: s.productosCatalogo.precioPublico,
    }).from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, idsCatalogo))
    const mapaProductos = new Map(productos.map((p) => [p.id, p]))

    const hermanos = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
    const ordenNuevo = hermanos.length

    let espacioOrigenId: string | null = null
    for (const { v, grupos, items } of datos) {
      const [nuevoEspacio] = await tx.insert(s.espacioVariantes).values({
        proyectoId,
        nombreEspacio: origen.nombre,
        nombreVariante: v.nombreVariante,
        tipoEspacio: v.tipoEspacio,
        // Una sola variante activa por espacio: la de referencia.
        activa: v.id === origen.id,
        visibleEnPropuestaPublica: true,
        orden: ordenNuevo,
        jornadasDesarrolloTecnico: v.jornadasDesarrolloTecnico,
        jornadasEnsamblajeTaller: v.jornadasEnsamblajeTaller,
        jornadasInstalacionObra: v.jornadasInstalacionObra,
        plantillaEspacioId: v.id,
      }).returning()
      if (!nuevoEspacio) throw new Error('No se pudo crear el espacio de destino')
      if (v.id === origen.id) espacioOrigenId = nuevoEspacio.id

      const espacioId = nuevoEspacio.id

      const mapaGruposOld2New = new Map<string, string>()
      const gruposOrdenados = [...grupos].sort((a, b) => {
        const depth = (g: typeof grupos[0], visited = new Set<string>()): number => {
          if (!g.padreId || visited.has(g.id)) return 0
          visited.add(g.id)
          const padre = grupos.find((x) => x.id === g.padreId)
          return padre ? 1 + depth(padre, visited) : 0
        }
        return depth(a) - depth(b)
      })
      for (const grupo of gruposOrdenados) {
        const nuevoPadreId = grupo.padreId ? mapaGruposOld2New.get(grupo.padreId) ?? null : null
        const [grupoNuevo] = await tx.insert(s.gruposItem).values({
          espacioVarianteId: espacioId,
          nombre: grupo.nombre,
          padreId: nuevoPadreId,
          orden: grupo.orden,
          jornadasDesarrolloTecnico: grupo.jornadasDesarrolloTecnico,
          jornadasEnsamblajeTaller: grupo.jornadasEnsamblajeTaller,
          jornadasInstalacionObra: grupo.jornadasInstalacionObra,
          estado: 'temporal',
          productoCatalogoId: null,
        }).returning()
        if (grupoNuevo) mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
      }

      if (items.length > 0) {
        await tx.insert(s.itemsVariante).values(items.map((it) => {
          const producto = it.catalogoId ? mapaProductos.get(it.catalogoId) : undefined
          if (it.catalogoId && !producto) {
            throw new Error(`Producto de catálogo no encontrado para el ítem "${it.nombrePersonalizado}": ${it.catalogoId}`)
          }
          // Snapshot del precio vigente del catálogo (mismo campo que usa el cotizador: precioPublico).
          const precioUnitario = producto ? (producto.precioPublico ?? '0') : it.precioUnitario
          return {
            id: undefined,
            varianteId: espacioId,
            catalogoId: it.catalogoId ?? null,
            nombrePersonalizado: producto ? producto.descripcion : it.nombrePersonalizado,
            cantidad: it.cantidad,
            precioUnitario,
            // Misma regla que crearItemAction/actualizarItemAction: cantidad x precio, redondeado a pesos.
            // Con NULL el material desaparecía del resumen ERP y de la propuesta pública.
            totalLinea: String(calcularTotalLinea(it.cantidad, precioUnitario)),
            anulado: false,
            esReferencial: it.esReferencial,
            fuenteReferencial: it.fuenteReferencial,
            grupoReferencial: it.grupoReferencial,
            comentario: null,
            grupoItemId: it.plantillaGrupoId ? mapaGruposOld2New.get(it.plantillaGrupoId) ?? null : null,
            fotoUrl: null,
            marca: null,
            referencia: null,
            color: null,
            dimensiones: null,
            acabado: null,
            espesor: null,
            camposPersonalizados: [],
            jornadasDesarrolloTecnico: '0',
            jornadasEnsamblajeTaller: '0',
            jornadasInstalacionObra: '0',
          }
        }))
      }
    }

    if (!espacioOrigenId) throw new Error('No se pudo materializar la variante de referencia')
    return espacioOrigenId
  })
});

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




