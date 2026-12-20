// Totales de cotización calculados EN EL SERVIDOR con las mismas piezas que usa la pantalla del cotizador
// (app/erp/(modern)/cotizador/[proyectoId]/page.tsx): selección contractual (seleccionarContractuales),
// mano de obra por espacio (montosManoObra con las tarifas de derivarTarifas) y calcularResumenCostos.
//
// Lo usan el MCP (cotizacion.buscar y cotizacion.consultar) para que la IA vea el mismo total que un humano.
// Si la pantalla cambia su cálculo, este módulo debe cambiar con ella: el test de paridad lo vigila.
//
// Reglas que comparte con la pantalla:
// - Solo cuentan ítems no anulados. Los referenciales no suman materiales (calcularResumenCostos los excluye).
// - Una variante oculta en la propuesta pública no suma; por cada nombre de espacio cuenta la variante activa
//   (o la primera). Esa es la regla de seleccionarContractuales, no "activa = true".
// - Tarifas: la clave de parámetro es única en la base (parametros_clave_unique): hay una sola fila por tarifa.
import { and, eq, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { derivarTarifas, type TarifasConErrores } from '@/lib/cotizador/tarifas'
import { redondearPesos } from '@/lib/dinero/calculo'
import { jornadasDeEspacio, montosManoObra, type MontosManoObra } from '@/lib/propuesta/mano-obra'
import {
  calcularResumenCostos,
  seleccionarContractuales,
  type ItemResumen,
} from '@/lib/propuesta/resumen-costos'

/** Claves de tarifa por hora por rol (las mismas que lee la pantalla del cotizador). */
const CLAVES_TARIFA = ['valor_hora_desarrollador', 'valor_hora_carpintero', 'valor_hora_auxiliar'] as const

export interface TotalesEspacioServidor {
  espacioId: string
  nombreEspacio: string
  materiales: number
  manoObra: number
  total: number
}

/** Totales de una cotización en pesos enteros, con el mismo desglose que muestra la pantalla. */
export interface TotalesProyectoServidor {
  proyectoId: string
  /** Solo las variantes contractuales (las que cuentan para el total). */
  espacios: TotalesEspacioServidor[]
  materiales: number
  manoObra: MontosManoObra
  costosOperativos: number
  imprevistos: number
  descuento: number
  ajuste: number
  aplicaIva: boolean
  porcentajeIva: number
  subtotal: number
  iva: number
  total: number
  /** Errores de tarifa mal formada (la pantalla los muestra; aquí quedan para que la IA los vea). */
  tarifasErrores: string[]
}

interface FilaEspacio {
  id: string
  proyectoId: string
  nombreEspacio: string
  activa: boolean
  visibleEnPropuestaPublica: boolean | null
  jornadasDesarrolloTecnico: string | null
  jornadasEnsamblajeTaller: string | null
  jornadasInstalacionObra: string | null
}

/**
 * Totales de varias cotizaciones de una sola vez (3 consultas, sin importar cuántas sean).
 * Un proyecto sin espacios devuelve materiales y mano de obra en cero, con sus costos.
 * Un id que no existe no aparece en el mapa.
 */
/**
 * Tarifas por hora de la base. Una fila por clave (parametros_clave_unique); si una falta, derivarTarifas
 * usa el valor por defecto del código. La usan los totales de cotizaciones y la creación de cotizaciones
 * por MCP: una sola lectura y una sola regla.
 */
export async function leerTarifasManoObra(ex: Ejecutor): Promise<TarifasConErrores> {
  const filasTarifa = await ex
    .select({
      clave: s.parametros.clave,
      valorTexto: s.parametros.valorTexto,
      valorNumeric: s.parametros.valorNumeric,
    })
    .from(s.parametros)
    .where(inArray(s.parametros.clave, [...CLAVES_TARIFA]))
  const porClave = new Map<string, (typeof filasTarifa)[number]>()
  for (const fila of filasTarifa) if (!porClave.has(fila.clave)) porClave.set(fila.clave, fila)
  return derivarTarifas({ parametros: { obtenerPorClave: (clave) => porClave.get(clave) } })
}

export async function totalesDeProyectos(
  ex: Ejecutor,
  proyectoIds: readonly string[],
): Promise<Map<string, TotalesProyectoServidor>> {
  const resultado = new Map<string, TotalesProyectoServidor>()
  if (proyectoIds.length === 0) return resultado
  const ids = [...new Set(proyectoIds)]

  const proyectos = await ex
    .select({
      id: s.proyectos.id,
      costosOperativos: s.proyectos.costosOperativos,
      imprevistosInstalacion: s.proyectos.imprevistosInstalacion,
      descuentoComercial: s.proyectos.descuentoComercial,
      ajusteArbitrario: s.proyectos.ajusteArbitrario,
      aplicaIva: s.proyectos.aplicaIva,
      porcentajeIva: s.proyectos.porcentajeIva,
    })
    .from(s.proyectos)
    .where(inArray(s.proyectos.id, ids))
  if (proyectos.length === 0) return resultado

  const espacios: FilaEspacio[] = await ex
    .select({
      id: s.espacioVariantes.id,
      proyectoId: s.espacioVariantes.proyectoId,
      nombreEspacio: s.espacioVariantes.nombreEspacio,
      activa: s.espacioVariantes.activa,
      visibleEnPropuestaPublica: s.espacioVariantes.visibleEnPropuestaPublica,
      jornadasDesarrolloTecnico: s.espacioVariantes.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: s.espacioVariantes.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: s.espacioVariantes.jornadasInstalacionObra,
    })
    .from(s.espacioVariantes)
    .where(inArray(s.espacioVariantes.proyectoId, ids))
    .orderBy(s.espacioVariantes.orden)

  const idsEspacios = espacios.map((e) => e.id)
  const items = idsEspacios.length
    ? await ex
        .select({
          varianteId: s.itemsVariante.varianteId,
          totalLinea: s.itemsVariante.totalLinea,
          esReferencial: s.itemsVariante.esReferencial,
        })
        .from(s.itemsVariante)
        .where(and(inArray(s.itemsVariante.varianteId, idsEspacios), eq(s.itemsVariante.anulado, false)))
    : []
  const itemsPorVariante = new Map<string, ItemResumen[]>()
  for (const it of items) {
    const lista = itemsPorVariante.get(it.varianteId) ?? []
    lista.push({ esReferencial: it.esReferencial, totalLinea: it.totalLinea })
    itemsPorVariante.set(it.varianteId, lista)
  }

  const tarifas = await leerTarifasManoObra(ex)

  const espaciosPorProyecto = new Map<string, FilaEspacio[]>()
  for (const e of espacios) {
    const lista = espaciosPorProyecto.get(e.proyectoId) ?? []
    lista.push(e)
    espaciosPorProyecto.set(e.proyectoId, lista)
  }

  for (const p of proyectos) {
    const contractuales = seleccionarContractuales(espaciosPorProyecto.get(p.id) ?? [])
    const resumen = calcularResumenCostos(
      contractuales.map((e) => ({
        id: e.id,
        items: itemsPorVariante.get(e.id) ?? [],
        manoObra: montosManoObra(jornadasDeEspacio(e), tarifas),
      })),
      {
        costosOperativos: p.costosOperativos,
        imprevistosInstalacion: p.imprevistosInstalacion,
        descuentoComercial: p.descuentoComercial,
        ajusteArbitrario: p.ajusteArbitrario,
        // La columna admite null: null cuenta como "sin IVA", igual que en la pantalla.
        aplicaIva: p.aplicaIva === true,
        porcentajeIva: p.porcentajeIva,
      },
    )
    const c = resumen.costos
    resultado.set(p.id, {
      proyectoId: p.id,
      espacios: contractuales.map((e) => ({
        espacioId: e.id,
        nombreEspacio: e.nombreEspacio,
        materiales: redondearPesos(resumen.porEspacio[e.id].materiales),
        manoObra: redondearPesos(resumen.porEspacio[e.id].manoObra),
        total: redondearPesos(resumen.porEspacio[e.id].total),
      })),
      // Redondeado a pesos igual que en la suma del total (calcularTotalesCotizacion), para que el campo y el total cuadren.
      materiales: redondearPesos(c.materialesTotal),
      manoObra: { dev: c.moDev, ens: c.moEns, inst: c.moInst, total: c.moTotal },
      costosOperativos: c.costosOperativos,
      imprevistos: c.imprevistos,
      descuento: c.descuento,
      ajuste: c.ajuste,
      aplicaIva: p.aplicaIva === true,
      porcentajeIva: c.porcentajeIva,
      subtotal: c.subtotal,
      iva: c.iva,
      total: c.total,
      tarifasErrores: tarifas.errores,
    })
  }
  return resultado
}
