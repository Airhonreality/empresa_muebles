// Prueba de integración del límite por IP (migración 0050) contra base efímera real.
// Correr: npm run test:integracion   (o PRUEBA_INT_DATABASE_URL=... npx tsx lib/db/__pruebas__/limite-formulario.integracion.ts)
import assert from 'node:assert/strict';
import postgres from 'postgres';
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera';

const SUITE = 'limiteformulario';
const SECRETO = 'placeholder-test-secret-de-32-caracteres-min';

async function main() {
  verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL);
  const base = await crearBaseEfimera(SUITE);
  const sql = postgres(base.url, { prepare: false, max: 1 });
  try {
    // El cliente de la app (lib/db/client) lee DATABASE_URL al importarse: apuntarlo a la base efímera.
    process.env.DATABASE_URL = base.url;
    process.env.SESSION_SECRET = SECRETO;
    const { registrarIntentoFormulario, LIMITE_FORMULARIO } = await import('@/lib/leads/limite-formulario');
    const ahora = new Date();

    // 1. Ventana: 5 envíos entran, el sexto se rechaza.
    const ipA = '190.10.10.10';
    for (let i = 1; i <= LIMITE_FORMULARIO.maxPorVentana; i++) {
      assert.equal(await registrarIntentoFormulario(ipA, ahora, SECRETO), true, `envío ${i} entra`);
    }
    assert.equal(await registrarIntentoFormulario(ipA, ahora, SECRETO), false, 'el sexto se rechaza');

    // 2. Otra IP no queda afectada por la primera.
    assert.equal(await registrarIntentoFormulario('190.20.20.20', ahora, SECRETO), true, 'IP distinta entra');

    // 3. Privacidad: la tabla guarda HMAC, nunca la IP en claro.
    const filas = await sql<{ ip_hash: string }[]>`SELECT ip_hash FROM limite_formulario_publico`;
    assert.ok(filas.length >= 2, 'hay filas registradas');
    assert.ok(filas.every((f) => f.ip_hash.length === 64), 'todas son HMAC de 64 caracteres');
    assert.ok(!filas.some((f) => f.ip_hash.includes(ipA)), 'la IP no aparece en claro');

    // 4. Tope diario: una IP con 20 envíos en otra ventana del día ya no entra.
    const ipD = '190.30.30.30';
    const hace2h = new Date(ahora.getTime() - 2 * 60 * 60 * 1000);
    const { createHmac } = await import('node:crypto');
    const hashD = createHmac('sha256', SECRETO).update(ipD).digest('hex');
    await sql`INSERT INTO limite_formulario_publico (ip_hash, ventana, cuenta) VALUES (${hashD}, ${hace2h.toISOString()}, ${LIMITE_FORMULARIO.maxPorDia})`;
    assert.equal(await registrarIntentoFormulario(ipD, ahora, SECRETO), false, 'con 20 del día, el siguiente se rechaza');

    // 5. Falla abierta: sin secreto no hay hash y el envío se permite.
    assert.equal(await registrarIntentoFormulario('190.40.40.40', ahora, undefined), true, 'sin secreto: falla abierta');

    console.log('ok   limite-formulario: ventana, privacidad, tope diario, falla abierta');
  } finally {
    await sql.end();
    await base.destruir();
    console.log(`base ${base.nombre} destruida`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
