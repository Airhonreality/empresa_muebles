// Gate mecánico de cobertura (Fase 1, DP3 del plan de migración sistemática TanStack Query,
// aprobado por Supervisor 2026-09-11). Sin framework, patrón node:assert manual (convención del
// repo, AGENTS.md). Corre con: npx tsx lib/data/queries/coverage.test.ts
//
// Qué garantiza: toda Server Action de lib/data/actions/*.ts aparece en EXACTAMENTE una de las
// listas de coverage-manifest.ts, y toda entrada de esas listas corresponde a una action real.
// Así, una action nueva que alguien agregue sin registrarla rompe el test (no se "cuela"
// invisible); y una entrada obsoleta (rename/eliminación) también rompe el test (no queda basura
// mintiendo sobre cobertura real).
import assert from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCIONES_CON_HOOK, ACCIONES_PENDIENTE_MIGRACION, ACCIONES_SOLO_LECTURA } from './coverage-manifest'

function test(nombre: string, fn: () => void) {
  try {
    fn()
    console.log(`  ok - ${nombre}`)
  } catch (err) {
    console.error(`  FAIL - ${nombre}`)
    throw err
  }
}

function todasLasActionsReales(): string[] {
  const dir = join(__dirname, '..', 'actions')
  const archivos = readdirSync(dir).filter((f) => f.endsWith('.ts'))
  const nombres: string[] = []
  for (const archivo of archivos) {
    const contenido = readFileSync(join(dir, archivo), 'utf-8')
    // Acepta la forma original (export async function) y la envuelta por protegerAccion (export const).
    const matches = contenido.matchAll(/export (?:async function|const) ([a-zA-Z0-9]+Action)\b/g)
    for (const m of matches) nombres.push(m[1])
  }
  return nombres
}

/** Cuerpo de cada action exportada: del `export` hasta el siguiente `export` del mismo archivo. */
function cuerposDeActions(): Map<string, string> {
  const dir = join(__dirname, '..', 'actions')
  const cuerpos = new Map<string, string>()
  for (const archivo of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    const contenido = readFileSync(join(dir, archivo), 'utf-8')
    const trozos = contenido.split(/\n(?=export )/)
    for (const trozo of trozos) {
      const m = trozo.match(/^export (?:async function|const) ([a-zA-Z0-9]+Action)\b/)
      if (m) cuerpos.set(m[1], trozo)
    }
  }
  return cuerpos
}

const reales = todasLasActionsReales()
const manifest = [...ACCIONES_CON_HOOK, ...ACCIONES_SOLO_LECTURA, ...ACCIONES_PENDIENTE_MIGRACION]

test('ninguna action real queda sin registrar en el manifest', () => {
  const faltantes = reales.filter((a) => !manifest.includes(a))
  assert.deepStrictEqual(
    faltantes,
    [],
    `Actions sin registrar (agregalas a ACCIONES_CON_HOOK, ACCIONES_SOLO_LECTURA o ACCIONES_PENDIENTE_MIGRACION en coverage-manifest.ts): ${faltantes.join(', ')}`,
  )
})

test('toda entrada de ACCIONES_SOLO_LECTURA no escribe en la base (sin insert/update/delete en su cuerpo)', () => {
  const cuerpos = cuerposDeActions()
  const conEscritura = ACCIONES_SOLO_LECTURA.filter((a) => {
    const cuerpo = cuerpos.get(a)
    return cuerpo === undefined || /\.(insert|update|delete)\(/.test(cuerpo)
  })
  assert.deepStrictEqual(
    conEscritura,
    [],
    `Entradas de ACCIONES_SOLO_LECTURA que escriben o no se encontraron (deben ser solo lectura): ${conEscritura.join(', ')}`,
  )
})

test('ninguna entrada de ACCIONES_SOLO_LECTURA está también en ACCIONES_CON_HOOK', () => {
  const solapadas = ACCIONES_SOLO_LECTURA.filter((a) => ACCIONES_CON_HOOK.includes(a))
  assert.deepStrictEqual(solapadas, [], `Actions listadas en solo-lectura y con hook: ${solapadas.join(', ')}`)
})

test('ninguna entrada del manifest es un nombre obsoleto (ya no existe como action real)', () => {
  const obsoletas = manifest.filter((a) => !reales.includes(a))
  assert.deepStrictEqual(
    obsoletas,
    [],
    `Entradas del manifest que ya no corresponden a ninguna action real (renombrada o eliminada): ${obsoletas.join(', ')}`,
  )
})

test('ninguna action aparece en dos listas a la vez', () => {
  const duplicadas = [
    ...ACCIONES_CON_HOOK.filter((a) => ACCIONES_PENDIENTE_MIGRACION.includes(a) || ACCIONES_SOLO_LECTURA.includes(a)),
    ...ACCIONES_SOLO_LECTURA.filter((a) => ACCIONES_PENDIENTE_MIGRACION.includes(a)),
  ]
  assert.deepStrictEqual(duplicadas, [], `Actions listadas en más de una lista: ${duplicadas.join(', ')}`)
})

test('reporte de cobertura actual (informativo, no falla)', () => {
  const total = reales.length
  const conHook = ACCIONES_CON_HOOK.length
  const pct = ((conHook / total) * 100).toFixed(1)
  console.log(`    ${conHook}/${total} actions con hook reactivo (${pct}%)`)
  console.log(`    CON_HOOK=${ACCIONES_CON_HOOK.length} SOLO_LECTURA=${ACCIONES_SOLO_LECTURA.length} PENDIENTE=${ACCIONES_PENDIENTE_MIGRACION.length} total_reales=${total}`)
})

console.log('\ncoverage.test.ts: todas las pruebas pasaron')
