// lib/ops/entidades/cotizacion.ts
// Operaciones de cotización (plan M2), solo lectura: cotizacion.buscar y cotizacion.consultar.
// Portadas desde lib/asistente/ops/cotizacion.ts y su adaptador de lectura (operaciones/cotizaciones-produccion.ts).
// Los montos son el SUBTOTAL DE MATERIALES (ítems activos y no referenciales), con la función única del cotizador
// (lib/ops/dinero.ts). No incluyen mano de obra, costos, imprevistos ni IVA; no se devuelve un "total" de cotización.
import { z } from 'zod'
import { and, eq, inArray, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { buscarEnLista } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'
import { aNumero, calcularTotalesCotizacion } from '../dinero'
import { ETIQUETA_SUBTOTAL_MATERIALES } from '../../asistente/etiquetas'

/** Estados de proyectos.estado (enum estado_proyecto en lib/db/schema.ts). */
export const ESTADOS_PROYECTO = [
  'borrador', 'en_revision', 'cotizado', 'negociacion', 'en_contrato',
  'desarrollo', 'aprobado_compras', 'armado', 'verificado', 'en_instalacion', 'instalado',
  'entregado', 'perdida', 'cancelada',
  'activa', 'enviada', 'pre_produccion', 'produccion', 'retoma',
] as const

/**
 * Subtotal de materiales con la MISMA función que usa el cotizador (lib/dinero/calculo): suma de totales de
 * línea, redondeo a pesos una sola vez. Sin mano de obra, costos, imprevistos, descuento ni IVA.
 */
export function subtotalMateriales(totalesLinea: ReadonlyArray<string | number | null | undefined>): number {
  const materiales = totalesLinea.reduce<number>((suma, t) => suma + aNumero(t), 0)
  return calcularTotalesCotizacion({
    materiales,
    manoObra: 0,
    costosOperativos: 0,
    imprevistos: 0,
    descuento: 0,
    ajuste: 0,
    aplicaIva: false,
    porcentajeIva: 0,
  }).subtotal
}

const NOTA_MATERIALES =
  `Montos = ${ETIQUETA_SUBTOTAL_MATERIALES}, sin costos ni imprevistos. El valor con mano de obra lo calcula el cotizador y puede ser mayor.`

interface FilaProyectoBusqueda {
  id: string
  codigo: string
  nombreProyecto: string
  estado: string
  clienteId: string | null
  clienteNombre: string | null
  creadoEn: string
}

/** Proyectos con el nombre de su cliente (leftJoin: un proyecto sin cliente también aparece). */
async function listarProyectos(ex: Ejecutor): Promise<FilaProyectoBusqueda[]> {
  return ex
    .select({
      id: s.proyectos.id,
      codigo: s.proyectos.codigo,
      nombreProyecto: s.proyectos.nombreProyecto,
      estado: s.proyectos.estado,
      clienteId: s.proyectos.clienteId,
      clienteNombre: s.clientes.nombre,
      creadoEn: s.proyectos.createdAt,
    })
    .from(s.proyectos)
    .leftJoin(s.clientes, eq(s.proyectos.clienteId, s.clientes.id))
}

/** Subtotal de materiales por proyecto: solo espacios activos, ítems no anulados y no referenciales. */
async function materialesPorProyecto(ex: Ejecutor): Promise<Map<string, number>> {
  const filas = await ex
    .select({
      proyectoId: s.espacioVariantes.proyectoId,
      materiales: sql<string>`coalesce(sum(${s.itemsVariante.totalLinea}), 0)`,
    })
    .from(s.itemsVariante)
    .innerJoin(s.espacioVariantes, eq(s.itemsVariante.varianteId, s.espacioVariantes.id))
    .where(and(eq(s.espacioVariantes.activa, true), eq(s.itemsVariante.anulado, false), eq(s.itemsVariante.esReferencial, false)))
    .groupBy(s.espacioVariantes.proyectoId)
  return new Map(filas.map((f) => [f.proyectoId, Number(f.materiales)]))
}

export const cotizacionBuscar = definir({
  nombre: 'cotizacion.buscar',
  dominio: 'cotizacion',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'Escribe el código, el nombre del proyecto o del cliente').max(80).optional(),
    estado: z.enum(ESTADOS_PROYECTO).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    total: z.number(),
    nota: z.string(),
    resultados: z.array(
      z.object({ id: z.string(), codigo: z.string(), nombreProyecto: z.string(), cliente: z.string().nullable(), estado: z.string() }).passthrough(),
    ),
  }),
  ejecutar: async ({ texto, estado, limite }, ctx) => {
    const [proyectos, materiales] = await Promise.all([listarProyectos(ctx.ex), materialesPorProyecto(ctx.ex)])
    const filtrados = estado ? proyectos.filter((p) => p.estado === estado) : proyectos
    // Sin texto, las más recientes primero.
    const ordenados = texto ? filtrados : [...filtrados].sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
    const { total, resultados } = buscarEnLista(ordenados, texto, (p) => [p.codigo, p.nombreProyecto, p.clienteNombre ?? ''], limiteDe(limite))
    for (const p of resultados) await ctx.producir('cotizaciones', p.id)
    return {
      total,
      nota: NOTA_MATERIALES,
      resultados: resultados.map((p) => ({
        id: p.id,
        codigo: p.codigo,
        nombreProyecto: p.nombreProyecto,
        cliente: p.clienteNombre,
        estado: p.estado,
        [ETIQUETA_SUBTOTAL_MATERIALES]: String(subtotalMateriales([materiales.get(p.id) ?? 0])),
      })),
    }
  },
})
