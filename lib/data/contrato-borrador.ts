// lib/data/contrato-borrador.ts
// Lo que el ERP propone al crear un contrato (app/erp/(modern)/cotizador/ContratoModal.tsx) y la carga de la
// cotización que lo sostiene. Se arma en el servidor con las mismas piezas que la pantalla: la compilación del objeto y
// de las especificaciones (lib/data/contrato-items.ts), las fechas (lib/data/contrato-fechas.ts), el plan de pagos
// (condiciones del proyecto o PLAN_PAGO_DEFAULT) y el total de la cotización (lib/cotizador/totales-servidor.ts).
// El MCP lo lee con contrato.consultar y lo usa como base de contrato.crear.
import { and, asc, eq, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { totalesDeProyectos, type TotalesProyectoServidor } from '@/lib/cotizador/totales-servidor'
import { PLAN_PAGO_DEFAULT } from '@/lib/propuesta/condiciones-comerciales'
import { sugerirFechaEntrega, textoPlazoSemanas } from './contrato-fechas'
import { compilarEspecificaciones, compilarObjetoItems, type SeccionEspecificacion } from './contrato-items'
import type { Consultor } from './contratos-escritura'
import type { EspacioVariante, HitoPagoInput, ItemVariante, ProductoCatalogo } from './contracts'

/** Lo que hace falta de una cotización para armar su contrato. */
export interface CotizacionParaContrato {
  proyectoId: string
  proyecto: typeof s.proyectos.$inferSelect
  cliente: typeof s.clientes.$inferSelect | null
  /** Una variante por nombre de espacio (la activa o la primera), en orden. Es lo que la pantalla compila en el objeto. */
  espaciosActivos: EspacioVariante[]
  /** Ítems no anulados y no referenciales de cada espacio activo. */
  itemsPorEspacio: Map<string, ItemVariante[]>
  productMap: Map<string, ProductoCatalogo>
  /** Total de la cotización con el mismo cálculo de la pantalla (mano de obra, costos, descuento e IVA). */
  totales: TotalesProyectoServidor
}

/** El plan de pagos por defecto guarda el tipo como texto; el contrato solo admite 'percentage' o 'fixed'. */
const tipoDeHito = (t: string): HitoPagoInput['tipo'] => (t === 'fixed' ? 'fixed' : 'percentage')

/** Una variante por nombre de espacio: la activa o la primera, ordenadas. Igual que la pantalla del contrato. */
function espaciosActivosDe<T extends { nombreEspacio: string; activa: boolean; orden: number | null }>(espacios: readonly T[]): T[] {
  const grupos = new Map<string, T[]>()
  for (const e of espacios) {
    const arr = grupos.get(e.nombreEspacio) ?? []
    arr.push(e)
    grupos.set(e.nombreEspacio, arr)
  }
  return Array.from(grupos.values())
    .map((variantes) => variantes.find((v) => v.activa) ?? variantes[0])
    // Sin orden va al final, igual que el ORDER BY ASC de Postgres con NULL.
    .sort((a, b) => (a.orden ?? Number.MAX_SAFE_INTEGER) - (b.orden ?? Number.MAX_SAFE_INTEGER))
}

/** Carga la cotización y sus totales. Devuelve `null` si el proyecto no existe. */
export async function cargarCotizacionParaContrato(ex: Consultor, proyectoId: string): Promise<CotizacionParaContrato | null> {
  const [proyecto] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)).limit(1)
  if (!proyecto) return null
  const [cliente] = proyecto.clienteId
    ? await ex.select().from(s.clientes).where(eq(s.clientes.id, proyecto.clienteId)).limit(1)
    : []
  const espacios = await ex
    .select()
    .from(s.espacioVariantes)
    .where(eq(s.espacioVariantes.proyectoId, proyectoId))
    .orderBy(asc(s.espacioVariantes.orden), asc(s.espacioVariantes.id))
  const ids = espacios.map((e) => e.id)
  const items = ids.length
    ? await ex
        .select()
        .from(s.itemsVariante)
        .where(and(inArray(s.itemsVariante.varianteId, ids), eq(s.itemsVariante.anulado, false)))
        .orderBy(asc(s.itemsVariante.createdAt), asc(s.itemsVariante.id))
    : []
  const productoIds = [...new Set(items.map((i) => i.catalogoId).filter((id): id is string => typeof id === 'string'))]
  const productos = productoIds.length
    ? await ex.select().from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, productoIds))
    : []

  const espaciosActivos = espaciosActivosDe(espacios) as unknown as EspacioVariante[]
  const itemsPorEspacio = new Map<string, ItemVariante[]>()
  for (const esp of espaciosActivos) {
    const propios = items.filter((it) => it.varianteId === esp.id && !it.esReferencial)
    itemsPorEspacio.set(esp.id, propios as unknown as ItemVariante[])
  }

  const totales = (await totalesDeProyectos(ex, [proyectoId])).get(proyectoId)
  if (!totales) return null
  return {
    proyectoId,
    proyecto,
    cliente: cliente ?? null,
    espaciosActivos,
    itemsPorEspacio,
    productMap: new Map<string, ProductoCatalogo>(productos.map((p) => [p.id, p as unknown as ProductoCatalogo] as const)),
    totales,
  }
}

/** Lo que el ERP propone para un contrato nuevo. Los montos y textos salen de la cotización, no los escribe nadie. */
export interface BorradorContrato {
  proyectoId: string
  codigoContrato: string
  fechaContrato: string
  /** Total de la cotización (con IVA si aplica): es el valor que la pantalla pone por defecto. */
  valorTotal: string
  plazoSemanas: number
  plazoEjecucionTexto: string
  fechaEntregaMaxima: string
  garantiaAnios: number
  objetoItems: string | null
  anexoPropuestaIdentificacion: string
  aplicaClausulaPenalidad: boolean
  aplicaPenalidadDefinitiva: boolean
  incluyeIVA: boolean
  especificacionesEstructura: string | null
  especificacionesHerrajes: string | null
  especificacionesMesones: string | null
  especificacionesDesmonte: string | null
  contratanteDomicilio: string | null
  hitos: HitoPagoInput[]
}

/**
 * Borrador del contrato, con las mismas reglas de la pantalla al abrir el modal por primera vez. `fechaFijada` deja la
 * fecha de firma tal como se propuso (así una confirmación posterior compara contra lo mismo que vio el empleado).
 */
export function borradorContrato(c: CotizacionParaContrato, ahora: Date, fechaFijada?: string): BorradorContrato {
  const condiciones = c.proyecto.condicionesComerciales ?? null
  const fechaContrato = fechaFijada ?? ahora.toISOString().slice(0, 10)
  const diasEntregaInicial = condiciones?.diasEntrega ?? c.proyecto.diasEntregaEstimados ?? null
  const plazoSemanas = diasEntregaInicial ? Math.max(1, Math.ceil(diasEntregaInicial / 7)) : 7
  const abonos = condiciones?.abonos ?? []
  const hitos: HitoPagoInput[] = abonos.length > 0
    ? abonos.map((a) => ({ tipo: 'percentage' as const, monto: String(a.porcentaje), razon: a.razon }))
    : PLAN_PAGO_DEFAULT.map((h) => ({ tipo: tipoDeHito(h.tipo), monto: h.montoOPorcentaje, razon: h.razon }))
  const seccion = (sec: SeccionEspecificacion) =>
    compilarEspecificaciones(c.espaciosActivos, c.itemsPorEspacio, c.productMap, sec).trim() || null

  return {
    proyectoId: c.proyectoId,
    codigoContrato: `CTR-${fechaContrato.slice(0, 4)}-${c.proyectoId.slice(-4).toUpperCase()}`,
    fechaContrato,
    valorTotal: String(c.totales.total),
    plazoSemanas,
    plazoEjecucionTexto: textoPlazoSemanas(plazoSemanas) ?? '4 a 5',
    fechaEntregaMaxima: sugerirFechaEntrega(fechaContrato, plazoSemanas) ?? '',
    garantiaAnios: condiciones?.garantiaAnios ?? c.proyecto.garantiaAnios ?? 2,
    objetoItems: compilarObjetoItems(c.espaciosActivos, c.itemsPorEspacio, c.productMap).trim() || null,
    anexoPropuestaIdentificacion: `Propuesta de Diseño y Presupuesto «${c.proyecto.nombreProyecto}» — versión 1 — fechada el ${fechaContrato} — ___ páginas`,
    aplicaClausulaPenalidad: true,
    aplicaPenalidadDefinitiva: true,
    incluyeIVA: c.proyecto.aplicaIva ?? false,
    especificacionesEstructura: seccion('Estructura'),
    especificacionesHerrajes: seccion('Herrajes'),
    especificacionesMesones: seccion('Mesones'),
    especificacionesDesmonte: seccion('Desmonte'),
    contratanteDomicilio: c.cliente?.domicilio?.trim() || null,
    hitos,
  }
}
