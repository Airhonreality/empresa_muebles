import { parteEnteraDb } from '@/lib/utils/dinero'
import { parsearMontoEntrada } from '@/lib/utils/monto-entrada'
import { PARAMETROS_DEFAULT, type ParametrosJornadas } from '@/lib/modules/finanzas'
import type { CotizadorCompatStore } from '@/lib/data/queries/cotizador-compat'
import type { EspacioVariante } from '@/lib/data'
import { destinosProyectoValidos } from '@/lib/data/transiciones-proyecto'

// Semántica decidida por el Supervisor (2026-08-09): tarifa horaria por rol
// (panel Finanzas, claves valor_hora_*) × jornadas por espacio (días).
// Una jornada = HORAS_POR_JORNADA horas-hombre.
export const HORAS_POR_JORNADA = 8

export function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Mismo helper que parametros-financieros-modal.tsx: deja solo dígitos, para alimentar
 *  MoneyInput (que espera un string de dígitos crudos, no un numeric string con decimales). */
// t-194: antes quitaba todo lo que no fuera dígito, así que "250000.00" (numeric de Postgres)
// se volvía "25000000" (×100). Ahora toma solo la parte entera.
export function aDigitos(s: string | null | undefined): string {
  return parteEnteraDb(s)
}

export interface TarifasMO {
  tarifaDev: number
  tarifaAssembly: number
  tarifaInstall: number
}

/** Tarifas más la lista de errores de validación (una entrada por rol con valor inválido). */
export interface TarifasConErrores extends TarifasMO {
  errores: string[]
}

const ETIQUETA_ROL: Record<keyof ParametrosJornadas['valorHoraPorRol'], string> = {
  desarrollador: 'Desarrollador',
  carpintero: 'Carpintero',
  auxiliar: 'Auxiliar',
}

/** Lo que se lee de un parámetro para derivar tarifas. Lo cumple el store del cotizador (ERP) y la
 *  fila de BD que usa el servidor (lib/data/subtotal-conceptos.ts), así la regla es la misma. */
export interface FuenteParametros {
  obtenerPorClave(clave: string): { valorTexto: string | null; valorNumeric: string | null } | undefined
}

/**
 * Tarifas por jornada por rol. Política WS-L/t-195: solo PESOS ENTEROS. Se reutiliza
 * `parsearMontoEntrada` (mismo criterio y mensajes que MoneyInput). Un valor con centavos o
 * mal formado NO se redondea: el rol queda en 0 y se reporta en `errores`, para que la UI lo muestre.
 * Vacío = sin tarifa cargada (0, sin error).
 */
export function derivarTarifas(store: { parametros: FuenteParametros }): TarifasConErrores {
  const parametros = obtenerParametrosJornadas(store)
  const errores: string[] = []
  const hora = (rol: keyof ParametrosJornadas['valorHoraPorRol']): number => {
    const r = parsearMontoEntrada(parametros.valorHoraPorRol[rol])
    if (!r.ok) {
      errores.push(`Tarifa ${ETIQUETA_ROL[rol]}: ${r.error}`)
      return 0
    }
    return r.valor === '' ? 0 : Number(r.valor)
  }
  const tarifaDev = hora('desarrollador')
  const tarifaAssembly = hora('carpintero')
  const tarifaInstall = hora('auxiliar')
  return { tarifaDev, tarifaAssembly, tarifaInstall, errores }
}

export type JornadasTuple = { dev: string; ens: string; inst: string }

export function buildJornadasMap(espacios: EspacioVariante[]): Record<string, JornadasTuple> {
  const map: Record<string, JornadasTuple> = {}
  espacios.forEach((e) => {
    map[e.id] = { dev: e.jornadasDesarrolloTecnico, ens: e.jornadasEnsamblajeTaller, inst: e.jornadasInstalacionObra }
  })
  return map
}

export function obtenerParametrosJornadas(store: { parametros: FuenteParametros }): ParametrosJornadas {
  const p = (k: string) => store.parametros.obtenerPorClave(k)?.valorTexto ?? store.parametros.obtenerPorClave(k)?.valorNumeric ?? null
  return {
    valorHoraPorRol: {
      desarrollador: p('valor_hora_desarrollador') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.desarrollador,
      carpintero: p('valor_hora_carpintero') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.carpintero,
      auxiliar: p('valor_hora_auxiliar') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.auxiliar,
    },
    horasPorTarea: {},
    arriendoTallerPorDia: p('arriendo_taller_por_dia') ?? PARAMETROS_DEFAULT.jornadas.arriendoTallerPorDia,
    diasHabilesPorMes: parseInt(p('dias_habiles_por_mes') ?? String(PARAMETROS_DEFAULT.jornadas.diasHabilesPorMes)),
  }
}

/** Destinos válidos desde `estadoActual` según el parámetro `transiciones_proyecto` -- el mismo
 *  criterio que ya usa `actualizarEstadoProyectoAction` para validar server-side. Si el parámetro
 *  no existe o no trae el estado, no hay destinos (el selector no se muestra). */
export function destinosEstadoValidos(store: Pick<CotizadorCompatStore, 'parametros'>, estadoActual: string): string[] {
  const raw = store.parametros.obtenerPorClave('transiciones_proyecto')?.valorTexto
  return destinosProyectoValidos(estadoActual, raw)
}
