// lib/ops/entidades/cotizacion.ts
// Operaciones de cotización (plan M2), solo lectura: cotizacion.buscar y cotizacion.consultar.
// Portadas desde lib/asistente/ops/cotizacion.ts y su adaptador de lectura (operaciones/cotizaciones-produccion.ts).
// Los montos son el SUBTOTAL DE MATERIALES (ítems activos y no referenciales), con la función única del cotizador
// (lib/ops/dinero.ts). No incluyen mano de obra, costos, imprevistos ni IVA; no se devuelve un "total" de cotización.
import { z } from 'zod'
import { and, eq, inArray, like, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { buscarEnLista } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'
import { subtotalMaterialesDeSumas } from '@/lib/dinero/materiales'
import { exigirDescuentoComercial } from '@/lib/validacion/descuento'
import { ErrorRevalidacion } from '../errores'
import {
  esquemaCotizacionCompleta,
  formatoPesos,
  persistirCotizacion,
  planificarCotizacion,
  type EscrituraCotizacion,
  ETIQUETA_SUBTOTAL_MATERIALES,
} from './cotizacion-logica'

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
  // Misma regla de redondeo que la ficha y la presentación (lib/dinero/materiales.ts, D5).
  // Los filtros (espacio activo, no anulado, no referencial) ya vienen aplicados en la consulta.
  return subtotalMaterialesDeSumas(totalesLinea)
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
  descripcion: `Busca cotizaciones por código (COT-…), nombre del proyecto o cliente, y opcionalmente por estado. Devuelve id, código, cliente y Subtotal materiales (sin mano de obra).`,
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
interface ItemDetalle {
  productoId: string | null
  nombre: string | null
  cantidad: string
  precioUnitario: string
  totalLinea: string | null
}

interface DetalleProyecto {
  id: string
  codigo: string
  nombreProyecto: string
  estado: string
  direccionObra: string | null
  aplicaIva: boolean | null
  porcentajeIva: string | null
  cliente: { id: string; nombre: string } | null
  espacios: Array<{ id: string; nombre: string; tipoEspacio: string | null; items: ItemDetalle[] }>
}

/** Detalle de una cotización: cliente, espacios activos y sus ítems vigentes (no anulados ni referenciales). */
async function detalleProyecto(ex: Ejecutor, proyectoId: string): Promise<DetalleProyecto | null> {
  const [p] = await ex
    .select({
      id: s.proyectos.id,
      codigo: s.proyectos.codigo,
      nombreProyecto: s.proyectos.nombreProyecto,
      estado: s.proyectos.estado,
      direccionObra: s.proyectos.direccionObra,
      aplicaIva: s.proyectos.aplicaIva,
      porcentajeIva: s.proyectos.porcentajeIva,
      clienteId: s.proyectos.clienteId,
      clienteNombre: s.clientes.nombre,
    })
    .from(s.proyectos)
    .leftJoin(s.clientes, eq(s.proyectos.clienteId, s.clientes.id))
    .where(eq(s.proyectos.id, proyectoId))
  if (!p) return null

  const espacios = await ex
    .select({ id: s.espacioVariantes.id, nombre: s.espacioVariantes.nombreEspacio, tipoEspacio: s.espacioVariantes.tipoEspacio })
    .from(s.espacioVariantes)
    .where(and(eq(s.espacioVariantes.proyectoId, proyectoId), eq(s.espacioVariantes.activa, true)))
    .orderBy(s.espacioVariantes.orden)

  const ids = espacios.map((e) => e.id)
  const items = ids.length === 0
    ? []
    : await ex
        .select({
          varianteId: s.itemsVariante.varianteId,
          productoId: s.itemsVariante.catalogoId,
          nombre: s.itemsVariante.nombrePersonalizado,
          cantidad: s.itemsVariante.cantidad,
          precioUnitario: s.itemsVariante.precioUnitario,
          totalLinea: s.itemsVariante.totalLinea,
        })
        .from(s.itemsVariante)
        .where(and(inArray(s.itemsVariante.varianteId, ids), eq(s.itemsVariante.anulado, false), eq(s.itemsVariante.esReferencial, false)))

  return {
    id: p.id,
    codigo: p.codigo,
    nombreProyecto: p.nombreProyecto,
    estado: p.estado,
    direccionObra: p.direccionObra,
    aplicaIva: p.aplicaIva,
    porcentajeIva: p.porcentajeIva,
    cliente: p.clienteId && p.clienteNombre ? { id: p.clienteId, nombre: p.clienteNombre } : null,
    espacios: espacios.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      tipoEspacio: e.tipoEspacio,
      items: items
        .filter((i) => i.varianteId === e.id)
        .map((i) => ({
          productoId: i.productoId,
          nombre: i.nombre,
          cantidad: i.cantidad,
          precioUnitario: i.precioUnitario,
          totalLinea: i.totalLinea,
        })),
    })),
  }
}

export const cotizacionConsultar = definir({
  nombre: 'cotizacion.consultar',
  descripcion: `Consulta una cotización por su id (obtenido con cotizacion.buscar): cliente, espacios activos con sus ítems (productoId de catálogo) y Subtotal materiales (sin mano de obra).`,
  dominio: 'cotizacion',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'clientes', 'productos'],
  entrada: z.strictObject({ id: z.uuid('id debe ser un identificador válido') }),
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ id }, ctx) => {
    const detalle = await detalleProyecto(ctx.ex, id)
    if (!detalle) return { encontrado: false }
    await ctx.producir('cotizaciones', detalle.id)
    if (detalle.cliente) await ctx.producir('clientes', detalle.cliente.id)
    const productoIds = detalle.espacios.flatMap((e) => e.items.map((i) => i.productoId)).filter((x): x is string => x !== null)
    for (const pid of productoIds) await ctx.producir('productos', pid)
    const subtotal = subtotalMateriales(detalle.espacios.flatMap((e) => e.items.map((i) => i.totalLinea)))
    return {
      encontrado: true,
      nota: NOTA_MATERIALES,
      proyecto: {
        id: detalle.id,
        codigo: detalle.codigo,
        nombreProyecto: detalle.nombreProyecto,
        estado: detalle.estado,
        direccionObra: detalle.direccionObra,
        aplicaIva: detalle.aplicaIva,
        porcentajeIva: detalle.porcentajeIva,
        cliente: detalle.cliente,
      },
      espacios: detalle.espacios,
      [ETIQUETA_SUBTOTAL_MATERIALES]: String(subtotal),
    }
  },
})

// ── Escritura de cotizaciones (crear_completa) ─────────────────────────

/** Puerto de cotizaciones sobre una conexión: la base (para proponer) o la transacción (para aplicar). */
function puertoCotizacion(ex: Ejecutor): EscrituraCotizacion {
  return {
    async clienteNombre(id) {
      const [f] = await ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, id))
      return f?.nombre ?? null
    },
    async productoCatalogo(id) {
      const [f] = await ex
        .select({ precioPublico: s.productosCatalogo.precioPublico, anulado: s.productosCatalogo.anulado })
        .from(s.productosCatalogo)
        .where(eq(s.productosCatalogo.id, id))
      return f ? { precioPublico: f.precioPublico, anulado: f.anulado } : null
    },
    async cotizacionesDelDia(prefijo) {
      const filas = await ex.select({ codigo: s.proyectos.codigo }).from(s.proyectos).where(like(s.proyectos.codigo, `${prefijo}%`))
      return filas.length
    },
    async proyectoInsertar(fila) {
      // Mismos defaults que crearProyectoAction (lib/data/actions/core.ts): activa, personalizado, montos en 0.
      const [f] = await ex
        .insert(s.proyectos)
        .values({
          codigo: fila.codigo,
          clienteId: fila.clienteId,
          nombreProyecto: fila.nombreProyecto,
          direccionObra: fila.direccionObra,
          estado: 'activa',
          tipoProyecto: 'personalizado',
          costosOperativos: '0',
          imprevistosInstalacion: '0',
          descuentoComercial: exigirDescuentoComercial(fila.descuentoComercial),
          ajusteArbitrario: '0',
          aplicaIva: fila.aplicaIva,
          porcentajeIva: fila.porcentajeIva,
        })
        .returning({ id: s.proyectos.id })
      return f.id
    },
    async espacioInsertar(fila) {
      const [f] = await ex
        .insert(s.espacioVariantes)
        .values({
          proyectoId: fila.proyectoId,
          nombreEspacio: fila.nombreEspacio,
          nombreVariante: 'Inicial',
          tipoEspacio: fila.tipoEspacio,
          activa: true,
          visibleEnPropuestaPublica: true,
          orden: fila.orden,
        })
        .returning({ id: s.espacioVariantes.id })
      return f.id
    },
    async itemInsertar(fila) {
      const [f] = await ex
        .insert(s.itemsVariante)
        .values({
          varianteId: fila.varianteId,
          catalogoId: fila.catalogoId,
          cantidad: fila.cantidad,
          precioUnitario: fila.precioUnitario,
          totalLinea: fila.totalLinea,
        })
        .returning({ id: s.itemsVariante.id })
      return f.id
    },
  }
}

export const cotizacionCrearCompleta = definir({
  nombre: 'cotizacion.crear_completa',
  descripcion: `Crea una cotización para un cliente existente (clienteId de clientes.buscar) con espacios e ítems de catálogo (productoId de catalogo.productos_buscar). Requiere confirmación del empleado. No envíes precios ni totales: los pone el sistema.`,
  dominio: 'cotizacion',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['clientes', 'productos'],
  reintentaCodigoRepetido: true,
  entrada: esquemaCotizacionCompleta,
  salida: z.object({
    proyectoId: z.string(),
    codigo: z.string(),
    clienteId: z.string(),
    espacioIds: z.array(z.string()),
    totalItems: z.number(),
    totales: z.object({ subtotal: z.number(), iva: z.number(), total: z.number() }),
  }),
  proponer: async (entrada, ctx) => {
    // El precio sale del catálogo de la base; cualquier precio que envíe el modelo no está en el esquema.
    const plan = await planificarCotizacion(entrada, puertoCotizacion(ctx.ex))
    return { resumen: plan.resumen, payload: { entrada, totalEsperado: plan.totales.total } }
  },
  aplicar: async (payload, tx, ctx) => {
    const { entrada, totalEsperado } = payload as { entrada: unknown; totalEsperado: number }
    const parseada = esquemaCotizacionCompleta.parse(entrada)
    // Revalidación dentro de la transacción: si el total cambió, no se escribe y la propuesta se reabre.
    const plan = await planificarCotizacion(parseada, puertoCotizacion(tx))
    if (totalEsperado !== undefined && plan.totales.total !== totalEsperado) {
      throw new ErrorRevalidacion(
        `El total de la cotización cambió de ${formatoPesos(totalEsperado)} a ${formatoPesos(plan.totales.total)}. Revisa la propuesta y vuelve a confirmar.`,
        { entrada: parseada, totalEsperado: plan.totales.total },
        plan.resumen,
      )
    }
    return persistirCotizacion(plan, puertoCotizacion(tx), ctx.ahora())
  },
})
