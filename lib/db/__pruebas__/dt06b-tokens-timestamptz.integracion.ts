// Prueba de integración DT-06b (migración 0048): tokens_mcp con timestamptz en creado_en, ultimo_uso_en y revocado_en.
//   1) Tras línea base + nuevas (la base efímera aplica 0048), las tres columnas son timestamptz.
//   2) Reejecutar 0048 no falla y no cambia los tipos (idempotente).
// Base efímera; no toca producción. Correr: npm run test:integracion.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'

const COLUMNAS = ['creado_en', 'ultimo_uso_en', 'revocado_en']

async function tipos(sql: postgres.Sql): Promise<Record<string, string>> {
  const filas = await sql<{ column_name: string; data_type: string }[]>`
    SELECT column_name, data_type FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'tokens_mcp' AND column_name = ANY(${COLUMNAS})`
  return Object.fromEntries(filas.map((f) => [f.column_name, f.data_type]))
}

async function main() {
  const base = await crearBaseEfimera('dt06btz')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  try {
    // 1) Tipos tras aplicar 0048 (la base ya la incluye).
    const antes = await tipos(raw)
    for (const c of COLUMNAS) assert.equal(antes[c], 'timestamp with time zone', `${c} es timestamptz tras 0048`)
    console.log('ok   tras 0048: creado_en, ultimo_uso_en y revocado_en son timestamptz')

    // 2) Reejecutar el SQL de la migración: no falla y los tipos no cambian.
    const sqlMigracion = readFileSync(join(process.cwd(), 'drizzle', 'v3', 'nuevas', '0048_tokens_mcp_timestamptz.sql'), 'utf8')
    await raw.unsafe(sqlMigracion)
    const despues = await tipos(raw)
    assert.deepEqual(despues, antes, 'reejecutar 0048 no cambia los tipos')
    console.log('ok   reejecutar 0048 es idempotente')

  } finally {
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dt06b-tokens-timestamptz\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
