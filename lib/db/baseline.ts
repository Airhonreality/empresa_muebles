// Conversión de un volcado de esquema (pg_dump --schema-only) a la línea base idempotente.
// Pura: recibe texto, devuelve texto. El volcado lo produce pg_dump contra producción en solo lectura.
//
// Reglas (cada una mantiene el SQL re-ejecutable sobre una base que ya lo tenga):
//   - se quitan metacomandos (`\restrict`, `\unrestrict`), `SET ...`, `set_config` y control de transacción
//     (la transacción la pone el migrador).
//   - CREATE TABLE / SEQUENCE / [UNIQUE] INDEX / SCHEMA  -> con IF NOT EXISTS.
//   - CREATE FUNCTION -> CREATE OR REPLACE FUNCTION.
//   - CREATE TRIGGER -> CREATE OR REPLACE TRIGGER.
//   - CREATE TYPE y ALTER TABLE ... ADD CONSTRAINT (no tienen IF NOT EXISTS): envueltos en un bloque DO
//     que ignora solo duplicate_object / duplicate_table (y, en ADD CONSTRAINT, invalid_table_definition
//     = segunda clave primaria).

import { dividirSentencias } from './verificador-migraciones';

const LINEAS_DESCARTABLES = /^(\\|SET\s|SELECT pg_catalog\.set_config)/;
const CONTROL_TRANSACCION = /^(BEGIN|COMMIT|END)$/i;

/** Envuelve la sentencia en un DO que ignora solo los errores de "ya existe". `clave primaria repetida` (42P16) se ignora solo en ADD CONSTRAINT. */
function envolverIgnorandoDuplicados(sentencia: string, conPrimaria = false): string {
  const codigos = conPrimaria ? 'duplicate_object OR duplicate_table OR invalid_table_definition' : 'duplicate_object OR duplicate_table';
  return `DO $bl$\nBEGIN\n${sentencia};\nEXCEPTION WHEN ${codigos} THEN NULL;\nEND $bl$;`;
}

export function convertirALineaBase(volcado: string): string {
  const limpio = volcado
    .split('\n')
    .filter((l) => !LINEAS_DESCARTABLES.test(l))
    .join('\n');

  const salida: string[] = [];
  for (const s of dividirSentencias(limpio)) {
    if (CONTROL_TRANSACCION.test(s)) continue;
    if (/^CREATE FUNCTION /.test(s)) {
      salida.push(`${s.replace(/^CREATE FUNCTION /, 'CREATE OR REPLACE FUNCTION ')};`);
    } else if (/^CREATE TRIGGER /.test(s)) {
      salida.push(`${s.replace(/^CREATE TRIGGER /, 'CREATE OR REPLACE TRIGGER ')};`);
    } else if (/^CREATE (TABLE|SEQUENCE|SCHEMA) /.test(s)) {
      salida.push(`${s.replace(/^CREATE (TABLE|SEQUENCE|SCHEMA) /, (_, k) => `CREATE ${k} IF NOT EXISTS `)};`);
    } else if (/^CREATE (UNIQUE )?INDEX /.test(s)) {
      salida.push(`${s.replace(/^CREATE (UNIQUE )?INDEX /, (m) => `${m}IF NOT EXISTS `)};`);
    } else if (/^CREATE TYPE /.test(s)) {
      salida.push(envolverIgnorandoDuplicados(s));
    } else if (/^ALTER TABLE [\s\S]*\sADD CONSTRAINT /.test(s)) {
      salida.push(envolverIgnorandoDuplicados(s, true));
    } else {
      salida.push(`${s};`);
    }
  }

  const cabecera = [
    '-- Línea base de producción (plan M0). Generada desde pg_dump --schema-only de la base',
    '-- de producción, en solo lectura. NO editar a mano: ver arnes/planes/evidencia/M0-baseline.md.',
    '-- Idempotente: CREATE ... IF NOT EXISTS, CREATE OR REPLACE, y bloques DO que ignoran duplicados.',
    '',
  ].join('\n');
  return cabecera + salida.join('\n\n') + '\n';
}
