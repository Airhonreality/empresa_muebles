// lib/ops/__pruebas__/memoria.ts
// SOLO PRUEBAS. Repositorios en memoria con la misma interfaz que lib/ops/repositorio.ts, y un ejecutor
// falso para las transacciones. Así las pruebas unitarias no necesitan base de datos.
import type { EstadoPropuesta, NuevaPropuesta, PropuestaOps, RepositorioPropuestasOps } from '../escrituras'
import type { FilaProcedenciaNueva, RepositorioProcedenciaOps } from '../procedencia'
import type { Ejecutor } from '../repositorio'
import type { OperacionDefinida } from '../definir'

/** Ejecutor falso: cualquier sentencia devuelve vacío. La transacción no tiene efecto real. */
export const EJECUTOR_FALSO = { execute: async () => [] } as unknown as Ejecutor

export function repoPropuestasMemoria(): RepositorioPropuestasOps & { filas: PropuestaOps[] } {
  const filas: PropuestaOps[] = []
  let n = 0
  return {
    filas,
    async insertar(_ex, p: NuevaPropuesta) {
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
      filas.push({ ...p, id, estado: 'pendiente' as EstadoPropuesta })
      return id
    },
    async obtener(_ex, id) {
      const f = filas.find((x) => x.id === id)
      return f ? { ...f } : null
    },
    async cambiarEstado(_ex, id, desde, nuevo) {
      const f = filas.find((x) => x.id === id)
      if (!f || f.estado !== desde) return false
      f.estado = nuevo
      return true
    },
    async reabrir(_ex, id, payload, resumen) {
      const f = filas.find((x) => x.id === id)
      if (!f || f.estado !== 'pendiente') return false
      f.payload = payload
      f.resumen = resumen
      return true
    },
  }
}

export function repoProcedenciaMemoria(): RepositorioProcedenciaOps & { filas: FilaProcedenciaNueva[] } {
  const filas: FilaProcedenciaNueva[] = []
  return {
    filas,
    async insertar(_ex, nuevas) {
      filas.push(...nuevas)
    },
    async vigente(_ex, usuarioId, tipo, valor, ahora) {
      return filas.some((f) => f.usuarioId === usuarioId && f.tipo === tipo && f.valor === valor && f.venceEn.getTime() > ahora.getTime())
    },
  }
}

/** Dependencias completas en memoria y un reloj que la prueba puede adelantar. */
export function depsMemoria(opciones: { operaciones?: readonly OperacionDefinida[] } = {}) {
  const propuestas = repoPropuestasMemoria()
  const procedencia = repoProcedenciaMemoria()
  let reloj = new Date('2026-11-29T12:00:00.000Z').getTime()
  const deps = {
    ex: EJECUTOR_FALSO,
    // Simula el rollback de la base: si fn lanza, las propuestas vuelven a la instantánea de antes.
    transaccion: async <T>(fn: (tx: Ejecutor) => Promise<T>): Promise<T> => {
      const instantanea = propuestas.filas.map((f) => ({ ...f }))
      try {
        return await fn(EJECUTOR_FALSO)
      } catch (error) {
        propuestas.filas.splice(0, propuestas.filas.length, ...instantanea)
        throw error
      }
    },
    ahora: () => new Date(reloj),
    /** Mismo repositorio con los dos nombres que usan el ciclo (confirmar/cancelar) y ejecutar. */
    repo: propuestas,
    propuestas,
    procedencia,
    operaciones: opciones.operaciones,
  }
  return {
    deps,
    propuestas,
    procedencia,
    avanzarMinutos: (m: number) => {
      reloj += m * 60_000
    },
  }
}
