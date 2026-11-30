// Línea base de migraciones (plan maestro F1): para cada archivo de drizzle/v3 dice si sus objetos
// existen en la base indicada. SOLO LECTURA: toda la introspección corre en una transacción READ ONLY.
//
// Uso:
//   npx tsx scripts/verificar-linea-base.ts --url-var DATABASE_URL_V3_PREVIEW
//
// Sale con código 0 siempre que la consulta funcione: el veredicto por archivo es información, no error.

import { config } from 'dotenv';
config({ path: '.env.local' });
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { evaluarLineaBase, type Introspeccion } from '../lib/db/verificador-migraciones';

const args = process.argv.slice(2);
const urlVar = args[args.indexOf('--url-var') + 1] && args.includes('--url-var') ? args[args.indexOf('--url-var') + 1] : 'DATABASE_URL';
const dirArg = args.includes('--dir') ? args[args.indexOf('--dir') + 1] : 'drizzle/v3';
const dir = resolve(dirArg);

async function introspeccion(sql: postgres.Sql): Promise<Introspeccion> {
  return sql.begin(async (tx) => {
    await tx`SET TRANSACTION READ ONLY`;
    const tipos = await tx<{ n: string }[]>`
      SELECT t.typname AS n FROM pg_type t JOIN pg_namespace ns ON ns.oid = t.typnamespace
      WHERE ns.nspname = 'public' AND t.typtype = 'e'`;
    const tablas = await tx<{ t: string }[]>`
      SELECT table_name AS t FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    const columnas = await tx<{ t: string; c: string; nulable: string }[]>`
      SELECT table_name AS t, column_name AS c, is_nullable AS nulable FROM information_schema.columns
      WHERE table_schema = 'public'`;
    const restricciones = await tx<{ n: string }[]>`
      SELECT c.conname AS n FROM pg_constraint c JOIN pg_namespace ns ON ns.oid = c.connamespace
      WHERE ns.nspname = 'public'`;
    const indices = await tx<{ n: string }[]>`
      SELECT indexname AS n FROM pg_indexes WHERE schemaname = 'public'`;
    const funciones = await tx<{ n: string }[]>`
      SELECT p.proname AS n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
      WHERE ns.nspname = 'public'`;
    const triggers = await tx<{ t: string; n: string }[]>`
      SELECT c.relname AS t, g.tgname AS n FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
      JOIN pg_namespace ns ON ns.oid = c.relnamespace
      WHERE ns.nspname = 'public' AND NOT g.tgisinternal`;

    const mapaColumnas = new Map<string, Map<string, boolean>>();
    for (const r of columnas) {
      if (!mapaColumnas.has(r.t)) mapaColumnas.set(r.t, new Map());
      mapaColumnas.get(r.t)!.set(r.c, r.nulable === 'YES');
    }
    return {
      tipos: new Set(tipos.map((r) => r.n)),
      tablas: new Set(tablas.map((r) => r.t)),
      columnas: mapaColumnas,
      restricciones: new Set(restricciones.map((r) => r.n)),
      indices: new Set(indices.map((r) => r.n)),
      funciones: new Set(funciones.map((r) => r.n)),
      triggers: new Set(triggers.map((r) => `${r.t}.${r.n}`)),
    };
  });
}

async function main() {
  const url = process.env[urlVar];
  if (!url) {
    console.error(`❌ ${urlVar} no está definida`);
    process.exit(1);
  }
  console.log(`🔗 ${urlVar} → ${new URL(url).host}`);
  console.log('🔒 modo: solo lectura (transacción READ ONLY)\n');

  const archivos = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ version: f.replace(/\.sql$/, ''), sql: readFileSync(join(dir, f), 'utf8') }));

  const sql = postgres(url, { prepare: false, max: 1 });
  let resultados;
  try {
    const intro = await introspeccion(sql);
    resultados = evaluarLineaBase(archivos, intro);
  } finally {
    await sql.end();
  }

  for (const r of resultados) {
    console.log(`${r.veredicto.padEnd(14)} ${r.version}  (${r.razon})`);
    for (const f of r.faltantes) console.log(`               falta: ${f}`);
    for (const s of r.superados) console.log(`               reemplazado por archivo posterior: ${s}`);
    for (const n of r.noVerificables) console.log(`               no verificable: ${n}`);
  }
  const conteo = (v: string) => resultados.filter((r) => r.veredicto === v).length;
  console.log(`\ncompleto=${conteo('completo')} parcial=${conteo('parcial')} no_verificable=${conteo('no_verificable')} total=${resultados.length}`);
}

main().catch((error) => {
  console.error('\n❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
