// Resumen de costos de la cotización (O6, F2). Módulo puro: sin React, sin BD, sin I/O.
//
// Lo usan el cotizador (ERP) y la propuesta pública (pantalla). Ambos le pasan la misma forma de
// datos: espacios seleccionados (variante contractual), ítems de cada espacio y montos de mano de
// obra. Los totales de montos salen de lib/dinero/calculo; la mano de obra, de lib/propuesta/mano-obra.
import { aNumero, calcularTotalesCotizacion } from '../dinero/calculo'
import type { MontosManoObra } from './mano-obra'

export interface ItemResumen {
  esReferencial: boolean
  totalLinea: string | number | null | undefined
}

/** Un espacio ya seleccionado (variante contractual) con sus ítems y su mano de obra. */
export interface EspacioResumen {
  id: string
  items: readonly ItemResumen[]
  manoObra?: MontosManoObra
}

export interface ProyectoResumen {
  costosOperativos: string | null | undefined
  imprevistosInstalacion: string | null | undefined
  descuentoComercial: string | null | undefined
  ajusteArbitrario: string | null | undefined
  aplicaIva: boolean
  porcentajeIva: string | null | undefined
}

export interface TotalesEspacio {
  materiales: number
  manoObra: number
  total: number
}

/** Forma que consume ResumenCostosPropuesta (components/veta/sidebar-tree-propuesta.tsx). */
export interface CostosResumen {
  materialesTotal: number
  moTotal: number
  moDev: number
  moEns: number
  moInst: number
  costosOperativos: number
  imprevistos: number
  descuento: number
  ajuste: number
  subtotal: number
  iva: number
  porcentajeIva: number
  total: number
}

export interface ResumenCostos {
  /** Totales por espacio, indexados por id de variante. */
  porEspacio: Record<string, TotalesEspacio>
  costos: CostosResumen
}

/** Materiales (sin referenciales) y mano de obra de un espacio. */
export function totalesEspacio(items: readonly ItemResumen[], manoObra?: MontosManoObra): TotalesEspacio {
  const materiales = items.reduce((s, it) => (it.esReferencial ? s : s + aNumero(it.totalLinea)), 0)
  const mo = manoObra?.total ?? 0
  return { materiales, manoObra: mo, total: materiales + mo }
}

/**
 * Selección contractual: por cada nombre de espacio, la variante activa (o la primera), descartando
 * las variantes ocultas en la propuesta pública. Es la misma regla que aplica la propuesta pública
 * antes de proyectar la elección del cliente.
 */
export function seleccionarContractuales<
  E extends { id: string; nombreEspacio: string; activa: boolean; visibleEnPropuestaPublica?: boolean | null },
>(espacios: readonly E[]): E[] {
  const grupos = new Map<string, E[]>()
  for (const e of espacios) {
    if (e.visibleEnPropuestaPublica === false) continue
    const arr = grupos.get(e.nombreEspacio) ?? []
    arr.push(e)
    grupos.set(e.nombreEspacio, arr)
  }
  return Array.from(grupos.values()).map((variantes) => variantes.find((v) => v.activa) ?? variantes[0])
}

/** Resumen completo para un conjunto de espacios ya seleccionados. */
export function calcularResumenCostos(espacios: readonly EspacioResumen[], proyecto: ProyectoResumen): ResumenCostos {
  const porEspacio: Record<string, TotalesEspacio> = {}
  let materialesTotal = 0
  let moDev = 0
  let moEns = 0
  let moInst = 0
  for (const e of espacios) {
    porEspacio[e.id] = totalesEspacio(e.items, e.manoObra)
    materialesTotal += porEspacio[e.id].materiales
    moDev += e.manoObra?.dev ?? 0
    moEns += e.manoObra?.ens ?? 0
    moInst += e.manoObra?.inst ?? 0
  }
  const moTotal = moDev + moEns + moInst
  const costosOperativos = aNumero(proyecto.costosOperativos)
  const imprevistos = aNumero(proyecto.imprevistosInstalacion)
  const descuento = aNumero(proyecto.descuentoComercial)
  const ajuste = aNumero(proyecto.ajusteArbitrario)
  const porcentajeIva = aNumero(proyecto.porcentajeIva)
  const { subtotal, iva, total } = calcularTotalesCotizacion({
    materiales: materialesTotal,
    manoObra: moTotal,
    costosOperativos,
    imprevistos,
    descuento,
    ajuste,
    aplicaIva: proyecto.aplicaIva,
    porcentajeIva,
  })
  return {
    porEspacio,
    costos: {
      materialesTotal,
      moTotal,
      moDev,
      moEns,
      moInst,
      costosOperativos,
      imprevistos,
      descuento,
      ajuste,
      subtotal,
      iva,
      porcentajeIva,
      total,
    },
  }
}
