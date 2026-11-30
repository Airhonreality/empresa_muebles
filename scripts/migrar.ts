// CLI del ejecutor de migraciones (plan maestro F1).
//
// Uso:
//   npx tsx scripts/migrar.ts                               lista pendientes (DATABASE_URL). No escribe.
//   npx tsx scripts/migrar.ts --url-var DATABASE_URL_V3_PREVIEW
//   npx tsx scripts/migrar.ts --url-var X --aplicar         ejecuta y registra los pendientes
//   npx tsx scripts/migrar.ts --url-var X --aplicar --marcar-como-aplicadas v1,v2
//                                                           solo registra v1,v2 sin ejecutar su SQL
//
// Sale con código 1 ante cualquier error. Nunca imprime la URL ni credenciales: solo el host.

import { config } from 'dotenv';
config({ path: '.env.local' });
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { construirMigraciones, migrar, type ConexionMigracion } from '../lib/db/migrador';

interface Argumentos {
  urlVar: string;
  aplicar: boolean;
  marcar?: string[];
  dir: string;
}

function leerArgumentos(argv: string[]): Argumentos {
  const args: Argumentos = { urlVar: 'DATABASE_URL', aplicar: false, dir: resolve('drizzle/v3') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url-var') {
      const v = argv[++i];
      if (!v) throw new Error('--url-var requiere el nombre de la variable');
      args.urlVar = v;
    } else if (a === '--aplicar') {
      args.aplicar = true;
    } else if (a === '--marcar-como-aplicadas') {
      const v = argv[++i];
      if (!v) throw new Error('--marcar-como-aplicadas requiere una lista separada por comas');
      args.marcar = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--dir') {
      const v = argv[++i];
      if (!v) throw new Error('--dir requiere una carpeta');
      args.dir = resolve(v);
    } else {
      throw new Error(`argumento desconocido: ${a}`);
    }
  }
  if (args.marcar && !args.aplicar) throw new Error('--marcar-como-aplicadas exige --aplicar');
  return args;
}

function adaptar(ejecutor: postgres.Sql | postgres.TransactionSql, raiz: postgres.Sql | null): ConexionMigracion {
  return {
    async consultar(texto, parametros) {
      const filas = parametros
        ? await ejecutor.unsafe(texto, parametros as postgres.ParameterOrJSON<never>[])
        : await ejecutor.unsafe(texto);
      return [...filas] as Record<string, unknown>[];
    },
    async transaccion<T>(fn: (tx: ConexionMigracion) => Promise<T>, opciones?: { soloLectura?: boolean }): Promise<T> {
      if (!raiz) throw new Error('transacciones anidadas no soportadas');
      const resultado = await raiz.begin(async (tx) => {
        if (opciones?.soloLectura) await tx.unsafe('SET TRANSACTION READ ONLY');
        return fn(adaptar(tx, null));
      });
      return resultado as T;
    },
  };
}

async function main() {
  const args = leerArgumentos(process.argv.slice(2));
  const url = process.env[args.urlVar];
  if (!url) {
    console.error(`❌ ${args.urlVar} no está definida`);
    process.exit(1);
  }
  console.log(`🔗 ${args.urlVar} → ${new URL(url).host}`);
  console.log(args.aplicar ? (args.marcar ? '✏️  modo: MARCAR como aplicadas (sin ejecutar SQL)' : '✏️  modo: APLICAR') : '🔒 modo: solo listar (no escribe)');

  const archivos = construirMigraciones(
    readdirSync(args.dir).filter((f) => f.endsWith('.sql')).map((nombre) => ({
      nombre,
      contenido: readFileSync(join(args.dir, nombre)),
    })),
  );
  console.log(`Archivos en ${args.dir}: ${archivos.length}`);

  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const conexion = adaptar(sql, sql);
    await migrar(
      conexion,
      archivos,
      { aplicar: args.aplicar, marcarComoAplicadas: args.marcar },
      (linea) => console.log(linea),
    );
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error('\n❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
