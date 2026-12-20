// lib/ops/entidades/operacion-ia.ts
// Área operación (orden del Supervisor, 2026-12-19: la IA opera el ERP como lo hace una persona).
// Garantía (casos, citas, reparaciones y reprocesos), pedidos web (alta y enganche a producción), compras
// (órdenes de compra y gates de caja), taller (órdenes de trabajo) y tienda (catálogo de acabados).
//
// Reglas: las de la acción vigente del ERP (lib/data/actions/f5.ts, f6.ts y f7-tienda.ts). Cuando el ERP no
// valida una transición, la operación agrega la regla y lo indica con "MCP:" en su descripción. La regla de
// garantía contractual es la misma función de f5.ts (lib/modules/garantia/gates.ts).
// Fuera de este archivo: el cobro de una orden de compra (autorizarPagoCajaAction) es del área finanzas;
// herramientas y recepciones de material no tienen acción ni pantalla en el ERP (ver docs/paridad/operacion.md).
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { and, desc, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { dentroGarantiaContractual } from '@/lib/modules/garantia/gates'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConflictoEstado, EntradaInvalida, NoEncontrado } from '../errores'
import { esquemaLimite, limiteDe } from '../limites'
import { esquemaFotosCampoMcp } from '@/lib/validacion/imagen-mcp'
import { SLOT_GARANTIA_FOTOS } from '@/lib/imagen/slots/internos'
import { galeriaAGuardar } from '@/lib/imagen/galerias'
import { leerImagenes } from '@/lib/imagen/persistencia'
import { PREFIJO_GARANTIA_FOTO } from '@/lib/r2/prefijos'
import { formatoPesos } from './cotizacion-logica'

// ── Piezas comunes ─────────────────────────────────────────────────────

const identificador = (campo: string) => z.uuid(`${campo} debe ser un identificador válido`)
const texto = (campo: string, max: number) =>
  z.string().trim().min(1, `${campo} no puede estar vacío`).max(max, `${campo}: máximo ${max} caracteres`)
const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'la fecha debe tener formato AAAA-MM-DD')
const pesosBase = (campo: string) =>
  z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, `${campo}: monto en pesos, sin signo y con hasta 2 decimales`)
const pesosPositivos = (campo: string) => pesosBase(campo).refine((v) => Number(v) > 0, `${campo} debe ser mayor que cero`)
const pesosNoNegativos = (campo: string) => pesosBase(campo)

/** Código único de orden (la base exige unicidad). Mismo prefijo que el ERP; sufijo aleatorio para no chocar. */
function codigoNuevo(prefijo: string): string {
  return `${prefijo}-${Date.now()}-${randomUUID().slice(0, 8)}`
}

async function buscarProyecto(ex: Ejecutor, id: string, bloquear = false) {
  const consulta = ex.select().from(s.proyectos).where(eq(s.proyectos.id, id))
  const [p] = bloquear ? await consulta.for('update') : await consulta
  if (!p) throw new NoEncontrado('El proyecto indicado no existe.')
  return p
}

// ── Garantía ───────────────────────────────────────────────────────────

const ESTADOS_CASO = ['reportado', 'diagnosticado', 'en_reparacion', 'resuelto', 'cerrado'] as const

async function buscarCaso(ex: Ejecutor, casoId: string, bloquear = false) {
  const consulta = ex.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, casoId))
  const [caso] = bloquear ? await consulta.for('update') : await consulta
  if (!caso) throw new NoEncontrado('El caso de garantía indicado no existe.')
  return caso
}

/** MCP: un caso cerrado es histórico y no admite cambios (el ERP no lo impide; aquí sí). */
function exigirNoCerrado(caso: { estado: string }): void {
  if (caso.estado === 'cerrado') throw new ConflictoEstado('El caso de garantía está cerrado y no admite cambios.')
}

const salidaCaso = z.object({
  id: z.string(),
  proyectoId: z.string(),
  estado: z.string(),
  descripcion: z.string(),
  dentroGarantiaContractual: z.boolean(),
  fechaReporte: z.string(),
  diagnostico: z.string().nullable(),
  solucionAplicada: z.string().nullable(),
  fotos: z.array(z.object({ url: z.string(), alt: z.string().optional(), pie: z.string().optional() })),
})

function filaCaso(c: typeof s.casosGarantia.$inferSelect) {
  return {
    id: c.id,
    proyectoId: c.proyectoId,
    estado: c.estado,
    descripcion: c.descripcion,
    dentroGarantiaContractual: c.dentroGarantiaContractual,
    fechaReporte: c.fechaReporte,
    diagnostico: c.diagnostico,
    solucionAplicada: c.solucionAplicada,
    fotos: leerImagenes(c.fotos).map(({ url, alt, pie }) => ({ url, alt, pie })),
  }
}

export const garantiaCasosListar = definir({
  nombre: 'garantia.casos_listar',
  descripcion: `Lista casos de garantía, más recientes primero. Filtros opcionales: proyectoId y estado (${ESTADOS_CASO.join(', ')}). Devuelve id, proyecto, estado, descripción, si está dentro de la garantía contractual y fechas. Usa el id como casoId.`,
  dominio: 'garantia',
  tipo: 'lectura',
  permiso: 'garantia:leer',
  superficies: ['chat', 'mcp'],
  produce: ['casos_garantia'],
  entrada: z.object({
    proyectoId: identificador('proyectoId').optional(),
    estado: z.enum(ESTADOS_CASO).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ casos: z.array(salidaCaso) }),
  ejecutar: async (entrada, ctx) => {
    const condiciones = [
      entrada.proyectoId ? eq(s.casosGarantia.proyectoId, entrada.proyectoId) : undefined,
      entrada.estado ? eq(s.casosGarantia.estado, entrada.estado) : undefined,
    ].filter((c): c is NonNullable<typeof c> => c !== undefined)
    const filas = await ctx.ex
      .select()
      .from(s.casosGarantia)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(s.casosGarantia.fechaReporte))
      .limit(limiteDe(entrada.limite))
    for (const f of filas) await ctx.producir('casos_garantia', f.id)
    return { casos: filas.map(filaCaso) }
  },
})

export const garantiaCasoConsultar = definir({
  nombre: 'garantia.caso_consultar',
  descripcion: `Devuelve un caso de garantía por su id (el que dio garantia.casos_listar): estado, diagnóstico, solución y sus citas.`,
  dominio: 'garantia',
  tipo: 'lectura',
  permiso: 'garantia:leer',
  superficies: ['chat', 'mcp'],
  produce: ['casos_garantia'],
  entrada: z.object({ casoId: identificador('casoId') }),
  salida: z.object({
    encontrado: z.boolean(),
    caso: salidaCaso.nullable(),
    citas: z.array(z.object({ id: z.string(), fecha: z.string(), resultado: z.string().nullable() })),
  }),
  ejecutar: async (entrada, ctx) => {
    const [caso] = await ctx.ex.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, entrada.casoId))
    if (!caso) return { encontrado: false, caso: null, citas: [] }
    const citas = await ctx.ex
      .select({ id: s.citasGarantia.id, fecha: s.citasGarantia.fecha, resultado: s.citasGarantia.resultado })
      .from(s.citasGarantia)
      .where(eq(s.citasGarantia.casoId, caso.id))
      .orderBy(desc(s.citasGarantia.fecha))
    await ctx.producir('casos_garantia', caso.id)
    return { encontrado: true, caso: filaCaso(caso), citas }
  },
})

const esquemaReportar = z.object({
  proyectoId: identificador('proyectoId'),
  descripcion: texto('descripcion', 2000),
  moduloId: identificador('moduloId').optional(),
  clienteId: identificador('clienteId').optional(),
  fotos: esquemaFotosCampoMcp(SLOT_GARANTIA_FOTOS, PREFIJO_GARANTIA_FOTO)
    .superRefine((lista, ctx) => {
      // Sin repetir: la galería guardaría una sola copia sin avisar, y lo enviado tiene que ser lo que queda guardado.
      if (lista && new Set(lista.map((f) => f.url)).size !== lista.length) {
        ctx.addIssue({ code: 'custom', message: 'Una misma foto no puede repetirse en el caso.' })
      }
    })
    .describe('Hasta 5 fotos del caso. Cada url viene de archivos.subir con destino garantia_foto; alt y pie son opcionales.'),
})

export const garantiaCasoReportar = definir({
  nombre: 'garantia.caso_reportar',
  descripcion: `Reporta un caso de garantía de un proyecto ENTREGADO (proyectoId de proyectos). Requiere descripción. Calcula si está dentro de la garantía contractual con la fecha de entrega. Puede llevar hasta 5 fotos (cada una de archivos.subir con destino garantia_foto). Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['proyectos'],
  entrada: esquemaReportar,
  salida: z.object({ casoId: z.string() }),
  proponer: async (entrada, ctx) => {
    const proyecto = await buscarProyecto(ctx.ex, entrada.proyectoId)
    if (proyecto.estado !== 'entregado') {
      throw new ConflictoEstado(`Solo se reporta garantía de un proyecto entregado; "${proyecto.nombreProyecto}" está en "${proyecto.estado}".`)
    }
    return { resumen: `Reportar caso de garantía en "${proyecto.nombreProyecto}": ${entrada.descripcion}`, payload: { entrada } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = esquemaReportar.parse((payload as { entrada: unknown }).entrada)
    const proyecto = await buscarProyecto(tx, e.proyectoId, true)
    if (proyecto.estado !== 'entregado') throw new ConflictoEstado('El proyecto ya no está entregado; no se reporta garantía.')
    const [entrega] = await tx
      .select({ createdAt: s.proyectosEstadosHistorial.createdAt })
      .from(s.proyectosEstadosHistorial)
      .where(and(eq(s.proyectosEstadosHistorial.proyectoId, e.proyectoId), eq(s.proyectosEstadosHistorial.estadoNuevo, 'entregado')))
      .orderBy(desc(s.proyectosEstadosHistorial.createdAt))
      .limit(1)
    const ahora = ctx.ahora().toISOString()
    const [nuevo] = await tx
      .insert(s.casosGarantia)
      .values({
        proyectoId: e.proyectoId,
        moduloId: e.moduloId ?? null,
        clienteId: e.clienteId ?? proyecto.clienteId,
        descripcion: e.descripcion,
        fotos: e.fotos ? galeriaAGuardar(e.fotos) : [],
        estado: 'reportado',
        dentroGarantiaContractual: dentroGarantiaContractual(entrega?.createdAt ?? proyecto.updatedAt, ahora, proyecto.garantiaAnios ?? 2),
        fechaReporte: ahora,
      })
      .returning({ id: s.casosGarantia.id })
    return { casoId: nuevo.id }
  },
})

const esquemaCasoId = z.object({ casoId: identificador('casoId') })

export const garantiaCasoDiagnosticar = definir({
  nombre: 'garantia.caso_diagnosticar',
  descripcion: `Registra el diagnóstico de un caso de garantía (casoId de garantia.casos_listar). Pasa el caso a "diagnosticado". Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId.extend({ diagnostico: texto('diagnostico', 2000) }),
  salida: z.object({ casoId: z.string(), estado: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    exigirNoCerrado(caso)
    return { resumen: `Diagnosticar caso de garantía (estado actual: ${caso.estado}): ${e.diagnostico}`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { entrada: { casoId: string; diagnostico: string } }
    const caso = await buscarCaso(tx, e.entrada.casoId, true)
    exigirNoCerrado(caso)
    await tx
      .update(s.casosGarantia)
      .set({ diagnostico: e.entrada.diagnostico, estado: 'diagnosticado', updatedAt: ctx.ahora().toISOString() })
      .where(eq(s.casosGarantia.id, caso.id))
    return { casoId: caso.id, estado: 'diagnosticado' }
  },
})

export const garantiaOrdenReparacionCrear = definir({
  nombre: 'garantia.orden_reparacion_crear',
  descripcion: `Abre una orden de trabajo de garantía para un caso (casoId de garantia.casos_listar) y pasa el caso a "en_reparacion". MCP: un caso ya en reparación no admite otra orden. Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId,
  salida: z.object({ ordenTrabajoId: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    exigirNoCerrado(caso)
    if (caso.estado === 'en_reparacion') throw new ConflictoEstado('El caso ya está en reparación: no se abre otra orden.')
    return { resumen: `Abrir orden de reparación de garantía (caso en estado "${caso.estado}").`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = (payload as { entrada: { casoId: string } }).entrada
    const caso = await buscarCaso(tx, e.casoId, true)
    exigirNoCerrado(caso)
    if (caso.estado === 'en_reparacion') throw new ConflictoEstado('El caso ya está en reparación: no se abre otra orden.')
    const [orden] = await tx
      .insert(s.ordenesTrabajo)
      .values({ proyectoId: caso.proyectoId, tipo: 'garantia', estado: 'abierta', codigoOrden: codigoNuevo('OT') })
      .returning({ id: s.ordenesTrabajo.id })
    await tx.update(s.casosGarantia).set({ estado: 'en_reparacion', updatedAt: ctx.ahora().toISOString() }).where(eq(s.casosGarantia.id, caso.id))
    return { ordenTrabajoId: orden.id }
  },
})

export const garantiaReprocesoDisparar = definir({
  nombre: 'garantia.reproceso_disparar',
  descripcion: `Dispara un reproceso de producción para un caso dentro de la garantía contractual (casoId de garantia.casos_listar). Pasa el caso a "en_reparacion". Fuera de garantía no se dispara. MCP: un caso ya en reparación no admite otro reproceso. Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId,
  salida: z.object({ reprocesoId: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    exigirNoCerrado(caso)
    if (!caso.dentroGarantiaContractual) throw new ConflictoEstado('El caso está fuera de la garantía contractual: no se dispara reproceso.')
    if (caso.estado === 'en_reparacion') throw new ConflictoEstado('El caso ya está en reparación: no se dispara otro reproceso.')
    return { resumen: `Disparar reproceso de producción por garantía: ${caso.descripcion}`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = (payload as { entrada: { casoId: string } }).entrada
    const caso = await buscarCaso(tx, e.casoId, true)
    exigirNoCerrado(caso)
    if (!caso.dentroGarantiaContractual) throw new ConflictoEstado('El caso está fuera de la garantía contractual: no se dispara reproceso.')
    if (caso.estado === 'en_reparacion') throw new ConflictoEstado('El caso ya está en reparación: no se dispara otro reproceso.')
    const [reproceso] = await tx
      .insert(s.reprocesos)
      .values({
        proyectoId: caso.proyectoId,
        origen: 'garantia',
        moduloId: caso.moduloId,
        granularidad: caso.moduloId ? 'modulo' : null,
        descripcion: caso.descripcion,
        estado: 'abierto',
      })
      .returning({ id: s.reprocesos.id })
    await tx.update(s.casosGarantia).set({ estado: 'en_reparacion', updatedAt: ctx.ahora().toISOString() }).where(eq(s.casosGarantia.id, caso.id))
    return { reprocesoId: reproceso.id }
  },
})

export const garantiaCasoResolver = definir({
  nombre: 'garantia.caso_resolver',
  descripcion: `Registra la solución aplicada y pasa el caso a "resuelto". MCP: solo se resuelve un caso con diagnóstico (estado diagnosticado o en_reparacion). Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId.extend({ solucionAplicada: texto('solucionAplicada', 2000) }),
  salida: z.object({ casoId: z.string(), estado: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    exigirNoCerrado(caso)
    if (caso.estado !== 'diagnosticado' && caso.estado !== 'en_reparacion') {
      throw new ConflictoEstado(`Un caso se resuelve con diagnóstico previo; este está en "${caso.estado}".`)
    }
    return { resumen: `Resolver caso de garantía: ${e.solucionAplicada}`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { entrada: { casoId: string; solucionAplicada: string } }
    const caso = await buscarCaso(tx, e.entrada.casoId, true)
    exigirNoCerrado(caso)
    if (caso.estado !== 'diagnosticado' && caso.estado !== 'en_reparacion') {
      throw new ConflictoEstado(`Un caso se resuelve con diagnóstico previo; este está en "${caso.estado}".`)
    }
    await tx
      .update(s.casosGarantia)
      .set({ solucionAplicada: e.entrada.solucionAplicada, estado: 'resuelto', updatedAt: ctx.ahora().toISOString() })
      .where(eq(s.casosGarantia.id, caso.id))
    return { casoId: caso.id, estado: 'resuelto' }
  },
})

export const garantiaCasoCerrar = definir({
  nombre: 'garantia.caso_cerrar',
  descripcion: `Cierra un caso de garantía ya resuelto (casoId de garantia.casos_listar). MCP: un caso no resuelto no se cierra, y un caso cerrado es final. Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId,
  salida: z.object({ casoId: z.string(), estado: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    if (caso.estado !== 'resuelto') throw new ConflictoEstado(`Solo se cierra un caso resuelto; este está en "${caso.estado}".`)
    return { resumen: `Cerrar caso de garantía: ${caso.descripcion}`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = (payload as { entrada: { casoId: string } }).entrada
    const caso = await buscarCaso(tx, e.casoId, true)
    if (caso.estado !== 'resuelto') throw new ConflictoEstado(`Solo se cierra un caso resuelto; este está en "${caso.estado}".`)
    await tx.update(s.casosGarantia).set({ estado: 'cerrado', updatedAt: ctx.ahora().toISOString() }).where(eq(s.casosGarantia.id, caso.id))
    return { casoId: caso.id, estado: 'cerrado' }
  },
})

export const garantiaCitaAgendar = definir({
  nombre: 'garantia.cita_agendar',
  descripcion: `Agenda una cita de garantía para un caso (casoId de garantia.casos_listar) en una fecha AAAA-MM-DD. El proyecto se toma del caso. Requiere confirmación.`,
  dominio: 'garantia',
  tipo: 'escritura',
  permiso: 'garantia:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['casos_garantia'],
  entrada: esquemaCasoId.extend({ fecha: fechaIso }),
  salida: z.object({ citaId: z.string() }),
  proponer: async (e, ctx) => {
    const caso = await buscarCaso(ctx.ex, e.casoId)
    exigirNoCerrado(caso)
    return { resumen: `Agendar cita de garantía el ${e.fecha} para: ${caso.descripcion}`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const e = (payload as { entrada: { casoId: string; fecha: string } }).entrada
    const caso = await buscarCaso(tx, e.casoId, true)
    exigirNoCerrado(caso)
    const [cita] = await tx
      .insert(s.citasGarantia)
      .values({ casoId: caso.id, proyectoId: caso.proyectoId, fecha: e.fecha })
      .returning({ id: s.citasGarantia.id })
    return { citaId: cita.id }
  },
})

// ── Pedidos web ────────────────────────────────────────────────────────

async function buscarPedido(ex: Ejecutor, id: string, bloquear = false) {
  const consulta = ex.select().from(s.pedidosWeb).where(eq(s.pedidosWeb.id, id))
  const [p] = bloquear ? await consulta.for('update') : await consulta
  if (!p) throw new NoEncontrado('El pedido web indicado no existe.')
  return p
}

export const pedidosListar = definir({
  nombre: 'pedidos.listar',
  descripcion: `Lista pedidos web, más recientes primero. Filtros opcionales: clienteId y estado (nuevo, pendiente, enganchado). Devuelve id, cliente, total, estado y proyecto enganchado. Usa el id como pedidoWebId.`,
  dominio: 'pedidos',
  tipo: 'lectura',
  // Igual que la pantalla de clientes, que lee los pedidos web con clientes:leer (lecturas-clientes.ts).
  permiso: 'clientes:leer',
  superficies: ['chat', 'mcp'],
  produce: ['pedidos_web'],
  entrada: z.object({
    clienteId: identificador('clienteId').optional(),
    estado: z.string().trim().min(1).max(40).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    pedidos: z.array(
      z.object({
        id: z.string(),
        clienteId: z.string(),
        proyectoId: z.string().nullable(),
        totalPedido: z.string(),
        estado: z.string(),
        createdAt: z.string(),
      }),
    ),
  }),
  ejecutar: async (entrada, ctx) => {
    const condiciones = [
      entrada.clienteId ? eq(s.pedidosWeb.clienteId, entrada.clienteId) : undefined,
      entrada.estado ? eq(s.pedidosWeb.estado, entrada.estado) : undefined,
    ].filter((c): c is NonNullable<typeof c> => c !== undefined)
    const filas = await ctx.ex
      .select()
      .from(s.pedidosWeb)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(s.pedidosWeb.createdAt))
      .limit(limiteDe(entrada.limite))
    for (const f of filas) await ctx.producir('pedidos_web', f.id)
    return {
      pedidos: filas.map((f) => ({
        id: f.id,
        clienteId: f.clienteId,
        proyectoId: f.proyectoId,
        totalPedido: f.totalPedido,
        estado: f.estado,
        createdAt: f.createdAt,
      })),
    }
  },
})

export const pedidosCrear = definir({
  nombre: 'pedidos.crear',
  descripcion: `Crea un pedido web para un cliente (clienteId de clientes.buscar) por un total en pesos enteros o con centavos, como texto. Queda en estado "nuevo". MCP: el total debe ser mayor que cero. Requiere confirmación.`,
  dominio: 'pedidos',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['clientes'],
  entrada: z.object({ clienteId: identificador('clienteId'), totalPedido: pesosPositivos('totalPedido') }),
  salida: z.object({ pedidoWebId: z.string() }),
  proponer: async (e, ctx) => {
    const [cliente] = await ctx.ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, e.clienteId))
    if (!cliente) throw new NoEncontrado('El cliente indicado no existe.')
    return {
      resumen: `Crear pedido web de ${formatoPesos(Number(e.totalPedido))} para "${cliente.nombre}".`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const e = (payload as { entrada: { clienteId: string; totalPedido: string } }).entrada
    const [nuevo] = await tx
      .insert(s.pedidosWeb)
      .values({ clienteId: e.clienteId, proyectoId: null, totalPedido: e.totalPedido, estado: 'nuevo' })
      .returning({ id: s.pedidosWeb.id })
    return { pedidoWebId: nuevo.id }
  },
})

export const pedidosCambiarEstado = definir({
  nombre: 'pedidos.cambiar_estado',
  descripcion: `Cambia el estado de un pedido web (pedidoWebId de pedidos.listar) a "nuevo" o "pendiente". Para enganchar a producción usa pedidos.enganchar. MCP: un pedido enganchado no cambia de estado porque su orden de trabajo ya existe. Requiere confirmación.`,
  dominio: 'pedidos',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['pedidos_web'],
  entrada: z.object({ pedidoWebId: identificador('pedidoWebId'), estado: z.enum(['nuevo', 'pendiente']) }),
  salida: z.object({ pedidoWebId: z.string(), estado: z.string() }),
  proponer: async (e, ctx) => {
    const pedido = await buscarPedido(ctx.ex, e.pedidoWebId)
    if (pedido.estado === 'enganchado') throw new ConflictoEstado('El pedido está enganchado a producción: no cambia de estado.')
    return { resumen: `Cambiar el pedido de "${pedido.estado}" a "${e.estado}".`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const e = (payload as { entrada: { pedidoWebId: string; estado: string } }).entrada
    const pedido = await buscarPedido(tx, e.pedidoWebId, true)
    if (pedido.estado === 'enganchado') throw new ConflictoEstado('El pedido está enganchado a producción: no cambia de estado.')
    await tx.update(s.pedidosWeb).set({ estado: e.estado }).where(eq(s.pedidosWeb.id, pedido.id))
    return { pedidoWebId: pedido.id, estado: e.estado }
  },
})

export const pedidosEnganchar = definir({
  nombre: 'pedidos.enganchar',
  descripcion: `Engancha un pedido web a un proyecto para producción (pedidoWebId de pedidos.listar y proyectoId de proyectos). Crea la orden de trabajo de producción. Si ya está enganchado al mismo proyecto no hace nada; a otro proyecto se rechaza. Requiere confirmación.`,
  dominio: 'pedidos',
  tipo: 'escritura',
  permiso: 'comercial:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['pedidos_web', 'proyectos'],
  entrada: z.object({ pedidoWebId: identificador('pedidoWebId'), proyectoId: identificador('proyectoId') }),
  salida: z.object({ pedidoWebId: z.string(), ordenTrabajoId: z.string().nullable() }),
  proponer: async (e, ctx) => {
    const pedido = await buscarPedido(ctx.ex, e.pedidoWebId)
    const proyecto = await buscarProyecto(ctx.ex, e.proyectoId)
    if (pedido.estado === 'enganchado') {
      if (pedido.proyectoId === e.proyectoId) {
        return { resumen: `El pedido ya está enganchado a "${proyecto.nombreProyecto}" (sin cambios).`, payload: { entrada: e } }
      }
      throw new ConflictoEstado('El pedido ya está enganchado a otro proyecto.')
    }
    return { resumen: `Enganchar el pedido a producción en "${proyecto.nombreProyecto}" (crea la orden de trabajo).`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const e = (payload as { entrada: { pedidoWebId: string; proyectoId: string } }).entrada
    const pedido = await buscarPedido(tx, e.pedidoWebId, true)
    if (pedido.estado === 'enganchado') {
      if (pedido.proyectoId === e.proyectoId) return { pedidoWebId: pedido.id, ordenTrabajoId: null }
      throw new ConflictoEstado('El pedido ya está enganchado a otro proyecto.')
    }
    await buscarProyecto(tx, e.proyectoId, true)
    await tx.update(s.pedidosWeb).set({ estado: 'enganchado', proyectoId: e.proyectoId }).where(eq(s.pedidosWeb.id, pedido.id))
    const [orden] = await tx
      .insert(s.ordenesTrabajo)
      .values({ proyectoId: e.proyectoId, pedidoWebId: pedido.id, tipo: 'produccion', estado: 'abierta', codigoOrden: codigoNuevo('OT') })
      .returning({ id: s.ordenesTrabajo.id })
    return { pedidoWebId: pedido.id, ordenTrabajoId: orden.id }
  },
})

// ── Compras: órdenes de compra y gates de caja ─────────────────────────

const ESTADOS_OC = s.estadoOrdenCompra.enumValues
/** Todos los estados de la orden excepto "pagada": solo el pago de caja (finanzas) la marca como pagada. */
const ESTADOS_OC_MANUALES = ['solicitada', 'aprobada', 'en_pago', 'recibida_verificada', 'rechazada', 'cancelada'] as const

const filaOc = (o: typeof s.ordenesCompra.$inferSelect) => ({
  id: o.id,
  codigoOrden: o.codigoOrden,
  proveedorId: o.proveedorId,
  proyectoId: o.proyectoId,
  montoTotal: o.montoTotal,
  anticipoMonto: o.anticipoMonto,
  estado: o.estado,
  mecanicaPago: o.mecanicaPago,
  fechaRecepcionEsperada: o.fechaRecepcionEsperada,
  createdAt: o.createdAt,
})

const salidaOc = z.object({
  id: z.string(),
  codigoOrden: z.string(),
  proveedorId: z.string(),
  proyectoId: z.string().nullable(),
  montoTotal: z.string(),
  anticipoMonto: z.string().nullable(),
  estado: z.string(),
  mecanicaPago: z.string(),
  fechaRecepcionEsperada: z.string().nullable(),
  createdAt: z.string(),
})

async function buscarOc(ex: Ejecutor, id: string, bloquear = false) {
  const consulta = ex.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, id))
  const [o] = bloquear ? await consulta.for('update') : await consulta
  if (!o) throw new NoEncontrado('La orden de compra indicada no existe.')
  return o
}

export const comprasOcListar = definir({
  nombre: 'compras.oc_listar',
  descripcion: `Lista órdenes de compra, más recientes primero. Filtros opcionales: estado (${ESTADOS_OC.join(', ')}), proveedorId y proyectoId. Usa el id como ordenCompraId.`,
  dominio: 'compras',
  tipo: 'lectura',
  permiso: 'compras:leer',
  superficies: ['chat', 'mcp'],
  produce: ['ordenes_compra'],
  entrada: z.object({
    estado: z.enum(ESTADOS_OC).optional(),
    proveedorId: identificador('proveedorId').optional(),
    proyectoId: identificador('proyectoId').optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ ordenes: z.array(salidaOc) }),
  ejecutar: async (entrada, ctx) => {
    const condiciones = [
      entrada.estado ? eq(s.ordenesCompra.estado, entrada.estado) : undefined,
      entrada.proveedorId ? eq(s.ordenesCompra.proveedorId, entrada.proveedorId) : undefined,
      entrada.proyectoId ? eq(s.ordenesCompra.proyectoId, entrada.proyectoId) : undefined,
    ].filter((c): c is NonNullable<typeof c> => c !== undefined)
    const filas = await ctx.ex
      .select()
      .from(s.ordenesCompra)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(s.ordenesCompra.createdAt))
      .limit(limiteDe(entrada.limite))
    for (const f of filas) await ctx.producir('ordenes_compra', f.id)
    return { ordenes: filas.map(filaOc) }
  },
})

export const comprasOcConsultar = definir({
  nombre: 'compras.oc_consultar',
  descripcion: `Devuelve una orden de compra por su id (ordenCompraId de compras.oc_listar): datos, obligación de pago vinculada, ítems, recepciones de material y gates de caja.`,
  dominio: 'compras',
  tipo: 'lectura',
  permiso: 'compras:leer',
  superficies: ['chat', 'mcp'],
  produce: ['ordenes_compra'],
  entrada: z.object({ ordenCompraId: identificador('ordenCompraId') }),
  salida: z.object({
    encontrado: z.boolean(),
    orden: salidaOc.nullable(),
    obligacion: z.object({ id: z.string(), montoTotal: z.string(), montoPagado: z.string(), estado: z.string() }).nullable(),
    items: z.array(z.object({ id: z.string(), especificacion: z.string().nullable(), cantidadEsperada: z.number(), recibidoCantidad: z.number() })),
    recepciones: z.array(z.object({ id: z.string(), estado: z.string(), descripcionDefecto: z.string().nullable() })),
    gates: z.array(z.object({ id: z.string(), fecha: z.string(), montoSolicitado: z.string(), saldoDisponible: z.string(), bloqueado: z.boolean() })),
  }),
  ejecutar: async (entrada, ctx) => {
    const [oc] = await ctx.ex.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, entrada.ordenCompraId))
    if (!oc) return { encontrado: false, orden: null, obligacion: null, items: [], recepciones: [], gates: [] }
    const [obligacion] = await ctx.ex.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.ordenCompraId, oc.id))
    const items = await ctx.ex.select().from(s.itemsOrdenCompra).where(eq(s.itemsOrdenCompra.ordenCompraId, oc.id))
    const recepciones = await ctx.ex.select().from(s.recepcionesMaterial).where(eq(s.recepcionesMaterial.ordenCompraId, oc.id))
    const gates = await ctx.ex.select().from(s.registrosGateCaja).where(eq(s.registrosGateCaja.ordenCompraId, oc.id)).orderBy(desc(s.registrosGateCaja.createdAt))
    await ctx.producir('ordenes_compra', oc.id)
    return {
      encontrado: true,
      orden: filaOc(oc),
      obligacion: obligacion ? { id: obligacion.id, montoTotal: obligacion.montoTotal, montoPagado: obligacion.montoPagado, estado: obligacion.estado } : null,
      items: items.map((i) => ({ id: i.id, especificacion: i.especificacion, cantidadEsperada: i.cantidadEsperada, recibidoCantidad: i.recibidoCantidad })),
      recepciones: recepciones.map((r) => ({ id: r.id, estado: r.estado, descripcionDefecto: r.descripcionDefecto })),
      gates: gates.map((g) => ({ id: g.id, fecha: g.fecha, montoSolicitado: g.montoSolicitado, saldoDisponible: g.saldoDisponible, bloqueado: g.bloqueado })),
    }
  },
})

export const comprasGatesCajaListar = definir({
  nombre: 'compras.gates_caja_listar',
  descripcion: `Lista los gates de caja (intentos de pago de una orden de compra que se bloquearon por saldo insuficiente). Filtro opcional: ordenCompraId. Solo lectura: el pago lo autoriza finanzas.`,
  dominio: 'compras',
  tipo: 'lectura',
  permiso: 'compras:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.object({
    ordenCompraId: identificador('ordenCompraId').optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    gates: z.array(
      z.object({
        id: z.string(),
        ordenCompraId: z.string(),
        fecha: z.string(),
        montoSolicitado: z.string(),
        saldoDisponible: z.string(),
        bloqueado: z.boolean(),
        decision: z.string().nullable(),
        resolucion: z.string().nullable(),
      }),
    ),
  }),
  ejecutar: async (entrada, ctx) => {
    const filas = await ctx.ex
      .select()
      .from(s.registrosGateCaja)
      .where(entrada.ordenCompraId ? eq(s.registrosGateCaja.ordenCompraId, entrada.ordenCompraId) : undefined)
      .orderBy(desc(s.registrosGateCaja.createdAt))
      .limit(limiteDe(entrada.limite))
    return {
      gates: filas.map((g) => ({
        id: g.id,
        ordenCompraId: g.ordenCompraId,
        fecha: g.fecha,
        montoSolicitado: g.montoSolicitado,
        saldoDisponible: g.saldoDisponible,
        bloqueado: g.bloqueado,
        decision: g.decision,
        resolucion: g.resolucion,
      })),
    }
  },
})

const esquemaOcCrear = z.object({
  proveedorId: identificador('proveedorId'),
  montoTotal: pesosPositivos('montoTotal'),
  anticipoMonto: pesosNoNegativos('anticipoMonto').optional(),
  mecanicaPago: z.enum(s.mecanicaPagoOc.enumValues),
  fechaRecepcionEsperada: fechaIso.optional(),
  tiempoEntregaDias: z.number().int().min(0).max(365).optional(),
  proyectoId: identificador('proyectoId').optional(),
})

export const comprasOcCrear = definir({
  nombre: 'compras.oc_crear',
  descripcion: `Crea una orden de compra a un proveedor (proveedorId de proveedores.buscar), en estado "solicitada", y la obligación de pago al proveedor por el mismo monto. Opcional: proyectoId, anticipo (no mayor que el total), fecha de recepción AAAA-MM-DD y días de entrega. Mecánica de pago: anticipo_saldo, unico o subcontratacion. Requiere confirmación.`,
  dominio: 'compras',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['proveedores', 'proyectos'],
  entrada: esquemaOcCrear,
  salida: z.object({ ordenCompraId: z.string(), codigoOrden: z.string() }),
  proponer: async (e, ctx) => {
    const [proveedor] = await ctx.ex.select({ nombre: s.proveedores.nombre }).from(s.proveedores).where(eq(s.proveedores.id, e.proveedorId))
    if (!proveedor) throw new NoEncontrado('El proveedor indicado no existe.')
    if (e.proyectoId) await buscarProyecto(ctx.ex, e.proyectoId)
    if (e.anticipoMonto !== undefined && Number(e.anticipoMonto) > Number(e.montoTotal)) {
      throw new EntradaInvalida('El anticipo no puede ser mayor que el monto total de la orden.')
    }
    return {
      resumen: `Crear orden de compra a "${proveedor.nombre}" por ${formatoPesos(Number(e.montoTotal))} (${e.mecanicaPago}).`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = esquemaOcCrear.parse((payload as { entrada: unknown }).entrada)
    const codigoOrden = codigoNuevo('OC')
    const [nueva] = await tx
      .insert(s.ordenesCompra)
      .values({
        codigoOrden,
        proyectoId: e.proyectoId ?? null,
        proveedorId: e.proveedorId,
        montoTotal: e.montoTotal,
        anticipoMonto: e.anticipoMonto ?? null,
        estado: 'solicitada',
        mecanicaPago: e.mecanicaPago,
        fechaRecepcionEsperada: e.fechaRecepcionEsperada ?? null,
        tiempoEntregaDias: e.tiempoEntregaDias ?? null,
      })
      .returning({ id: s.ordenesCompra.id, codigoOrden: s.ordenesCompra.codigoOrden, montoTotal: s.ordenesCompra.montoTotal })
    // Igual que el ERP (C-01): la obligación de pago al proveedor se crea en la misma transacción.
    await tx.insert(s.obligacionesPendientes).values({
      descripcion: `Orden de compra: ${nueva.codigoOrden}`,
      origen: 'proveedor',
      montoTotal: nueva.montoTotal,
      montoPagado: '0',
      fechaVencimiento: e.fechaRecepcionEsperada ?? ctx.ahora().toISOString().slice(0, 10),
      estado: 'pendiente',
      proveedorId: e.proveedorId,
      proyectoId: e.proyectoId ?? null,
      ordenCompraId: nueva.id,
      deduccionDiseno3d: false,
    })
    return { ordenCompraId: nueva.id, codigoOrden: nueva.codigoOrden }
  },
})

/** Entrada del cambio de estado: los mismos valores del enum de la tabla, menos "pagada" (la marca el pago de caja). */
const esquemaCambiarEstadoOc = z.object({ ordenCompraId: identificador('ordenCompraId'), estado: z.enum(ESTADOS_OC_MANUALES) })

export const comprasOcCambiarEstado = definir({
  nombre: 'compras.oc_cambiar_estado',
  descripcion: `Cambia el estado de una orden de compra (ordenCompraId de compras.oc_listar) a: ${ESTADOS_OC_MANUALES.join(', ')}. MCP: una orden "pagada" no cambia de estado, y "pagada" solo la marca el pago de caja. Requiere confirmación.`,
  dominio: 'compras',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['ordenes_compra'],
  entrada: esquemaCambiarEstadoOc,
  salida: z.object({ ordenCompraId: z.string(), estado: z.string() }),
  proponer: async (e, ctx) => {
    const oc = await buscarOc(ctx.ex, e.ordenCompraId)
    if (oc.estado === 'pagada') throw new ConflictoEstado(`La orden ${oc.codigoOrden} ya está pagada: no cambia de estado.`)
    return { resumen: `Cambiar la orden ${oc.codigoOrden} de "${oc.estado}" a "${e.estado}".`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx, ctx) => {
    // Validado con zod contra el enum de la tabla: el estado llega tipado, no como texto libre.
    const e = esquemaCambiarEstadoOc.parse((payload as { entrada: unknown }).entrada)
    const oc = await buscarOc(tx, e.ordenCompraId, true)
    if (oc.estado === 'pagada') throw new ConflictoEstado(`La orden ${oc.codigoOrden} ya está pagada: no cambia de estado.`)
    await tx.update(s.ordenesCompra).set({ estado: e.estado, updatedAt: ctx.ahora().toISOString() }).where(eq(s.ordenesCompra.id, oc.id))
    return { ordenCompraId: oc.id, estado: e.estado }
  },
})

// ── Taller: órdenes de trabajo (lectura: se abren desde pedidos y garantía) ─

export const tallerOrdenesListar = definir({
  nombre: 'taller.ordenes_listar',
  descripcion: `Lista órdenes de trabajo del taller (producción por pedido web, o garantía), más recientes primero. Filtros opcionales: proyectoId, tipo (produccion, garantia) y estado. Usa el id como ordenTrabajoId.`,
  dominio: 'taller',
  tipo: 'lectura',
  permiso: 'taller:leer',
  superficies: ['chat', 'mcp'],
  produce: ['ordenes_trabajo'],
  entrada: z.object({
    proyectoId: identificador('proyectoId').optional(),
    tipo: z.enum(s.tipoOrdenTrabajo.enumValues).optional(),
    estado: z.string().trim().min(1).max(40).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    ordenes: z.array(
      z.object({
        id: z.string(),
        codigoOrden: z.string(),
        proyectoId: z.string(),
        tipo: z.string(),
        estado: z.string(),
        pedidoWebId: z.string().nullable(),
        fechaEntrega: z.string().nullable(),
        createdAt: z.string(),
      }),
    ),
  }),
  ejecutar: async (entrada, ctx) => {
    const condiciones = [
      entrada.proyectoId ? eq(s.ordenesTrabajo.proyectoId, entrada.proyectoId) : undefined,
      entrada.tipo ? eq(s.ordenesTrabajo.tipo, entrada.tipo) : undefined,
      entrada.estado ? eq(s.ordenesTrabajo.estado, entrada.estado) : undefined,
    ].filter((c): c is NonNullable<typeof c> => c !== undefined)
    const filas = await ctx.ex
      .select()
      .from(s.ordenesTrabajo)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(s.ordenesTrabajo.createdAt))
      .limit(limiteDe(entrada.limite))
    for (const f of filas) await ctx.producir('ordenes_trabajo', f.id)
    return {
      ordenes: filas.map((f) => ({
        id: f.id,
        codigoOrden: f.codigoOrden,
        proyectoId: f.proyectoId,
        tipo: f.tipo,
        estado: f.estado,
        pedidoWebId: f.pedidoWebId,
        fechaEntrega: f.fechaEntrega,
        createdAt: f.createdAt,
      })),
    }
  },
})

// ── Tienda: catálogo de acabados ───────────────────────────────────────

const colorHex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'colorHex debe tener formato #RRGGBB')
const camposAcabado = {
  nombre: texto('nombre', 120),
  familia: texto('familia', 60).optional(),
  color: texto('color', 60).optional(),
  colorHex: colorHex.optional(),
  textura: texto('textura', 60).optional(),
  marca: texto('marca', 60).optional(),
  precioDiferencial: pesosNoNegativos('precioDiferencial').optional(),
}

/** Usos que impiden borrar un acabado (las FK no tienen cascada a propósito, como en f7-tienda.ts). */
async function usosDeAcabado(ex: Ejecutor, id: string): Promise<string[]> {
  const usos: string[] = []
  if ((await ex.select({ x: s.catalogoProductoAcabados.id }).from(s.catalogoProductoAcabados).where(eq(s.catalogoProductoAcabados.acabadoId, id)).limit(1)).length) {
    usos.push('productos del catálogo')
  }
  if ((await ex.select({ x: s.acabadosMuestras.id }).from(s.acabadosMuestras).where(eq(s.acabadosMuestras.acabadoId, id)).limit(1)).length) {
    usos.push('muestras')
  }
  if ((await ex.select({ x: s.espacioVarianteAcabados.id }).from(s.espacioVarianteAcabados).where(eq(s.espacioVarianteAcabados.acabadoId, id)).limit(1)).length) {
    usos.push('espacios de cotización')
  }
  return usos
}

async function buscarAcabado(ex: Ejecutor, id: string, bloquear = false) {
  const consulta = ex.select().from(s.catalogoAcabados).where(eq(s.catalogoAcabados.id, id))
  const [a] = bloquear ? await consulta.for('update') : await consulta
  if (!a) throw new NoEncontrado('El acabado indicado no existe.')
  return a
}

export const tiendaAcabadosListar = definir({
  nombre: 'tienda.acabados_listar',
  descripcion: `Lista los acabados del catálogo de tienda (nombre, familia, color, marca y precio diferencial). Filtro opcional: familia. Usa el id como acabadoId.`,
  dominio: 'tienda',
  tipo: 'lectura',
  // Igual que la pantalla de catálogo, que lee los acabados con catalogo:leer (lecturas-catalogo.ts).
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  produce: ['acabados'],
  entrada: z.object({ familia: texto('familia', 60).optional(), limite: esquemaLimite.optional() }),
  salida: z.object({
    acabados: z.array(
      z.object({
        id: z.string(),
        nombre: z.string(),
        familia: z.string().nullable(),
        color: z.string().nullable(),
        colorHex: z.string().nullable(),
        marca: z.string().nullable(),
        precioDiferencial: z.string().nullable(),
      }),
    ),
  }),
  ejecutar: async (entrada, ctx) => {
    const filas = await ctx.ex
      .select()
      .from(s.catalogoAcabados)
      .where(entrada.familia ? eq(s.catalogoAcabados.familia, entrada.familia) : undefined)
      .limit(limiteDe(entrada.limite))
    for (const f of filas) await ctx.producir('acabados', f.id)
    return {
      acabados: filas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        familia: f.familia,
        color: f.color,
        colorHex: f.colorHex,
        marca: f.marca,
        precioDiferencial: f.precioDiferencial,
      })),
    }
  },
})

export const tiendaAcabadoCrear = definir({
  nombre: 'tienda.acabado_crear',
  descripcion: `Crea un acabado en el catálogo de tienda (nombre obligatorio; familia, color, colorHex (#RRGGBB), textura, marca y precio diferencial opcionales). Sin imágenes: este canal no sube archivos. Requiere confirmación.`,
  dominio: 'tienda',
  tipo: 'escritura',
  permiso: 'tienda:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.object(camposAcabado),
  salida: z.object({ acabadoId: z.string() }),
  proponer: async (e) => ({ resumen: `Crear acabado "${e.nombre}"${e.familia ? ` (${e.familia})` : ''}.`, payload: { entrada: e } }),
  aplicar: async (payload, tx) => {
    const e = z.object(camposAcabado).parse((payload as { entrada: unknown }).entrada)
    const [nuevo] = await tx
      .insert(s.catalogoAcabados)
      .values({
        nombre: e.nombre,
        familia: e.familia ?? null,
        color: e.color ?? null,
        colorHex: e.colorHex ?? null,
        textura: e.textura ?? null,
        marca: e.marca ?? null,
        precioDiferencial: e.precioDiferencial ?? null,
      })
      .returning({ id: s.catalogoAcabados.id })
    return { acabadoId: nuevo.id }
  },
})

const esquemaActualizarAcabado = z.object({
  acabadoId: identificador('acabadoId'),
  cambios: z
    .object(camposAcabado)
    .partial()
    .refine((c) => Object.values(c).some((v) => v !== undefined), 'indica al menos un campo a cambiar'),
})

export const tiendaAcabadoActualizar = definir({
  nombre: 'tienda.acabado_actualizar',
  descripcion: `Cambia campos de un acabado (acabadoId de tienda.acabados_listar). Indica solo los campos a cambiar (al menos uno). Requiere confirmación.`,
  dominio: 'tienda',
  tipo: 'escritura',
  permiso: 'tienda:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['acabados'],
  entrada: esquemaActualizarAcabado,
  salida: z.object({ acabadoId: z.string() }),
  proponer: async (e, ctx) => {
    const acabado = await buscarAcabado(ctx.ex, e.acabadoId)
    return { resumen: `Actualizar el acabado "${acabado.nombre}": ${Object.keys(e.cambios).join(', ')}.`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const e = esquemaActualizarAcabado.parse((payload as { entrada: unknown }).entrada)
    const acabado = await buscarAcabado(tx, e.acabadoId, true)
    // Solo los campos presentes, cada uno con su tipo de columna: nada de diccionarios genéricos.
    const cambios: Partial<typeof s.catalogoAcabados.$inferInsert> = {}
    if (e.cambios.nombre !== undefined) cambios.nombre = e.cambios.nombre
    if (e.cambios.familia !== undefined) cambios.familia = e.cambios.familia
    if (e.cambios.color !== undefined) cambios.color = e.cambios.color
    if (e.cambios.colorHex !== undefined) cambios.colorHex = e.cambios.colorHex
    if (e.cambios.textura !== undefined) cambios.textura = e.cambios.textura
    if (e.cambios.marca !== undefined) cambios.marca = e.cambios.marca
    if (e.cambios.precioDiferencial !== undefined) cambios.precioDiferencial = e.cambios.precioDiferencial
    await tx.update(s.catalogoAcabados).set(cambios).where(eq(s.catalogoAcabados.id, acabado.id))
    return { acabadoId: acabado.id }
  },
})

export const tiendaAcabadoEliminar = definir({
  nombre: 'tienda.acabado_eliminar',
  descripcion: `Elimina un acabado del catálogo (acabadoId de tienda.acabados_listar). MCP: no se elimina un acabado en uso por productos, muestras o espacios de cotización. Requiere confirmación.`,
  dominio: 'tienda',
  tipo: 'escritura',
  permiso: 'tienda:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['acabados'],
  entrada: z.object({ acabadoId: identificador('acabadoId') }),
  salida: z.object({ acabadoId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    const acabado = await buscarAcabado(ctx.ex, e.acabadoId)
    const usos = await usosDeAcabado(ctx.ex, e.acabadoId)
    if (usos.length) throw new ConflictoEstado(`El acabado "${acabado.nombre}" está en uso (${usos.join(', ')}): no se elimina.`)
    return { resumen: `Eliminar el acabado "${acabado.nombre}".`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const e = (payload as { entrada: { acabadoId: string } }).entrada
    const acabado = await buscarAcabado(tx, e.acabadoId, true)
    const usos = await usosDeAcabado(tx, acabado.id)
    if (usos.length) throw new ConflictoEstado(`El acabado "${acabado.nombre}" está en uso (${usos.join(', ')}): no se elimina.`)
    try {
      await tx.delete(s.catalogoAcabados).where(eq(s.catalogoAcabados.id, acabado.id))
    } catch (err: unknown) {
      // Carrera entre la comprobación y el borrado: la FK de Postgres (23503) es la última barrera.
      if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === '23503') {
        throw new ConflictoEstado(`El acabado "${acabado.nombre}" quedó en uso mientras se confirmaba: no se elimina.`)
      }
      throw err
    }
    return { acabadoId: acabado.id, eliminado: true }
  },
})

// ── Registro del área ──────────────────────────────────────────────────

/** Operaciones del área operación. registro.ts las integra; las pruebas las pasan explícitamente. */
export const OPERACIONES_OPERACION_IA = [
  garantiaCasosListar,
  garantiaCasoConsultar,
  garantiaCasoReportar,
  garantiaCasoDiagnosticar,
  garantiaOrdenReparacionCrear,
  garantiaReprocesoDisparar,
  garantiaCasoResolver,
  garantiaCasoCerrar,
  garantiaCitaAgendar,
  pedidosListar,
  pedidosCrear,
  pedidosCambiarEstado,
  pedidosEnganchar,
  comprasOcListar,
  comprasOcConsultar,
  comprasGatesCajaListar,
  comprasOcCrear,
  comprasOcCambiarEstado,
  tallerOrdenesListar,
  tiendaAcabadosListar,
  tiendaAcabadoCrear,
  tiendaAcabadoActualizar,
  tiendaAcabadoEliminar,
] as const

/** Metadatos de los dominios de esta área, con el mismo formato que DESCRIPCION_DOMINIOS (lib/ops/dominios.ts). */
export const DOMINIO_OPERACION_IA: Record<string, { nombre: string; descripcion: string }> = {
  garantia: {
    nombre: 'Garantía',
    descripcion: 'Casos de garantía de proyectos entregados: reportar, diagnosticar, abrir reparación o reproceso, resolver, cerrar y agendar citas.',
  },
  pedidos: {
    nombre: 'Pedidos web',
    descripcion: 'Pedidos de la tienda web: listar, crear, cambiar estado y engancharlos a producción.',
  },
  compras: {
    nombre: 'Compras',
    descripcion: 'Órdenes de compra a proveedores (crear y cambiar estado), con sus obligaciones y los gates de caja bloqueados.',
  },
  taller: {
    nombre: 'Taller',
    descripcion: 'Órdenes de trabajo de producción y de garantía (consulta).',
  },
  tienda: {
    nombre: 'Tienda',
    descripcion: 'Catálogo de acabados de la tienda: listar, crear, actualizar y eliminar los que no estén en uso.',
  },
}
