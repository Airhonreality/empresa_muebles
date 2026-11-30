// Convierte un volcado pg_dump --schema-only en la línea base idempotente (plan M0).
// Uso: npx tsx scripts/convertir-linea-base.ts <volcado.sql> <salida.sql>
// No conecta a ninguna base.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { convertirALineaBase } from '../lib/db/baseline';

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error('uso: convertir-linea-base.ts <volcado.sql> <salida.sql>');
  process.exit(1);
}
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, convertirALineaBase(readFileSync(entrada, 'utf8')));
console.log(`escrito ${salida}`);
