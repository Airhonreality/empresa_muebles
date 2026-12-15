// Condiciones comerciales de la propuesta pública: garantía, tiempo de entrega, modo de pago y
// textos de garantía.
//
// Jerarquía de resolución (cada campo, de arriba hacia abajo; el primero que exista gana):
//   1. contrato vigente del proyecto (garantía, plazo, abonos persistidos en hitos_pago)
//   2. condiciones_comerciales del proyecto (jsonb, lo que el equipo fijó en el cotizador)
//   3. columnas legadas del proyecto (proyectos.garantia_anios / dias_entrega_estimados) — solo garantía
//      y plazo; se conservan como nivel intermedio para no cambiar lo que ya tienen los proyectos
//   4. parámetros del negocio (tabla `parametros`, claves `condiciones_*`; editables sin tocar código)
//   5. default de código: último respaldo para que nunca falte un valor. NO es la fuente normal.
//
// Pura: no lee base de datos. Quien llama (hidratación, publicación, cotizador) le pasa los datos ya leídos.
// Los textos de garantía viven en `parametros`; en el código solo queda el respaldo de última instancia.
// Un texto puede llevar el marcador `{anios}`, que se reemplaza por la garantía resuelta ("tres años").
//
// Versiones publicadas: `publicarPropuestaAction` congela el bloque ya resuelto dentro del snapshot.
// Snapshots anteriores a este bloque no lo traen: quien los lee cae a la resolución en vivo de arriba.

import { textoPlazoSemanas } from '@/lib/data/contrato-fechas'

/** Garantía de respaldo (último nivel). */
const GARANTIA_ANIOS_FALLBACK = 2
/** Plazo de respaldo en días (7 semanas), último nivel. */
const DIAS_ENTREGA_FALLBACK = 49
const MAX_ABONOS = 10
const MAX_RAZON = 120

const TEXTO_GARANTIA_MODULAR_FALLBACK =
  'Se garantiza {anios} por la estructura modular, lo que incluye: ' +
  'la calidad de armado de los cajones, los entrepaños, la alineación de puertas, frentes y fachadas, ' +
  'el afianzamiento de cantos y bordes de muebles, y la instalación de módulos empotrados.'
const TEXTO_GARANTIA_HERRAJES_FALLBACK =
  'La garantía de los herrajes y accesorios la suministra cada proveedor específico según el proyecto.'

/** Claves de la tabla `parametros` (tipo texto o numérico). Se siembran con 0052_*.sql. */
export const CLAVES_PARAMETROS_CONDICIONES = {
  garantiaAnios: 'condiciones_garantia_anios',
  diasEntrega: 'condiciones_dias_entrega',
  abonos: 'condiciones_abonos',
  textoGarantiaModular: 'condiciones_texto_garantia_modular',
  textoGarantiaHerrajes: 'condiciones_texto_garantia_herrajes',
} as const

/** Valores por defecto que se siembran en `parametros` (la migración 0052 los escribe con los mismos valores). */
export const DEFAULTS_PARAMETROS_CONDICIONES = {
  garantiaAnios: 2,
  diasEntrega: 49,
  textoGarantiaModular: TEXTO_GARANTIA_MODULAR_FALLBACK,
  textoGarantiaHerrajes: TEXTO_GARANTIA_HERRAJES_FALLBACK,
} as const

/** Abono por defecto del contrato: 50 / 25 / 25. Lo siembra el modal al crear un contrato nuevo. */
export const PLAN_PAGO_DEFAULT = [
  { tipo: 'percentage', montoOPorcentaje: '50', razon: 'Anticipo al firmar contrato' },
  { tipo: 'percentage', montoOPorcentaje: '25', razon: 'Al iniciar instalación' },
  { tipo: 'percentage', montoOPorcentaje: '25', razon: 'Contra entrega y acta de satisfacción' },
] as const

const PALABRAS_NUMERO = [
  'cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
] as const

/** Abono editable del proyecto o de los parámetros: porcentaje (0 < p ≤ 100, 2 decimales) y razón. */
export interface AbonoProyecto {
  razon: string
  porcentaje: number
}

/** Forma del jsonb `proyectos.condiciones_comerciales`. Todas las claves son opcionales. */
export interface CondicionesComercialesProyecto {
  garantiaAnios?: number
  diasEntrega?: number
  abonos?: AbonoProyecto[]
  textoGarantiaModular?: string
  textoGarantiaHerrajes?: string
}

/** Valores leídos de `parametros` ya convertidos a su forma (null = no existe o no es válido). */
export interface ParametrosCondiciones {
  garantiaAnios?: number | null
  diasEntrega?: number | null
  abonos?: AbonoProyecto[] | null
  textoGarantiaModular?: string | null
  textoGarantiaHerrajes?: string | null
}

/** Mínimo de campos del contrato que necesita la resolución; el snapshot y la fila de base cumplen ambos. */
export interface ContratoCondiciones {
  garantiaAnios: number
  plazoSemanas: number | null
}

export interface ProyectoCondiciones {
  garantiaAnios: number
  diasEntregaEstimados: number | null
  /** jsonb `condiciones_comerciales`, si el proyecto lo tiene. */
  condiciones?: CondicionesComercialesProyecto | null
}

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
  /** Párrafo de garantía de la estructura modular (texto ya resuelto, sin marcadores). */
  garantiaModular: string
  /** Garantía de herrajes y accesorios: la da cada proveedor según el proyecto. */
  garantiaHerrajes: string
  /** Plazo de ejecución en texto, p. ej. "8 semanas hábiles". */
  plazoTexto: string
  /** Modo de pago: los abonos resueltos, en orden. */
  modoPago: AbonoPropuesta[]
}

export type ResultadoValidacionAbonos =
  | { ok: true; abonos: AbonoProyecto[] }
  | { ok: false; error: string }

function textoAnios(anios: number): string {
  const palabra = PALABRAS_NUMERO[anios]
  const numero = palabra ?? String(anios)
  return `${numero} ${anios === 1 ? 'año' : 'años'}`
}

function esEnteroPositivo(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor > 0
}

function textoUtil(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null
}

/**
 * Valida una lista de abonos del proyecto o de parámetros: entre 1 y 10 abonos, cada uno con razón
 * no vacía (máx. 120 caracteres) y porcentaje mayor que 0, máximo 100, con hasta 2 decimales.
 * La suma debe ser exactamente 100. Pura: sirve a la server action y a la lectura de parámetros.
 */
export function validarAbonosCondiciones(entrada: unknown): ResultadoValidacionAbonos {
  if (!Array.isArray(entrada)) return { ok: false, error: 'Los abonos deben ser una lista.' }
  if (entrada.length === 0) return { ok: false, error: 'Agregá al menos un abono.' }
  if (entrada.length > MAX_ABONOS) return { ok: false, error: `Máximo ${MAX_ABONOS} abonos.` }

  const abonos: AbonoProyecto[] = []
  for (const [i, fila] of entrada.entries()) {
    const razon = typeof fila?.razon === 'string' ? fila.razon.trim() : ''
    if (razon === '') return { ok: false, error: `El abono ${i + 1} no tiene razón.` }
    if (razon.length > MAX_RAZON) return { ok: false, error: `La razón del abono ${i + 1} supera ${MAX_RAZON} caracteres.` }
    const porcentaje = typeof fila?.porcentaje === 'number' ? fila.porcentaje : Number.NaN
    if (!Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 100) {
      return { ok: false, error: `El porcentaje del abono ${i + 1} debe ser mayor que 0 y hasta 100.` }
    }
    if (Math.abs(porcentaje * 100 - Math.round(porcentaje * 100)) > 1e-6) {
      return { ok: false, error: `El porcentaje del abono ${i + 1} admite hasta 2 decimales.` }
    }
    abonos.push({ razon, porcentaje })
  }

  const suma = abonos.reduce((acc, a) => acc + Math.round(a.porcentaje * 100), 0)
  if (suma !== 10000) {
    return { ok: false, error: `Los abonos suman ${(suma / 100).toFixed(2).replace(/\.?0+$/, '')}%; deben sumar 100%.` }
  }
  return { ok: true, abonos }
}

/**
 * Convierte las filas de `parametros` (clave → valor) en la forma que usa la resolución.
 * Un valor inválido se trata como ausente (cae al siguiente nivel) en vez de romper la propuesta.
 */
export function parametrosCondicionesDesdeFilas(
  filas: ReadonlyArray<{ clave: string; valorNumeric: string | number | null; valorTexto: string | null }>,
): ParametrosCondiciones {
  const porClave = new Map(filas.map((f) => [f.clave, f]))
  const numero = (clave: string): number | null => {
    const v = porClave.get(clave)?.valorNumeric
    const n = v === null || v === undefined ? NaN : Number(v)
    return esEnteroPositivo(n) ? n : null
  }
  const texto = (clave: string): string | null => textoUtil(porClave.get(clave)?.valorTexto)
  const abonosTexto = texto(CLAVES_PARAMETROS_CONDICIONES.abonos)
  let abonos: AbonoProyecto[] | null = null
  if (abonosTexto) {
    try {
      const r = validarAbonosCondiciones(JSON.parse(abonosTexto))
      abonos = r.ok ? r.abonos : null
    } catch {
      abonos = null
    }
  }
  return {
    garantiaAnios: numero(CLAVES_PARAMETROS_CONDICIONES.garantiaAnios),
    diasEntrega: numero(CLAVES_PARAMETROS_CONDICIONES.diasEntrega),
    abonos,
    textoGarantiaModular: texto(CLAVES_PARAMETROS_CONDICIONES.textoGarantiaModular),
    textoGarantiaHerrajes: texto(CLAVES_PARAMETROS_CONDICIONES.textoGarantiaHerrajes),
  }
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

function abonosComoHitos(abonos: ReadonlyArray<AbonoProyecto> | null | undefined): AbonoCondiciones[] {
  if (!abonos || abonos.length === 0) return []
  return abonos.map((a, i) => ({ orden: i + 1, tipo: 'percentage', montoOPorcentaje: String(a.porcentaje), razon: a.razon }))
}

function aplicarTexto(plantilla: string, garantiaAnios: number): string {
  return plantilla.split('{anios}').join(textoAnios(garantiaAnios))
}

/**
 * Resuelve las condiciones comerciales con la jerarquía del encabezado de este archivo.
 * `abonos` son los hitos persistidos del contrato; `parametros` los valores ya leídos de `parametros`.
 */
export function resolverCondicionesComerciales(
  contrato: ContratoCondiciones | null | undefined,
  proyecto: ProyectoCondiciones,
  abonos: ReadonlyArray<AbonoCondiciones> = [],
  parametros: ParametrosCondiciones = {},
): CondicionesComercialesPropuesta {
  const cc = proyecto.condiciones ?? {}

  const garantiaAnios = [
    contrato?.garantiaAnios,
    cc.garantiaAnios,
    proyecto.garantiaAnios,
    parametros.garantiaAnios,
  ].find(esEnteroPositivo) ?? GARANTIA_ANIOS_FALLBACK

  // Contrato: plazo en semanas. Resto de niveles: días; se convierten a semanas hábiles (redondeo hacia arriba).
  const diasEntrega = [
    cc.diasEntrega,
    proyecto.diasEntregaEstimados,
    parametros.diasEntrega,
  ].find(esEnteroPositivo) ?? DIAS_ENTREGA_FALLBACK
  const plazoSemanas = (esEnteroPositivo(contrato?.plazoSemanas) ? contrato.plazoSemanas : null)
    ?? Math.max(1, Math.ceil(diasEntrega / 7))

  const abonosResueltos = abonos.length > 0
    ? abonos
    : abonosComoHitos(cc.abonos && cc.abonos.length > 0 ? cc.abonos : parametros.abonos)

  return {
    garantiaAnios,
    garantiaModular: aplicarTexto(
      textoUtil(cc.textoGarantiaModular) ?? textoUtil(parametros.textoGarantiaModular) ?? TEXTO_GARANTIA_MODULAR_FALLBACK,
      garantiaAnios,
    ),
    garantiaHerrajes: aplicarTexto(
      textoUtil(cc.textoGarantiaHerrajes) ?? textoUtil(parametros.textoGarantiaHerrajes) ?? TEXTO_GARANTIA_HERRAJES_FALLBACK,
      garantiaAnios,
    ),
    plazoTexto: textoPlazoSemanas(plazoSemanas) ?? `${plazoSemanas} semanas hábiles`,
    modoPago: resolverModoPago(abonosResueltos),
  }
}
