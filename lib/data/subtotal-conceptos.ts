// Subtotal de conceptos de un proyecto, calculado en el servidor ANTES de restar el descuento.
// Lo usa actualizarParametrosFinancierosAction para la regla "el descuento no supera el subtotal"
// (decisión del director, 2026-12-19; lib/validacion/descuento.ts).
//
// Es la misma regla que el cotizador (ERP) y la propuesta pública, sin copiarla: selección
// contractual (seleccionarContractuales), totales por espacio (calcularResumenCostos), mano de obra
// (montosManoObra) y tarifas (derivarTarifas). Solo cuentan los ítems no anulados, como en el store
// del cotizador; los referenciales ya los excluye calcularResumenCostos.
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { derivarTarifas, type FuenteParametros } from '@/lib/cotizador/tarifas'
import { jornadasDeEspacio, montosManoObra } from '@/lib/propuesta/mano-obra'
import { calcularResumenCostos, seleccionarContractuales, type ItemResumen } from '@/lib/propuesta/resumen-costos'

/** Claves de las tarifas por hora por rol (las mismas que lee derivarTarifas en el cotizador). */
const CLAVES_TARIFA = ['valor_hora_desarrollador', 'valor_hora_carpintero', 'valor_hora_auxiliar'] as const

/** Montos del proyecto que suman al subtotal. El descuento no entra: es lo que se valida contra este subtotal. */
export interface MontosConceptosProyecto {
  costosOperativos: string | null | undefined
  imprevistosInstalacion: string | null | undefined
  ajusteArbitrario: string | null | undefined
}

/**
 * Subtotal de conceptos del proyecto: materiales + mano de obra + costos operativos + imprevistos +
 * ajuste (sin descuento ni IVA). Devuelve 0 si el proyecto no tiene espacios ni ítems.
 */
export async function subtotalConceptosProyecto(proyectoId: string, montos: MontosConceptosProyecto): Promise<number> {
  const espacios = await db.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
  const ids = espacios.map((e) => e.id)

  const items = ids.length
    ? await db
        .select({ varianteId: s.itemsVariante.varianteId, totalLinea: s.itemsVariante.totalLinea, esReferencial: s.itemsVariante.esReferencial })
        .from(s.itemsVariante)
        .where(and(inArray(s.itemsVariante.varianteId, ids), eq(s.itemsVariante.anulado, false)))
    : []
  const itemsPorVariante = new Map<string, ItemResumen[]>()
  for (const it of items) {
    const lista = itemsPorVariante.get(it.varianteId) ?? []
    lista.push({ esReferencial: it.esReferencial, totalLinea: it.totalLinea })
    itemsPorVariante.set(it.varianteId, lista)
  }

  // Tarifas: la primera fila de cada clave gana (la clave es única en `parametros`). Una clave ausente
  // cae al default del cotizador; una tarifa mal formada queda en 0 (el ERP la reporta en su pantalla).
  const filasParametros = await db.select().from(s.parametros).where(inArray(s.parametros.clave, [...CLAVES_TARIFA]))
  const porClave = new Map<string, (typeof filasParametros)[number]>()
  for (const fila of filasParametros) if (!porClave.has(fila.clave)) porClave.set(fila.clave, fila)
  const fuente: FuenteParametros = { obtenerPorClave: (clave) => porClave.get(clave) }
  const tarifas = derivarTarifas({ parametros: fuente })

  const seleccion = seleccionarContractuales(espacios)
  const resumen = calcularResumenCostos(
    seleccion.map((e) => ({
      id: e.id,
      items: itemsPorVariante.get(e.id) ?? [],
      manoObra: montosManoObra(jornadasDeEspacio(e), tarifas),
    })),
    {
      costosOperativos: montos.costosOperativos,
      imprevistosInstalacion: montos.imprevistosInstalacion,
      descuentoComercial: '0',
      ajusteArbitrario: montos.ajusteArbitrario,
      aplicaIva: false,
      porcentajeIva: '0',
    },
  )
  // Con descuento 0, el subtotal que devuelve calcularTotalesCotizacion ya es el de conceptos.
  return resumen.costos.subtotal
}
