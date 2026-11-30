// Pruebas del ejecutor de migraciones con una conexión falsa. No abre ninguna base.
// Correr: npx tsx lib/db/migrador.test.ts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  construirMigraciones,
  esHostProduccion,
  hashConfirmacion,
  migrar,
  planificar,
  type ArchivoMigracion,
  type ConexionMigracion,
  type OpcionesMigrador,
} from './migrador';
import type { Veredicto } from './verificador-migraciones';

interface Registro {
  version: string;
  nombre: string;
  sha256: string;
}

/** Conexión falsa: registra cada sentencia y simula transacciones con commit/rollback. */
function falsaBase(registroInicial: Registro[] | null, fallaEn?: string) {
  const ops: { tipo: 'sql' | 'BEGIN' | 'COMMIT' | 'ROLLBACK'; texto?: string; soloLectura?: boolean }[] = [];
  const estado: { registro: Registro[] | null } = { registro: registroInicial };

  const nivel = (staged: Registro[] | null): ConexionMigracion => ({
    async consultar(texto, parametros) {
      ops.push({ tipo: 'sql', texto });
      if (texto.includes('to_regclass')) {
        return [{ existe: estado.registro !== null }];
      }
      if (texto.startsWith('SELECT version, sha256')) {
        return (estado.registro ?? []).map((r) => ({ version: r.version, sha256: r.sha256 }));
      }
      if (texto.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations')) {
        estado.registro = estado.registro ?? [];
        return [];
      }
      if (texto.startsWith('INSERT INTO schema_migrations')) {
        const [version, nombre, sha256] = parametros as string[];
        const fila = { version, nombre, sha256 };
        if (staged) staged.push(fila);
        else estado.registro = [...(estado.registro ?? []), fila];
        return [];
      }
      if (fallaEn && texto.includes(fallaEn)) {
        throw new Error(`fallo simulado en ${fallaEn}`);
      }
      return [];
    },
    async transaccion<T>(fn: (tx: ConexionMigracion) => Promise<T>, opciones?: { soloLectura?: boolean }) {
      ops.push({ tipo: 'BEGIN', soloLectura: opciones?.soloLectura });
      const buffer: Registro[] = [];
      try {
        const out = await fn(nivel(buffer));
        ops.push({ tipo: 'COMMIT' });
        if (buffer.length > 0) estado.registro = [...(estado.registro ?? []), ...buffer];
        return out;
      } catch (e) {
        ops.push({ tipo: 'ROLLBACK' });
        throw e;
      }
    },
  });

  return {
    ops,
    conexion: () => nivel(null),
    get registro() {
      return estado.registro;
    },
    /** Sentencias que cambian la base (todo menos las lecturas del propio ejecutor). */
    escrituras(): string[] {
      return ops
        .filter((o) => o.tipo === 'sql' && /^(CREATE|INSERT|ALTER|DROP|UPDATE|DELETE)/i.test(o.texto ?? ''))
        .map((o) => (o.texto ?? '').trim());
    },
  };
}

const sha = (t: string) => createHash('sha256').update(t).digest('hex');

const ARCHIVOS: ArchivoMigracion[] = construirMigraciones([
  { nombre: '0002_c.sql', contenido: 'CREATE TABLE "c" ("id" uuid);' },
  { nombre: '0000_a.sql', contenido: 'CREATE TABLE "a" ("id" uuid);' },
  { nombre: '0001_b.sql', contenido: 'CREATE TABLE "b" ("id" uuid);' },
  { nombre: 'LEEME.md', contenido: 'no es migración' },
]);

const COMPLETOS: Map<string, Veredicto> = new Map([
  ['0000_a', 'completo'],
  ['0001_b', 'completo'],
  ['0002_c', 'completo'],
]);

const sinLog = () => {};

const casos: [string, () => Promise<void> | void][] = [];
const caso = (nombre: string, fn: () => Promise<void> | void) => casos.push([nombre, fn]);

caso('construirMigraciones ordena por nombre, ignora no-.sql y calcula sha256 del contenido', () => {
  assert.deepEqual(
    ARCHIVOS.map((a) => a.version),
    ['0000_a', '0001_b', '0002_c'],
  );
  assert.equal(ARCHIVOS[0].sha256, sha('CREATE TABLE "a" ("id" uuid);'));
  assert.equal(ARCHIVOS[0].nombre, '0000_a.sql');
});

caso('planificar devuelve pendientes en orden y detecta discrepancias de sha256', () => {
  const plan = planificar(ARCHIVOS, [
    { version: '0000_a', sha256: ARCHIVOS[0].sha256 },
    { version: '0001_b', sha256: 'otro' },
    { version: 'fantasma', sha256: 'x' },
  ]);
  assert.deepEqual(plan.pendientes.map((a) => a.version), ['0002_c']);
  assert.deepEqual(plan.discrepancias.map((d) => d.version), ['0001_b']);
  assert.deepEqual(plan.huerfanas, ['fantasma']);
});

caso('hashConfirmacion depende del contenido y del orden de la lista', () => {
  const h = hashConfirmacion(ARCHIVOS);
  assert.equal(h, hashConfirmacion([...ARCHIVOS]), 'misma lista, mismo hash');
  assert.notEqual(h, hashConfirmacion(ARCHIVOS.slice(1)), 'quitar un archivo cambia el hash');
  assert.match(h, /^[0-9a-f]{64}$/);
});

caso('listar (default) no escribe ni crea la tabla de registro', async () => {
  const base = falsaBase(null);
  const logs: string[] = [];
  const r = await migrar(base.conexion(), ARCHIVOS, { modo: 'listar' }, (l) => logs.push(l));
  assert.equal(r.modo, 'listar');
  assert.deepEqual(r.pendientes, ['0000_a', '0001_b', '0002_c']);
  assert.deepEqual(base.escrituras(), [], 'no debe haber sentencias de escritura');
  assert.ok(base.ops.filter((o) => o.tipo === 'BEGIN').every((o) => o.soloLectura === true), 'lectura en transacción READ ONLY');
  assert.equal(base.registro, null, 'no se crea schema_migrations');
  assert.ok(logs.some((l) => l.includes('0001_b')));
});

caso('ejecutar sin --confirmar rechaza, imprime el hash y no ejecuta nada', async () => {
  const base = falsaBase([]);
  const logs: string[] = [];
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'ejecutar' }, (l) => logs.push(l)),
    /Falta --confirmar/,
  );
  assert.deepEqual(base.escrituras(), [], 'ninguna sentencia de los archivos');
  assert.ok(logs.some((l) => l.includes(hashConfirmacion(ARCHIVOS))), 'el hash correcto se imprimió');
  assert.ok(logs.some((l) => l.includes('CREATE TABLE "a"')), 'las sentencias se imprimieron antes de rechazar');
});

caso('ejecutar con un --confirmar que no coincide no escribe nada', async () => {
  const base = falsaBase([]);
  const opciones: OpcionesMigrador = { modo: 'ejecutar', confirmar: 'hash-incorrecto' };
  await assert.rejects(migrar(base.conexion(), ARCHIVOS, opciones, sinLog), /no coincide/);
  assert.deepEqual(base.escrituras(), []);
});

caso('ejecutar con confirmación correcta corre cada pendiente en orden, en su transacción, y registra el sha256', async () => {
  const base = falsaBase([]);
  const r = await migrar(base.conexion(), ARCHIVOS, { modo: 'ejecutar', confirmar: hashConfirmacion(ARCHIVOS) }, sinLog);
  assert.deepEqual(r.escritas, ['0000_a', '0001_b', '0002_c']);
  const begins = base.ops.filter((o) => o.tipo === 'BEGIN').length;
  const commits = base.ops.filter((o) => o.tipo === 'COMMIT').length;
  assert.equal(begins, 4, 'una lectura + una transacción por archivo');
  assert.equal(commits, 4);
  assert.deepEqual(
    base.registro?.map((f) => [f.version, f.sha256]),
    ARCHIVOS.map((a) => [a.version, a.sha256]),
  );
});

caso('ejecutar: si un archivo falla se revierte, no registra ese archivo y no sigue con los demás', async () => {
  const base = falsaBase([], 'CREATE TABLE "b"');
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'ejecutar', confirmar: hashConfirmacion(ARCHIVOS) }, sinLog),
    /fallo simulado/,
  );
  assert.deepEqual(base.registro?.map((f) => f.version), ['0000_a'], 'solo el primero queda registrado');
  assert.ok(base.ops.some((o) => o.tipo === 'ROLLBACK'), 'hubo rollback');
  assert.ok(!base.escrituras().some((e) => e.includes('CREATE TABLE "c"')), 'el tercero nunca se ejecuta');
});

caso('discrepancia de sha256 bloquea todo, en cualquier modo', async () => {
  const base = falsaBase([{ version: '0000_a', nombre: '0000_a.sql', sha256: 'distinto' }]);
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'ejecutar', confirmar: hashConfirmacion(ARCHIVOS) }, sinLog),
    /cambió/,
  );
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: ['0001_b'], veredictos: COMPLETOS, confirmar: 'x' }, sinLog),
    /cambió/,
  );
  assert.deepEqual(base.escrituras(), []);
});

caso('marcar sin --confirmar no escribe: imprime la lista y el hash, y falla', async () => {
  const base = falsaBase(null);
  const logs: string[] = [];
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: ['0000_a'], veredictos: COMPLETOS }, (l) => logs.push(l)),
    /Falta --confirmar/,
  );
  const lista = [ARCHIVOS[1]].slice(0, 0).concat(ARCHIVOS.filter((a) => a.version === '0000_a'));
  assert.ok(logs.some((l) => l.includes(hashConfirmacion(lista))), 'el hash de la lista se imprimió');
  assert.deepEqual(base.escrituras(), [], 'ninguna escritura, ni el registro');
  assert.equal(base.registro, null);
});

caso('marcar con --confirmar correcto registra solo las versiones pedidas, sin ejecutar su SQL', async () => {
  const base = falsaBase(null);
  const pedidas = ARCHIVOS.filter((a) => a.version === '0000_a' || a.version === '0001_b');
  const r = await migrar(
    base.conexion(),
    ARCHIVOS,
    { modo: 'marcar', versiones: ['0000_a', '0001_b'], veredictos: COMPLETOS, confirmar: hashConfirmacion(pedidas) },
    sinLog,
  );
  assert.equal(r.modo, 'marcar');
  assert.deepEqual(base.registro?.map((f) => f.version), ['0000_a', '0001_b']);
  const otras = base.escrituras().filter((e) => !e.includes('schema_migrations'));
  assert.deepEqual(otras, [], 'la única escritura permitida es el registro');
});

caso('marcar rechaza una versión cuyo veredicto no es completo, aunque el hash coincida', async () => {
  const base = falsaBase(null);
  const veredictos = new Map<string, Veredicto>([['0000_a', 'no_verificable']]);
  const pedidas = ARCHIVOS.filter((a) => a.version === '0000_a');
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: ['0000_a'], veredictos, confirmar: hashConfirmacion(pedidas) }, sinLog),
    /no completo/,
  );
  assert.deepEqual(base.escrituras(), []);
});

caso('marcar registra 0034_grupos_contenedores cuando su veredicto es completo (efecto de datos comprobado)', async () => {
  const archivos = construirMigraciones([{ nombre: '0034_grupos_contenedores.sql', contenido: 'SELECT 1;' }]);
  const veredictos = new Map<string, Veredicto>([['0034_grupos_contenedores', 'completo']]);
  const base = falsaBase(null);
  const r = await migrar(base.conexion(), archivos, { modo: 'marcar', versiones: ['0034_grupos_contenedores'], veredictos, confirmar: hashConfirmacion(archivos) }, sinLog);
  assert.deepEqual(r.escritas, ['0034_grupos_contenedores']);
  assert.deepEqual(base.registro?.map((f) => f.version), ['0034_grupos_contenedores']);
});

caso('marcar rechaza versiones inexistentes, ya registradas, o sin --version', async () => {
  const base = falsaBase([{ version: '0000_a', nombre: '0000_a.sql', sha256: ARCHIVOS[0].sha256 }]);
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: ['0000_a'], veredictos: COMPLETOS, confirmar: 'x' }, sinLog),
    /no está pendiente/,
  );
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: ['noexiste'], veredictos: COMPLETOS, confirmar: 'x' }, sinLog),
    /no está pendiente/,
  );
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { modo: 'marcar', versiones: [], veredictos: COMPLETOS }, sinLog),
    /necesita --version/,
  );
  assert.deepEqual(base.escrituras(), []);
});

caso('una versión registrada sin archivo en el repo solo se reporta', async () => {
  const base = falsaBase([{ version: 'vieja', nombre: 'vieja.sql', sha256: 'x' }]);
  const logs: string[] = [];
  const r = await migrar(base.conexion(), ARCHIVOS, { modo: 'listar' }, (l) => logs.push(l));
  assert.deepEqual(r.pendientes, ['0000_a', '0001_b', '0002_c']);
  assert.ok(logs.some((l) => l.includes('registrada sin archivo') && l.includes('vieja')));
});

caso('esHostProduccion reconoce el host de producción y trata una URL ilegible como producción', () => {
  assert.equal(esHostProduccion('postgres://u:p@ep-muddy-cherry-at5j2mz7-pooler.c-9.us-east-1.aws.neon.tech/db'), true);
  assert.equal(esHostProduccion('postgres://u:p@localhost:55432/prueba'), false);
  assert.equal(esHostProduccion('no es una url'), true);
});

caso('sha256Texto de texto y de bytes coincide', () => {
  const t = 'SELECT 1;';
  assert.equal(sha(t), createHash('sha256').update(Buffer.from(t, 'utf8')).digest('hex'));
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
