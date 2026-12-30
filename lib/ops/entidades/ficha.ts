// lib/ops/entidades/ficha.ts
// Ficha del proyecto y cotizador por MCP (área FICHA). Orden del Supervisor (2026-12-19): todo lo que un humano hace
// en la ficha de una cotización puede hacerlo la IA, con las mismas reglas del ERP.
//
// Escrituras: proponer valida con las MISMAS reglas del ERP sin escribir; confirmar aplica dentro de una transacción
// llamando a la función compartida de lib/cotizador/* (extraída de lib/data/actions/core.ts sin cambiar su lógica).
// Ids: solo los que devolvió una búsqueda reciente del mismo usuario (procedencia de 60 minutos).
// Lo que no se expone y por qué: docs/paridad/ficha.md.
import { z } from 'zod'
import { eq, inArray, like } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConflictoEstado, EntradaInvalida, NoEncontrado } from '../errores'
import { validarEntrada } from '@/lib/validacion/validar'
import {
  espacioActualizarSchema,
  espacioCrearSchema,
  itemActualizarSchema,
  itemCrearSchema,
  jornadasSchema,
  fuenteReferencialEnum,
  parametrosFinancierosSchema,
} from '@/lib/validacion/cotizador'
import { exigirDescuentoContraSubtotal } from '@/lib/validacion/descuento'
import { VarianteNoEliminableError } from '@/lib/data/errors'
import { filtrarEdicionProyecto, type DatosEdicionProyecto } from '@/lib/data/proyecto-edicion'
import { generarCodigoCotizacion, prefijoCodigoFecha } from '@/lib/data/codigos-cotizacion'
import { calcularTotalLinea } from '@/lib/dinero/calculo'
import { totalesDeProyectos } from '@/lib/cotizador/totales-servidor'
import { subtotalConceptosProyectoEn } from '@/lib/cotizador/subtotal-conceptos'
import { aplicarParametrosFinancieros, type ParametrosFinancierosProyecto } from '@/lib/cotizador/parametros-financieros'
import { entradaCondicionesComerciales, guardarCondicionesEn, type EntradaCondicionesComerciales } from '@/lib/cotizador/condiciones'
import { validarAbonosCondiciones } from '@/lib/propuesta/condiciones-comerciales'
import {
  actualizarEspacioEn,
  actualizarJornadasEn,
  crearEspacioEn,
  duplicarEspacioEn,
  eliminarEspacioEn,
  marcarActivaEspacioEn,
  verificarEspacioEliminable,
} from '@/lib/cotizador/espacios'
import { actualizarItemEn, crearItemEn, eliminarItemEn } from '@/lib/cotizador/items'
import { actualizarGrupoItemEn, crearGrupoItemEn, duplicarGrupoEn, eliminarGrupoItemEn } from '@/lib/cotizador/grupos'
import { actualizarDatosProyectoEn, fijarVerificadorEn, valoresNuevoProyecto } from '@/lib/cotizador/proyectos'
import { exigirVerificadorValido } from '@/lib/auth/verificadores'
import { fijarAcabadosEspacioEn } from '@/lib/cotizador/acabados'
import { actualizarArtefactoEn, crearArtefactoEn, type CambiosArtefacto } from '@/lib/cotizador/artefactos'
import { actualizarDescripcionGrupoEn, leerDescripcionGrupoEn } from '@/lib/cotizador/descripcion-grupo'
import { crearDocumentoEn, eliminarDocumentoEn } from '@/lib/cotizador/documentos'
import { guardarEspacioComoPlantillaEn, materializarPlantillaEn, ReglaPlantillaError } from '@/lib/cotizador/plantillas-espacio'
import { mensajeNombrePlantillaDuplicado, nombreDePlantillaDuplicado } from '@/lib/cotizador/plantilla-nombre'
import { imagenesDocumento } from '@/lib/imagen/interno'
import { esUrlPermitida } from '@/lib/r2/sanitize'
import { PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, PREFIJO_COTIZADOR_ARTEFACTO_FOTOS, PREFIJO_COTIZADOR_ITEM_IMAGEN, PREFIJO_COTIZADOR_ESPACIO_DISENIO, PREFIJO_COTIZADOR_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA } from '@/lib/r2/prefijos'
import { SLOT_ESPACIO_DISENIO, SLOT_ESPACIO_FOTOS, SLOT_ESPACIO_REFERENCIA } from '@/lib/imagen/slots/cotizador'
import { SLOT_ARTEFACTO_FOTOS } from '@/lib/imagen/slots/internos'
import { leerImagenes } from '@/lib/imagen/persistencia'
import { esquemaArchivosCampoMcp, esquemaFotoUnicaMcp, esquemaFotosCampoMcp } from '@/lib/validacion/imagen-mcp'
import { esquemaCamposPersonalizadosMcp } from './productos'

// ── Utilidades ─────────────────────────────────────────────────────

/** Errores de las reglas del ERP (texto con prefijo) → errores de operación con código. Lo demás sigue igual. */
function traducir(error: unknown): never {
  if (error instanceof VarianteNoEliminableError) throw new ConflictoEstado(error.message)
  if (error instanceof ReglaPlantillaError) throw error.tipo === 'conflicto' ? new ConflictoEstado(error.message) : new EntradaInvalida(error.message)
  if (error instanceof Error && error.message.startsWith('Entrada inválida')) throw new EntradaInvalida(error.message)
  if (error instanceof Error && error.message.startsWith('No existe el proyecto')) throw new NoEncontrado(error.message)
  if (error instanceof Error && (error.message.startsWith('Espacio no encontrado') || error.message.startsWith('Plantilla no encontrada'))) {
    throw new NoEncontrado(error.message)
  }
  throw error
}

async function conTraduccion<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    return traducir(error)
  }
}

async function proyectoCompleto(ex: Ejecutor, id: string) {
  const [p] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, id)).limit(1)
  if (!p) throw new NoEncontrado('La cotización indicada no existe.')
  return p
}

async function espacioDe(ex: Ejecutor, id: string) {
  const [e] = await ex.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id)).limit(1)
  if (!e) throw new NoEncontrado('El espacio indicado no existe.')
  return e
}

async function itemDe(ex: Ejecutor, id: string) {
  const [it] = await ex.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, id)).limit(1)
  if (!it) throw new NoEncontrado('El ítem indicado no existe.')
  return it
}

async function grupoDe(ex: Ejecutor, id: string) {
  const [g] = await ex.select().from(s.gruposItem).where(eq(s.gruposItem.id, id)).limit(1)
  if (!g) throw new NoEncontrado('El grupo indicado no existe.')
  return g
}

async function artefactoDe(ex: Ejecutor, id: string) {
  const [a] = await ex.select().from(s.espaciosArtefactos).where(eq(s.espaciosArtefactos.id, id)).limit(1)
  if (!a) throw new NoEncontrado('El artefacto indicado no existe.')
  return a
}

async function documentoDe(ex: Ejecutor, id: string) {
  const [d] = await ex.select().from(s.documentosProyecto).where(eq(s.documentosProyecto.id, id)).limit(1)
  if (!d) throw new NoEncontrado('El documento indicado no existe.')
  return d
}

async function plantillaDe(ex: Ejecutor, id: string) {
  const [p] = await ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id)).limit(1)
  if (!p) throw new NoEncontrado('La plantilla indicada no existe.')
  return p
}

/** Producto de catálogo que puede venderse hoy: existe, no está anulado y tiene precio público (mismas reglas que crear_completa). */
async function productoVendible(ex: Ejecutor, id: string): Promise<{ id: string; descripcion: string; precio: string }> {
  const [p] = await ex
    .select({ id: s.productosCatalogo.id, descripcion: s.productosCatalogo.descripcion, precioPublico: s.productosCatalogo.precioPublico, anulado: s.productosCatalogo.anulado })
    .from(s.productosCatalogo)
    .where(eq(s.productosCatalogo.id, id))
    .limit(1)
  if (!p || p.anulado) throw new NoEncontrado('El producto de catálogo no existe o está anulado.')
  if (p.precioPublico === null) throw new EntradaInvalida(`El producto "${p.descripcion}" no tiene precio público.`)
  return { id: p.id, descripcion: p.descripcion, precio: String(p.precioPublico) }
}

const etiquetaEspacio = (e: { nombreEspacio: string; nombreVariante: string | null }) =>
  e.nombreVariante ? `${e.nombreEspacio} · ${e.nombreVariante}` : e.nombreEspacio

// ── Entradas comunes ───────────────────────────────────────────────

const uuid = (campo: string) => z.uuid(`${campo} debe ser un identificador válido`)
const texto = (max: number) => z.string().trim().min(1, 'no puede estar vacío').max(max)
const jornada = z.string().regex(/^\d{1,4}(\.\d{1,2})?$/, 'jornadas: número con hasta 2 decimales (ej. "2.5")')
const cantidad = z
  .string()
  .regex(/^\d{1,6}(\.\d{1,2})?$/, 'cantidad: número con hasta 2 decimales')
  .refine((v) => Number(v) > 0, 'la cantidad debe ser mayor que cero')
const monto = z.string().trim().max(20, 'monto demasiado largo; va como texto en pesos enteros (ej. "15000")')

// ── Lectura ────────────────────────────────────────────────────────

/** Quita las claves sin valor (null o undefined). Las respuestas del MCP se acotan por tamaño (lib/ops/limites.ts): lo vacío no se envía. */
function conValor<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>
}

export const fichaConsultar = definir({
  nombre: 'ficha.consultar',
  descripcion: `Lee la ficha completa de una cotización: datos maestros, cliente, parámetros financieros (IVA, costos operativos, imprevistos, descuento, ajuste), condiciones comerciales, espacios con su descripción, sus fotos (fotosEspacio, fotosDisenio y fotosReferencia: url, alt, pie y valores), sus jornadas de mano de obra, artefactos y acabados, grupos e ítems (anulados incluidos; en cada ítem, los campos vacíos no aparecen: sin fotoUrl, sin marca, sin jornadas), documentos y los totales con mano de obra que calcula el cotizador. Los ids que devuelve sirven para las operaciones ficha.*. Los ítems vienen desde itemsDesde (0 por defecto) e itemsTotal dice cuántos hay: si la respuesta trae _recortes.items, vuelve a pedir con itemsDesde igual a itemsDesde más los mostrados, hasta que no falten ítems.`,
  dominio: 'ficha',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'clientes', 'espacios', 'grupos', 'items', 'productos', 'artefactos', 'acabados', 'documentos'],
  entrada: z.strictObject({ cotizacionId: uuid('cotizacionId'), itemsDesde: z.number().int().min(0).max(100000).optional() }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId, itemsDesde = 0 }, ctx) => {
    const [p] = await ctx.ex.select().from(s.proyectos).where(eq(s.proyectos.id, cotizacionId)).limit(1)
    if (!p) return { encontrado: false }
    await ctx.producir('cotizaciones', p.id)
    const [cliente] = p.clienteId
      ? await ctx.ex.select({ id: s.clientes.id, nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, p.clienteId)).limit(1)
      : []
    if (cliente) await ctx.producir('clientes', cliente.id)
    const espacios = await ctx.ex
      .select()
      .from(s.espacioVariantes)
      .where(eq(s.espacioVariantes.proyectoId, p.id))
      .orderBy(s.espacioVariantes.orden)
    const idsEspacios = espacios.map((e) => e.id)
    // Descripción y fotos de cada espacio viven en contenedores_descriptivos (la misma tabla que lee el ERP).
    const contenedores = idsEspacios.length
      ? await ctx.ex.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.espacioVarianteId, idsEspacios))
      : []
    const contenedorDeEspacio = new Map<string, (typeof contenedores)[number]>()
    for (const c of contenedores) if (c.espacioVarianteId) contenedorDeEspacio.set(c.espacioVarianteId, c)
    const grupos = idsEspacios.length
      ? await ctx.ex.select().from(s.gruposItem).where(inArray(s.gruposItem.espacioVarianteId, idsEspacios)).orderBy(s.gruposItem.orden)
      : []
    // Orden estable (fecha de alta y luego id): la paginación con itemsDesde necesita que cada llamada vea el mismo orden.
    const items = idsEspacios.length
      ? await ctx.ex.select().from(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, idsEspacios)).orderBy(s.itemsVariante.createdAt, s.itemsVariante.id)
      : []
    // Página: desde itemsDesde hasta el final. La salida la acota el adaptador por tamaño; lo que no cabe queda en _recortes.
    const itemsPagina = items.slice(itemsDesde)
    const artefactos = idsEspacios.length
      ? await ctx.ex.select().from(s.espaciosArtefactos).where(inArray(s.espaciosArtefactos.espacioVarianteId, idsEspacios))
      : []
    const acabadosEspacio = idsEspacios.length
      ? await ctx.ex
          .select()
          .from(s.espacioVarianteAcabados)
          .where(inArray(s.espacioVarianteAcabados.espacioVarianteId, idsEspacios))
          .orderBy(s.espacioVarianteAcabados.orden)
      : []
    const documentos = await ctx.ex
      .select()
      .from(s.documentosProyecto)
      .where(eq(s.documentosProyecto.proyectoId, p.id))
      .orderBy(s.documentosProyecto.createdAt)
    for (const e of espacios) await ctx.producir('espacios', e.id)
    for (const g of grupos) await ctx.producir('grupos', g.id)
    // Como antes de paginar, la lectura deja vigentes todos los ítems de la cotización: la paginación es de lectura, no de permiso.
    for (const it of items) await ctx.producir('items', it.id)
    for (const a of artefactos) await ctx.producir('artefactos', a.id)
    for (const acabadoId of new Set(acabadosEspacio.map((a) => a.acabadoId))) await ctx.producir('acabados', acabadoId)
    for (const d of documentos) await ctx.producir('documentos', d.id)
    const productos = [...new Set(items.map((it) => it.catalogoId).filter((x): x is string => x !== null))]
    for (const pid of productos) await ctx.producir('productos', pid)
    const totales = (await totalesDeProyectos(ctx.ex, [p.id])).get(p.id) ?? null
    return {
      encontrado: true,
      proyecto: {
        id: p.id,
        codigo: p.codigo,
        nombreProyecto: p.nombreProyecto,
        estado: p.estado,
        tipoProyecto: p.tipoProyecto,
        direccionObra: p.direccionObra,
        descripcionSemantica: p.descripcionSemantica,
        diasEntregaEstimados: p.diasEntregaEstimados,
        cliente: cliente ?? null,
        parametros: {
          aplicaIva: p.aplicaIva,
          porcentajeIva: p.porcentajeIva,
          garantiaAnios: p.garantiaAnios,
          costosOperativos: p.costosOperativos,
          imprevistosInstalacion: p.imprevistosInstalacion,
          descuentoComercial: p.descuentoComercial,
          ajusteArbitrario: p.ajusteArbitrario,
        },
        condicionesComerciales: p.condicionesComerciales,
      },
      espacios: espacios.map((e) => ({
        id: e.id,
        descripcion: contenedorDeEspacio.get(e.id)?.descripcion ?? null,
        fotosEspacio: leerImagenes(contenedorDeEspacio.get(e.id)?.fotosEspacio),
        fotosDisenio: leerImagenes(contenedorDeEspacio.get(e.id)?.fotosDisenio),
        fotosReferencia: leerImagenes(contenedorDeEspacio.get(e.id)?.fotosReferencia),
        nombreEspacio: e.nombreEspacio,
        nombreVariante: e.nombreVariante,
        tipoEspacio: e.tipoEspacio,
        activa: e.activa,
        visibleEnPropuestaPublica: e.visibleEnPropuestaPublica,
        orden: e.orden,
        jornadas: {
          desarrolloTecnico: e.jornadasDesarrolloTecnico,
          ensamblajeTaller: e.jornadasEnsamblajeTaller,
          instalacionObra: e.jornadasInstalacionObra,
        },
        artefactos: artefactos
          .filter((a) => a.espacioVarianteId === e.id)
          .map((a) => ({
            id: a.id,
            categoria: a.categoria,
            dimensionesMm: a.dimensionesMm,
            tipoSpecifique: a.tipoSpecifique,
            ubicacion: a.ubicacion,
            descripcion: a.descripcion,
            requiereVerificacion: a.requiereVerificacion,
            validado: a.validadoEn !== null,
            fotoUrls: leerImagenes(a.fotoUrls),
            archivosUrls: a.archivosUrls,
          })),
        acabados: acabadosEspacio
          .filter((a) => a.espacioVarianteId === e.id)
          .map((a) => ({ acabadoId: a.acabadoId, descripcionUso: a.descripcionUso, orden: a.orden })),
      })),
      grupos: grupos.map((g) => ({ id: g.id, espacioId: g.espacioVarianteId, padreId: g.padreId, nombre: g.nombre, orden: g.orden })),
      itemsTotal: items.length,
      itemsDesde,
      items: itemsPagina.map((it) => ({
        id: it.id,
        espacioId: it.varianteId,
        productoId: it.catalogoId,
        nombre: it.nombrePersonalizado,
        cantidad: it.cantidad,
        precioUnitario: it.precioUnitario,
        totalLinea: it.totalLinea,
        anulado: it.anulado,
        esReferencial: it.esReferencial,
        comentario: it.comentario,
        grupoId: it.grupoItemId,
        // Lo que el ERP guarda además: solo los campos con valor. Un ítem vacío no debe pesar más que antes.
        ...conValor({
          fotoUrl: it.fotoUrl,
          marca: it.marca,
          referencia: it.referencia,
          color: it.color,
          dimensiones: it.dimensiones,
          acabado: it.acabado,
          espesor: it.espesor,
          camposPersonalizados: Array.isArray(it.camposPersonalizados) && it.camposPersonalizados.length > 0 ? it.camposPersonalizados : null,
          jornadasDesarrolloTecnico: Number(it.jornadasDesarrolloTecnico) > 0 ? it.jornadasDesarrolloTecnico : null,
          jornadasEnsamblajeTaller: Number(it.jornadasEnsamblajeTaller) > 0 ? it.jornadasEnsamblajeTaller : null,
          jornadasInstalacionObra: Number(it.jornadasInstalacionObra) > 0 ? it.jornadasInstalacionObra : null,
          fuenteReferencial: it.fuenteReferencial,
          grupoReferencial: it.grupoReferencial,
        }),
      })),
      documentos: documentos.map((d) => ({
        id: d.id,
        etapa: d.etapa,
        alojador: d.alojador,
        nombre: d.nombre,
        enlaces: Array.isArray(d.imagenes) ? d.imagenes.length : 0,
      })),
      totales,
    }
  },
})

// ── Cotización (datos maestros) ────────────────────────────────────

export const fichaCrear = definir({
  nombre: 'ficha.crear',
  descripcion: `Crea una cotización vacía: sin cliente y sin espacios, en estado activa, con código COT-AAAA-MM-DD-NNN. Después se asigna cliente (ficha.cliente_asignar) y se agregan espacios e ítems. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  reintentaCodigoRepetido: true,
  entrada: z.strictObject({ nombreProyecto: texto(120), direccionObra: texto(300).optional() }),
  salida: z.object({ proyectoId: z.string(), codigo: z.string() }),
  proponer: async (entrada) => ({
    resumen: `Crear la cotización "${entrada.nombreProyecto}" vacía (sin cliente, estado activa).`,
    payload: entrada,
  }),
  aplicar: async (payload, tx, ctx) => {
    const datos = payload as { nombreProyecto: string; direccionObra?: string }
    const hoy = ctx.ahora()
    const prefijo = prefijoCodigoFecha(hoy)
    const delDia = await tx.select({ codigo: s.proyectos.codigo }).from(s.proyectos).where(like(s.proyectos.codigo, `${prefijo}%`))
    const codigo = generarCodigoCotizacion(hoy, delDia.length + 1)
    const [nuevo] = await tx.insert(s.proyectos).values(valoresNuevoProyecto(codigo, datos, '0')).returning({ id: s.proyectos.id, codigo: s.proyectos.codigo })
    if (!nuevo) throw new Error('ficha.crear: no se creó la cotización')
    return { proyectoId: nuevo.id, codigo: nuevo.codigo }
  },
})

export const fichaDatosActualizar = definir({
  nombre: 'ficha.datos_actualizar',
  descripcion: `Edita los datos maestros de una cotización: nombre, dirección de obra, descripción, días de entrega y tipo. No cambia estado, montos ni IVA (tienen sus propias operaciones).`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: uuid('cotizacionId'),
    nombreProyecto: texto(120).optional(),
    direccionObra: texto(300).nullable().optional(),
    descripcionSemantica: z.string().trim().max(2000).nullable().optional(),
    diasEntregaEstimados: z.number().int().min(0).max(3650).nullable().optional(),
    tipoProyecto: z.enum(['personalizado', 'producto_fijo']).optional(),
  }),
  salida: z.object({ cotizacionId: z.string() }),
  proponer: async ({ cotizacionId, ...cambios }, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, cotizacionId)
      const limpio = filtrarEdicionProyecto(cambios)
      const campos = Object.keys(limpio)
      if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
      return {
        resumen: `Editar "${p.nombreProyecto}" (${p.codigo}): ${campos.join(', ')}.`,
        payload: { cotizacionId, cambios: limpio },
      }
    }),
  aplicar: async (payload, tx) => {
    const { cotizacionId, cambios } = payload as { cotizacionId: string; cambios: DatosEdicionProyecto }
    const r = await actualizarDatosProyectoEn(tx, cotizacionId, cambios)
    if (!r) throw new NoEncontrado('La cotización indicada no existe.')
    return { cotizacionId }
  },
})

export const fichaClienteAsignar = definir({
  nombre: 'ficha.cliente_asignar',
  descripcion: `Asigna o cambia el cliente de una cotización (clienteId de clientes.buscar o de cotizacion.buscar). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones', 'clientes'],
  entrada: z.strictObject({ cotizacionId: uuid('cotizacionId'), clienteId: uuid('clienteId') }),
  salida: z.object({ cotizacionId: z.string(), clienteId: z.string() }),
  proponer: async ({ cotizacionId, clienteId }, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, cotizacionId)
      const [c] = await ctx.ex.select({ id: s.clientes.id, nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, clienteId)).limit(1)
      if (!c) throw new NoEncontrado('El cliente indicado no existe.')
      return {
        resumen: `Asignar a "${c.nombre}" la cotización "${p.nombreProyecto}" (${p.codigo}).`,
        payload: { cotizacionId, clienteId },
      }
    }),
  aplicar: async ({ cotizacionId, clienteId }, tx) => {
    const r = await actualizarDatosProyectoEn(tx, cotizacionId, { clienteId })
    if (!r) throw new NoEncontrado('La cotización indicada no existe.')
    return { cotizacionId, clienteId }
  },
})

/** La regla del verificador (empleado activo con rol de comercial) con error tipado para la propuesta. */
async function verificarRegla(verificadorId: string): Promise<void> {
  try {
    await exigirVerificadorValido(verificadorId)
  } catch {
    throw new EntradaInvalida('La persona indicada no puede ser verificador: debe ser un empleado activo con rol de comercial.')
  }
}

export const fichaVerificadorFijar = definir({
  nombre: 'ficha.verificador_fijar',
  descripcion: `Fija el verificador de la cotización: un empleado activo con rol de comercial. El personaId es el de equipo.personas_buscar. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones', 'personas'],
  entrada: z.strictObject({ cotizacionId: uuid('cotizacionId'), personaId: uuid('personaId') }),
  salida: z.object({ cotizacionId: z.string(), personaId: z.string() }),
  proponer: async ({ cotizacionId, personaId }, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, cotizacionId)
      const [persona] = await ctx.ex.select({ nombre: s.personas.nombre }).from(s.personas).where(eq(s.personas.id, personaId)).limit(1)
      if (!persona) throw new NoEncontrado('La persona indicada no existe.')
      await verificarRegla(personaId)
      return {
        resumen: `Fijar a "${persona.nombre}" como verificador de "${p.nombreProyecto}" (${p.codigo}).`,
        payload: { cotizacionId, personaId },
      }
    }),
  aplicar: async ({ cotizacionId, personaId }, tx) => {
    const r = await fijarVerificadorEn(tx, cotizacionId, personaId)
    if (!r) throw new NoEncontrado('La cotización indicada no existe.')
    return { cotizacionId, personaId }
  },
})

// ── Parámetros financieros y condiciones ───────────────────────────

const CAMPOS_PARAMETROS = [
  'aplicaIva', 'porcentajeIva', 'garantiaAnios', 'costosOperativos', 'imprevistosInstalacion', 'descuentoComercial', 'ajusteArbitrario',
] as const

const ETIQUETA_PARAMETRO: Record<(typeof CAMPOS_PARAMETROS)[number], string> = {
  aplicaIva: 'IVA aplica',
  porcentajeIva: '% IVA',
  garantiaAnios: 'garantía (años)',
  costosOperativos: 'costos operativos',
  imprevistosInstalacion: 'imprevistos',
  descuentoComercial: 'descuento comercial',
  ajusteArbitrario: 'ajuste',
}

export const fichaParametrosFinancierosActualizar = definir({
  nombre: 'ficha.parametros_financieros_actualizar',
  descripcion: `Cambia parámetros financieros de una cotización: IVA (aplica y porcentaje 0-100), garantía en años, costos operativos, imprevistos, descuento comercial (en pesos, no negativo, sin superar el subtotal de conceptos) y ajuste. Cada cambio de monto queda auditado. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: uuid('cotizacionId'),
    aplicaIva: z.boolean().optional(),
    porcentajeIva: z.string().trim().max(6).optional(),
    garantiaAnios: z.number().int().min(0).max(50).optional(),
    costosOperativos: monto.optional(),
    imprevistosInstalacion: monto.optional(),
    descuentoComercial: monto.optional(),
    ajusteArbitrario: monto.optional(),
  }),
  salida: z.object({ cotizacionId: z.string() }),
  proponer: async ({ cotizacionId, ...partial }, ctx) =>
    conTraduccion(async () => {
      const previo = await proyectoCompleto(ctx.ex, cotizacionId)
      const datos = validarEntrada(parametrosFinancierosSchema, partial)
      if (datos.porcentajeIva !== undefined && Number(datos.porcentajeIva) > 100) {
        throw new EntradaInvalida('El porcentaje de IVA debe estar entre 0 y 100.')
      }
      if (datos.descuentoComercial !== undefined) {
        const subtotal = await subtotalConceptosProyectoEn(ctx.ex, cotizacionId, {
          costosOperativos: datos.costosOperativos ?? previo.costosOperativos,
          imprevistosInstalacion: datos.imprevistosInstalacion ?? previo.imprevistosInstalacion,
          ajusteArbitrario: datos.ajusteArbitrario ?? previo.ajusteArbitrario,
        })
        exigirDescuentoContraSubtotal(datos.descuentoComercial, subtotal)
      }
      const cambios = CAMPOS_PARAMETROS.filter((c) => datos[c] !== undefined).map(
        (c) => `${ETIQUETA_PARAMETRO[c]} ${String(previo[c] ?? '—')} → ${String(datos[c])}`,
      )
      if (cambios.length === 0) throw new EntradaInvalida('Indica al menos un parámetro a cambiar.')
      return {
        resumen: `Cambiar en "${previo.nombreProyecto}" (${previo.codigo}): ${cambios.join('; ')}.`,
        payload: { cotizacionId, partial: datos },
      }
    }),
  aplicar: async ({ cotizacionId, partial }, tx, ctx) => {
    const r = await conTraduccion(() =>
      aplicarParametrosFinancieros(tx, cotizacionId, partial as ParametrosFinancierosProyecto, {
        usuarioId: ctx.usuario.usuarioId,
        rol: ctx.usuario.rol,
      }),
    )
    if (!r) throw new NoEncontrado('La cotización indicada no existe.')
    return { cotizacionId }
  },
})

export const fichaCondicionesGuardar = definir({
  nombre: 'ficha.condiciones_guardar',
  descripcion: `Guarda las condiciones comerciales de una cotización (garantía en años, días de entrega, abonos que suman 100, textos de garantía). Reemplaza el bloque completo; lo que no se envía hereda de los parámetros del sistema. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: uuid('cotizacionId'), ...entradaCondicionesComerciales.shape }),
  salida: z.object({ cotizacionId: z.string() }),
  proponer: async ({ cotizacionId, ...condiciones }, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, cotizacionId)
      const validadas = validarEntrada(entradaCondicionesComerciales, condiciones)
      if (validadas.abonos != null) {
        const abonos = validarAbonosCondiciones(validadas.abonos)
        if (!abonos.ok) throw new EntradaInvalida(abonos.error)
      }
      const partes = [
        `garantía ${validadas.garantiaAnios ?? 'la del sistema'}`,
        `entrega ${validadas.diasEntrega ?? 'la del sistema'} días`,
        `abonos ${validadas.abonos ? validadas.abonos.map((a) => `${a.razon} ${a.porcentaje}%`).join(', ') : 'los del sistema'}`,
      ]
      return {
        resumen: `Guardar condiciones comerciales de "${p.nombreProyecto}" (${p.codigo}): ${partes.join('; ')}.`,
        payload: { cotizacionId, condiciones: validadas },
      }
    }),
  aplicar: async ({ cotizacionId, condiciones }, tx) => {
    await conTraduccion(() => guardarCondicionesEn(tx, cotizacionId, condiciones as EntradaCondicionesComerciales))
    return { cotizacionId }
  },
})

// ── Espacios y variantes ───────────────────────────────────────────

const ETIQUETAS_JORNADA = 'desarrollo técnico, ensamblaje y instalación'

export const fichaJornadasFijar = definir({
  nombre: 'ficha.jornadas_fijar',
  descripcion: `Fija las jornadas de mano de obra de un espacio (desarrollo técnico, ensamblaje y de instalación). Estas jornadas multiplicadas por la tarifa de cada rol son la mano de obra que suma al total de la cotización. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    jornadasDesarrolloTecnico: jornada,
    jornadasEnsamblajeTaller: jornada,
    jornadasInstalacionObra: jornada,
  }),
  salida: z.object({ espacioId: z.string() }),
  proponer: async (entrada, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, entrada.espacioId)
      const datos = validarEntrada(jornadasSchema, {
        jornadasDesarrolloTecnico: entrada.jornadasDesarrolloTecnico,
        jornadasEnsamblajeTaller: entrada.jornadasEnsamblajeTaller,
        jornadasInstalacionObra: entrada.jornadasInstalacionObra,
      })
      return {
        resumen: `Fijar las jornadas de "${etiquetaEspacio(e)}" (${ETIQUETAS_JORNADA}): ${datos.jornadasDesarrolloTecnico} / ${datos.jornadasEnsamblajeTaller} / ${datos.jornadasInstalacionObra}.`,
        payload: { espacioId: e.id, jornadas: datos },
      }
    }),
  aplicar: async ({ espacioId, jornadas }, tx) => {
    await conTraduccion(() => actualizarJornadasEn(tx, espacioId, jornadas))
    return { espacioId }
  },
})

export const fichaEspacioCrear = definir({
  nombre: 'ficha.espacio_crear',
  descripcion: `Agrega un espacio a la cotización (por ejemplo "Cocina", "Closet"). Queda activo, con sus jornadas (0 si no se indican). Para ítems, usa ficha.item_agregar sobre el espacioId devuelto. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: uuid('cotizacionId'),
    nombreEspacio: texto(80),
    nombreVariante: texto(80).optional(),
    tipoEspacio: z.string().trim().max(60).optional(),
    visibleEnPropuestaPublica: z.boolean().optional(),
    jornadasDesarrolloTecnico: jornada.optional(),
    jornadasEnsamblajeTaller: jornada.optional(),
    jornadasInstalacionObra: jornada.optional(),
  }),
  salida: z.object({ espacioId: z.string() }),
  proponer: async ({ cotizacionId, ...resto }, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, cotizacionId)
      const datos = validarEntrada(espacioCrearSchema, { proyectoId: cotizacionId, ...resto })
      return {
        resumen: `Agregar el espacio "${datos.nombreEspacio}" a "${p.nombreProyecto}" (${p.codigo}).`,
        payload: datos,
      }
    }),
  aplicar: async (payload, tx) => {
    const e = await conTraduccion(() => crearEspacioEn(tx, payload as Parameters<typeof crearEspacioEn>[1]))
    return { espacioId: e.id }
  },
})

export const fichaEspacioActualizar = definir({
  nombre: 'ficha.espacio_actualizar',
  descripcion: `Edita un espacio: nombre, nombre de la variante, tipo, descripción (texto del espacio) y visibilidad en la propuesta pública. Fotos: fotosEspacio, fotosDisenio y fotosReferencia, cada una con la carpeta de su campo (URL de archivos.subir con destino espacio_foto, espacio_diseno o espacio_referencia). Cada lista REEMPLAZA la anterior: para agregar una foto, lee primero con ficha.consultar y envía la lista completa. valores.descripcion es el texto de la foto que sale a la propuesta pública. Para cambiar la variante activa usa ficha.variante_activar.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    nombreEspacio: texto(80).optional(),
    nombreVariante: texto(80).optional(),
    tipoEspacio: z.string().trim().max(60).nullable().optional(),
    descripcion: z.string().trim().max(2000).nullable().optional(),
    visibleEnPropuestaPublica: z.boolean().optional(),
    fotosEspacio: esquemaFotosCampoMcp(SLOT_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_FOTOS).describe('Fotos del espacio: lista completa (reemplaza la anterior). Cada url viene de archivos.subir con destino espacio_foto.'),
    fotosDisenio: esquemaFotosCampoMcp(SLOT_ESPACIO_DISENIO, PREFIJO_COTIZADOR_ESPACIO_DISENIO).describe('Diseño o render del espacio: lista completa (reemplaza la anterior). Cada url viene de archivos.subir con destino espacio_diseno.'),
    fotosReferencia: esquemaFotosCampoMcp(SLOT_ESPACIO_REFERENCIA, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA).describe('Referencias visuales del cliente: lista completa (reemplaza la anterior). Cada url viene de archivos.subir con destino espacio_referencia.'),
  }),
  salida: z.object({ espacioId: z.string() }),
  proponer: async ({ espacioId, ...resto }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      const datos = validarEntrada(espacioActualizarSchema, resto)
      const campos = Object.keys(datos).filter((k) => (datos as Record<string, unknown>)[k] !== undefined)
      if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
      return {
        resumen: `Editar el espacio "${etiquetaEspacio(e)}": ${campos.join(', ')}.`,
        payload: { espacioId, cambios: datos },
      }
    }),
  aplicar: async ({ espacioId, cambios }, tx) => {
    const r = await conTraduccion(() => actualizarEspacioEn(tx, espacioId, cambios as Parameters<typeof actualizarEspacioEn>[2]))
    if (!r) throw new NoEncontrado('El espacio indicado no existe.')
    return { espacioId }
  },
})

export const fichaVarianteActivar = definir({
  nombre: 'ficha.variante_activar',
  descripcion: `Marca una variante como la activa de su espacio. Las demás variantes del mismo espacio quedan inactivas (es la que cuenta para el total y la propuesta). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({ espacioId: uuid('espacioId') }),
  salida: z.object({ espacioId: z.string() }),
  proponer: async ({ espacioId }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      return {
        resumen: e.activa
          ? `La variante "${etiquetaEspacio(e)}" ya está activa; no cambia nada.`
          : `Activar la variante "${etiquetaEspacio(e)}" (las demás variantes de "${e.nombreEspacio}" quedan inactivas).`,
        payload: { espacioId },
      }
    }),
  aplicar: async ({ espacioId }, tx) => {
    const r = await conTraduccion(() => marcarActivaEspacioEn(tx, espacioId))
    if (!r) throw new NoEncontrado('El espacio indicado no existe.')
    return { espacioId }
  },
})

export const fichaEspacioEliminar = definir({
  nombre: 'ficha.espacio_eliminar',
  descripcion: `Elimina un espacio con todos sus ítems y grupos. Falla si la variante tiene lista de materiales (BOM) o módulos de producción. Igual que el ERP: no se bloquea por contrato. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({ espacioId: uuid('espacioId') }),
  salida: z.object({ espacioId: z.string(), eliminado: z.boolean() }),
  proponer: async ({ espacioId }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      await verificarEspacioEliminable(ctx.ex, espacioId)
      return {
        resumen: `Eliminar el espacio "${etiquetaEspacio(e)}" con todos sus ítems. No se puede deshacer.`,
        payload: { espacioId },
      }
    }),
  aplicar: async ({ espacioId }, tx) => {
    const ok = await conTraduccion(() => eliminarEspacioEn(tx, espacioId))
    if (!ok) throw new NoEncontrado('El espacio indicado no existe.')
    return { espacioId, eliminado: true }
  },
})

export const fichaEspacioDuplicar = definir({
  nombre: 'ficha.espacio_duplicar',
  descripcion: `Duplica un espacio. Sin nuevoNombreEspacio crea una variante inactiva del mismo espacio; con nuevoNombreEspacio crea un espacio nuevo activo. vacio=true copia sin ítems ni grupos. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    vacio: z.boolean(),
    nuevoNombreEspacio: texto(80).optional(),
  }),
  salida: z.object({ espacioId: z.string() }),
  proponer: async (entrada, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, entrada.espacioId)
      const copia = entrada.vacio ? 'vacía' : 'con sus ítems y grupos'
      return {
        resumen: entrada.nuevoNombreEspacio
          ? `Crear el espacio "${entrada.nuevoNombreEspacio}" (activo), ${copia}, a partir de "${etiquetaEspacio(e)}".`
          : `Duplicar la variante "${etiquetaEspacio(e)}" como variante inactiva, ${copia}.`,
        payload: entrada,
      }
    }),
  aplicar: async ({ espacioId, vacio, nuevoNombreEspacio }, tx) => {
    const nuevo = await conTraduccion(() => duplicarEspacioEn(tx, espacioId, { vacio, nuevoNombreEspacio }))
    if (!nuevo) throw new NoEncontrado('El espacio indicado no existe.')
    return { espacioId: nuevo.id }
  },
})

// ── Ítems ──────────────────────────────────────────────────────────

/** Foto propia de un ítem: una foto ya subida con archivos.subir (destino item_imagen). Una sola, como en el ERP. */
const esquemaFotoItem = esquemaFotoUnicaMcp(
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  'La foto del ítem debe ser una imagen ya subida con el destino item_imagen (archivos.subir).',
)

export const fichaItemAgregar = definir({
  nombre: 'ficha.item_agregar',
  descripcion: `Agrega un producto del catálogo a un espacio. El precio lo pone el catálogo (no se puede enviar otro). Puede llevar una foto propia (de archivos.subir, destino item_imagen). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios', 'productos'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    productoId: uuid('productoId'),
    cantidad,
    comentario: z.string().trim().max(500).optional(),
    nombrePersonalizado: texto(120).optional(),
    fotoUrl: esquemaFotoItem.optional(),
  }),
  salida: z.object({ itemId: z.string(), totalLinea: z.string() }),
  proponer: async (entrada, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, entrada.espacioId)
      const producto = await productoVendible(ctx.ex, entrada.productoId)
      validarEntrada(itemCrearSchema, {
        varianteId: e.id,
        catalogoId: producto.id,
        cantidad: entrada.cantidad,
        precioUnitario: producto.precio,
        comentario: entrada.comentario,
        nombrePersonalizado: entrada.nombrePersonalizado,
        fotoUrl: entrada.fotoUrl,
      })
      const total = calcularTotalLinea(entrada.cantidad, producto.precio)
      return {
        resumen: `Agregar a "${etiquetaEspacio(e)}": ${entrada.cantidad} × ${producto.descripcion} a $${producto.precio} c/u (total $${total}).`,
        payload: {
          espacioId: e.id,
          productoId: producto.id,
          cantidad: entrada.cantidad,
          comentario: entrada.comentario ?? null,
          nombrePersonalizado: entrada.nombrePersonalizado ?? null,
          fotoUrl: entrada.fotoUrl ?? null,
        },
      }
    }),
  aplicar: async (payload, tx) => {
    const p = payload as { espacioId: string; productoId: string; cantidad: string; comentario: string | null; nombrePersonalizado: string | null; fotoUrl: string | null }
    // El precio se lee del catálogo AL APLICAR: lo que cuenta es el precio vigente, no el de la propuesta.
    const producto = await conTraduccion(() => productoVendible(tx, p.productoId))
    const item = await conTraduccion(() =>
      crearItemEn(tx, {
        varianteId: p.espacioId,
        catalogoId: producto.id,
        cantidad: p.cantidad,
        precioUnitario: producto.precio,
        comentario: p.comentario,
        nombrePersonalizado: p.nombrePersonalizado,
        fotoUrl: p.fotoUrl,
      }),
    )
    return { itemId: item.id, totalLinea: String(item.totalLinea) }
  },
})

export const fichaItemLibreAgregar = definir({
  nombre: 'ficha.item_libre_agregar',
  descripcion: `Agrega un ítem libre a un espacio: sin producto de catálogo, con nombre, cantidad y precio propios (como el alta libre del ERP). Puede ser referencial (con su fuente y su grupo referencial) y puede ir dentro de un grupo del mismo espacio (grupoId de ficha.consultar). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios', 'grupos'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    nombrePersonalizado: texto(120),
    cantidad,
    precioUnitario: monto,
    comentario: z.string().trim().max(500).optional(),
    esReferencial: z.boolean().optional(),
    fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
    grupoReferencial: texto(120).nullable().optional(),
    grupoId: uuid('grupoId').optional(),
  }),
  salida: z.object({ itemId: z.string(), totalLinea: z.string() }),
  proponer: async (entrada, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, entrada.espacioId)
      if (entrada.grupoId) {
        const g = await grupoDe(ctx.ex, entrada.grupoId)
        if (g.espacioVarianteId !== e.id) throw new EntradaInvalida('El grupo pertenece a otro espacio.')
      }
      const datos = validarEntrada(itemCrearSchema, {
        varianteId: e.id,
        catalogoId: null,
        cantidad: entrada.cantidad,
        precioUnitario: entrada.precioUnitario,
        nombrePersonalizado: entrada.nombrePersonalizado,
        comentario: entrada.comentario,
        esReferencial: entrada.esReferencial,
        fuenteReferencial: entrada.fuenteReferencial,
        grupoReferencial: entrada.grupoReferencial,
        grupoItemId: entrada.grupoId,
      })
      const precio = datos.precioUnitario ?? '0'
      const total = calcularTotalLinea(datos.cantidad, precio)
      return {
        resumen: `Agregar a "${etiquetaEspacio(e)}" el ítem libre "${datos.nombrePersonalizado}": ${datos.cantidad} × $${precio} c/u (total $${total})${datos.esReferencial ? ', referencial' : ''}.`,
        payload: {
          espacioId: e.id,
          nombrePersonalizado: datos.nombrePersonalizado,
          cantidad: datos.cantidad,
          precioUnitario: precio,
          comentario: datos.comentario ?? null,
          esReferencial: datos.esReferencial ?? false,
          fuenteReferencial: datos.fuenteReferencial ?? null,
          grupoReferencial: datos.grupoReferencial ?? null,
          grupoId: datos.grupoItemId ?? null,
        },
      }
    }),
  aplicar: async (payload, tx) => {
    const p = payload as {
      espacioId: string
      nombrePersonalizado: string
      cantidad: string
      precioUnitario: string
      comentario: string | null
      esReferencial: boolean
      fuenteReferencial: z.infer<typeof fuenteReferencialEnum> | null
      grupoReferencial: string | null
      grupoId: string | null
    }
    const item = await conTraduccion(() =>
      crearItemEn(tx, {
        varianteId: p.espacioId,
        catalogoId: null,
        cantidad: p.cantidad,
        precioUnitario: p.precioUnitario,
        nombrePersonalizado: p.nombrePersonalizado,
        comentario: p.comentario,
        esReferencial: p.esReferencial,
        fuenteReferencial: p.fuenteReferencial,
        grupoReferencial: p.grupoReferencial,
        grupoItemId: p.grupoId,
      }),
    )
    return { itemId: item.id, totalLinea: String(item.totalLinea) }
  },
})

export const fichaItemActualizar = definir({
  nombre: 'ficha.item_actualizar',
  descripcion: `Cambia la cantidad, el comentario, el nombre personalizado, la foto propia (de archivos.subir, destino item_imagen; null la quita), la ficha técnica (marca, referencia, color, dimensiones, acabado, espesor; null la vacía), los campos personalizados (la lista reemplaza la anterior; [] la vacía), las jornadas (desarrollo técnico, ensamblaje en taller e instalación en obra; no suman a la mano de obra del total: decisión pendiente del Supervisor) o si el ítem es referencial. Si envías esReferencial, la fuente y el grupo referencial que no envíes quedan vacíos (igual que en el ERP). Precio y producto: precioUnitario (pesos enteros) cambia el precio de cualquier ítem, de catálogo o libre; catalogoId cambia el producto de catálogo (debe estar vigente y tener precio): el nombre personalizado queda vacío y el precio es el del catálogo, salvo que envíes precioUnitario. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['items', 'productos'],
  entrada: z.strictObject({
    itemId: uuid('itemId'),
    cantidad: cantidad.optional(),
    catalogoId: uuid('catalogoId').optional(),
    precioUnitario: monto.optional(),
    comentario: z.string().trim().max(500).nullable().optional(),
    nombrePersonalizado: texto(120).nullable().optional(),
    fotoUrl: esquemaFotoItem.nullable().optional(),
    marca: texto(120).nullable().optional(),
    referencia: texto(120).nullable().optional(),
    color: texto(120).nullable().optional(),
    dimensiones: texto(120).nullable().optional(),
    acabado: texto(120).nullable().optional(),
    espesor: texto(60).nullable().optional(),
    camposPersonalizados: esquemaCamposPersonalizadosMcp.optional(),
    jornadasDesarrolloTecnico: jornada.optional(),
    jornadasEnsamblajeTaller: jornada.optional(),
    jornadasInstalacionObra: jornada.optional(),
    esReferencial: z.boolean().optional(),
    fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
    grupoReferencial: texto(120).nullable().optional(),
  }),
  salida: z.object({ itemId: z.string() }),
  proponer: async ({ itemId, ...resto }, ctx) =>
    conTraduccion(async () => {
      const it = await itemDe(ctx.ex, itemId)
      // Cambio de producto, como el ERP: el producto debe estar vigente y tener precio; el nombre personalizado queda
      // vacío (si no llega otro) y el precio es el del catálogo (si no llega precioUnitario).
      const producto = resto.catalogoId === undefined ? null : await productoVendible(ctx.ex, resto.catalogoId)
      const alCambiarProducto = producto
        ? {
            catalogoId: producto.id,
            nombrePersonalizado: resto.nombrePersonalizado === undefined ? null : resto.nombrePersonalizado,
            precioUnitario: resto.precioUnitario ?? producto.precio,
          }
        : {}
      // Mismo criterio que el modal del ERP: al enviar esReferencial, la fuente y el grupo referencial se reemplazan (vacíos si no llegan).
      const referencial = resto.esReferencial === undefined ? {} : { fuenteReferencial: resto.fuenteReferencial ?? null, grupoReferencial: resto.grupoReferencial ?? null }
      const datos = validarEntrada(itemActualizarSchema, { ...resto, ...referencial, ...alCambiarProducto })
      const campos = Object.keys(datos).filter((k) => (datos as Record<string, unknown>)[k] !== undefined)
      if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
      const e = await espacioDe(ctx.ex, it.varianteId)
      const cambios = campos.map((k) => {
        if (k === 'catalogoId') return `producto → "${producto?.descripcion ?? ''}"`
        if (k === 'precioUnitario') return `precio $${Number(it.precioUnitario)} → $${Number(datos.precioUnitario ?? 0)}`
        return k
      })
      return {
        resumen: `Cambiar un ítem de "${etiquetaEspacio(e)}": ${cambios.join(', ')}.`,
        // precioDelCatalogo: el precio sale del catálogo AL APLICAR (como ficha.item_agregar), no el de la propuesta.
        payload: { itemId, cambios: datos, precioDelCatalogo: producto !== null && resto.precioUnitario === undefined },
      }
    }),
  aplicar: async ({ itemId, cambios, precioDelCatalogo }, tx) => {
    const aplicar = { ...(cambios as Record<string, unknown>) } as Parameters<typeof actualizarItemEn>[2]
    if (precioDelCatalogo && typeof aplicar.catalogoId === 'string') {
      const producto = await conTraduccion(() => productoVendible(tx, aplicar.catalogoId as string))
      aplicar.precioUnitario = producto.precio
    }
    const r = await conTraduccion(() => actualizarItemEn(tx, itemId, aplicar))
    if (!r) throw new NoEncontrado('El ítem indicado no existe.')
    return { itemId }
  },
})

export const fichaItemEliminar = definir({
  nombre: 'ficha.item_eliminar',
  descripcion: `Quita un ítem de la cotización. Si la cotización ya tiene contrato o el ítem aparece en una lista de materiales, el ítem queda anulado (no se borra), igual que en el ERP. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['items'],
  entrada: z.strictObject({ itemId: uuid('itemId') }),
  salida: z.object({ itemId: z.string(), resultado: z.boolean() }),
  proponer: async ({ itemId }, ctx) =>
    conTraduccion(async () => {
      const it = await itemDe(ctx.ex, itemId)
      const e = await espacioDe(ctx.ex, it.varianteId)
      return {
        resumen: `Quitar de "${etiquetaEspacio(e)}" un ítem de ${it.cantidad} unidad(es). Si hay contrato o lista de materiales, queda anulado.`,
        payload: { itemId },
      }
    }),
  aplicar: async ({ itemId }, tx) => {
    const resultado = await conTraduccion(() => eliminarItemEn(tx, itemId))
    return { itemId, resultado }
  },
})

export const fichaItemMoverAGrupo = definir({
  nombre: 'ficha.item_mover_a_grupo',
  descripcion: `Pone un ítem dentro de un grupo del mismo espacio (grupo o subgrupo). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['items', 'grupos'],
  entrada: z.strictObject({ itemId: uuid('itemId'), grupoId: uuid('grupoId') }),
  salida: z.object({ itemId: z.string(), grupoId: z.string() }),
  proponer: async ({ itemId, grupoId }, ctx) =>
    conTraduccion(async () => {
      const it = await itemDe(ctx.ex, itemId)
      const g = await grupoDe(ctx.ex, grupoId)
      if (g.espacioVarianteId !== it.varianteId) throw new EntradaInvalida('El grupo pertenece a otro espacio.')
      return {
        resumen: `Mover el ítem al grupo "${g.nombre}".`,
        payload: { itemId, grupoId },
      }
    }),
  aplicar: async ({ itemId, grupoId }, tx) => {
    const r = await conTraduccion(() => actualizarItemEn(tx, itemId, { grupoItemId: grupoId }))
    if (!r) throw new NoEncontrado('El ítem indicado no existe.')
    return { itemId, grupoId }
  },
})

// ── Grupos de ítems (espacio → grupo → subgrupo) ───────────────────

export const fichaGrupoCrear = definir({
  nombre: 'ficha.grupo_crear',
  descripcion: `Crea un grupo de ítems en un espacio (primer nivel del árbol). Para un subgrupo usa ficha.subgrupo_crear. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({ espacioId: uuid('espacioId'), nombre: texto(80) }),
  salida: z.object({ grupoId: z.string() }),
  proponer: async ({ espacioId, nombre }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      return { resumen: `Crear el grupo "${nombre}" en "${etiquetaEspacio(e)}".`, payload: { espacioId, nombre } }
    }),
  aplicar: async ({ espacioId, nombre }, tx) => {
    const g = await conTraduccion(() => crearGrupoItemEn(tx, espacioId, nombre))
    return { grupoId: g.id }
  },
})

export const fichaSubgrupoCrear = definir({
  nombre: 'ficha.subgrupo_crear',
  descripcion: `Crea un subgrupo dentro de un grupo existente (grupoId de ficha.consultar). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['grupos'],
  entrada: z.strictObject({ grupoId: uuid('grupoId'), nombre: texto(80) }),
  salida: z.object({ grupoId: z.string() }),
  proponer: async ({ grupoId, nombre }, ctx) =>
    conTraduccion(async () => {
      const padre = await grupoDe(ctx.ex, grupoId)
      return { resumen: `Crear el subgrupo "${nombre}" dentro de "${padre.nombre}".`, payload: { grupoId, nombre } }
    }),
  aplicar: async ({ grupoId, nombre }, tx) => {
    const padre = await grupoDe(tx, grupoId)
    const g = await conTraduccion(() => crearGrupoItemEn(tx, padre.espacioVarianteId, nombre, grupoId))
    return { grupoId: g.id }
  },
})

export const fichaGrupoActualizar = definir({
  nombre: 'ficha.grupo_actualizar',
  descripcion: `Edita un grupo o subgrupo: nombre, orden, jornadas (desarrollo, ensamblaje, instalación) y estado (temporal o permanente, como en el ERP). Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['grupos'],
  entrada: z.strictObject({
    grupoId: uuid('grupoId'),
    nombre: texto(80).optional(),
    orden: z.number().int().min(0).max(9999).optional(),
    estado: z.enum(['temporal', 'permanente']).optional(),
    jornadasDesarrolloTecnico: jornada.optional(),
    jornadasEnsamblajeTaller: jornada.optional(),
    jornadasInstalacionObra: jornada.optional(),
  }),
  salida: z.object({ grupoId: z.string() }),
  proponer: async ({ grupoId, ...cambios }, ctx) =>
    conTraduccion(async () => {
      const g = await grupoDe(ctx.ex, grupoId)
      const campos = Object.keys(cambios).filter((k) => (cambios as Record<string, unknown>)[k] !== undefined)
      if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
      return { resumen: `Editar el grupo "${g.nombre}": ${campos.join(', ')}.`, payload: { grupoId, cambios } }
    }),
  aplicar: async ({ grupoId, cambios }, tx) => {
    const r = await conTraduccion(() => actualizarGrupoItemEn(tx, grupoId, cambios as Parameters<typeof actualizarGrupoItemEn>[2]))
    if (!r) throw new NoEncontrado('El grupo indicado no existe.')
    return { grupoId }
  },
})

export const fichaGrupoEliminar = definir({
  nombre: 'ficha.grupo_eliminar',
  descripcion: `Elimina un grupo. No se puede si tiene subgrupos (eliminar primero los subgrupos). Sus ítems quedan sin grupo; no se borran. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['grupos'],
  entrada: z.strictObject({ grupoId: uuid('grupoId') }),
  salida: z.object({ grupoId: z.string(), eliminado: z.boolean() }),
  proponer: async ({ grupoId }, ctx) =>
    conTraduccion(async () => {
      const g = await grupoDe(ctx.ex, grupoId)
      const [hijo] = await ctx.ex.select({ id: s.gruposItem.id }).from(s.gruposItem).where(eq(s.gruposItem.padreId, grupoId)).limit(1)
      if (hijo) throw new ConflictoEstado(`El grupo "${g.nombre}" tiene subgrupos; elimínalos primero.`)
      return { resumen: `Eliminar el grupo "${g.nombre}". Sus ítems quedan sin grupo.`, payload: { grupoId } }
    }),
  aplicar: async ({ grupoId }, tx) => {
    const ok = await conTraduccion(() => eliminarGrupoItemEn(tx, grupoId))
    if (!ok) throw new ConflictoEstado('El grupo no se puede eliminar en este momento (tiene subgrupos o no existe).')
    return { grupoId, eliminado: true }
  },
})

// ── Grupos: duplicar y descripción (solo texto) ────────────────────

export const fichaGrupoDuplicar = definir({
  nombre: 'ficha.grupo_duplicar',
  descripcion: `Duplica un grupo de ítems (grupoId de ficha.consultar): la copia se llama "<nombre> (copia)", va al final de sus hermanos, trae sus ítems y su descripción, y queda temporal. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['grupos'],
  entrada: z.strictObject({ grupoId: uuid('grupoId') }),
  salida: z.object({ grupoId: z.string(), nombre: z.string(), espacioId: z.string(), padreId: z.string().nullable() }),
  proponer: async ({ grupoId }, ctx) =>
    conTraduccion(async () => {
      const g = await grupoDe(ctx.ex, grupoId)
      return { resumen: `Duplicar el grupo "${g.nombre}" con sus ítems y su descripción.`, payload: { grupoId } }
    }),
  aplicar: async ({ grupoId }, tx) => {
    const copia = await conTraduccion(() => duplicarGrupoEn(tx, grupoId))
    if (!copia) throw new NoEncontrado('El grupo indicado no existe.')
    return { grupoId: copia.id, nombre: copia.nombre, espacioId: copia.espacioVarianteId, padreId: copia.padreId }
  },
})

export const fichaGrupoDescripcionConsultar = definir({
  nombre: 'ficha.grupo_descripcion_consultar',
  descripcion: `Lee la descripción de un grupo de ítems (grupoId de ficha.consultar): el texto que ve la propuesta. Las fotos no se leen por MCP. Si el grupo todavía no tiene contenedor descriptivo, existe es false y descripcion es null.`,
  dominio: 'ficha',
  tipo: 'lectura',
  permiso: 'proyectos:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ grupoId: uuid('grupoId') }),
  salida: z.object({ grupoId: z.string(), existe: z.boolean(), descripcion: z.string().nullable() }),
  ejecutar: async ({ grupoId }, ctx) => {
    await grupoDe(ctx.ex, grupoId)
    const contenedor = await leerDescripcionGrupoEn(ctx.ex, grupoId)
    return { grupoId, existe: contenedor !== null, descripcion: contenedor?.descripcion ?? null }
  },
})

export const fichaGrupoDescripcionActualizar = definir({
  nombre: 'ficha.grupo_descripcion_actualizar',
  descripcion: `Cambia la descripción de un grupo de ítems (grupoId de ficha.consultar): el texto que ve la propuesta. Solo texto: las fotos no se cargan por MCP. Vacío o null borra la descripción. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['grupos'],
  entrada: z.strictObject({ grupoId: uuid('grupoId'), descripcion: z.string().trim().max(4000).nullable() }),
  salida: z.object({ grupoId: z.string(), descripcion: z.string().nullable() }),
  proponer: async ({ grupoId, descripcion }, ctx) =>
    conTraduccion(async () => {
      const g = await grupoDe(ctx.ex, grupoId)
      const cuanto = descripcion ? `${descripcion.length} caracteres` : 'se borra'
      return { resumen: `Cambiar la descripción del grupo "${g.nombre}" (${cuanto}).`, payload: { grupoId, descripcion } }
    }),
  aplicar: async ({ grupoId, descripcion }, tx) => {
    const valor = descripcion ? descripcion : null
    await conTraduccion(() => actualizarDescripcionGrupoEn(tx, grupoId, { descripcion: valor }))
    return { grupoId, descripcion: valor }
  },
})

// ── Acabados del espacio ───────────────────────────────────────────

export const fichaEspacioAcabadosFijar = definir({
  nombre: 'ficha.espacio_acabados_fijar',
  descripcion: `Reemplaza los acabados de un espacio: la lista completa, en orden. Cada acabado es un acabadoId de tienda.acabados_listar (o de ficha.consultar); descripcionUso dice dónde va (p. ej. "mesón de isla"). Lista vacía quita todos. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios', 'acabados'],
  entrada: z.strictObject({
    espacioId: uuid('espacioId'),
    acabados: z.array(z.strictObject({ acabadoId: uuid('acabadoId'), descripcionUso: texto(200) })).max(40),
  }),
  salida: z.object({
    espacioId: z.string(),
    acabados: z.array(z.object({ acabadoId: z.string(), descripcionUso: z.string(), orden: z.number().int() })),
  }),
  proponer: async ({ espacioId, acabados }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      const ids = [...new Set(acabados.map((a) => a.acabadoId))]
      if (ids.length > 0) {
        const existentes = await ctx.ex
          .select({ id: s.catalogoAcabados.id })
          .from(s.catalogoAcabados)
          .where(inArray(s.catalogoAcabados.id, ids))
        const hallados = new Set(existentes.map((x) => x.id))
        const falta = ids.find((id) => !hallados.has(id))
        if (falta) throw new NoEncontrado(`El acabado ${falta} no existe en el catálogo de tienda.`)
      }
      return { resumen: `Reemplazar los acabados de "${etiquetaEspacio(e)}" por ${acabados.length} acabado(s).`, payload: { espacioId, acabados } }
    }),
  aplicar: async ({ espacioId, acabados }, tx) => {
    const filas = await conTraduccion(() => fijarAcabadosEspacioEn(tx, espacioId, acabados))
    return { espacioId, acabados: filas.map((f) => ({ acabadoId: f.acabadoId, descripcionUso: f.descripcionUso, orden: f.orden })) }
  },
})

// ── Artefactos del espacio ─────────────────────────────────────────

const CATEGORIAS_ARTEFACTO = ['determinante', 'electrodomestico', 'bloqueante', 'obra_civil', 'servicio_tercero'] as const
const textoONulo = (max: number) => texto(max).nullable().optional()

const ENTRADA_ARTEFACTO_CREAR = z.strictObject({
  espacioId: uuid('espacioId'),
  categoria: z.enum(CATEGORIAS_ARTEFACTO),
  dimensionesMm: texto(60).optional(),
  tipoSpecifique: texto(120).optional(),
  ubicacion: texto(200).optional(),
  descripcion: texto(1000).optional(),
  fotoUrls: esquemaFotosCampoMcp(SLOT_ARTEFACTO_FOTOS, PREFIJO_COTIZADOR_ARTEFACTO_FOTOS).describe('Fotos del artefacto: lista completa. Cada url viene de archivos.subir con destino artefacto_foto.'),
  archivosUrls: esquemaArchivosCampoMcp(PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS).describe('Fichas técnicas y planos del artefacto: lista completa. Cada url viene de archivos.subir con destino artefacto_archivo (PDF, DWG, DXF, Word, Excel o ZIP).'),
  requiereVerificacion: z.boolean().optional(),
})
type EntradaArtefactoCrear = z.output<typeof ENTRADA_ARTEFACTO_CREAR>

export const fichaArtefactoCrear = definir({
  nombre: 'ficha.artefacto_crear',
  descripcion: `Agrega un artefacto a un espacio (electrodoméstico, determinante, bloqueante, obra civil o servicio de tercero) con sus medidas, tipo, ubicación, descripción, fotos y archivos (fotoUrls y archivosUrls, con URLs de archivos.subir). Nace pendiente de verificación (requiereVerificacion true por defecto): la verifica una persona en el ERP. Las fotos y archivos no se cargan por MCP. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: ENTRADA_ARTEFACTO_CREAR,
  salida: z.object({ artefactoId: z.string(), espacioId: z.string(), categoria: z.string(), requiereVerificacion: z.boolean() }),
  proponer: async (entrada: EntradaArtefactoCrear, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, entrada.espacioId)
      return { resumen: `Agregar un artefacto (${entrada.categoria}) a "${etiquetaEspacio(e)}".`, payload: entrada }
    }),
  aplicar: async (entrada: EntradaArtefactoCrear, tx) => {
    const a = await conTraduccion(() =>
      crearArtefactoEn(tx, {
        espacioVarianteId: entrada.espacioId,
        categoria: entrada.categoria,
        dimensionesMm: entrada.dimensionesMm ?? null,
        tipoSpecifique: entrada.tipoSpecifique ?? null,
        ubicacion: entrada.ubicacion ?? null,
        descripcion: entrada.descripcion ?? null,
        fotoUrls: entrada.fotoUrls,
        archivosUrls: entrada.archivosUrls,
        requiereVerificacion: entrada.requiereVerificacion,
      }),
    )
    return { artefactoId: a.id, espacioId: a.espacioVarianteId, categoria: a.categoria, requiereVerificacion: a.requiereVerificacion }
  },
})

export const fichaArtefactoActualizar = definir({
  nombre: 'ficha.artefacto_actualizar',
  descripcion: `Edita las medidas, el tipo, la ubicación o la descripción de un artefacto (artefactoId de ficha.consultar). Indica solo los campos a cambiar; null borra el campo. No cambia la categoría ni la verificación. Fotos y archivos: fotoUrls y archivosUrls son la lista completa que queda (reemplazan la anterior); para agregar uno, lee antes con ficha.consultar. Son URLs de archivos.subir (destinos artefacto_foto y artefacto_archivo). Los archivos son fichas técnicas y planos: PDF, DWG, DXF, DOC, DOCX, XLS, XLSX o ZIP (y también imágenes); se suben con archivos.subir al destino artefacto_archivo. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['artefactos'],
  entrada: z.strictObject({
    artefactoId: uuid('artefactoId'),
    dimensionesMm: textoONulo(60),
    tipoSpecifique: textoONulo(120),
    ubicacion: textoONulo(200),
    descripcion: textoONulo(1000),
    fotoUrls: esquemaFotosCampoMcp(SLOT_ARTEFACTO_FOTOS, PREFIJO_COTIZADOR_ARTEFACTO_FOTOS).describe('Fotos del artefacto: lista completa que reemplaza la anterior. Cada url viene de archivos.subir con destino artefacto_foto.'),
    archivosUrls: esquemaArchivosCampoMcp(PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS).describe('Fichas técnicas y planos: lista completa que reemplaza la anterior. Cada url viene de archivos.subir con destino artefacto_archivo.'),
  }),
  salida: z.object({
    artefactoId: z.string(),
    dimensionesMm: z.string().nullable(),
    tipoSpecifique: z.string().nullable(),
    ubicacion: z.string().nullable(),
    descripcion: z.string().nullable(),
  }),
  proponer: async ({ artefactoId, ...cambios }, ctx) =>
    conTraduccion(async () => {
      const a = await artefactoDe(ctx.ex, artefactoId)
      const campos = Object.keys(cambios).filter((k) => (cambios as Record<string, unknown>)[k] !== undefined)
      if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
      return { resumen: `Editar el artefacto (${a.categoria}): ${campos.join(', ')}.`, payload: { artefactoId, cambios } }
    }),
  aplicar: async ({ artefactoId, cambios }, tx) => {
    const filtrados = Object.fromEntries(Object.entries(cambios).filter(([, v]) => v !== undefined)) as CambiosArtefacto
    const r = await conTraduccion(() => actualizarArtefactoEn(tx, artefactoId, filtrados))
    if (!r) throw new NoEncontrado('El artefacto indicado no existe.')
    return { artefactoId: r.id, dimensionesMm: r.dimensionesMm, tipoSpecifique: r.tipoSpecifique, ubicacion: r.ubicacion, descripcion: r.descripcion }
  },
})

// ── Documentos del proyecto (solo enlaces ya subidos) ──────────────

const ETAPAS_DOCUMENTO = ['pre_venta', 'cotizacion', 'produccion', 'instalacion', 'post_venta'] as const
const ALOJADORES_DOCUMENTO = ['r2', 'drive_veta_erp'] as const

/** Un documento guarda solo enlaces ya subidos. r2: URLs del bucket de la tienda (esUrlPermitida). drive_veta_erp: un único
 *  enlace http(s). Misma regla que el ERP (imagenesDocumento); además, r2 rechaza enlaces ajenos al bucket. */
function validarEnlacesDocumento(alojador: (typeof ALOJADORES_DOCUMENTO)[number], enlaces: string[]): void {
  if (alojador === 'drive_veta_erp' && enlaces.length !== 1) throw new EntradaInvalida('Un documento de Drive lleva exactamente un enlace.')
  if (alojador === 'r2' && enlaces.some((u) => !esUrlPermitida(u))) {
    throw new EntradaInvalida('Un documento r2 solo acepta URLs ya subidas al bucket de la tienda (no archivos ni enlaces externos).')
  }
  if (imagenesDocumento(alojador, enlaces.map((url) => ({ url }))).length === 0) {
    throw new EntradaInvalida('Ningún enlace es válido para ese alojador.')
  }
}

const ENTRADA_DOCUMENTO_CREAR = z.strictObject({
  cotizacionId: uuid('cotizacionId'),
  etapa: z.enum(ETAPAS_DOCUMENTO),
  alojador: z.enum(ALOJADORES_DOCUMENTO),
  enlaces: z.array(z.string().trim().min(1).max(2000)).min(1).max(20),
  nombre: texto(200),
})
type EntradaDocumentoCrear = z.output<typeof ENTRADA_DOCUMENTO_CREAR>

export const fichaDocumentoCrear = definir({
  nombre: 'ficha.documento_crear',
  descripcion: `Agrega un documento a una cotización con enlaces ya subidos: alojador r2 (URLs del bucket de la tienda, hasta 20) o drive_veta_erp (un único enlace de Drive). No se suben archivos por MCP. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: ENTRADA_DOCUMENTO_CREAR,
  salida: z.object({
    documentoId: z.string(),
    cotizacionId: z.string(),
    etapa: z.string(),
    alojador: z.string(),
    nombre: z.string(),
    enlaces: z.number().int(),
  }),
  proponer: async (entrada: EntradaDocumentoCrear, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, entrada.cotizacionId)
      validarEnlacesDocumento(entrada.alojador, entrada.enlaces)
      return {
        resumen: `Agregar el documento "${entrada.nombre}" (${entrada.enlaces.length} enlace(s)) a la cotización ${p.codigo}.`,
        payload: entrada,
      }
    }),
  aplicar: async (entrada: EntradaDocumentoCrear, tx) => {
    const creado = await conTraduccion(() =>
      crearDocumentoEn(tx, {
        proyectoId: entrada.cotizacionId,
        etapa: entrada.etapa,
        alojador: entrada.alojador,
        imagenes: entrada.enlaces.map((url) => ({ url })),
        nombre: entrada.nombre,
      }),
    )
    if (!creado) throw new EntradaInvalida('Ningún enlace es válido para ese alojador.')
    return {
      documentoId: creado.id,
      cotizacionId: entrada.cotizacionId,
      etapa: creado.etapa,
      alojador: creado.alojador,
      nombre: creado.nombre,
      enlaces: creado.imagenes.length,
    }
  },
})

export const fichaDocumentoEliminar = definir({
  nombre: 'ficha.documento_eliminar',
  descripcion: `Elimina un documento de una cotización (documentoId de ficha.consultar). Borra solo el registro: el archivo o enlace ya subido se conserva. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['documentos'],
  entrada: z.strictObject({ documentoId: uuid('documentoId') }),
  salida: z.object({ documentoId: z.string(), eliminado: z.boolean() }),
  proponer: async ({ documentoId }, ctx) =>
    conTraduccion(async () => {
      const d = await documentoDe(ctx.ex, documentoId)
      return {
        resumen: `Eliminar el documento "${d.nombre}" (${d.etapa}). Solo se borra el registro; el archivo subido se conserva.`,
        payload: { documentoId },
      }
    }),
  aplicar: async ({ documentoId }, tx) => {
    const ok = await conTraduccion(() => eliminarDocumentoEn(tx, documentoId))
    if (!ok) throw new NoEncontrado('El documento indicado no existe.')
    return { documentoId, eliminado: true }
  },
})

// ── Plantillas de espacio (catálogo ↔ cotización) ──────────────────

const ENTRADA_DESDE_PLANTILLA = z.strictObject({ plantillaId: uuid('plantillaId'), cotizacionId: uuid('cotizacionId') })
type EntradaDesdePlantilla = z.output<typeof ENTRADA_DESDE_PLANTILLA>

export const fichaEspacioDesdePlantilla = definir({
  nombre: 'ficha.espacio_desde_plantilla',
  descripcion: `Crea en una cotización los espacios de una plantilla: todas sus variantes, con la de referencia activa. Los ítems de catálogo toman el nombre y el precio vigentes del producto. plantillaId sale de catalogo.plantillas_listar. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas', 'cotizaciones'],
  entrada: ENTRADA_DESDE_PLANTILLA,
  salida: z.object({
    espacioId: z.string(),
    cotizacionId: z.string(),
    plantillaId: z.string(),
    espaciosCreados: z.number().int(),
  }),
  proponer: async (entrada: EntradaDesdePlantilla, ctx) =>
    conTraduccion(async () => {
      const p = await proyectoCompleto(ctx.ex, entrada.cotizacionId)
      const pl = await plantillaDe(ctx.ex, entrada.plantillaId)
      return { resumen: `Crear en la cotización ${p.codigo} los espacios de la plantilla "${pl.nombre}".`, payload: entrada }
    }),
  aplicar: async (entrada: EntradaDesdePlantilla, tx) => {
    const r = await conTraduccion(() => materializarPlantillaEn(tx, entrada.plantillaId, entrada.cotizacionId))
    return {
      espacioId: r.espacioOrigenId,
      cotizacionId: entrada.cotizacionId,
      plantillaId: entrada.plantillaId,
      espaciosCreados: r.espaciosCreados,
    }
  },
})

export const fichaEspacioGuardarPlantilla = definir({
  nombre: 'ficha.espacio_guardar_plantilla',
  descripcion: `Guarda un espacio de una cotización como plantilla del catálogo, con un nombre que no use otra plantilla: copia todas sus variantes y sus ítems. Requiere confirmación del empleado.`,
  dominio: 'ficha',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['espacios'],
  entrada: z.strictObject({ espacioId: uuid('espacioId'), nombre: texto(120) }),
  salida: z.object({ plantillaId: z.string(), nombre: z.string(), variantes: z.number().int() }),
  proponer: async ({ espacioId, nombre }, ctx) =>
    conTraduccion(async () => {
      const e = await espacioDe(ctx.ex, espacioId)
      const existentes = await ctx.ex.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
      if (nombreDePlantillaDuplicado(nombre, existentes.map((x) => x.nombre))) {
        throw new ConflictoEstado(mensajeNombrePlantillaDuplicado(nombre))
      }
      return { resumen: `Guardar "${etiquetaEspacio(e)}" como plantilla "${nombre}".`, payload: { espacioId, nombre } }
    }),
  aplicar: async ({ espacioId, nombre }, tx) => {
    const r = await conTraduccion(() => guardarEspacioComoPlantillaEn(tx, espacioId, nombre))
    return { plantillaId: r.plantilla.id, nombre: r.plantilla.nombre, variantes: r.variantes }
  },
})

// ── Registro del área ──────────────────────────────────────────────

export const OPERACIONES_FICHA = Object.freeze([
  fichaConsultar,
  fichaCrear,
  fichaDatosActualizar,
  fichaClienteAsignar,
  fichaVerificadorFijar,
  fichaParametrosFinancierosActualizar,
  fichaCondicionesGuardar,
  fichaJornadasFijar,
  fichaEspacioCrear,
  fichaEspacioActualizar,
  fichaVarianteActivar,
  fichaEspacioEliminar,
  fichaEspacioDuplicar,
  fichaItemAgregar,
  fichaItemLibreAgregar,
  fichaItemActualizar,
  fichaItemEliminar,
  fichaItemMoverAGrupo,
  fichaGrupoCrear,
  fichaSubgrupoCrear,
  fichaGrupoActualizar,
  fichaGrupoEliminar,
  fichaGrupoDuplicar,
  fichaGrupoDescripcionConsultar,
  fichaGrupoDescripcionActualizar,
  fichaEspacioAcabadosFijar,
  fichaArtefactoCrear,
  fichaArtefactoActualizar,
  fichaDocumentoCrear,
  fichaDocumentoEliminar,
  fichaEspacioDesdePlantilla,
  fichaEspacioGuardarPlantilla,
])

export const DOMINIO_FICHA = {
  nombre: 'Ficha de proyecto y cotizador',
  descripcion: 'Datos de la cotización, parámetros financieros, condiciones, espacios y variantes, jornadas de mano de obra, grupos e ítems. Todo con las reglas del ERP.',
}
