// Base de pruebas efímera (plan M0). Crea una base nueva por suite en un servidor Postgres de PRUEBA,
// le aplica la línea base real y después las migraciones nuevas, y la destruye al final.
//
// Nunca se conecta a producción: cada URL se revisa antes de usarse (verificarUrlSegura).
// El servidor lo levanta scripts/test-integracion.ts (Docker, postgres:18, igual que producción),
// o el desarrollador apunta PRUEBA_INT_DATABASE_URL a un Postgres local desechable.

import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';
import { adaptarPostgres } from '../conexion-postgres';
import { construirMigraciones, esHostProduccion, FRAGMENTO_HOST_PRODUCCION, hashConfirmacion, migrar } from '../migrador';

const RAIZ = resolve(__dirname, '..', '..', '..');
export const DIR_LINEA_BASE = join(RAIZ, 'drizzle', 'v3', 'baseline');
export const DIR_NUEVAS = join(RAIZ, 'drizzle', 'v3', 'nuevas');

/** Lanza si la URL apunta a producción. Se llama antes de cualquier conexión. */
export function verificarUrlSegura(url: string | undefined, etiqueta = 'PRUEBA_INT_DATABASE_URL'): string {
  if (!url) throw new Error(`${etiqueta} no está definida. Usa \`npm run test:integracion\`.`);
  if (url.includes(FRAGMENTO_HOST_PRODUCCION) || esHostProduccion(url)) {
    throw new Error(`ABORTADO: ${etiqueta} apunta al host de producción. Las pruebas de integración nunca usan producción.`);
  }
  return url;
}

function leerDir(dir: string) {
  if (!existsSync(dir)) return [];
  return construirMigraciones(
    readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .map((nombre) => ({ nombre, contenido: readFileSync(join(dir, nombre)) })),
  );
}

export interface BaseEfimera {
  nombre: string;
  url: string;
  /** Sentencias que aplicó el migrador, para la evidencia. */
  registroMigracion: string[];
  destruir(): Promise<void>;
}

/** Crea `prueba_int_<suite>_<hex>` en el servidor de prueba y le aplica línea base + nuevas. */
export async function crearBaseEfimera(suite: string): Promise<BaseEfimera> {
  if (!/^[a-z0-9]+$/.test(suite)) throw new Error(`nombre de suite inválido: ${suite}`);
  const adminUrl = verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL);
  const nombre = `prueba_int_${suite}_${randomBytes(4).toString('hex')}`;

  const admin = postgres(adminUrl, { prepare: false, max: 1 });
  try {
    await admin.unsafe(`CREATE DATABASE "${nombre}"`);
  } finally {
    await admin.end();
  }

  const destino = new URL(adminUrl);
  destino.pathname = `/${nombre}`;
  const url = verificarUrlSegura(destino.toString());

  const registro: string[] = [];
  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const conexion = adaptarPostgres(sql, sql);
    // 1) Solo la línea base. El migrador en modo ejecutar exige la confirmación con el hash de la lista.
    const base = leerDir(DIR_LINEA_BASE);
    await migrar(conexion, base, { modo: 'ejecutar', confirmar: hashConfirmacion(base) }, (l) => registro.push(l));
    // 2) Después, las migraciones nuevas (si las hay).
    const nuevas = leerDir(DIR_NUEVAS);
    if (nuevas.length > 0) {
      await migrar(conexion, nuevas, { modo: 'ejecutar', confirmar: hashConfirmacion(nuevas) }, (l) => registro.push(l));
    }
  } catch (error) {
    await sql.end();
    await destruirBase(adminUrl, nombre);
    throw error;
  }
  await sql.end();

  return {
    nombre,
    url,
    registroMigracion: registro,
    destruir: () => destruirBase(adminUrl, nombre),
  };
}

async function destruirBase(adminUrl: string, nombre: string): Promise<void> {
  if (!/^prueba_int_[a-z0-9_]+$/.test(nombre)) throw new Error(`no se destruye una base sin prefijo de prueba: ${nombre}`);
  const admin = postgres(verificarUrlSegura(adminUrl), { prepare: false, max: 1 });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}
