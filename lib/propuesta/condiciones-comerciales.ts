// Condiciones comerciales de la propuesta pública: garantía, tiempo de entrega y modo de pago.
//
// Fuente única: el contrato vigente del proyecto (plazo, garantía y abonos), el proyecto (fallbacks)
// y PLAN_PAGO_DEFAULT (abonos por defecto, mismo que siembra el modal de contrato). Pantalla y PDF
// de impresión leen ESTE módulo; ninguno escribe estos valores a mano.
//
// Los fallbacks replican exactamente lo que ya usa el modal de contrato (ContratoModal.tsx) al
// sembrar un contrato nuevo, para que la propuesta y el contrato digan lo mismo.
//
// Pura: no lee base de datos. La hidratación (lib/propuesta/hidratacion-cliente.ts) le pasa el
// contrato vivo, así que una propuesta ya publicada refleja el contrato actual y no el congelado.

import { textoPlazoSemanas } from '@/lib/data/contrato-fechas'

/** Mismo fallback que el modal de contrato cuando no hay garantía en el contrato ni en el proyecto. */
const GARANTIA_ANIOS_FALLBACK = 2
/** Mismo fallback que el modal de contrato cuando no hay plazo ni días estimados (promesa canónica). */
const PLAZO_SEMANAS_FALLBACK = 7

const PALABRAS_NUMERO = [
  'cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
] as const

/** Mínimo de campos que necesita la resolución; el snapshot y la fila de base cumplen ambos. */
export interface ContratoCondiciones {
  garantiaAnios: number
  plazoSemanas: number | null
}

export interface ProyectoCondiciones {
  garantiaAnios: number
  diasEntregaEstimados: number | null
}

/** Abono por defecto del contrato: 50 / 25 / 25. Lo siembra el modal al crear un contrato nuevo. */
export const PLAN_PAGO_DEFAULT = [
  { tipo: 'percentage', montoOPorcentaje: '50', razon: 'Anticipo al firmar contrato' },
  { tipo: 'percentage', montoOPorcentaje: '25', razon: 'Al iniciar instalación' },
  { tipo: 'percentage', montoOPorcentaje: '25', razon: 'Contra entrega y acta de satisfacción' },
] as const

/** Un abono tal como está persistido en el contrato (`hitos_pago`). */
export interface AbonoCondiciones {
  orden: number
  tipo: 'percentage' | 'fixed'
  montoOPorcentaje: string
  razon: string | null
}

/** Un abono para mostrar: el % (si es porcentual) y su razón. */
export interface AbonoPropuesta {
  orden: number
  porcentaje: number | null
  razon: string
}

export interface CondicionesComercialesPropuesta {
  garantiaAnios: number
  /** Párrafo de garantía de la estructura modular. */
  garantiaModular: string
  /** Garantía de herrajes y accesorios: la da cada proveedor según el proyecto. */
  garantiaHerrajes: string
  /** Plazo de ejecución en texto, p. ej. "8 semanas hábiles". */
  plazoTexto: string
  /** Modo de pago: los abonos del contrato, en orden. */
  modoPago: AbonoPropuesta[]
}

function textoAnios(anios: number): string {
  const palabra = PALABRAS_NUMERO[anios]
  const numero = palabra ?? String(anios)
  return `${numero} ${anios === 1 ? 'año' : 'años'}`
}

function esEnteroPositivo(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor > 0
}

function resolverModoPago(abonos: ReadonlyArray<AbonoCondiciones>): AbonoPropuesta[] {
  const fuente: ReadonlyArray<AbonoCondiciones> = abonos.length > 0
    ? abonos
    : PLAN_PAGO_DEFAULT.map((h, i) => ({ orden: i + 1, ...h }))
  return fuente
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((h) => {
      const valor = Number(h.montoOPorcentaje)
      return {
        orden: h.orden,
        porcentaje: h.tipo === 'percentage' && Number.isFinite(valor) ? valor : null,
        razon: h.razon ?? '',
      }
    })
}

/**
 * Resuelve las condiciones comerciales con el mismo orden que el modal de contrato:
 * - garantía: contrato → proyecto → fallback.
 * - plazo: número del contrato → días estimados del proyecto (en semanas, redondeo hacia arriba) → fallback.
 * - modo de pago: los abonos persistidos del contrato; si no hay ninguno, PLAN_PAGO_DEFAULT.
 */
export function resolverCondicionesComerciales(
  contrato: ContratoCondiciones | null | undefined,
  proyecto: ProyectoCondiciones,
  abonos: ReadonlyArray<AbonoCondiciones> = [],
): CondicionesComercialesPropuesta {
  const garantiaAnios = [contrato?.garantiaAnios, proyecto.garantiaAnios].find(esEnteroPositivo)
    ?? GARANTIA_ANIOS_FALLBACK

  const semanasProyecto = esEnteroPositivo(proyecto.diasEntregaEstimados)
    ? Math.max(1, Math.ceil(proyecto.diasEntregaEstimados / 7))
    : null
  const plazoSemanas = [contrato?.plazoSemanas, semanasProyecto].find(esEnteroPositivo)
    ?? PLAZO_SEMANAS_FALLBACK

  return {
    garantiaAnios,
    garantiaModular:
      `Se garantiza ${textoAnios(garantiaAnios)} por la estructura modular, lo que incluye: ` +
      'la calidad de armado de los cajones, los entrepaños, la alineación de puertas, frentes y fachadas, ' +
      'el afianzamiento de cantos y bordes de muebles, y la instalación de módulos empotrados.',
    garantiaHerrajes:
      'La garantía de los herrajes y accesorios la suministra cada proveedor específico según el proyecto.',
    plazoTexto: textoPlazoSemanas(plazoSemanas) ?? `${plazoSemanas} semanas hábiles`,
    modoPago: resolverModoPago(abonos),
  }
}
