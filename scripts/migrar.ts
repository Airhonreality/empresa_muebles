// CLI del ejecutor de migraciones (plan maestro F1). Ver lib/db/migrador.ts para los modos.
//
// Uso:
//   npx tsx scripts/migrar.ts                                   listar pendientes de baseline/ + nuevas/ (DATABASE_URL). No escribe.
//                                                               --dir <carpeta> (repetible) cambia las carpetas.
//   npx tsx scripts/migrar.ts --url-var X --marcar --version v1,v2
//                                                               imprime la lista y el hash. Sin --confirmar no escribe.
//   npx tsx scripts/migrar.ts --url-var X --marcar --version v1 --confirmar <hash>
//                                                               registra v1 SIN ejecutar su SQL.
//   npx tsx scripts/migrar.ts --url-var X --ejecutar-sql --confirmar <hash>
//                                                               ejecuta los pendientes. Rechaza producción
//                                                               salvo --permitir-produccion.
//
// Sale con código 1 ante cualquier error. Nunca imprime la URL ni credenciales: solo el host.

import { config } from 'dotenv';
config({ path: '.env.local' });
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { construirMigraciones, esHostProduccion, migrar } from '../lib/db/migrador';
import { adaptarPostgres } from '../lib/db/conexion-postgres';
import { leerArgumentosMigrador } from '../lib/db/migrador-cli';
import { leerIntrospeccion } from '../lib/db/introspeccion';
import { evaluarLineaBase, type Veredicto } from '../lib/db/verificador-migraciones';
import { efectosComprobados, evaluarEfectosDatos } from '../lib/db/comprobaciones-datos';

async function main() {
  const args = leerArgumentosMigrador(process.argv.slice(2));
  const url = process.env[args.urlVar];
  if (!url) {
    console.error(`❌ ${args.urlVar} no está definida`);
    process.exit(1);
  }
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return '(URL no legible)';
    }
  })();
  console.log(`🔗 ${args.urlVar} → ${host}`);

  const produccion = esHostProduccion(url);
  if (args.modo === 'ejecutar' && produccion && !args.permitirProduccion) {
    console.error('❌ Rechazado: el modo ejecutar no corre contra producción sin --permitir-produccion.');
    process.exit(1);
  }
  console.log(
    args.modo === 'listar'
      ? '🔒 modo: listar (no escribe)'
      : args.modo === 'marcar'
        ? '✏️  modo: MARCAR (registra sin ejecutar SQL)'
        : '✏️  modo: EJECUTAR SQL pendiente',
  );

  // Se leen las carpetas en el orden dado (por defecto baseline/ y nuevas/). construirMigraciones
  // ordena por nombre y rechaza versiones repetidas entre carpetas.
  const entradas = args.dirs.flatMap((carpeta) => {
    const dir = resolve(carpeta);
    const nombres = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    console.log(`Carpeta ${carpeta}: ${nombres.length} archivo(s)`);
    return nombres.map((nombre) => ({ nombre, contenido: readFileSync(join(dir, nombre)) }));
  });
  const archivos = construirMigraciones(entradas);

  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const conexion = adaptarPostgres(sql, sql);
    let veredictos = new Map<string, Veredicto>();
    if (args.modo === 'marcar') {
      // El veredicto se calcula contra la base real, en solo lectura, antes de cualquier escritura.
      const intro = await leerIntrospeccion(conexion);
      const efectos = efectosComprobados(await evaluarEfectosDatos(conexion));
      veredictos = new Map(evaluarLineaBase(archivos, intro, efectos).map((r) => [r.version, r.veredicto]));
    }
    const opciones =
      args.modo === 'listar'
        ? { modo: 'listar' as const }
        : args.modo === 'marcar'
          ? { modo: 'marcar' as const, versiones: args.versiones, veredictos, confirmar: args.confirmar }
          : { modo: 'ejecutar' as const, confirmar: args.confirmar };
    await migrar(conexion, archivos, opciones, (linea) => console.log(linea));
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error('\n❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
