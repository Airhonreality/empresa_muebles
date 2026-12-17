// Diff puro entre dos snapshots publicados de la propuesta (O1, F4 "Cambios entre versiones").
// Es puro: no lee base de datos ni React. Solo toca campos que la propuesta pública ya muestra
// (espacios, ítems contractuales, cantidades, precios, mano de obra y costos del proyecto). No usa
// nombre de versión, notas internas ni márgenes, porque el snapshot que recibe ya viene filtrado.
//
// No reutiliza ComparadorVersiones.tsx ni comparar-variantes.ts: esos comparan variantes de ambiente,
// este compara dos versiones publicadas de la propuesta.
//
// Regla de total: la misma que PropuestaPublicaClient. Por ambiente entra la variante activa (o la
// primera), sin ítems referenciales, más la mano de obra de esa variante, y el cálculo final es
// calcularTotalesCotizacion (lib/dinero/calculo).

import { calcularTotalesCotizacion } from '../dinero/calculo'
import { esItemMaterial } from '../dinero/materiales'

/** Subconjunto estructural del snapshot que usa el diff. PropuestaPublicaData es asignable a este tipo. */
export interface SnapshotComparable {
  proyecto: {
    costosOperativos: string
    imprevistosInstalacion: string
    descuentoComercial: string
    ajusteArbitrario: string
    aplicaIva: boolean
    porcentajeIva: string
  }
  espacios: Array<{
    id: string
    nombreEspacio: string
    activa: boolean
    visibleEnPropuestaPublica?: boolean | null
  }>
  items: Array<{
    varianteId: string
    catalogoId: string | null
    nombrePersonalizado: string | null
    cantidad: string
    precioUnitario: string
    totalLinea: string | null
    esReferencial: boolean
    /** Opcional: el snapshot publicado ya se guarda sin anulados (public.ts filtra en la consulta); se respeta si llega. */
    anulado?: boolean
  }>
  manoObraPorVariante: Record<string, { dev: number; ens: number; inst: number; total: number }>
  catalogoPorId?: Record<string, { descripcion: string }>
}

export interface TotalesSnapshot {
  materiales: number
  manoObra: number
  subtotal: number
  iva: number
  total: number
}

export interface DatosItemComparado {
  cantidad: number
  precioUnitario: number
  totalLinea: number
}

export interface ItemComparado {
  espacio: string
  descripcion: string
  estado: 'agregado' | 'quitado' | 'cambiado'
  antes: DatosItemComparado | null
  despues: DatosItemComparado | null
}

export interface DiffVersiones {
  total: { antes: number; despues: number; delta: number }
  espaciosAgregados: string[]
  espaciosQuitados: string[]
  /** Ambientes presentes en ambas versiones cuya variante activa cambió. */
  espaciosVarianteCambiada: string[]
  items: ItemComparado[]
  sinCambios: boolean
}

const TOLERANCIA = 0.005

function num(valor: string | number | null | undefined): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

/** nombreEspacio -> id de la variante que se cotiza (activa, o la primera visible). Orden de aparición. */
function variantesElegidas(s: SnapshotComparable): Map<string, string> {
  const grupos = new Map<string, SnapshotComparable['espacios']>()
  for (const e of s.espacios) {
    if (e.visibleEnPropuestaPublica === false) continue
    const arr = grupos.get(e.nombreEspacio) ?? []
    arr.push(e)
    grupos.set(e.nombreEspacio, arr)
  }
  const elegidas = new Map<string, string>()
  for (const [nombre, variantes] of grupos) {
    const elegida = variantes.find((v) => v.activa) ?? variantes[0]
    elegidas.set(nombre, elegida.id)
  }
  return elegidas
}

function descripcionItem(s: SnapshotComparable, it: SnapshotComparable['items'][number]): string {
  const personalizado = it.nombrePersonalizado?.trim()
  if (personalizado) return personalizado
  const delCatalogo = it.catalogoId ? s.catalogoPorId?.[it.catalogoId]?.descripcion?.trim() : undefined
  return delCatalogo || it.catalogoId || 'Ítem sin nombre'
}

/** Total de la propuesta tal como lo ve el cliente con la selección por defecto. */
export function calcularTotalSnapshot(s: SnapshotComparable): TotalesSnapshot {
  let materiales = 0
  let manoObra = 0
  for (const varianteId of variantesElegidas(s).values()) {
    // Regla de materiales canónica (lib/dinero/materiales): excluye anulados y referenciales, igual que la ficha.
    materiales += s.items
      .filter((it) => it.varianteId === varianteId && esItemMaterial(it))
      .reduce((acc, it) => acc + num(it.totalLinea), 0)
    const mo = s.manoObraPorVariante[varianteId]
    manoObra += (mo?.dev ?? 0) + (mo?.ens ?? 0) + (mo?.inst ?? 0)
  }
  const { subtotal, iva, total } = calcularTotalesCotizacion({
    materiales,
    manoObra,
    costosOperativos: num(s.proyecto.costosOperativos),
    imprevistos: num(s.proyecto.imprevistosInstalacion),
    descuento: num(s.proyecto.descuentoComercial),
    ajuste: num(s.proyecto.ajusteArbitrario),
    aplicaIva: s.proyecto.aplicaIva,
    porcentajeIva: num(s.proyecto.porcentajeIva),
  })
  return { materiales, manoObra, subtotal, iva, total }
}

interface ItemIndexado extends DatosItemComparado {
  espacio: string
  descripcion: string
}

/** Ítems contractuales del snapshot indexados por ambiente + descripción (duplicados numerados en orden). */
function indexarItems(s: SnapshotComparable): Map<string, ItemIndexado> {
  const indice = new Map<string, ItemIndexado>()
  const contador = new Map<string, number>()
  for (const [espacio, varianteId] of variantesElegidas(s)) {
    for (const it of s.items) {
      if (it.varianteId !== varianteId || !esItemMaterial(it)) continue
      const descripcion = descripcionItem(s, it)
      const base = `${espacio}\u0000${descripcion}`
      const n = (contador.get(base) ?? 0) + 1
      contador.set(base, n)
      indice.set(`${base}\u0000${n}`, {
        espacio,
        descripcion,
        cantidad: num(it.cantidad),
        precioUnitario: num(it.precioUnitario),
        totalLinea: num(it.totalLinea),
      })
    }
  }
  return indice
}

function datos(i: ItemIndexado): DatosItemComparado {
  return { cantidad: i.cantidad, precioUnitario: i.precioUnitario, totalLinea: i.totalLinea }
}

function distintos(a: number, b: number): boolean {
  return Math.abs(a - b) > TOLERANCIA
}

/** Compara dos snapshots: `antes` es la versión base y `despues` la nueva. */
export function compararVersiones(antes: SnapshotComparable, despues: SnapshotComparable): DiffVersiones {
  const totalAntes = calcularTotalSnapshot(antes).total
  const totalDespues = calcularTotalSnapshot(despues).total

  const elegidasAntes = variantesElegidas(antes)
  const elegidasDespues = variantesElegidas(despues)
  const espaciosAgregados = [...elegidasDespues.keys()].filter((n) => !elegidasAntes.has(n))
  const espaciosQuitados = [...elegidasAntes.keys()].filter((n) => !elegidasDespues.has(n))
  const espaciosVarianteCambiada = [...elegidasAntes.keys()].filter(
    (n) => elegidasDespues.has(n) && elegidasDespues.get(n) !== elegidasAntes.get(n),
  )

  const itemsAntes = indexarItems(antes)
  const itemsDespues = indexarItems(despues)
  const claves = new Set([...itemsAntes.keys(), ...itemsDespues.keys()])
  const items: ItemComparado[] = []
  for (const clave of claves) {
    const a = itemsAntes.get(clave)
    const d = itemsDespues.get(clave)
    if (a && !d) {
      items.push({ espacio: a.espacio, descripcion: a.descripcion, estado: 'quitado', antes: datos(a), despues: null })
    } else if (!a && d) {
      items.push({ espacio: d.espacio, descripcion: d.descripcion, estado: 'agregado', antes: null, despues: datos(d) })
    } else if (a && d) {
      const cambio =
        distintos(a.cantidad, d.cantidad) || distintos(a.precioUnitario, d.precioUnitario) || distintos(a.totalLinea, d.totalLinea)
      if (cambio) items.push({ espacio: d.espacio, descripcion: d.descripcion, estado: 'cambiado', antes: datos(a), despues: datos(d) })
    }
  }

  const deltaTotal = totalDespues - totalAntes
  const sinCambios =
    espaciosAgregados.length === 0 &&
    espaciosQuitados.length === 0 &&
    espaciosVarianteCambiada.length === 0 &&
    items.length === 0 &&
    Math.abs(deltaTotal) <= TOLERANCIA

  return {
    total: { antes: totalAntes, despues: totalDespues, delta: deltaTotal },
    espaciosAgregados,
    espaciosQuitados,
    espaciosVarianteCambiada,
    items,
    sinCambios,
  }
}
