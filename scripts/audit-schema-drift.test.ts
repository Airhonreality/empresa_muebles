// Pruebas de la auditoría de deriva con esquemas simulados. No abre ninguna base.
// Correr: npx tsx scripts/audit-schema-drift.test.ts

import assert from 'node:assert/strict';
import { pgTable, uuid, text, foreignKey } from 'drizzle-orm/pg-core';
import {
  claveEstructuraFk,
  codigoAccionBorrado,
  compararColumnasHuerfanas,
  compararForeignKeys,
  fksDeProduccion,
  fksDelSchema,
  HUERFANAS,
  truncarNombrePg,
  type FilaFkProduccion,
  type FkEstructura,
} from './audit-schema-drift';

// Esquema simulado: padres y un hijo con dos FKs (una a nivel de tabla, una con ON DELETE CASCADE).
const padre = pgTable('padre', { id: uuid().primaryKey().notNull() });
const otro = pgTable('otro', { id: uuid().primaryKey().notNull() });
const hijo = pgTable(
  'hijo',
  {
    id: uuid().primaryKey().notNull(),
    padreId: uuid('padre_id').notNull(),
    tipo: text('tipo'),
  },
  (t) => ({
    hijoPadreFk: foreignKey({
      columns: [t.padreId],
      foreignColumns: [padre.id],
      name: 'nombre_que_no_coincide_con_prod',
    }),
  }),
);

function fkProd(over: Partial<FilaFkProduccion> = {}): FilaFkProduccion {
  return {
    conname: 'hijo_padre_id_padre_id_fkey',
    tabla: 'hijo',
    cols: ['padre_id'],
    ref_tabla: 'padre',
    ref_cols: ['id'],
    on_delete: 'a',
    ...over,
  };
}

function fkEsquema(over: Partial<FkEstructura> = {}): FkEstructura {
  return { tabla: 'hijo', columnas: ['padre_id'], tablaRef: 'padre', columnasRef: ['id'], onDelete: 'a', nombre: 'x', ...over };
}

// 1) Nombre distinto, misma estructura: NO es discrepancia.
{
  const schemaFks = fksDelSchema([padre, otro, hijo]);
  assert.equal(schemaFks.length, 1);
  assert.equal(schemaFks[0].nombre, 'nombre_que_no_coincide_con_prod');
  const r = compararForeignKeys(schemaFks, fksDeProduccion([fkProd()]));
  assert.deepEqual(r.faltanEnProduccion, [], 'nombre distinto no debe contar como ausencia');
  assert.deepEqual(r.sobranEnProduccion, [], 'nombre distinto no debe contar como sobrante');
}

// 2) Mismo par de tablas y columnas, distinto ON DELETE: SÍ es discrepancia en ambos sentidos.
{
  const schemaFks = fksDelSchema([padre, otro, hijo]);
  const r = compararForeignKeys(schemaFks, fksDeProduccion([fkProd({ on_delete: 'c' })]));
  assert.equal(r.faltanEnProduccion.length, 1, 'la declarada (NO ACTION) no existe en producción (CASCADE)');
  assert.equal(r.sobranEnProduccion.length, 1, 'la de producción (CASCADE) no está declarada');
  assert.match(claveEstructuraFk(r.faltanEnProduccion[0]), /ON DELETE a$/);
  assert.match(claveEstructuraFk(r.sobranEnProduccion[0]), /ON DELETE c$/);
}

// 3) FK que apunta a otra tabla (caso eventos_conversion_offline.lead_id): discrepancia.
{
  const schemaFks = [fkEsquema({ tablaRef: 'hijo', columnasRef: ['id'] })];
  const r = compararForeignKeys(schemaFks, fksDeProduccion([fkProd()]));
  assert.equal(r.faltanEnProduccion.length, 1);
  assert.equal(r.sobranEnProduccion.length, 1);
}

// 4) Duplicado en producción no tapa una ausencia: schema 1, prod 2 idénticas -> 1 sobrante, 0 faltantes.
{
  const r = compararForeignKeys([fkEsquema()], fksDeProduccion([fkProd(), fkProd({ conname: 'duplicada' })]));
  assert.equal(r.faltanEnProduccion.length, 0);
  assert.equal(r.sobranEnProduccion.length, 1);
}

// 5) Nombres de más de 63 bytes se recortan como lo hace Postgres.
{
  const largo = 'espacio_variante_acabados_espacio_variante_id_espacio_variantes_id_fk_extra_largo';
  assert.ok(Buffer.byteLength(largo) > 63);
  assert.equal(Buffer.byteLength(truncarNombrePg(largo)), 63);
  assert.equal(truncarNombrePg('corto'), 'corto');
  const [f] = fksDeProduccion([fkProd({ conname: largo })]);
  assert.equal(f.nombre, truncarNombrePg(largo));
}

// 6) Acción de borrado: mapeo de Drizzle a códigos de Postgres.
{
  assert.equal(codigoAccionBorrado(undefined), 'a');
  assert.equal(codigoAccionBorrado('no action'), 'a');
  assert.equal(codigoAccionBorrado('cascade'), 'c');
  assert.equal(codigoAccionBorrado('set null'), 'n');
  assert.throws(() => codigoAccionBorrado('inventada'));
}

// 7) Columnas: una huérfana listada NO es discrepancia; una no listada SÍ lo es.
{
  const tablas = [{ name: 'proyectos', columnas: ['id', 'costos_operativos'] }];
  const prod = [
    { tabla: 'proyectos', columna: 'id' },
    { tabla: 'proyectos', columna: 'costos_operativos' },
    { tabla: 'proyectos', columna: 'costos_logisticos' },
  ];
  const listada = compararColumnasHuerfanas(tablas, prod, HUERFANAS);
  assert.deepEqual(listada.sinJustificar, []);
  assert.deepEqual(listada.documentadas, [{ tabla: 'proyectos', columna: 'costos_logisticos' }]);

  const sinLista = compararColumnasHuerfanas(tablas, prod, []);
  assert.deepEqual(sinLista.sinJustificar, [{ tabla: 'proyectos', columna: 'costos_logisticos' }]);
}

// 8) Entrada de la lista que ya no existe en producción se reporta como obsoleta.
{
  const r = compararColumnasHuerfanas(
    [{ name: 'proyectos', columnas: ['id'] }],
    [{ tabla: 'proyectos', columna: 'id' }],
    [{ tabla: 'proyectos', columna: 'costos_logisticos', motivo: 'm', fuente: 'f' }],
  );
  assert.deepEqual(r.obsoletas, [{ tabla: 'proyectos', columna: 'costos_logisticos' }]);
}

// 9) Cada huérfana documentada lleva motivo y fuente no vacíos.
for (const h of HUERFANAS) {
  assert.ok(h.motivo.trim().length > 0, `sin motivo: ${h.tabla}.${h.columna}`);
  assert.ok(h.fuente.trim().length > 0, `sin fuente: ${h.tabla}.${h.columna}`);
}

console.log('audit-schema-drift: todas las pruebas pasaron');
