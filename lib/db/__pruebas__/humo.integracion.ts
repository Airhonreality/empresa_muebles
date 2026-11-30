// Prueba de humo (plan M0): cliente con marca -> buscar -> actualizar -> borrar, con consulta real en cada paso.
// Correr: npm run test:integracion   (o PRUEBA_INT_DATABASE_URL=... npx tsx lib/db/__pruebas__/humo.integracion.ts)

import assert from 'node:assert/strict';
import postgres from 'postgres';
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera';
import { Fixtures } from './fixtures';

const SUITE = 'humo';

async function main() {
  verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL);
  const base = await crearBaseEfimera(SUITE);
  const sql = postgres(base.url, { prepare: false, max: 1 });
  const fx = new Fixtures(sql, SUITE);
  try {
    const id = await fx.crearCliente('cliente-humo');
    console.log(`creado ${id}`);

    const [buscado] = await sql<{ id: string; nombre: string }[]>`
      SELECT id, nombre FROM clientes WHERE nombre LIKE ${fx.nombre('%')} AND id = ${id}`;
    assert.equal(buscado?.id, id, 'la búsqueda por marca encuentra el cliente');
    assert.equal(buscado.nombre, fx.nombre('cliente-humo'));

    await sql`UPDATE clientes SET telefono = '300-PRUEBA' WHERE id = ${id}`;
    const [actualizado] = await sql<{ telefono: string | null }[]>`SELECT telefono FROM clientes WHERE id = ${id}`;
    assert.equal(actualizado.telefono, '300-PRUEBA', 'la actualización queda persistida');

    const borrados = await fx.limpiar();
    assert.equal(borrados, 1);
    const [restante] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE id = ${id}`;
    assert.equal(restante.n, 0, 'tras borrar no queda la fila');
    console.log('ok   humo: crear, buscar, actualizar, borrar');
  } finally {
    await sql.end();
    await base.destruir();
    console.log(`base ${base.nombre} destruida`);
  }
}

main().catch((e) => {
  console.error('FAIL humo\n', e instanceof Error ? e.message : e);
  process.exit(1);
});
