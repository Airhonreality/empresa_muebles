// lib/ops/entidades/propuestas-ia.ts
// Propuesta pública y comercial (leads) desde el MCP. Orden del Supervisor (2026-12-19): la IA gestiona de inicio a fin
// lo que un humano gestiona en el ERP, con las mismas reglas. Cada operación delega en la función que también usa la
// acción del ERP: lib/propuesta/publicacion-servidor.ts (versiones) y lib/modules/comercial/leads-operaciones.ts (leads).
//
// Reglas duras:
//  - Lo que ve el cliente (propuesta_publica.ver_como_cliente) pasa por el mismo filtro público que el enlace real:
//    sin campos internos y sin tarifas por hora.
//  - Publicar es una escritura con propuesta. Al confirmar se revalida la firma (total, espacios, ítems): si cambió
//    desde que se pidió, no se publica y la propuesta vuelve a pendiente con los datos nuevos.
//  - Eliminar nunca retira la versión vigente (D7). La comprobación se repite dentro de la transacción.
//  - Los leads solo se tocan con un id obtenido antes por comercial.lead_de_proyecto (procedencia de 60 minutos).
import { z } from 'zod'
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { PropuestaPublicaData } from '@/lib/data/actions/public'
import { normalizarMatrizTransicionesProyecto } from '@/lib/data/transiciones-proyecto'
import { compararVariantes } from '@/lib/propuesta/comparar-variantes'
import { quitarCamposInternos } from '@/lib/propuesta/hidratacion-cliente'
import {
  construirSnapshotPropuesta,
  eliminarVersionPropuesta,
  publicarVersionPropuesta,
  siguienteVersionPropuesta,
  ultimaVersionPropuesta,
  versionesPropuesta,
  VersionVigenteNoEliminableError,
} from '@/lib/propuesta/publicacion-servidor'
import { calcularTotalSnapshot, compararVersiones, type SnapshotComparable } from '@/lib/propuesta/diff-versiones'
import { filtrarSnapshotPublico } from '@/lib/propuesta/snapshot-publico'
import { esLeadEtapa, motivoBloqueoCambioEtapa } from '@/lib/modules/comercial/leads'
import { asociarLeadACliente, cambiarEtapaLead, convertirLeadEnCliente, leadDeProyecto } from '@/lib/modules/comercial/leads-operaciones'
import { definir } from '../definir'
import { ConflictoEstado, EntradaInvalida, ErrorRevalidacion, NoEncontrado } from '../errores'
import { esquemaLimite, limiteDe } from '../limites'

const idCotizacion = z.uuid('El id de la cotización no es válido')
const numeroVersion = z.number().int('El número de versión debe ser entero').min(1, 'El número de versión empieza en 1')
const idLead = z.uuid('El id del lead no es válido')
const idCliente = z.uuid('El id del cliente no es válido')

/** Pesos colombianos sin decimales, para los resúmenes que lee el empleado antes de confirmar. */
function pesos(n: number): string {
  return `$${Math.round(n).toLocaleString('es-CO')}`
}

/** Lo que el empleado revisa al publicar: el total, cuántos espacios y cuántos ítems. Si cambia, hay que volver a pedir. */
interface FirmaPropuesta {
  total: number
  espacios: number
  items: number
}

function firmaDe(snapshot: PropuestaPublicaData): FirmaPropuesta {
  const t = calcularTotalSnapshot(snapshot as unknown as SnapshotComparable)
  return { total: t.total, espacios: snapshot.espacios.length, items: snapshot.items.length }
}

function mismaFirma(a: FirmaPropuesta, b: FirmaPropuesta): boolean {
  return Math.abs(a.total - b.total) < 0.5 && a.espacios === b.espacios && a.items === b.items
}

function resumenPublicar(version: number, nombre: string | null, firma: FirmaPropuesta): string {
  const etiqueta = nombre ? ` («${nombre}»)` : ''
  return `Publicar la versión ${version}${etiqueta} de la propuesta: total ${pesos(firma.total)}, ${firma.espacios} espacio(s), ${firma.items} ítem(s). Queda visible en el enlace público que ve el cliente.`
}

/** Snapshot en vivo, o un error de negocio si no se puede construir (p. ej. una tarifa por hora inválida). */
async function snapshotVivo(ex: Parameters<typeof construirSnapshotPropuesta>[0], cotizacionId: string): Promise<PropuestaPublicaData> {
  let construido: PropuestaPublicaData | null
  try {
    construido = await construirSnapshotPropuesta(ex, cotizacionId)
  } catch (error) {
    throw new ConflictoEstado(error instanceof Error ? error.message : 'La propuesta no se puede construir.')
  }
  if (!construido) throw new NoEncontrado('No existe esa cotización.')
  return construido
}

async function proyectoExiste(ex: Parameters<typeof construirSnapshotPropuesta>[0], id: string): Promise<boolean> {
  const [fila] = await ex.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.id, id)).limit(1)
  return fila !== undefined
}

/**
 * Lo que ve el cliente: la versión pedida, la última publicada o, si nunca se publicó, la vista en vivo (mismo
 * criterio que el enlace público). Siempre pasa por el filtro público. null si no hay esa versión o no hay proyecto.
 */
async function vistaDelCliente(
  ex: Parameters<typeof construirSnapshotPropuesta>[0],
  proyectoId: string,
  version?: number,
): Promise<{ origen: 'version' | 'en_vivo'; version: number | null; snapshot: PropuestaPublicaData } | null> {
  if (version !== undefined) {
    const fila = (await versionesPropuesta(ex, proyectoId)).find((v) => v.version === version)
    if (!fila) return null
    return { origen: 'version', version, snapshot: filtrarSnapshotPublico(fila.snapshotJson as PropuestaPublicaData) }
  }
  const ultima = await ultimaVersionPropuesta(ex, proyectoId)
  if (ultima) {
    return { origen: 'version', version: ultima.version, snapshot: filtrarSnapshotPublico(ultima.snapshotJson as PropuestaPublicaData) }
  }
  const vivo = await snapshotVivo(ex, proyectoId)
  return { origen: 'en_vivo', version: null, snapshot: quitarCamposInternos(vivo) as PropuestaPublicaData }
}

// ── Propuesta pública: lectura ─────────────────────────────────────────

export const propuestaVersiones = definir({
  nombre: 'propuesta_publica.versiones',
  descripcion:
    'Versiones publicadas de la propuesta de una cotización: número, nombre, fecha y cuál es la vigente. Indica si ya hay alguna publicada (el enlace público muestra la vigente).',
  dominio: 'propuesta_publica',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    if (!(await proyectoExiste(ctx.ex, cotizacionId))) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const versiones = await versionesPropuesta(ctx.ex, cotizacionId)
    const vigente = versiones[versiones.length - 1] ?? null
    return {
      encontrado: true,
      tieneVersionPublicada: vigente !== null,
      ultimaVersion: vigente?.version ?? null,
      publicadaEn: vigente?.publicadaEn ?? null,
      ultimoNombre: vigente?.nombre ?? null,
      versiones: versiones.map((v) => ({ version: v.version, nombre: v.nombre ?? null, publicadaEn: v.publicadaEn, vigente: v === vigente })),
    }
  },
})

export const propuestaVistaPrevia = definir({
  nombre: 'propuesta_publica.vista_previa',
  descripcion:
    'Vista previa de la propuesta EN VIVO: cómo quedaría si se publicara ahora (sin filtrar lo que el cliente no debe ver, ya filtrado). No escribe nada. Devuelve la firma (total, espacios, ítems) que se revalida al publicar.',
  dominio: 'propuesta_publica',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    if (!(await proyectoExiste(ctx.ex, cotizacionId))) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const vivo = await snapshotVivo(ctx.ex, cotizacionId)
    return { encontrado: true, firma: firmaDe(vivo), snapshot: filtrarSnapshotPublico(vivo) }
  },
})

export const propuestaVerComoCliente = definir({
  nombre: 'propuesta_publica.ver_como_cliente',
  descripcion:
    'Lo que ve el cliente en el enlace público: la última versión publicada (o una versión concreta con version), o la vista en vivo si nunca se publicó. Sin campos internos ni tarifas por hora. Úsalo para revisar la propuesta como la vería el cliente.',
  dominio: 'propuesta_publica',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion, version: numeroVersion.optional() }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId, version }, ctx) => {
    const vista = await vistaDelCliente(ctx.ex, cotizacionId, version)
    if (!vista) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    return { encontrado: true, origen: vista.origen, version: vista.version, propuesta: vista.snapshot }
  },
})

export const propuestaCompararVersiones = definir({
  nombre: 'propuesta_publica.comparar_versiones',
  descripcion:
    'Compara dos versiones publicadas de la propuesta (antes y después): cambio de total, espacios agregados, quitados, con variante cambiada e ítems distintos.',
  dominio: 'propuesta_publica',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion, versionAntes: numeroVersion, versionDespues: numeroVersion }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId, versionAntes, versionDespues }, ctx) => {
    const versiones = await versionesPropuesta(ctx.ex, cotizacionId)
    const antes = versiones.find((v) => v.version === versionAntes)
    const despues = versiones.find((v) => v.version === versionDespues)
    if (!antes || !despues) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const diff = compararVersiones(antes.snapshotJson as unknown as SnapshotComparable, despues.snapshotJson as unknown as SnapshotComparable)
    return { encontrado: true, versionAntes, versionDespues, diff }
  },
})

export const propuestaCompararVariantes = definir({
  nombre: 'propuesta_publica.comparar_variantes',
  descripcion:
    'Compara dos variantes (espacios) de la propuesta que ve el cliente: materiales, mano de obra, total y diferencias de ítems. Usa la última versión publicada, o la versión indicada con version.',
  dominio: 'propuesta_publica',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion, varianteA: z.uuid(), varianteB: z.uuid(), version: numeroVersion.optional() }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId, varianteA, varianteB, version }, ctx) => {
    const vista = await vistaDelCliente(ctx.ex, cotizacionId, version)
    if (!vista) return { encontrado: false }
    const a = vista.snapshot.espacios.find((e) => e.id === varianteA)
    const b = vista.snapshot.espacios.find((e) => e.id === varianteB)
    if (!a || !b) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const diff = compararVariantes({
      a,
      b,
      items: vista.snapshot.items,
      grupos: vista.snapshot.gruposItem,
      acabadosPorEspacio: vista.snapshot.acabadosPorEspacio,
      catalogoPorId: vista.snapshot.catalogoPorId,
      manoObraPorVariante: vista.snapshot.manoObraPorVariante,
    })
    return { encontrado: true, origen: vista.origen, version: vista.version, diff }
  },
})

// ── Propuesta pública: escritura ───────────────────────────────────────

interface PayloadPublicar {
  cotizacionId: string
  nombre: string | null
  firma: FirmaPropuesta
}

export const propuestaPublicar = definir({
  nombre: 'propuesta_publica.publicar',
  descripcion:
    'Publica una versión nueva de la propuesta de una cotización: se congela el cálculo actual y el enlace público la muestra desde ahora. Requiere confirmación (propuestas.confirmar). Si el total cambia antes de confirmar, no se publica.',
  dominio: 'propuesta_publica',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  reintentaCodigoRepetido: true,
  entrada: z.strictObject({ cotizacionId: idCotizacion, nombre: z.string().trim().max(120).nullish() }),
  salida: z.object({ cotizacionId: z.string(), version: z.number(), versionId: z.string() }).passthrough(),
  proponer: async ({ cotizacionId, nombre }, ctx) => {
    const construido = await snapshotVivo(ctx.ex, cotizacionId)
    const firma = firmaDe(construido)
    const version = await siguienteVersionPropuesta(ctx.ex, cotizacionId)
    const nombreLimpio = nombre?.trim() || null
    return {
      resumen: resumenPublicar(version, nombreLimpio, firma),
      payload: { cotizacionId, nombre: nombreLimpio, firma } satisfies PayloadPublicar,
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as PayloadPublicar
    const firmaNueva = firmaDe(await snapshotVivo(tx, p.cotizacionId))
    if (!mismaFirma(firmaNueva, p.firma)) {
      const version = await siguienteVersionPropuesta(tx, p.cotizacionId)
      throw new ErrorRevalidacion(
        `La propuesta cambió desde que se pidió (total antes ${pesos(p.firma.total)}, ahora ${pesos(firmaNueva.total)}). Revísala y confirma otra vez.`,
        { ...p, firma: firmaNueva } satisfies PayloadPublicar,
        resumenPublicar(version, p.nombre, firmaNueva),
      )
    }
    const creada = await publicarVersionPropuesta(tx, {
      proyectoId: p.cotizacionId,
      nombre: p.nombre,
      publicadaPorId: ctx.usuario.usuarioId,
    })
    return { cotizacionId: p.cotizacionId, version: creada.version, versionId: creada.id }
  },
})

interface PayloadEliminarVersion {
  cotizacionId: string
  version: number
  versionId: string
}

export const propuestaVersionEliminar = definir({
  nombre: 'propuesta_publica.version_eliminar',
  descripcion:
    'Retira una versión publicada que no es la vigente, por ejemplo una de prueba que no debe ver el cliente. La vigente nunca se retira: para eso se publica una versión nueva. Requiere confirmación (propuestas.confirmar).',
  dominio: 'propuesta_publica',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: idCotizacion, version: numeroVersion }),
  salida: z.object({ cotizacionId: z.string(), version: z.number(), eliminada: z.boolean() }).passthrough(),
  proponer: async ({ cotizacionId, version }, ctx) => {
    const versiones = await versionesPropuesta(ctx.ex, cotizacionId)
    const fila = versiones.find((v) => v.version === version)
    if (!fila) throw new NoEncontrado(`La cotización no tiene una versión ${version} publicada.`)
    const vigente = versiones[versiones.length - 1]
    if (fila.version === vigente.version) {
      throw new ConflictoEstado(
        `No se puede eliminar la versión vigente (v${version}): es la más reciente publicada. Publica una versión nueva antes de retirar esta.`,
      )
    }
    const etiqueta = fila.nombre ? ` («${fila.nombre}»)` : ''
    return {
      resumen: `Retirar la versión ${version}${etiqueta} del histórico que ve el cliente. La vigente sigue siendo la v${vigente.version}.`,
      payload: { cotizacionId, version, versionId: fila.id } satisfies PayloadEliminarVersion,
    }
  },
  aplicar: async (payload, tx) => {
    const p = payload as PayloadEliminarVersion
    let eliminada: boolean
    try {
      eliminada = await eliminarVersionPropuesta(tx, p.versionId)
    } catch (error) {
      if (error instanceof VersionVigenteNoEliminableError) throw new ConflictoEstado(error.message)
      throw error
    }
    if (!eliminada) throw new ConflictoEstado(`La versión ${p.version} ya no existe.`)
    return { cotizacionId: p.cotizacionId, version: p.version, eliminada: true }
  },
})

// ── Comercial: leads y tablero ─────────────────────────────────────────

export const comercialTablero = definir({
  nombre: 'comercial.tablero',
  descripcion:
    'Resumen del tablero comercial: cuántos proyectos hay en cada estado, cuántos leads en cada etapa y la matriz de transiciones de estado configurada. No devuelve datos personales.',
  dominio: 'comercial',
  tipo: 'lectura',
  permiso: 'comercial:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({}),
  salida: z.object({}).passthrough(),
  ejecutar: async (_entrada, ctx) => {
    const proyectos = await ctx.ex
      .select({ estado: s.proyectos.estado, total: count() })
      .from(s.proyectos)
      .groupBy(s.proyectos.estado)
    const leads = await ctx.ex.select({ etapa: s.leads.etapa, total: count() }).from(s.leads).groupBy(s.leads.etapa)
    const [param] = await ctx.ex
      .select({ valorTexto: s.parametros.valorTexto })
      .from(s.parametros)
      .where(eq(s.parametros.clave, 'transiciones_proyecto'))
      .limit(1)
    return {
      proyectosPorEstado: Object.fromEntries(proyectos.map((f) => [f.estado, Number(f.total)])),
      leadsPorEtapa: Object.fromEntries(leads.map((f) => [f.etapa, Number(f.total)])),
      transicionesProyecto: normalizarMatrizTransicionesProyecto(param?.valorTexto) ?? {},
    }
  },
})

export const comercialLeadsBuscar = definir({
  nombre: 'comercial.leads_buscar',
  descripcion:
    'Busca leads por nombre, teléfono o correo (texto), o los de un cliente (clienteId). Devuelve id, nombre, teléfono, etapa, cliente y proyecto ligados, los más recientes primero. Es la forma de encontrar un lead para moverlo de etapa, convertirlo o enlazarlo.',
  dominio: 'comercial',
  tipo: 'lectura',
  permiso: 'comercial:leer',
  superficies: ['chat', 'mcp'],
  produce: ['leads'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'El texto de búsqueda no puede estar vacío').max(80).optional(),
    clienteId: idCliente.optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string() }).passthrough()) }).passthrough(),
  ejecutar: async ({ texto, clienteId, limite }, ctx) => {
    const condiciones: SQL[] = []
    if (texto) {
      // Los comodines de LIKE del texto se escapan: lo que escribe el empleado se busca tal cual.
      const patron = `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      condiciones.push(or(ilike(s.leads.nombre, patron), ilike(s.leads.telefonoWhatsapp, patron), ilike(s.leads.email, patron))!)
    }
    if (clienteId) condiciones.push(eq(s.leads.clienteId, clienteId))
    const filas = await ctx.ex
      .select({
        id: s.leads.id,
        nombre: s.leads.nombre,
        telefono: s.leads.telefonoWhatsapp,
        email: s.leads.email,
        etapa: s.leads.etapa,
        clienteId: s.leads.clienteId,
        proyectoId: s.leads.proyectoId,
        creadoEn: s.leads.createdAt,
      })
      .from(s.leads)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(s.leads.createdAt))
      .limit(limiteDe(limite))
    for (const f of filas) await ctx.producir('leads', f.id)
    return { total: filas.length, resultados: filas }
  },
})

export const comercialLeadDeProyecto = definir({
  nombre: 'comercial.lead_de_proyecto',
  descripcion:
    'El lead ligado a una cotización (el más reciente si hubiera varios), o ninguno. Es la única vía para obtener un lead que luego se puede mover de etapa o convertir en cliente.',
  dominio: 'comercial',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['leads', 'clientes'],
  entrada: z.strictObject({ cotizacionId: idCotizacion }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    if (!(await proyectoExiste(ctx.ex, cotizacionId))) return { encontrado: false }
    const lead = await leadDeProyecto(ctx.ex, cotizacionId)
    if (!lead) return { encontrado: true, lead: null }
    await ctx.producir('leads', lead.id)
    if (lead.clienteId) await ctx.producir('clientes', lead.clienteId)
    return { encontrado: true, lead }
  },
})

export const comercialLeadCambiarEtapa = definir({
  nombre: 'comercial.lead_cambiar_etapa',
  descripcion:
    'Mueve un lead a otra etapa del embudo. Las reglas (p. ej. contrato_firmado no se baja a mano) son las del ERP. Requiere confirmación (propuestas.confirmar).',
  dominio: 'comercial',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['leads'],
  entrada: z.strictObject({ leadId: idLead, etapa: z.string().trim().min(1).max(60) }),
  salida: z.object({ leadId: z.string(), etapa: z.string() }).passthrough(),
  proponer: async ({ leadId, etapa }, ctx) => {
    const [lead] = await ctx.ex
      .select({ nombre: s.leads.nombre, etapa: s.leads.etapa })
      .from(s.leads)
      .where(eq(s.leads.id, leadId))
      .limit(1)
    if (!lead) throw new NoEncontrado('No existe ese lead.')
    if (!esLeadEtapa(etapa)) throw new EntradaInvalida(`Etapa de lead no válida: ${etapa}`)
    const bloqueo = motivoBloqueoCambioEtapa(lead.etapa, etapa)
    if (bloqueo) throw new ConflictoEstado(bloqueo)
    if (lead.etapa === etapa) throw new ConflictoEstado(`El lead ya está en la etapa ${etapa}.`)
    return {
      resumen: `Mover el lead «${lead.nombre}» de la etapa ${lead.etapa} a ${etapa}.`,
      payload: { leadId, etapa },
    }
  },
  aplicar: async (payload, tx) => {
    const p = payload as { leadId: string; etapa: string }
    const actualizado = await cambiarEtapaLead(tx, p.leadId, p.etapa)
    return { leadId: p.leadId, etapa: actualizado.etapa }
  },
})

export const comercialLeadConvertirCliente = definir({
  nombre: 'comercial.lead_convertir_cliente',
  descripcion:
    'Convierte un lead en cliente del ERP. Si ya hay un cliente con el mismo teléfono, lo reutiliza y no duplica. Requiere confirmación (propuestas.confirmar).',
  dominio: 'comercial',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['leads'],
  entrada: z.strictObject({ leadId: idLead }),
  salida: z.object({ leadId: z.string(), clienteId: z.string() }).passthrough(),
  proponer: async ({ leadId }, ctx) => {
    const [lead] = await ctx.ex
      .select({ nombre: s.leads.nombre, telefonoWhatsapp: s.leads.telefonoWhatsapp })
      .from(s.leads)
      .where(eq(s.leads.id, leadId))
      .limit(1)
    if (!lead) throw new NoEncontrado('No existe ese lead.')
    const telefono = lead.telefonoWhatsapp ? ` (teléfono ${lead.telefonoWhatsapp})` : ''
    return {
      resumen: `Convertir el lead «${lead.nombre}»${telefono} en cliente. Si ya hay un cliente con el mismo teléfono, se reutiliza.`,
      payload: { leadId },
    }
  },
  aplicar: async (payload, tx) => {
    const { leadId } = payload as { leadId: string }
    const cliente = await convertirLeadEnCliente(tx, leadId)
    if (!cliente) throw new ConflictoEstado('El lead ya no existe.')
    return { leadId, clienteId: cliente.id, clienteNombre: cliente.nombre }
  },
})

export const comercialLeadAsociarCliente = definir({
  nombre: 'comercial.lead_asociar_cliente',
  descripcion:
    'Enlaza un lead con un cliente existente del ERP (sin proyecto). Requiere confirmación (propuestas.confirmar).',
  dominio: 'comercial',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['leads', 'clientes'],
  entrada: z.strictObject({ leadId: idLead, clienteId: idCliente }),
  salida: z.object({ leadId: z.string(), clienteId: z.string() }).passthrough(),
  proponer: async ({ leadId, clienteId }, ctx) => {
    const [lead] = await ctx.ex.select({ nombre: s.leads.nombre }).from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
    if (!lead) throw new NoEncontrado('No existe ese lead.')
    const [cliente] = await ctx.ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, clienteId)).limit(1)
    if (!cliente) throw new NoEncontrado('No existe ese cliente.')
    return {
      resumen: `Enlazar el lead «${lead.nombre}» con el cliente «${cliente.nombre}».`,
      payload: { leadId, clienteId },
    }
  },
  aplicar: async (payload, tx) => {
    const p = payload as { leadId: string; clienteId: string }
    const actualizado = await asociarLeadACliente(tx, { leadId: p.leadId, clienteId: p.clienteId, proyectoId: null })
    if (!actualizado) throw new ConflictoEstado('El lead ya no existe.')
    return { leadId: p.leadId, clienteId: p.clienteId }
  },
})

export const comercialLeadVincularProyecto = definir({
  nombre: 'comercial.lead_vincular_proyecto',
  descripcion:
    'Enlaza un lead con un cliente y con uno de sus proyectos (cotización). Si el proyecto ya tiene contrato, el lead pasa a contrato_firmado y la conversión se encola para Google Ads. Requiere confirmación (propuestas.confirmar).',
  dominio: 'comercial',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['leads', 'clientes', 'cotizaciones'],
  entrada: z.strictObject({ leadId: idLead, clienteId: idCliente, cotizacionId: idCotizacion }),
  salida: z.object({ leadId: z.string(), clienteId: z.string(), cotizacionId: z.string() }).passthrough(),
  proponer: async ({ leadId, clienteId, cotizacionId }, ctx) => {
    const [lead] = await ctx.ex.select({ nombre: s.leads.nombre }).from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
    if (!lead) throw new NoEncontrado('No existe ese lead.')
    const [cliente] = await ctx.ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, clienteId)).limit(1)
    if (!cliente) throw new NoEncontrado('No existe ese cliente.')
    const [proyecto] = await ctx.ex
      .select({ codigo: s.proyectos.codigo, clienteId: s.proyectos.clienteId })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, cotizacionId))
      .limit(1)
    if (!proyecto) throw new NoEncontrado('No existe esa cotización.')
    if (proyecto.clienteId && proyecto.clienteId !== clienteId) throw new ConflictoEstado('El proyecto no pertenece a ese cliente.')
    return {
      resumen: `Enlazar el lead «${lead.nombre}» con el cliente «${cliente.nombre}» y con el proyecto ${proyecto.codigo}.`,
      payload: { leadId, clienteId, cotizacionId },
    }
  },
  aplicar: async (payload, tx) => {
    const p = payload as { leadId: string; clienteId: string; cotizacionId: string }
    const actualizado = await asociarLeadACliente(tx, { leadId: p.leadId, clienteId: p.clienteId, proyectoId: p.cotizacionId })
    if (!actualizado) throw new ConflictoEstado('El lead ya no existe.')
    return { leadId: p.leadId, clienteId: p.clienteId, cotizacionId: p.cotizacionId }
  },
})

export const OPERACIONES_PROPUESTAS_IA = [
  propuestaVersiones,
  propuestaVistaPrevia,
  propuestaVerComoCliente,
  propuestaCompararVersiones,
  propuestaCompararVariantes,
  propuestaPublicar,
  propuestaVersionEliminar,
  comercialTablero,
  comercialLeadsBuscar,
  comercialLeadDeProyecto,
  comercialLeadCambiarEtapa,
  comercialLeadConvertirCliente,
  comercialLeadAsociarCliente,
  comercialLeadVincularProyecto,
] as const

/** Entradas para lib/ops/dominios.ts (el orquestador las integra). */
export const DOMINIO_PROPUESTAS_IA = {
  propuesta_publica: {
    nombre: 'Propuesta pública',
    descripcion: 'Versiones de la propuesta que ve el cliente: revisar lo que ve, publicar, comparar y retirar versiones. Mismas reglas que el ERP.',
  },
  comercial: {
    nombre: 'Comercial',
    descripcion: 'Embudo de leads y tablero comercial: etapas, conversión a cliente y vínculo con proyectos.',
  },
} as const
