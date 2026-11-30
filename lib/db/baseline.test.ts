// Pruebas del conversor de volcado a línea base idempotente. Correr: npx tsx lib/db/baseline.test.ts
import assert from 'node:assert/strict';
import { convertirALineaBase } from './baseline';

const VOLCADO = `\\restrict abc
SET statement_timeout = 0;
SELECT pg_catalog.set_config('search_path', '', false);
-- Name: t; Type: TABLE; Schema: public; Owner: -
CREATE TYPE public.estado AS ENUM (
    'a',
    'b'
);
CREATE SEQUENCE public.t_id_seq
    AS integer
    START WITH 1;
CREATE TABLE public.t (
    id integer NOT NULL,
    nombre text
);
CREATE FUNCTION public.f() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RETURN NEW;
END;
$$;
CREATE TRIGGER veta_notify_trigger AFTER INSERT ON public.t FOR EACH ROW EXECUTE FUNCTION public.f();
CREATE UNIQUE INDEX t_nombre_idx ON public.t USING btree (nombre);
ALTER TABLE ONLY public.t
    ADD CONSTRAINT t_pkey PRIMARY KEY (id);
\\unrestrict abc
`;

const salida = convertirALineaBase(VOLCADO);
const casos: [string, () => void][] = [
  ['quita metacomandos, SET y set_config', () => {
    assert.doesNotMatch(salida, /\\restrict|\\unrestrict|^SET |set_config/m);
  }],
  ['CREATE TABLE / SEQUENCE / UNIQUE INDEX con IF NOT EXISTS', () => {
    assert.match(salida, /CREATE TABLE IF NOT EXISTS public\.t \(/);
    assert.match(salida, /CREATE SEQUENCE IF NOT EXISTS public\.t_id_seq/);
    assert.match(salida, /CREATE UNIQUE INDEX IF NOT EXISTS t_nombre_idx/);
  }],
  ['CREATE FUNCTION pasa a OR REPLACE y el cuerpo con $$ queda intacto', () => {
    assert.match(salida, /CREATE OR REPLACE FUNCTION public\.f\(\) RETURNS trigger/);
    assert.match(salida, /\$\$\nBEGIN\n  RETURN NEW;\nEND;\n\$\$/);
  }],
  ['CREATE TRIGGER pasa a OR REPLACE', () => {
    assert.match(salida, /CREATE OR REPLACE TRIGGER veta_notify_trigger/);
  }],
  ['CREATE TYPE y ADD CONSTRAINT quedan envueltos en DO que ignora duplicados', () => {
    assert.match(salida, /DO \$bl\$\nBEGIN\nCREATE TYPE public\.estado AS ENUM/);
    assert.match(salida, /EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;/);
    assert.match(salida, /DO \$bl\$\nBEGIN\nALTER TABLE ONLY public\.t\n\s+ADD CONSTRAINT t_pkey PRIMARY KEY \(id\);\nEXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;/);
  }],
  ['no deja sentencias de control de transacción', () => {
    assert.doesNotMatch(salida, /^(BEGIN|COMMIT);$/m); // END; de plpgsql dentro de la función es válido
  }],
];

let fallos = 0;
for (const [nombre, fn] of casos) {
  try {
    fn();
    console.log(`ok   ${nombre}`);
  } catch (e) {
    fallos++;
    console.log(`FAIL ${nombre}\n     ${e instanceof Error ? e.message : e}`);
  }
}
console.log(`\n${casos.length - fallos}/${casos.length} pruebas pasaron`);
if (fallos > 0) process.exit(1);
