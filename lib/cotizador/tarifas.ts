import { parteEnteraDb } from '@/lib/utils/dinero'
import { parseMontoEstricto } from '@/lib/utils/parseo-montos'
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

export function derivarTarifas(store: Pick<CotizadorCompatStore, 'parametros'>): TarifasMO {
  const parametros = obtenerParametrosJornadas(store)
  // WS-L: formato colombiano ("65000,75" = 65000.75). Un texto inválido sigue dando 0 aquí por
  // compatibilidad con el llamador (ver reporte); antes "65000,75" daba 0 sin aviso.
  const hora = (rol: keyof ParametrosJornadas['valorHoraPorRol']) => parseMontoEstricto(parametros.valorHoraPorRol[rol]) ?? 0
  return {
    tarifaDev: hora('desarrollador'),
    tarifaAssembly: hora('carpintero'),
    tarifaInstall: hora('auxiliar'),
  }
}

export type JornadasTuple = { dev: string; ens: string; inst: string }

export function buildJornadasMap(espacios: EspacioVariante[]): Record<string, JornadasTuple> {
  const map: Record<string, JornadasTuple> = {}
  espacios.forEach((e) => {
    map[e.id] = { dev: e.jornadasDesarrolloTecnico, ens: e.jornadasEnsamblajeTaller, inst: e.jornadasInstalacionObra }
  })
  return map
}

export function obtenerParametrosJornadas(store: Pick<CotizadorCompatStore, 'parametros'>): ParametrosJornadas {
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
