// Pruebas del verificador de línea base con esquemas simulados. No abre ninguna base.
// Correr: npx tsx lib/db/verificador-migraciones.test.ts

import assert from 'node:assert/strict';
import {
  analizarMigracion,
  dividirSentencias,
  evaluarLineaBase,
  type Introspeccion,
} from './verificador-migraciones';

function intro(parcial: Partial<{
  tipos: string[];
  tablas: string[];
  columnas: Record<string, Record<string, boolean>>;
  restricciones: string[];
  indices: string[];
  funciones: string[];
  triggers: string[];
  secuencias: string[];
}> = {}): Introspeccion {
  const columnas = new Map<string, Map<string, boolean>>();
  for (const [t, cols] of Object.entries(parcial.columnas ?? {})) {
    columnas.set(t, new Map(Object.entries(cols)));
  }
  return {
    tipos: new Set(parcial.tipos ?? []),
    tablas: new Set(parcial.tablas ?? []),
    columnas,
    restricciones: new Set(parcial.restricciones ?? []),
    indices: new Set(parcial.indices ?? []),
    funciones: new Set(parcial.funciones ?? []),
    triggers: new Set(parcial.triggers ?? []),
    secuencias: new Set(parcial.secuencias ?? []),
  };
}

const casos: [string, () => void][] = [];
const caso = (nombre: string, fn: () => void) => casos.push([nombre, fn]);

const SQL_BASE = `
-- comentario con punto y coma; no debe partir nada
CREATE TYPE "public"."estado_x" AS ENUM('a', 'b');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"precio" numeric(12, 6) DEFAULT '0' NOT NULL,
	"etiqueta" text DEFAULT 'a,b;c',
	CONSTRAINT "items_etiqueta_unique" UNIQUE("etiqueta")
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "nota" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "items_idx" ON "items" USING btree ("nota");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "items" ADD CONSTRAINT "items_fk" FOREIGN KEY ("id") REFERENCES "public"."otra"("id");
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
`;

caso('analizarMigracion extrae tipo, tabla, columnas (sin partir numeric(12, 6)), restricciones, índice y bloque DO', () => {
  const a = analizarMigracion(SQL_BASE);
  const descripciones = a.requisitos.map((r) => r.descripcion);
  assert.ok(descripciones.includes('tipo estado_x'));
  assert.ok(descripciones.includes('tabla items'));
  assert.ok(descripciones.includes('columna items.id'));
  assert.ok(descripciones.includes('columna items.precio'));
  assert.ok(descripciones.includes('columna items.etiqueta'));
  assert.ok(descripciones.includes('restriccion items_etiqueta_unique'));
  assert.ok(descripciones.includes('columna items.nota'));
  assert.ok(descripciones.includes('indice items_idx'));
  assert.ok(descripciones.includes('restriccion items_fk'), 'dentro de DO');
  assert.deepEqual(a.noVerificables, [], 'nada de datos en este archivo');
});

caso('dividirSentencias respeta comentarios, comillas y bloques $$', () => {
  const partes = dividirSentencias(SQL_BASE);
  assert.equal(partes.filter((p) => p.startsWith('CREATE TABLE')).length, 1);
  assert.ok(partes.some((p) => p.startsWith('DO $$')), 'el DO es una sola sentencia');
});

caso('etiquetas de dólar con dígitos ($migr2$) se reconocen como bloque DO', () => {
  const sql = `DO $migr2$ BEGIN
 ALTER TABLE "t" ADD CONSTRAINT "t_c" UNIQUE("x");
EXCEPTION WHEN duplicate_object THEN null;
END $migr2$;`;
  const a = analizarMigracion(sql);
  assert.deepEqual(a.requisitos.map((r) => r.descripcion), ['restriccion t_c']);
  assert.deepEqual(a.noVerificables, []);
});

caso('sentencias de datos quedan como no verificables', () => {
  const a = analizarMigracion(`UPDATE "t" SET "x" = 1;\nINSERT INTO "t" ("x") VALUES (2);`);
  assert.equal(a.noVerificables.length, 2);
  assert.equal(a.requisitos.length, 0);
});

caso('completo: todos los objetos del archivo están en la base', () => {
  const r = evaluarLineaBase(
    [{ version: '0000_base', sql: SQL_BASE }],
    intro({
      tipos: ['estado_x'],
      tablas: ['items'],
      columnas: { items: { id: false, precio: false, etiqueta: true, nota: true } },
      restricciones: ['items_etiqueta_unique', 'items_fk'],
      indices: ['items_idx'],
    }),
  );
  assert.equal(r[0].veredicto, 'completo', r[0].razon);
  assert.deepEqual(r[0].faltantes, []);
});

caso('parcial: falta una columna vigente y se nombra', () => {
  const r = evaluarLineaBase(
    [{ version: '0000_base', sql: SQL_BASE }],
    intro({
      tipos: ['estado_x'],
      tablas: ['items'],
      columnas: { items: { id: false, precio: false, etiqueta: true } },
      restricciones: ['items_etiqueta_unique', 'items_fk'],
      indices: ['items_idx'],
    }),
  );
  assert.equal(r[0].veredicto, 'parcial');
  assert.deepEqual(r[0].faltantes, ['columna items.nota']);
});

caso('parcial: ningún objeto presente indica archivo no aplicado', () => {
  const r = evaluarLineaBase([{ version: '0000_base', sql: SQL_BASE }], intro());
  assert.equal(r[0].veredicto, 'parcial');
  assert.match(r[0].razon, /no parece aplicado/);
});

caso('un archivo posterior que elimina la columna reemplaza el requisito del anterior', () => {
  const archivos = [
    { version: '0001_crea', sql: 'ALTER TABLE "t" ADD COLUMN "vieja" text;' },
    { version: '0002_quita', sql: 'ALTER TABLE "t" DROP COLUMN "vieja";' },
  ];
  const r = evaluarLineaBase(archivos, intro({ tablas: ['t'], columnas: { t: {} } }));
  assert.equal(r[0].veredicto, 'no_verificable', 'su único objeto fue reemplazado');
  assert.deepEqual(r[0].superados, ['columna t.vieja']);
  assert.equal(r[1].veredicto, 'completo', r[1].razon);
});

caso('dentro del mismo archivo: quitar y volver a crear la columna cuenta como vigente (patrón 0002)', () => {
  const sql = `ALTER TABLE "pr" DROP CONSTRAINT "pr_fk";\nALTER TABLE "pr" DROP COLUMN "rol_id";\nALTER TABLE "pr" ADD COLUMN "rol_id" uuid NOT NULL;`;
  const r = evaluarLineaBase(
    [{ version: '0002', sql }],
    intro({ columnas: { pr: { rol_id: false } } }),
  );
  assert.equal(r[0].veredicto, 'completo', r[0].razon);
  assert.deepEqual(r[0].faltantes, []);
});

caso('nulabilidad: SET NOT NULL exige la columna no nulable', () => {
  const sql = `ALTER TABLE "t" ALTER COLUMN "x" SET NOT NULL;`;
  const bien = evaluarLineaBase([{ version: 'n', sql }], intro({ columnas: { t: { x: false } } }));
  const mal = evaluarLineaBase([{ version: 'n', sql }], intro({ columnas: { t: { x: true } } }));
  assert.equal(bien[0].veredicto, 'completo');
  assert.equal(mal[0].veredicto, 'parcial');
  assert.deepEqual(mal[0].faltantes, ['columna t.x SET NOT NULL']);
});

caso('archivo con INSERT y objetos presentes: no_verificable, no completo', () => {
  const sql = `CREATE TABLE IF NOT EXISTS "b" ("id" uuid);\nINSERT INTO "b" ("id") VALUES (gen_random_uuid());`;
  const r = evaluarLineaBase([{ version: 'd', sql }], intro({ tablas: ['b'], columnas: { b: { id: false } } }));
  assert.equal(r[0].veredicto, 'no_verificable');
  assert.equal(r[0].noVerificables.length, 1);
});

caso('triggers creados con EXECUTE format en un DO se verifican por cada tabla de la lista', () => {
  const sql = `DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['uno', 'dos']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS veta_notify_trigger ON %I; CREATE TRIGGER veta_notify_trigger AFTER INSERT ON %I FOR EACH ROW EXECUTE FUNCTION f();', tbl, tbl);
  END LOOP;
END $$;`;
  const r = evaluarLineaBase([{ version: 'trg', sql }], intro({ triggers: ['uno.veta_notify_trigger'] }));
  assert.equal(r[0].veredicto, 'parcial');
  assert.deepEqual(r[0].faltantes, ['trigger veta_notify_trigger en dos']);
});

caso('nombres mayores de 63 caracteres se comparan truncados, como Postgres', () => {
  const largo = 'restriccion_con_nombre_muy_largo_que_postgres_trunca_a_sesenta_y_tres_bytes_xx';
  const sql = `ALTER TABLE "t" ADD CONSTRAINT "${largo}" UNIQUE("x");`;
  const r = evaluarLineaBase([{ version: 'l', sql }], intro({ restricciones: [largo.slice(0, 63)] }));
  assert.equal(r[0].veredicto, 'completo', r[0].razon);
});

caso('DROP TABLE de un archivo verifica ausencia', () => {
  const sql = `DROP TABLE "vieja";`;
  const presente = evaluarLineaBase([{ version: 'd', sql }], intro({ tablas: ['vieja'] }));
  const ausente = evaluarLineaBase([{ version: 'd', sql }], intro({ tablas: [] }));
  assert.equal(presente[0].veredicto, 'parcial');
  assert.equal(ausente[0].veredicto, 'completo', 'la tabla ya no existe: la eliminación está aplicada');
});

caso('forma idempotente de la línea base: CREATE OR REPLACE TRIGGER, IF NOT EXISTS, DO $bl$ y secuencias', () => {
  const sql = `CREATE SEQUENCE IF NOT EXISTS public.sec_x AS integer START WITH 1;
ALTER SEQUENCE public.sec_x OWNED BY public.t.id;
DO $bl$
BEGIN
CREATE TYPE public.estado_x AS ENUM ('a','b');
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;
CREATE TABLE IF NOT EXISTS public.t ("id" uuid PRIMARY KEY NOT NULL, "nombre" text);
ALTER TABLE ONLY public.t ALTER COLUMN "nombre" SET DEFAULT 'x';
CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT ON public.t FOR EACH ROW EXECUTE FUNCTION public.f();`;
  const a = analizarMigracion(sql);
  assert.deepEqual(a.noVerificables, [], 'todo se reconoce');
  const i = intro({
    tipos: ['estado_x'],
    tablas: ['t'],
    columnas: { t: { id: false, nombre: true } },
    triggers: ['t.veta_notify_trigger'],
    secuencias: [],
  });
  const r = evaluarLineaBase([{ version: 'lb', sql }], i)[0];
  assert.equal(r.veredicto, 'parcial', 'falta la secuencia en la base');
  assert.ok(r.faltantes.some((f) => f.includes('sec_x')));
  const i2 = { ...i, secuencias: new Set(['sec_x']) };
  assert.equal(evaluarLineaBase([{ version: 'lb', sql }], i2)[0].veredicto, 'completo');
});

caso('efecto de datos comprobado: objetos presentes + INSERT pasa a completo; sin comprobación sigue no_verificable', () => {
  const sql = 'CREATE TABLE bancos_x (id int, nombre text);\nINSERT INTO bancos_x (nombre) VALUES (\'a\');';
  const i = intro({ tablas: ['bancos_x'], columnas: { bancos_x: { id: false, nombre: false } } });
  const archivos = [{ version: 'dat', sql }];
  assert.equal(evaluarLineaBase(archivos, i)[0].veredicto, 'no_verificable', 'sin comprobación no cambia');
  const sin = evaluarLineaBase(archivos, i, new Map([['dat', false]]))[0];
  assert.equal(sin.veredicto, 'no_verificable', 'comprobación fallida no cuenta como efecto');
  const con = evaluarLineaBase(archivos, i, new Map([['dat', true]]))[0];
  assert.equal(con.veredicto, 'completo');
  assert.deepEqual(con.noVerificables.length, 1, 'la sentencia sigue listada, solo se da por comprobada');
});

caso('efecto de datos no cubre una sentencia que no es de datos, ni objetos faltantes', () => {
  const conNoReconocida = 'CREATE TABLE t_y (id int);\nVACUUM t_y;';
  const i = intro({ tablas: ['t_y'], columnas: { t_y: { id: false } } });
  const r = evaluarLineaBase([{ version: 'nr', sql: conNoReconocida }], i, new Map([['nr', true]]))[0];
  assert.equal(r.veredicto, 'no_verificable', 'una sentencia no reconocida no se cubre con datos');
  const faltante = 'CREATE TABLE t_z (id int);\nINSERT INTO t_z (id) VALUES (1);';
  const r2 = evaluarLineaBase([{ version: 'fl', sql: faltante }], intro(), new Map([['fl', true]]))[0];
  assert.equal(r2.veredicto, 'parcial', 'un objeto faltante gana sobre la comprobación de datos');
});

function main() {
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
}

main();
