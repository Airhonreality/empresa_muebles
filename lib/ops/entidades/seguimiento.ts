// lib/ops/entidades/seguimiento.ts
// Seguimiento de una cotización de punta a punta (orden del Supervisor, 2026-12-19: la IA lleva el proyecto como
// lo lleva una persona en el ERP). Espejo de lo que hace el ERP:
//  - Lista del cotizador (app/erp/(modern)/cotizador/(lista)/page.tsx): pipeline y selector de estado
//      → seguimiento.pipeline, seguimiento.estado_cambiar
//  - Ficha con historial y transiciones permitidas → seguimiento.consultar
//  - Notas de reunión (crearNotaReunionAction, lib/data/actions/core.ts) → seguimiento.nota_crear, seguimiento.notas_listar
// Regla: el estado cambia SOLO con cambiarEstadoProyectoEn (lib/data/cambio-estado-proyecto.ts), la misma función
// que usa la pantalla. Fuera de producto por decisión del director (no se implementan): cronograma, calidad,
// instalación y entrega.
import { z } from 'zod'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import { esquemaLimite, limiteDe } from '../limites'
import { ConflictoEstado, EntradaInvalida, NoEncontrado } from '../errores'
import type { Ejecutor } from '../repositorio'
import { ESTADOS_PROYECTO } from './cotizacion'
import { ETIQUETA_ESTADO_PROYECTO_ERP } from '@/lib/dominio/estados-proyecto'
import { destinosProyectoValidos, validarCambioEstadoProyecto } from '@/lib/data/transiciones-proyecto'
import { cambiarEstadoProyectoEn, leerMatrizTransiciones } from '@/lib/data/cambio-estado-proyecto'
import { resumirUltimasVersiones } from '@/lib/propuesta/ultima-version-lista'

/** Estados del pipeline de la lista del cotizador (PIPELINE_ESTADOS en la página de lista). */
export const ESTADOS_PIPELINE = ['activa', 'enviada', 'negociacion', 'en_contrato', 'retoma', 'pre_produccion', 'produccion'] as const

/** Categorías de nota de reunión (categoriaNotaReunion en lib/db/schema.ts). */
export const CATEGORIAS_NOTA = ['requisito_cliente', 'cambio_diseno', 'cambio_presupuesto', 'acuerdo', 'libre'] as const

type EstadoSQL = (typeof s.proyectos.$inferSelect)['estado']

const etiqueta = (estado: string): string => ETIQUETA_ESTADO_PROYECTO_ERP[estado] ?? estado
const MENSAJE_SIN_COTIZACION = 'No existe esa cotización.'

/** Última versión publicada por proyecto, con el total que ve el cliente (la misma regla que la lista del ERP). */
async function ultimasVersiones(ex: Ejecutor, ids: string[]) {
  if (ids.length === 0) return {}
  const filas = await ex
    .selectDistinctOn([s.propuestasVersiones.proyectoId], {
      proyectoId: s.propuestasVersiones.proyectoId,
      version: s.propuestasVersiones.version,
      publicadaEn: s.propuestasVersiones.publicadaEn,
      snapshotJson: s.propuestasVersiones.snapshotJson,
    })
    .from(s.propuestasVersiones)
    .where(inArray(s.propuestasVersiones.proyectoId, ids))
    .orderBy(s.propuestasVersiones.proyectoId, desc(s.propuestasVersiones.version))
  return resumirUltimasVersiones(filas)
}

export const seguimientoPipeline = definir({
  nombre: 'seguimiento.pipeline',
  descripcion:
    'Lista las cotizaciones del pipeline del ERP: por defecto Lead, Propuesta, En negociación, En contrato, Retoma, Pre-producción y Producción. ' +
    'Con "estado" muestra solo ese estado (también Entregado, Perdida o Cancelada). Cada una trae su estado, su cliente y el total de su última versión publicada (el que ve el cliente). Ordenadas por último cambio.',
  dominio: 'seguimiento',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'clientes'],
  entrada: z.strictObject({
    estado: z.enum(ESTADOS_PROYECTO).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ total: z.number(), proyectos: z.array(z.object({ id: z.string() }).passthrough()) }),
  ejecutar: async ({ estado, limite }, ctx) => {
    const estados = (estado ? [estado] : [...ESTADOS_PIPELINE]) as EstadoSQL[]
    const filas = await ctx.ex
      .select({
        id: s.proyectos.id,
        codigo: s.proyectos.codigo,
        nombreProyecto: s.proyectos.nombreProyecto,
        estado: s.proyectos.estado,
        clienteId: s.proyectos.clienteId,
        clienteNombre: s.clientes.nombre,
        actualizadoEn: s.proyectos.updatedAt,
      })
      .from(s.proyectos)
      .leftJoin(s.clientes, eq(s.proyectos.clienteId, s.clientes.id))
      .where(inArray(s.proyectos.estado, estados))
      .orderBy(desc(s.proyectos.updatedAt))
      .limit(limiteDe(limite))
    const versiones = await ultimasVersiones(ctx.ex, filas.map((f) => f.id))
    for (const f of filas) {
      await ctx.producir('cotizaciones', f.id)
      if (f.clienteId) await ctx.producir('clientes', f.clienteId)
    }
    const proyectos = filas.map((f) => ({
      id: f.id,
      codigo: f.codigo,
      nombreProyecto: f.nombreProyecto,
      estado: f.estado,
      etiquetaEstado: etiqueta(f.estado),
      cliente: f.clienteId ? { id: f.clienteId, nombre: f.clienteNombre } : null,
      ultimaVersion: versiones[f.id] ?? null,
      actualizadoEn: f.actualizadoEn,
    }))
    return { total: proyectos.length, proyectos }
  },
})

export const seguimientoConsultar = definir({
  nombre: 'seguimiento.consultar',
  descripcion:
    'Ficha de seguimiento de una cotización (id de cotizacion.buscar o seguimiento.pipeline): estado actual, a qué estados puede pasar según la matriz de transiciones del ERP, ' +
    'historial de cambios (cuándo, quién y razón) y cuántas notas de reunión tiene. No cambia nada.',
  dominio: 'seguimiento',
  tipo: 'lectura',
  permiso: 'proyectos:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'clientes'],
  entrada: z.strictObject({ cotizacionId: z.uuid('El id de la cotización no es válido') }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    const [p] = await ctx.ex
      .select({
        id: s.proyectos.id,
        codigo: s.proyectos.codigo,
        nombreProyecto: s.proyectos.nombreProyecto,
        estado: s.proyectos.estado,
        clienteId: s.proyectos.clienteId,
        clienteNombre: s.clientes.nombre,
      })
      .from(s.proyectos)
      .leftJoin(s.clientes, eq(s.proyectos.clienteId, s.clientes.id))
      .where(eq(s.proyectos.id, cotizacionId))
    if (!p) return { encontrado: false }
    await ctx.producir('cotizaciones', p.id)
    if (p.clienteId) await ctx.producir('clientes', p.clienteId)

    const destinos = destinosProyectoValidos(p.estado, await leerMatrizTransiciones(ctx.ex))
    const historial = await ctx.ex
      .select({
        estadoAnterior: s.proyectosEstadosHistorial.estadoAnterior,
        estadoNuevo: s.proyectosEstadosHistorial.estadoNuevo,
        cambiadoPor: s.proyectosEstadosHistorial.cambiadoPor,
        razon: s.proyectosEstadosHistorial.razon,
        cambiadoEn: s.proyectosEstadosHistorial.createdAt,
      })
      .from(s.proyectosEstadosHistorial)
      .where(eq(s.proyectosEstadosHistorial.proyectoId, p.id))
      .orderBy(desc(s.proyectosEstadosHistorial.createdAt))
      .limit(50)
    const [conteo] = await ctx.ex
      .select({ n: sql<number>`count(*)::int` })
      .from(s.notasReunion)
      .where(eq(s.notasReunion.proyectoId, p.id))
    const versiones = await ultimasVersiones(ctx.ex, [p.id])

    return {
      encontrado: true,
      cotizacion: {
        id: p.id,
        codigo: p.codigo,
        nombreProyecto: p.nombreProyecto,
        estado: p.estado,
        etiquetaEstado: etiqueta(p.estado),
        cliente: p.clienteId ? { id: p.clienteId, nombre: p.clienteNombre } : null,
        ultimaVersion: versiones[p.id] ?? null,
      },
      destinosPermitidos: destinos.map((estado) => ({ estado, etiqueta: etiqueta(estado) })),
      historial: historial.map((h) => ({
        de: h.estadoAnterior,
        a: h.estadoNuevo,
        etiquetaDe: etiqueta(h.estadoAnterior),
        etiquetaA: etiqueta(h.estadoNuevo),
        cambiadoPor: h.cambiadoPor,
        razon: h.razon,
        cambiadoEn: h.cambiadoEn,
      })),
      notas: conteo?.n ?? 0,
    }
  },
})

export const seguimientoEstadoCambiar = definir({
  nombre: 'seguimiento.estado_cambiar',
  descripcion:
    'Cambia el estado de una cotización del pipeline, solo a un destino permitido desde su estado actual (la misma matriz que la pantalla del ERP). ' +
    'Requiere confirmación (propuestas.confirmar). El historial guarda quién lo cambió y la razón si la hay.',
  dominio: 'seguimiento',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: z.uuid('El id de la cotización no es válido'),
    estado: z.enum(ESTADOS_PROYECTO, { error: 'Estado de proyecto no válido' }),
    razon: z.string().trim().min(1, 'La razón no puede estar vacía').max(300).optional(),
  }),
  salida: z.object({ cotizacionId: z.string(), estadoAnterior: z.string(), estadoNuevo: z.string() }),
  proponer: async ({ cotizacionId, estado, razon }, ctx) => {
    const [p] = await ctx.ex
      .select({ codigo: s.proyectos.codigo, estado: s.proyectos.estado })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, cotizacionId))
    if (!p) throw new NoEncontrado(MENSAJE_SIN_COTIZACION)
    const valida = validarCambioEstadoProyecto(p.estado, estado, await leerMatrizTransiciones(ctx.ex))
    if (!valida.ok) throw new ConflictoEstado(valida.motivo)
    return {
      resumen: `Cambiar ${p.codigo} de ${etiqueta(p.estado)} a ${etiqueta(estado)}${razon ? ` (${razon})` : ''}.`,
      payload: { cotizacionId, estado, razon: razon ?? null },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const { cotizacionId, estado, razon } = payload as { cotizacionId: string; estado: string; razon: string | null }
    const [previo] = await tx.select({ estado: s.proyectos.estado }).from(s.proyectos).where(eq(s.proyectos.id, cotizacionId))
    if (!previo) throw new NoEncontrado(MENSAJE_SIN_COTIZACION)
    // Revalida dentro de la transacción: si el estado cambió entre proponer y confirmar, se rechaza todo.
    // Se lanza EntradaInvalida y no ConflictoEstado: propuestas.confirmar trata ConflictoEstado como "ya resuelta"
    // y lo devolvería como éxito sin motivo (sinCambios). Con EntradaInvalida el empleado recibe el motivo.
    const resultado = await cambiarEstadoProyectoEn(tx, cotizacionId, estado, { personaId: ctx.usuario.personaId, razon }, ctx.ahora())
    if (!resultado.ok) throw new EntradaInvalida(resultado.motivo)
    return { cotizacionId, estadoAnterior: previo.estado, estadoNuevo: estado }
  },
})

export const seguimientoNotaCrear = definir({
  nombre: 'seguimiento.nota_crear',
  descripcion:
    'Anota una nota de reunión en una cotización: general del proyecto, o de un espacio concreto de esa cotización. ' +
    'Las notas son inmutables (quedan como registro). Requiere confirmación (propuestas.confirmar).',
  dominio: 'seguimiento',
  tipo: 'escritura',
  permiso: 'proyectos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: z.uuid('El id de la cotización no es válido'),
    espacioVarianteId: z.uuid('El id del espacio no es válido').optional(),
    categoria: z.enum(CATEGORIAS_NOTA, { error: 'Categoría de nota no válida' }),
    contenido: z.string().trim().min(1, 'La nota no puede estar vacía').max(2000, 'La nota supera 2000 caracteres'),
  }),
  salida: z.object({ notaId: z.string(), cotizacionId: z.string() }),
  proponer: async ({ cotizacionId, espacioVarianteId, categoria, contenido }, ctx) => {
    const [p] = await ctx.ex.select({ codigo: s.proyectos.codigo }).from(s.proyectos).where(eq(s.proyectos.id, cotizacionId))
    if (!p) throw new NoEncontrado(MENSAJE_SIN_COTIZACION)
    if (espacioVarianteId) {
      const [esp] = await ctx.ex
        .select({ id: s.espacioVariantes.id })
        .from(s.espacioVariantes)
        .where(and(eq(s.espacioVariantes.id, espacioVarianteId), eq(s.espacioVariantes.proyectoId, cotizacionId)))
      if (!esp) throw new EntradaInvalida('Ese espacio no pertenece a esta cotización.')
    }
    const extracto = contenido.length > 80 ? `${contenido.slice(0, 80)}…` : contenido
    return {
      resumen: `Anotar en ${p.codigo} (${categoria}, ${espacioVarianteId ? 'espacio' : 'general'}): "${extracto}".`,
      payload: { cotizacionId, espacioVarianteId: espacioVarianteId ?? null, categoria, contenido },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const { cotizacionId, espacioVarianteId, categoria, contenido } = payload as {
      cotizacionId: string
      espacioVarianteId: string | null
      categoria: (typeof CATEGORIAS_NOTA)[number]
      contenido: string
    }
    const [nota] = await tx
      .insert(s.notasReunion)
      .values({ proyectoId: cotizacionId, espacioVarianteId, categoria, contenido, creadoPor: ctx.usuario.personaId })
      .returning({ id: s.notasReunion.id })
    return { notaId: nota.id, cotizacionId }
  },
})

export const seguimientoNotasListar = definir({
  nombre: 'seguimiento.notas_listar',
  descripcion: 'Lista las notas de reunión de una cotización, la más reciente primero. Con "espacioVarianteId" solo las de ese espacio.',
  dominio: 'seguimiento',
  tipo: 'lectura',
  permiso: 'proyectos:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    cotizacionId: z.uuid('El id de la cotización no es válido'),
    espacioVarianteId: z.uuid('El id del espacio no es válido').optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ total: z.number(), notas: z.array(z.object({ id: z.string() }).passthrough()) }),
  ejecutar: async ({ cotizacionId, espacioVarianteId, limite }, ctx) => {
    const filas = await ctx.ex
      .select({
        id: s.notasReunion.id,
        espacioVarianteId: s.notasReunion.espacioVarianteId,
        categoria: s.notasReunion.categoria,
        contenido: s.notasReunion.contenido,
        creadoPor: s.notasReunion.creadoPor,
        creadoEn: s.notasReunion.createdAt,
      })
      .from(s.notasReunion)
      .where(
        and(
          eq(s.notasReunion.proyectoId, cotizacionId),
          espacioVarianteId ? eq(s.notasReunion.espacioVarianteId, espacioVarianteId) : undefined,
        ),
      )
      .orderBy(desc(s.notasReunion.createdAt))
      .limit(limiteDe(limite))
    return { total: filas.length, notas: filas }
  },
})

export const DOMINIO_SEGUIMIENTO = {
  nombre: 'Seguimiento',
  descripcion:
    'Estado de una cotización de punta a punta: pipeline, cambio de estado con historial y notas de reunión. ' +
    'Sin cronograma, calidad, instalación ni entrega (fuera de producto).',
}

export const OPERACIONES_SEGUIMIENTO = [
  seguimientoPipeline,
  seguimientoConsultar,
  seguimientoEstadoCambiar,
  seguimientoNotaCrear,
  seguimientoNotasListar,
] as const
