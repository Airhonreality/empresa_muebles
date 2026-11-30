// Pruebas del ejecutor de migraciones con una conexión falsa. No abre ninguna base.
// Correr: npx tsx lib/db/migrador.test.ts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  construirMigraciones,
  migrar,
  planificar,
  type ArchivoMigracion,
  type ConexionMigracion,
} from './migrador';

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

caso('modo por defecto solo lista: no escribe ni crea la tabla de registro', async () => {
  const base = falsaBase(null);
  const logs: string[] = [];
  const r = await migrar(base.conexion(), ARCHIVOS, {}, (l) => logs.push(l));
  assert.equal(r.modo, 'listar');
  assert.deepEqual(r.pendientes, ['0000_a', '0001_b', '0002_c']);
  assert.deepEqual(base.escrituras(), [], 'no debe haber sentencias de escritura');
  assert.ok(base.ops.filter((o) => o.tipo === 'BEGIN').every((o) => o.soloLectura === true), 'lectura en transacción READ ONLY');
  assert.equal(base.registro, null, 'no se crea schema_migrations');
  assert.ok(logs.some((l) => l.includes('0001_b')));
});

caso('aplicar ejecuta cada pendiente en orden, en su propia transacción, y registra el sha256', async () => {
  const base = falsaBase([]);
  const r = await migrar(base.conexion(), ARCHIVOS, { aplicar: true }, () => {});
  assert.deepEqual(r.ejecutadas, ['0000_a', '0001_b', '0002_c']);
  const begins = base.ops.filter((o) => o.tipo === 'BEGIN').length;
  const commits = base.ops.filter((o) => o.tipo === 'COMMIT').length;
  assert.equal(begins, 4, 'una lectura + una transacción por archivo');
  assert.equal(commits, 4);
  assert.deepEqual(
    base.registro?.map((f) => [f.version, f.sha256]),
    ARCHIVOS.map((a) => [a.version, a.sha256]),
  );
});

caso('si un archivo falla: se revierte, no registra ese archivo, no sigue con los demás', async () => {
  const base = falsaBase([], 'CREATE TABLE "b"');
  await assert.rejects(migrar(base.conexion(), ARCHIVOS, { aplicar: true }, () => {}), /fallo simulado/);
  assert.deepEqual(base.registro?.map((f) => f.version), ['0000_a'], 'solo el primero queda registrado');
  assert.ok(base.ops.some((o) => o.tipo === 'ROLLBACK'), 'hubo rollback');
  assert.ok(!base.escrituras().some((e) => e.includes('CREATE TABLE "c"')), 'el tercero nunca se ejecuta');
});

caso('discrepancia de sha256 bloquea todo: ninguna escritura', async () => {
  const base = falsaBase([{ version: '0000_a', nombre: '0000_a.sql', sha256: 'distinto' }]);
  await assert.rejects(migrar(base.conexion(), ARCHIVOS, { aplicar: true }, () => {}), /cambió/);
  assert.deepEqual(base.escrituras(), []);
});

caso('marcar registra solo las versiones pedidas, sin ejecutar su SQL', async () => {
  const base = falsaBase(null);
  const r = await migrar(base.conexion(), ARCHIVOS, { aplicar: true, marcarComoAplicadas: ['0000_a', '0001_b'] }, () => {});
  assert.equal(r.modo, 'marcar');
  assert.deepEqual(base.registro?.map((f) => f.version), ['0000_a', '0001_b']);
  assert.ok(!base.escrituras().some((e) => e.includes('CREATE TABLE') && !e.includes('schema_migrations')), 'el SQL de los archivos no se ejecuta');
  const otras = base.escrituras().filter((e) => !e.includes('schema_migrations'));
  assert.deepEqual(otras, [], 'la única escritura permitida es el registro');
});

caso('marcar rechaza versiones inexistentes o ya registradas antes de escribir', async () => {
  const base = falsaBase([{ version: '0000_a', nombre: '0000_a.sql', sha256: ARCHIVOS[0].sha256 }]);
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { aplicar: true, marcarComoAplicadas: ['0000_a'] }, () => {}),
    /no está pendiente/,
  );
  await assert.rejects(
    migrar(base.conexion(), ARCHIVOS, { aplicar: true, marcarComoAplicadas: ['noexiste'] }, () => {}),
    /no está pendiente/,
  );
  assert.deepEqual(base.escrituras(), []);
});

caso('una versión registrada sin archivo en el repo solo se reporta', async () => {
  const base = falsaBase([{ version: 'vieja', nombre: 'vieja.sql', sha256: 'x' }]);
  const logs: string[] = [];
  const r = await migrar(base.conexion(), ARCHIVOS, {}, (l) => logs.push(l));
  assert.deepEqual(r.pendientes, ['0000_a', '0001_b', '0002_c']);
  assert.ok(logs.some((l) => l.includes('registrada sin archivo') && l.includes('vieja')));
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
