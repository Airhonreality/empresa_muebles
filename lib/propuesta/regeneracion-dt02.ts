// Regeneración de propuestas publicadas con campos internos (DT-02, 2026-11-30).
// Para cada fila de propuestas_versiones con campos internos, calcula el snapshot filtrado (el mismo filtro que
// la respuesta pública) y lo escribe EN LA MISMA FILA con UPDATE ... WHERE id = $1. No inserta filas, no cambia
// id, proyecto_id, version ni la URL pública. Si la presentación no se puede reconstruir, la fila se bloquea.
import type postgres from 'postgres'
import { CAMPOS_INTERNOS_CONTRATO, CAMPOS_INTERNOS_ESPACIO, CAMPOS_INTERNOS_PROYECTO, filtrarSnapshotPublico, type SnapshotPublicoLegible } from './snapshot-publico'

export interface FilaVersion {
  id: string
  proyecto_id: string
  version: number
  snapshot_json: Record<string, unknown>
}

export interface CambioRegeneracion {
  id: string
  proyecto_id: string
  version: number
  snapshot: Record<string, unknown>
  hallazgos: string[]
}

export interface PlanRegeneracion {
  total: number
  conInternos: number
  cambios: CambioRegeneracion[]
  bloqueadas: { id: string; motivo: string }[]
}

/** Rutas de campos internos presentes en un snapshot: la misma lista del filtro, más `tarifas` (DT-01). */
export function hallazgosInternos(snap: Record<string, unknown>): string[] {
  const hallazgos: string[] = []
  const proyecto = (snap.proyecto ?? {}) as Record<string, unknown>
  for (const c of CAMPOS_INTERNOS_PROYECTO) if (c in proyecto) hallazgos.push(`proyecto.${c}`)
  const contrato = snap.contrato as Record<string, unknown> | null | undefined
  if (contrato) for (const c of CAMPOS_INTERNOS_CONTRATO) if (c in contrato) hallazgos.push(`contrato.${c}`)
  const espacios = (snap.espacios ?? []) as Record<string, unknown>[]
  espacios.forEach((e, i) => {
    for (const c of CAMPOS_INTERNOS_ESPACIO) if (c in e) hallazgos.push(`espacios[${i}].${c}`)
  })
  if ('tarifas' in snap) hallazgos.push('tarifas')
  return hallazgos
}

function sinClaves(obj: Record<string, unknown>, claves: readonly string[]): Record<string, unknown> {
  const copia = { ...obj }
  for (const c of claves) delete copia[c]
  return copia
}

/**
 * Guardia de presentación: lo que sale del filtro debe ser lo viejo menos los campos internos (y `tarifas`, que se
 * sustituye por los montos de mano de obra). Cualquier otra diferencia bloquea la fila.
 */
function presentacionPreservada(viejo: Record<string, unknown>, nuevo: Record<string, unknown>): boolean {
  const claves = new Set([...Object.keys(viejo), 'manoObra', 'manoObraPorVariante'])
  for (const k of Object.keys(nuevo)) if (!claves.has(k)) return false
  const esperadoSinTarifas = { ...viejo }
  delete esperadoSinTarifas.tarifas
  for (const k of Object.keys(esperadoSinTarifas)) {
    if (!(k in nuevo)) return false
    let a: unknown = esperadoSinTarifas[k]
    let b: unknown = nuevo[k]
    if (k === 'proyecto') { a = sinClaves(a as Record<string, unknown>, CAMPOS_INTERNOS_PROYECTO); b = sinClaves(b as Record<string, unknown>, []) }
    if (k === 'contrato' && a) { a = sinClaves(a as Record<string, unknown>, CAMPOS_INTERNOS_CONTRATO); b = sinClaves(b as Record<string, unknown>, []) }
    if (k === 'espacios') {
      const lo = a as Record<string, unknown>[]
      const ln = b as Record<string, unknown>[]
      if (lo.length !== ln.length) return false
      a = lo.map((e) => sinClaves(e, CAMPOS_INTERNOS_ESPACIO))
      b = ln
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) return false
  }
  return true
}

/** Calcula, sin escribir nada, qué filas cambian y cuáles se bloquean. */
export function planificarRegeneracion(filas: FilaVersion[]): PlanRegeneracion {
  const cambios: CambioRegeneracion[] = []
  const bloqueadas: { id: string; motivo: string }[] = []
  let conInternos = 0
  for (const fila of filas) {
    const hallazgos = hallazgosInternos(fila.snapshot_json)
    if (hallazgos.length === 0) continue
    conInternos++
    try {
      const nuevo = filtrarSnapshotPublico(fila.snapshot_json as unknown as SnapshotPublicoLegible) as unknown as Record<string, unknown>
      if (hallazgosInternos(nuevo).length !== 0) throw new Error('quedaron campos internos tras el filtro')
      if (!presentacionPreservada(fila.snapshot_json, nuevo)) throw new Error('el filtro cambiaría contenido de presentación')
      const proyectoNuevo = (nuevo.proyecto as { id?: string }).id
      if (proyectoNuevo !== fila.proyecto_id) throw new Error('el proyecto del snapshot no coincide con proyecto_id')
      cambios.push({ id: fila.id, proyecto_id: fila.proyecto_id, version: fila.version, snapshot: nuevo, hallazgos })
    } catch (e) {
      bloqueadas.push({ id: fila.id, motivo: e instanceof Error ? e.message : String(e) })
    }
  }
  return { total: filas.length, conInternos, cambios, bloqueadas }
}

/**
 * Escribe el plan en una sola transacción, con un UPDATE por fila (WHERE id = $1). Exige la confirmación con el
 * mismo número de filas del plan: si no coincide, no escribe nada.
 */
export async function aplicarRegeneracion(sql: postgres.Sql, plan: PlanRegeneracion, confirmacion: number): Promise<number> {
  if (confirmacion !== plan.cambios.length) {
    throw new Error(`confirmación ${confirmacion} no coincide con el plan (${plan.cambios.length} filas): no se escribe nada`)
  }
  return sql.begin(async (tx) => {
    let escritas = 0
    for (const c of plan.cambios) {
      const r = await tx`UPDATE propuestas_versiones SET snapshot_json = ${tx.json(c.snapshot as unknown as postgres.JSONValue)} WHERE id = ${c.id}`
      if (r.count !== 1) throw new Error(`la fila ${c.id} no se actualizó (filas afectadas: ${r.count})`)
      escritas++
    }
    return escritas
  }) as Promise<number>
}

export async function leerVersiones(sql: postgres.Sql): Promise<FilaVersion[]> {
  const filas = await sql<{ id: string; proyecto_id: string; version: number; snapshot_json: Record<string, unknown> }[]>`
    SELECT id, proyecto_id, version, snapshot_json FROM propuestas_versiones ORDER BY proyecto_id, version`
  return filas.map((f) => ({ id: f.id, proyecto_id: f.proyecto_id, version: f.version, snapshot_json: f.snapshot_json }))
}
