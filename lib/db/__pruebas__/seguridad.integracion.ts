// Prueba de seguridad (plan M0): la URL de prueba no contiene el host de producción; si lo contiene, la suite aborta.
// Correr: npx tsx lib/db/__pruebas__/seguridad.integracion.ts  (con PRUEBA_INT_DATABASE_URL del servidor de prueba)

import assert from 'node:assert/strict';
import { verificarUrlSegura } from './base-efimera';

function main() {
  // 1) La URL de la suite no es producción.
  const usada = verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL);
  assert.ok(!usada.includes('ep-muddy-cherry'), 'la URL de prueba no contiene el host de producción');
  console.log('ok   URL de prueba sin host de producción');

  // 2) Una URL de producción hace abortar (sin conectar).
  const prod = 'postgres://u:p@ep-muddy-cherry-x.c-9.us-east-1.aws.neon.tech/db';
  assert.throws(() => verificarUrlSegura(prod), /ABORTADO/);
  console.log('ok   URL de producción rechazada');

  // 3) Ausencia de la variable también aborta.
  assert.throws(() => verificarUrlSegura(undefined), /no está definida/);
  console.log('ok   ausencia de la variable rechazada');
}

try {
  main();
} catch (e) {
  console.error('FAIL seguridad\n', e instanceof Error ? e.message : e);
  process.exit(1);
}
