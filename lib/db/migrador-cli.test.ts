// Pruebas del CLI del migrador: lectura de argumentos y rechazo de producción antes de conectar.
// Correr: npx tsx lib/db/migrador-cli.test.ts

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { leerArgumentosMigrador } from './migrador-cli';

const casos: [string, () => void | Promise<void>][] = [];
const caso = (nombre: string, fn: () => void | Promise<void>) => casos.push([nombre, fn]);

caso('sin banderas el modo es listar', () => {
  assert.equal(leerArgumentosMigrador([]).modo, 'listar');
});

caso('por defecto las carpetas son baseline/ y nuevas/ (sin la raíz histórica), y --dir es repetible', () => {
  assert.deepEqual(leerArgumentosMigrador([]).dirs, ['drizzle/v3/baseline', 'drizzle/v3/nuevas']);
  const a = leerArgumentosMigrador(['--dir', 'x', '--dir', 'y']);
  assert.deepEqual(a.dirs, ['x', 'y']);
});

caso('--marcar exige --version y no se combina con --ejecutar-sql', () => {
  assert.throws(() => leerArgumentosMigrador(['--marcar']), /exige --version/);
  assert.throws(() => leerArgumentosMigrador(['--marcar', '--ejecutar-sql', '--version', 'x']), /excluyentes/);
  const a = leerArgumentosMigrador(['--marcar', '--version', 'v1,v2', '--confirmar', 'h']);
  assert.equal(a.modo, 'marcar');
  assert.deepEqual(a.versiones, ['v1', 'v2']);
  assert.equal(a.confirmar, 'h');
});

caso('--version sin --marcar y --permitir-produccion sin --ejecutar-sql se rechazan', () => {
  assert.throws(() => leerArgumentosMigrador(['--version', 'v1']), /solo aplica con --marcar/);
  assert.throws(() => leerArgumentosMigrador(['--permitir-produccion']), /solo aplica con --ejecutar-sql/);
});

caso('--confirmar sin modo de escritura y argumentos desconocidos se rechazan', () => {
  assert.throws(() => leerArgumentosMigrador(['--confirmar', 'h']), /solo aplica/);
  assert.throws(() => leerArgumentosMigrador(['--aplicar']), /desconocido/);
});

caso('--ejecutar-sql contra un host de producción sale con 1 antes de conectar (subproceso real)', () => {
  // El host no resuelve: si el CLI intentara conectar, el error sería de red, no el rechazo.
  const r = spawnSync('npx', ['tsx', 'scripts/migrar.ts', '--url-var', 'PRUEBA_CLI_PROD', '--ejecutar-sql', '--confirmar', 'x'], {
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, PRUEBA_CLI_PROD: 'postgres://u:p@ep-muddy-cherry-prueba.invalid:5432/db' },
  });
  const salida = `${r.stdout}${r.stderr}`;
  assert.equal(r.status, 1);
  assert.match(salida, /Rechazado: el modo ejecutar no corre contra producción/);
  assert.doesNotMatch(salida, /ENOTFOUND|getaddrinfo|ECONNREFUSED/, 'no intentó conectar');
  assert.doesNotMatch(salida, /u:p@/, 'no imprime la URL');
});

async function main() {
  let fallos = 0;
  for (const [nombre, fn] of casos) {
    try {
      await fn();
      console.log(`ok   ${nombre}`);
    } catch (e) {
      fallos++;
      console.log(`FAIL ${nombre}\n     ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`\n${casos.length - fallos}/${casos.length} pruebas pasaron`);
  if (fallos > 0) process.exit(1);
}

main();
