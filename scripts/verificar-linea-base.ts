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
import { adaptarPostgres } from '../lib/db/conexion-postgres';
import { leerIntrospeccion } from '../lib/db/introspeccion';
import { evaluarLineaBase } from '../lib/db/verificador-migraciones';
import { efectosComprobados, evaluarEfectosDatos } from '../lib/db/comprobaciones-datos';

const args = process.argv.slice(2);
const urlVar = args[args.indexOf('--url-var') + 1] && args.includes('--url-var') ? args[args.indexOf('--url-var') + 1] : 'DATABASE_URL';
const dirArg = args.includes('--dir') ? args[args.indexOf('--dir') + 1] : 'drizzle/v3';
const dir = resolve(dirArg);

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
    const conexion = adaptarPostgres(sql, sql);
    const intro = await leerIntrospeccion(conexion);
    const efectos = await evaluarEfectosDatos(conexion);
    for (const e of efectos) {
      console.log(`datos ${e.cumple ? 'OK ' : 'NO '} ${e.version}: ${e.error ? `error: ${e.error}` : JSON.stringify(e.fila)}`);
    }
    console.log('');
    resultados = evaluarLineaBase(archivos, intro, efectosComprobados(efectos));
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
