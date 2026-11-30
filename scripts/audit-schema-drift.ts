import { config } from 'dotenv';
config({ path: '.env.local' });
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as schema from '../lib/db/schema';
import postgres from 'postgres';

// Auditoría de SOLO LECTURA: compara lib/db/schema.ts con una rama de Neon y reporta
// tablas/columnas/constraints que el código espera y la base no tiene (o viceversa).
// Uso: npx tsx scripts/audit-schema-drift.ts [ENV_VAR] (default DATABASE_URL)
//
// Criterio de claves foráneas (decisión del director, DT-07): una FK está "presente" si existe
// en producción con la MISMA estructura: tabla, columnas, tabla referenciada, columnas referenciadas
// y ON DELETE. El nombre NO cuenta (se informa, nunca decide).
//
// Columnas que existen en producción sin uso en el código: se listan en HUERFANAS con motivo y
// fuente. No se borran. Cualquier otra columna de más en producción es discrepancia.
//
// Las funciones de comparación son puras (no abren conexión) y las prueba
// scripts/audit-schema-drift.test.ts. Este archivo solo ejecuta la auditoría cuando se corre directo.

/** Límite de identificadores de Postgres (NAMEDATALEN - 1). Los nombres más largos se recortan. */
export const LIMITE_NOMBRE_PG_BYTES = 63;

export function truncarNombrePg(nombre: string): string {
  const bytes = Buffer.from(nombre, 'utf8');
  return bytes.length <= LIMITE_NOMBRE_PG_BYTES ? nombre : bytes.subarray(0, LIMITE_NOMBRE_PG_BYTES).toString('utf8');
}

/** Código de acción de `pg_constraint.confdeltype` para cada acción de Drizzle. */
const CODIGO_ACCION_BORRADO: Record<string, string> = {
  'no action': 'a',
  restrict: 'r',
  cascade: 'c',
  'set null': 'n',
  'set default': 'd',
};

export function codigoAccionBorrado(accion: string | undefined): string {
  const codigo = CODIGO_ACCION_BORRADO[accion ?? 'no action'];
  if (!codigo) throw new Error(`acción de borrado desconocida: ${accion}`);
  return codigo;
}

export interface FkEstructura {
  tabla: string;
  columnas: string[];
  tablaRef: string;
  columnasRef: string[];
  /** Código de Postgres: a, r, c, n, d. */
  onDelete: string;
  /** Solo informativo: el nombre no cuenta para la comparación. */
  nombre: string;
}

export function claveEstructuraFk(f: FkEstructura): string {
  return `${f.tabla}(${f.columnas.join(',')})->${f.tablaRef}(${f.columnasRef.join(',')}) ON DELETE ${f.onDelete}`;
}

/** Filas de la consulta de FKs sobre producción (pg_constraint, contype = 'f'). */
export interface FilaFkProduccion {
  conname: string;
  tabla: string;
  cols: string[];
  ref_tabla: string;
  ref_cols: string[];
  on_delete: string;
}

export function fksDeProduccion(filas: FilaFkProduccion[]): FkEstructura[] {
  return filas.map((r) => ({
    tabla: r.tabla,
    columnas: r.cols,
    tablaRef: r.ref_tabla,
    columnasRef: r.ref_cols,
    onDelete: r.on_delete,
    nombre: truncarNombrePg(r.conname),
  }));
}

/** Extrae las FKs declaradas en las tablas de Drizzle (incluye las declaradas a nivel de columna con .references()). */
export function fksDelSchema(tablas: PgTable[]): FkEstructura[] {
  const salida: FkEstructura[] = [];
  for (const t of tablas) {
    const cfg = getTableConfig(t);
    for (const fk of cfg.foreignKeys) {
      const ref = fk.reference();
      salida.push({
        tabla: cfg.name,
        columnas: ref.columns.map((c) => c.name),
        tablaRef: getTableConfig(ref.foreignTable).name,
        columnasRef: ref.foreignColumns.map((c) => c.name),
        onDelete: codigoAccionBorrado(fk.onDelete),
        nombre: truncarNombrePg(fk.getName()),
      });
    }
  }
  return salida;
}

export interface ResultadoFk {
  /** Declaradas en el schema y ausentes en producción (con esa estructura). */
  faltanEnProduccion: FkEstructura[];
  /** Presentes en producción y no declaradas en el schema. */
  sobranEnProduccion: FkEstructura[];
}

/** Elementos de `a` que no tienen pareja en `b` (comparación multiconjunto: un duplicado no tapa una ausencia). */
function sobrantes(a: FkEstructura[], b: FkEstructura[]): FkEstructura[] {
  const restante = new Map<string, number>();
  for (const f of b) {
    const k = claveEstructuraFk(f);
    restante.set(k, (restante.get(k) ?? 0) + 1);
  }
  const salida: FkEstructura[] = [];
  for (const f of a) {
    const k = claveEstructuraFk(f);
    const r = restante.get(k) ?? 0;
    if (r > 0) restante.set(k, r - 1);
    else salida.push(f);
  }
  return salida;
}

export function compararForeignKeys(schemaFks: FkEstructura[], prodFks: FkEstructura[]): ResultadoFk {
  return {
    faltanEnProduccion: sobrantes(schemaFks, prodFks),
    sobranEnProduccion: sobrantes(prodFks, schemaFks),
  };
}

export interface HuerfanaDocumentada {
  tabla: string;
  columna: string;
  motivo: string;
  fuente: string;
}

/**
 * Columnas que existen en producción y no tienen uso en el código. Se conservan (no se borran).
 * Cada entrada se verificó contra el código antes de listarla; si una vuelve a usarse, sale de aquí.
 */
export const HUERFANAS: HuerfanaDocumentada[] = [
  {
    tabla: 'proyectos',
    columna: 'costos_logisticos',
    motivo: 'consolidada en costos_operativos (2026-09-11); sin uso en el código',
    fuente: 'lib/db/schema.ts, comentario del campo costosOperativos (proyectos)',
  },
  {
    tabla: 'espacio_variantes',
    columna: 'descripcion',
    motivo: 'la descripción del espacio vive en contenedores_descriptivos (Fase 2, 2026-10-29); el código no lee esta columna',
    fuente: 'lib/data/drizzle-impl.ts (comentario Fase 2); lib/data/actions/core.ts (upsert de contenedor descriptivo)',
  },
  {
    tabla: 'espacio_variantes',
    columna: 'fotosEspacio',
    motivo: 'las fotos del espacio viven en contenedores_descriptivos; el código no lee esta columna',
    fuente: 'lib/data/actions/core.ts (fotosEspacio se guarda en contenedoresDescriptivos); lib/db/schema.ts comentario de espacioVariantes',
  },
  {
    tabla: 'espacio_variantes',
    columna: 'fotosDisenio',
    motivo: 'las fotos de diseño viven en contenedores_descriptivos; el código no lee esta columna',
    fuente: 'lib/data/actions/core.ts (fotosDisenio se guarda en contenedoresDescriptivos); lib/db/schema.ts comentario de espacioVariantes',
  },
  {
    tabla: 'espacio_variantes',
    columna: 'fotosReferencia',
    motivo: 'las fotos de referencia viven en contenedores_descriptivos; el código no lee esta columna',
    fuente: 'lib/data/actions/core.ts (fotosReferencia se guarda en contenedoresDescriptivos); lib/db/schema.ts comentario de espacioVariantes',
  },
  {
    tabla: 'espacios_artefactos',
    columna: 'foto_url',
    motivo: 'reemplazada por foto_urls (0018, con backfill); el código solo usa fotoUrls',
    fuente: 'drizzle/v3/0018_artefactos_fotos_archivos_descripcion.sql; grep de fotoUrl/foto_url en lib, app y components (sin uso para espacios_artefactos)',
  },
];

export function huerfanasDocumentadas(): HuerfanaDocumentada[] {
  return HUERFANAS;
}

export interface ResultadoColumnas {
  /** Columnas de producción en tablas del schema que no están declaradas ni documentadas como huérfanas. */
  sinJustificar: { tabla: string; columna: string }[];
  /** Columnas de producción documentadas como huérfanas. */
  documentadas: { tabla: string; columna: string }[];
  /** Entradas de HUERFANAS que ya no existen en producción (la lista quedó vieja). */
  obsoletas: { tabla: string; columna: string }[];
}

export function compararColumnasHuerfanas(
  tablasSchema: { name: string; columnas: string[] }[],
  columnasProduccion: { tabla: string; columna: string }[],
  huerfanas: HuerfanaDocumentada[] = HUERFANAS,
): ResultadoColumnas {
  const sinJustificar: ResultadoColumnas['sinJustificar'] = [];
  const documentadas: ResultadoColumnas['documentadas'] = [];
  const claveHuerfana = (t: string, c: string) => `${t}.${c}`;
  const huerfanasSet = new Set(huerfanas.map((h) => claveHuerfana(h.tabla, h.columna)));
  const existentes = new Set<string>();
  for (const t of tablasSchema) {
    const declaradas = new Set(t.columnas);
    for (const { tabla, columna } of columnasProduccion) {
      if (tabla !== t.name || declaradas.has(columna)) continue;
      existentes.add(claveHuerfana(tabla, columna));
      if (huerfanasSet.has(claveHuerfana(tabla, columna))) documentadas.push({ tabla, columna });
      else sinJustificar.push({ tabla, columna });
    }
  }
  const obsoletas = huerfanas
    .filter((h) => !existentes.has(claveHuerfana(h.tabla, h.columna)))
    .map((h) => ({ tabla: h.tabla, columna: h.columna }));
  return { sinJustificar, documentadas, obsoletas };
}

async function auditar(urlVar: string) {
  const url = process.env[urlVar];
  if (!url) {
    console.error(`❌ ${urlVar} no está definida en .env.local`);
    process.exit(1);
  }
  const tablas = Object.entries(schema)
    .filter(([, v]) => v instanceof PgTable)
    .map(([key, v]) => {
      const cfg = getTableConfig(v as PgTable);
      return {
        key,
        name: cfg.name,
        columns: cfg.columns.map((c) => ({
          name: c.name,
          sqlType: c.getSQLType(),
          notNull: c.notNull,
          hasDefault: c.hasDefault,
        })),
        uniques: cfg.uniqueConstraints.map((u) => u.getName() ?? '').filter((n) => n.length > 0),
        checks: cfg.checks.map((c) => c.name),
        indexes: cfg.indexes.map((i) => i.config.name ?? ''),
      };
    });
  const tablasDrizzle = Object.values(schema).filter((v) => v instanceof PgTable) as unknown as PgTable[];
  const schemaFks = fksDelSchema(tablasDrizzle);

  const sql = postgres(url as string, { prepare: false, max: 1 });
  try {
    const dbCols = (await sql`
      select table_name, column_name, data_type, udt_name, is_nullable, column_default
      from information_schema.columns where table_schema = 'public'
    `) as unknown as Array<{ table_name: string; column_name: string }>;
    const dbTables = new Set(dbCols.map((r) => r.table_name));
    const dbConstraints = new Set(
      ((await sql`select conname from pg_constraint`) as unknown as Array<{ conname: string }>).map((r) => r.conname),
    );
    const filasFk = (await sql`
      select c.conname, c.conrelid::regclass::text as tabla,
        array(select a.attname from unnest(c.conkey) k join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k order by array_position(c.conkey, k)) as cols,
        c.confrelid::regclass::text as ref_tabla,
        array(select a.attname from unnest(c.confkey) k join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k order by array_position(c.confkey, k)) as ref_cols,
        c.confdeltype as on_delete
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where n.nspname = 'public' and c.contype = 'f'
    `) as unknown as FilaFkProduccion[];
    const dbIndexes = new Set(
      ((await sql`select indexname from pg_indexes where schemaname = 'public'`) as unknown as Array<{ indexname: string }>).map((r) => r.indexname),
    );
    const dbEnums = new Map<string, string[]>();
    const enumRows = (await sql`
      select t.typname, e.enumlabel from pg_type t join pg_enum e on e.enumtypid = t.oid order by e.enumsortorder
    `) as unknown as Array<{ typname: string; enumlabel: string }>;
    for (const r of enumRows) dbEnums.set(r.typname, [...(dbEnums.get(r.typname) ?? []), r.enumlabel]);

    const porTabla = new Map<string, Array<{ column_name: string }>>();
    for (const c of dbCols) porTabla.set(c.table_name, [...(porTabla.get(c.table_name) ?? []), c]);

    let faltantes = 0;
    const noEnSchema: string[] = [];
    console.log(`\n🔗 ${urlVar} → ${new URL(url as string).host}`);
    console.log(`🧱 ${tablas.length} tablas declaradas en schema.ts dentro de ${dbTables.size} tablas existentes\n`);

    for (const t of tablas) {
      const reales = porTabla.get(t.name);
      if (!reales) {
        faltantes++;
        console.log(`❌ TABLA FALTANTE: ${t.name} (${t.key})`);
        for (const c of t.columns) console.log(`     + ${c.name} ${c.sqlType}${c.notNull ? ' NOT NULL' : ''}${c.hasDefault ? ' DEFAULT' : ''}`);
        continue;
      }
      const nombresReales = new Set(reales.map((r) => r.column_name));
      const faltanCols = t.columns.filter((c) => !nombresReales.has(c.name));
      const faltanCons = [
        ...t.uniques.filter((n) => !dbConstraints.has(truncarNombrePg(n))),
        ...t.checks.filter((n) => !dbConstraints.has(truncarNombrePg(n))),
      ];
      const faltanIdx = t.indexes.filter((n) => n && !dbIndexes.has(truncarNombrePg(n)));
      if (faltanCols.length === 0 && faltanCons.length === 0 && faltanIdx.length === 0) continue;

      console.log(`⚠️  ${t.name}`);
      for (const c of faltanCols) console.log(`     + columna ${c.name} ${c.sqlType}${c.notNull ? ' NOT NULL' : ''}${c.hasDefault ? ' DEFAULT' : ''}`);
      if (faltanCons.length) console.log(`     + constraint: ${faltanCons.join(', ')}`);
      if (faltanIdx.length) console.log(`     + index: ${faltanIdx.join(', ')}`);
      faltantes += faltanCols.length + faltanCons.length + faltanIdx.length;
    }

    for (const t of dbTables) {
      if (!tablas.some((x) => x.name === t)) noEnSchema.push(t);
    }
    if (noEnSchema.length) console.log(`\nℹ️  tablas en DB sin declaración en schema.ts (no rompen nada): ${noEnSchema.join(', ')}`);

    // Claves foráneas: comparación por estructura (ver cabecera).
    const fkProd = fksDeProduccion(filasFk);
    const fk = compararForeignKeys(schemaFks, fkProd);
    console.log(`\n🔑 claves foráneas: schema ${schemaFks.length} · producción ${fkProd.length}`);
    for (const f of fk.faltanEnProduccion) {
      console.log(`❌ FK declarada y ausente en producción (estructura): ${claveEstructuraFk(f)}  [nombre schema: ${f.nombre}]`);
    }
    for (const f of fk.sobranEnProduccion) {
      console.log(`❌ FK en producción sin declaración en schema (estructura): ${claveEstructuraFk(f)}  [nombre prod: ${f.nombre}]`);
    }
    faltantes += fk.faltanEnProduccion.length + fk.sobranEnProduccion.length;

    // Columnas de producción que el schema no declara: huérfanas documentadas o discrepancia.
    const colsProd = dbCols.map((c) => ({ tabla: c.table_name, columna: c.column_name }));
    const huerf = compararColumnasHuerfanas(
      tablas.map((t) => ({ name: t.name, columnas: t.columns.map((c) => c.name) })),
      colsProd,
    );
    for (const c of huerf.sinJustificar) console.log(`❌ columna en producción no declarada en schema: ${c.tabla}.${c.columna}`);
    for (const c of huerf.documentadas) console.log(`ℹ️  huérfana documentada: ${c.tabla}.${c.columna}`);
    for (const c of huerf.obsoletas) console.log(`⚠️  entrada de HUERFANAS ya no existe en producción: ${c.tabla}.${c.columna}`);
    faltantes += huerf.sinJustificar.length;

    for (const [nombre, etiqueta] of Object.entries(schema)) {
      if (nombre.startsWith('estado') || nombre.startsWith('tipo') || nombre.startsWith('rol') || nombre.startsWith('linea')) {
        const e = etiqueta as unknown as { enumName?: string; enumValues?: string[] };
        if (!e?.enumName) continue;
        const reales = dbEnums.get(e.enumName) ?? [];
        const faltan = (e.enumValues ?? []).filter((v) => !reales.includes(v));
        if (!reales.length) {
          console.log(`❌ ENUM FALTANTE: ${e.enumName} (${e.enumValues?.length} valores)`);
          faltantes++;
        } else if (faltan.length) {
          console.log(`⚠️  ENUM ${e.enumName} sin valores: ${faltan.join(', ')}`);
          faltantes++;
        }
      }
    }

    console.log(`\n📊 faltantes detectados: ${faltantes}`);
    console.log(`📊 huérfanas documentadas: ${huerf.documentadas.length}`);
  } finally {
    await sql.end();
  }
}

const esEjecucionDirecta = /audit-schema-drift\.ts$/.test(process.argv[1] ?? '');
if (esEjecucionDirecta) {
  auditar(process.argv[2] ?? 'DATABASE_URL').catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
