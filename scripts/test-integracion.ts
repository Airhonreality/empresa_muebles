// Orquestador de las pruebas de integración (plan M0). Uso: npm run test:integracion
//
// 1) Si PRUEBA_INT_DATABASE_URL ya está definida (Postgres de prueba desechable), la usa.
// 2) Si no, levanta un contenedor Docker efímero `postgres:18` (misma versión que producción) en un puerto libre,
//    con contraseña aleatoria que vive solo en memoria y en el entorno del proceso.
// 3) Corre cada *.integracion.ts de CARPETAS_PRUEBAS (lib/db, lib/ops y lib/data) en su propio
//    proceso. La primera que falle detiene la suite. Agregar una carpeta nueva con pruebas de integración va aquí.
// 4) Destruye el contenedor al final, aunque falle. Nunca apunta a producción (ver verificarUrlSegura).

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const IMAGEN = 'postgres:18';
// Todas las carpetas con suites de integración. Antes solo se recorría la primera: las de lib/ops/ quedaban fuera,
// y las de lib/data/ (leads, conversión offline, concurrencia de clientes) tampoco se corrían.
const CARPETAS_PRUEBAS = [resolve('lib/db/__pruebas__'), resolve('lib/ops/__pruebas__'), resolve('lib/data/__pruebas__')];

function docker(args: string[], opciones: { silencioso?: boolean } = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', stdio: opciones.silencioso ? 'pipe' : ['ignore', 'pipe', 'pipe'] });
}

function esperarServidor(contenedor: string): boolean {
  for (let i = 0; i < 60; i++) {
    const r = docker(['exec', contenedor, 'psql', '-U', 'postgres', '-tAc', 'SELECT 1'], { silencioso: true });
    if (r.status === 0 && r.stdout.trim() === '1') {
      // El contenedor de postgres reinicia tras initdb: se confirma en dos sondeos seguidos.
      spawnSync('sleep', ['2']);
      const r2 = docker(['exec', contenedor, 'psql', '-U', 'postgres', '-tAc', 'SELECT 1'], { silencioso: true });
      if (r2.status === 0 && r2.stdout.trim() === '1') return true;
    }
    spawnSync('sleep', ['1']);
  }
  return false;
}

function levantarServidor(): { url: string; contenedor: string } | null {
  const contenedor = `veta-m0-${randomBytes(4).toString('hex')}`;
  const clave = randomBytes(16).toString('hex');
  const run = docker(['run', '-d', '--name', contenedor, '-e', `POSTGRES_PASSWORD=${clave}`, '-p', '127.0.0.1::5432', IMAGEN], { silencioso: true });
  if (run.status !== 0) {
    console.error(`❌ no se pudo levantar ${IMAGEN} con Docker: ${run.stderr.trim()}`);
    return null;
  }
  if (!esperarServidor(contenedor)) {
    docker(['rm', '-f', contenedor], { silencioso: true });
    console.error('❌ el Postgres de prueba no quedó listo a tiempo');
    return null;
  }
  const puerto = docker(['port', contenedor, '5432'], { silencioso: true }).stdout.split('\n')[0].trim().split(':').pop();
  if (!puerto) {
    docker(['rm', '-f', contenedor], { silencioso: true });
    console.error('❌ no se pudo leer el puerto del contenedor');
    return null;
  }
  return { url: `postgres://postgres:${clave}@127.0.0.1:${puerto}/postgres`, contenedor };
}

function main(): number {
  let url = process.env.PRUEBA_INT_DATABASE_URL;
  let contenedor: string | null = null;
  if (url) {
    console.log('🔗 usando PRUEBA_INT_DATABASE_URL (servidor de prueba del desarrollador)');
  } else {
    const servidor = levantarServidor();
    if (!servidor) return 1;
    url = servidor.url;
    contenedor = servidor.contenedor;
    console.log(`🐳 Postgres efímero ${IMAGEN} listo en 127.0.0.1 (contenedor ${contenedor})`);
  }

  let codigo = 0;
  try {
    const archivos = CARPETAS_PRUEBAS.flatMap((carpeta) =>
      readdirSync(carpeta)
        .filter((f) => f.endsWith('.integracion.ts'))
        .sort()
        .map((f) => join(carpeta, f)),
    );
    if (archivos.length === 0) {
      console.error('❌ no se encontró ninguna suite *.integracion.ts (revisar CARPETAS_PRUEBAS)');
      return 1;
    }
    for (const archivo of archivos) {
      console.log(`\n▶ ${archivo.split(/[\\/]/).pop()}`);
      const r = spawnSync('npx', ['tsx', archivo], {
        stdio: 'inherit',
        shell: true,
        env: { ...process.env, PRUEBA_INT_DATABASE_URL: url },
      });
      if (r.status !== 0) {
        codigo = r.status ?? 1;
        break;
      }
    }
  } finally {
    if (contenedor) docker(['rm', '-f', contenedor], { silencioso: true });
  }
  console.log(codigo === 0 ? '\n✅ pruebas de integración en verde' : '\n❌ pruebas de integración fallaron');
  return codigo;
}

process.exit(main());
