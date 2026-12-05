// Resolución pura de las tarifas por hora que usa la propuesta pública (sin base de datos).
//
// Regla (cero deuda, 2026-12):
// - Parámetro AUSENTE (no existe la fila en `parametros`): default legítimo, PARAMETROS_DEFAULT.
// - Parámetro PRESENTE e inválido (sin valor, texto que no es monto, negativo): error explícito.
//   La propuesta no se publica ni se muestra con una tarifa inválida. Nunca cae al default en silencio.
//
// Parseo: el mismo de `lib/cotizador/tarifas.ts` (`parseMontoEstricto`, formato es-CO). Precedencia
// `valorTexto ?? valorNumeric`, igual que el panel de Finanzas y el cotizador.
import { PARAMETROS_DEFAULT } from '@/lib/modules/finanzas'
import { parseMontoEstricto } from '@/lib/utils/parseo-montos'

export type RolTarifa = 'desarrollador' | 'carpintero' | 'auxiliar'

export interface FilaParametroTarifa {
  valorNumeric: string | null
  valorTexto: string | null
}

export interface TarifasPublicas {
  tarifaDev: number
  tarifaAssembly: number
  tarifaInstall: number
}

export type ResultadoValorTarifa = { ok: true; valor: number } | { ok: false; motivo: string }

export type ResultadoTarifasPublicas = { ok: true; tarifas: TarifasPublicas } | { ok: false; errores: string[] }

const TARIFAS: ReadonlyArray<{ campo: keyof TarifasPublicas; clave: string; rol: RolTarifa }> = [
  { campo: 'tarifaDev', clave: 'valor_hora_desarrollador', rol: 'desarrollador' },
  { campo: 'tarifaAssembly', clave: 'valor_hora_carpintero', rol: 'carpintero' },
  { campo: 'tarifaInstall', clave: 'valor_hora_auxiliar', rol: 'auxiliar' },
]

/** Valor de una tarifa. `fila === undefined` significa parámetro ausente (default legítimo). */
export function resolverValorTarifa(clave: string, rol: RolTarifa, fila: FilaParametroTarifa | undefined): ResultadoValorTarifa {
  if (fila === undefined) {
    return { ok: true, valor: Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol[rol]) }
  }
  // Precedencia igual al escritor del panel (valorTexto) y al cotizador: valorTexto primero.
  const crudo = fila.valorTexto ?? fila.valorNumeric
  if (crudo === null || crudo.trim() === '') {
    return { ok: false, motivo: `${clave} está guardado sin valor` }
  }
  const monto = parseMontoEstricto(crudo)
  if (monto === null) {
    return { ok: false, motivo: `${clave}="${crudo}" no es un monto válido` }
  }
  if (monto < 0) {
    return { ok: false, motivo: `${clave}="${crudo}" es negativo` }
  }
  return { ok: true, valor: monto }
}

/** Las tres tarifas de la propuesta. Acumula todos los errores para mostrarlos juntos. */
export function resolverTarifasPublicas(filasPorClave: Partial<Record<string, FilaParametroTarifa>>): ResultadoTarifasPublicas {
  const tarifas: Partial<TarifasPublicas> = {}
  const errores: string[] = []
  for (const { campo, clave, rol } of TARIFAS) {
    const r = resolverValorTarifa(clave, rol, filasPorClave[clave])
    if (r.ok) tarifas[campo] = r.valor
    else errores.push(r.motivo)
  }
  if (errores.length > 0) return { ok: false, errores }
  return {
    ok: true,
    tarifas: { tarifaDev: tarifas.tarifaDev ?? 0, tarifaAssembly: tarifas.tarifaAssembly ?? 0, tarifaInstall: tarifas.tarifaInstall ?? 0 },
  }
}
