// Mano de obra de la propuesta (DT-01, 2026-11-30).
// Fuente única de la fórmula jornadas × tarifa por rol. La usan el cotizador (ERP), la propuesta
// pública (pantalla y PDF) y el comparador de variantes. El servidor calcula los montos; la respuesta
// pública NO lleva tarifas por hora.

export interface TarifasManoObra {
  tarifaDev: number
  tarifaAssembly: number
  tarifaInstall: number
}

export interface JornadasManoObra {
  dev?: string | null
  ens?: string | null
  inst?: string | null
}

export interface MontosManoObra {
  dev: number
  ens: number
  inst: number
  total: number
}

export const MONTOS_MANO_OBRA_CERO: MontosManoObra = { dev: 0, ens: 0, inst: 0, total: 0 }

function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Monto de mano de obra de un espacio: jornadas × tarifa de cada rol. */
export function montosManoObra(jornadas: JornadasManoObra, tarifas: TarifasManoObra): MontosManoObra {
  const dev = parseNum(jornadas.dev) * tarifas.tarifaDev
  const ens = parseNum(jornadas.ens) * tarifas.tarifaAssembly
  const inst = parseNum(jornadas.inst) * tarifas.tarifaInstall
  return { dev, ens, inst, total: dev + ens + inst }
}

export function sumarMontosManoObra(lista: MontosManoObra[]): MontosManoObra {
  const dev = lista.reduce((s, m) => s + m.dev, 0)
  const ens = lista.reduce((s, m) => s + m.ens, 0)
  const inst = lista.reduce((s, m) => s + m.inst, 0)
  return { dev, ens, inst, total: dev + ens + inst }
}

/** Forma mínima de un espacio (variante) que necesita el cálculo. */
export interface EspacioParaManoObra {
  id: string
  nombreEspacio: string
  activa: boolean
  visibleEnPropuestaPublica?: boolean | null
  jornadasDesarrolloTecnico?: string | null
  jornadasEnsamblajeTaller?: string | null
  jornadasInstalacionObra?: string | null
}

export function jornadasDeEspacio(e: EspacioParaManoObra): JornadasManoObra {
  return { dev: e.jornadasDesarrolloTecnico, ens: e.jornadasEnsamblajeTaller, inst: e.jornadasInstalacionObra }
}

/**
 * Montos de mano de obra de la propuesta: uno por variante (para la proyección de variantes que
 * elige el cliente) y el total de la selección contractual (variante activa de cada espacio, solo
 * las visibles en la propuesta pública). Misma regla de selección que la pantalla pública.
 */
export function calcularManoObraPropuesta(
  espacios: EspacioParaManoObra[],
  tarifas: TarifasManoObra,
): { manoObra: MontosManoObra; manoObraPorVariante: Record<string, MontosManoObra> } {
  const manoObraPorVariante: Record<string, MontosManoObra> = {}
  for (const e of espacios) manoObraPorVariante[e.id] = montosManoObra(jornadasDeEspacio(e), tarifas)

  const grupos = new Map<string, EspacioParaManoObra[]>()
  for (const e of espacios) {
    if (e.visibleEnPropuestaPublica === false) continue
    const arr = grupos.get(e.nombreEspacio) ?? []
    arr.push(e)
    grupos.set(e.nombreEspacio, arr)
  }
  const contractuales = Array.from(grupos.values()).map((variantes) => variantes.find((v) => v.activa) ?? variantes[0])
  return {
    manoObra: sumarMontosManoObra(contractuales.map((e) => manoObraPorVariante[e.id])),
    manoObraPorVariante,
  }
}
