// Ejecutor de migraciones SQL (plan maestro F1, decisión D-B).
//
// - Lee drizzle/v3/*.sql en orden de nombre y calcula el sha256 de cada archivo.
// - Lleva el registro en la tabla `schema_migrations` (creada aquí, nunca tocada por Drizzle).
// - Por defecto solo LISTA pendientes: no escribe nada. Escribir exige `aplicar: true`.
// - Cada archivo corre en su propia transacción; si falla, se revierte y se detiene.
// - NO renumera archivos y NO toca el journal de Drizzle.
//
// Este módulo no abre conexiones: recibe una `ConexionMigracion`. La implementación real
// (postgres.js) vive en scripts/migrar.ts, así los tests no necesitan base de datos.

import { createHash } from 'node:crypto';

export interface ArchivoMigracion {
  /** Nombre del archivo sin extensión, p. ej. `0034_grupos_contenedores`. Clave de `schema_migrations.version`. */
  version: string;
  /** Nombre del archivo con extensión. */
  nombre: string;
  sql: string;
  sha256: string;
}

export interface ConexionMigracion {
  consultar(texto: string, parametros?: readonly unknown[]): Promise<Record<string, unknown>[]>;
  transaccion<T>(fn: (tx: ConexionMigracion) => Promise<T>, opciones?: { soloLectura?: boolean }): Promise<T>;
}

export const DDL_REGISTRO = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  nombre text NOT NULL,
  sha256 text NOT NULL,
  aplicado_en timestamptz NOT NULL DEFAULT now()
)`;

export function sha256Texto(contenido: string | Uint8Array): string {
  return createHash('sha256').update(contenido).digest('hex');
}

/** Construye la lista ordenada por nombre a partir de (nombre, contenido). Pura: sin disco. */
export function construirMigraciones(entradas: { nombre: string; contenido: string | Uint8Array }[]): ArchivoMigracion[] {
  return entradas
    .filter((e) => e.nombre.endsWith('.sql'))
    .slice()
    .sort((a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0))
    .map((e) => {
      const version = e.nombre.replace(/\.sql$/, '');
      const sql = typeof e.contenido === 'string' ? e.contenido : Buffer.from(e.contenido).toString('utf8');
      return { version, nombre: e.nombre, sql, sha256: sha256Texto(e.contenido) };
    });
}

export interface AplicadaRegistrada {
  version: string;
  sha256: string;
}

export interface PlanMigraciones {
  /** Archivos del repo que no están en el registro, en orden. */
  pendientes: ArchivoMigracion[];
  /** Versiones en el registro cuyo sha256 no coincide con el archivo actual. Bloquean cualquier escritura. */
  discrepancias: { version: string; registrado: string; archivo: string }[];
  /** Versiones en el registro sin archivo en el repo. Solo se reportan. */
  huerfanas: string[];
}

export function planificar(archivos: ArchivoMigracion[], registradas: AplicadaRegistrada[]): PlanMigraciones {
  const porVersion = new Map(registradas.map((r) => [r.version, r]));
  const pendientes: ArchivoMigracion[] = [];
  const discrepancias: PlanMigraciones['discrepancias'] = [];
  for (const archivo of archivos) {
    const reg = porVersion.get(archivo.version);
    if (!reg) {
      pendientes.push(archivo);
    } else if (reg.sha256 !== archivo.sha256) {
      discrepancias.push({ version: archivo.version, registrado: reg.sha256, archivo: archivo.sha256 });
    }
  }
  const versionesArchivo = new Set(archivos.map((a) => a.version));
  const huerfanas = registradas.map((r) => r.version).filter((v) => !versionesArchivo.has(v));
  return { pendientes, discrepancias, huerfanas };
}

/** Lee el registro en modo lectura. Si la tabla no existe, no hay nada aplicado. */
export async function leerRegistradas(c: ConexionMigracion): Promise<AplicadaRegistrada[]> {
  return c.transaccion(
    async (tx) => {
      const existe = await tx.consultar(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS existe`);
      if (!existe[0]?.existe) return [];
      const filas = await tx.consultar(`SELECT version, sha256 FROM schema_migrations ORDER BY version`);
      return filas.map((f) => ({ version: String(f.version), sha256: String(f.sha256) }));
    },
    { soloLectura: true },
  );
}

const SQL_INSERT_REGISTRO = `INSERT INTO schema_migrations (version, nombre, sha256) VALUES ($1, $2, $3)`;

/** Corre el archivo y su registro en una sola transacción. Si falla, todo se revierte y el error sube. */
export async function ejecutarMigracion(c: ConexionMigracion, archivo: ArchivoMigracion): Promise<void> {
  await c.transaccion(async (tx) => {
    await tx.consultar(archivo.sql);
    await tx.consultar(SQL_INSERT_REGISTRO, [archivo.version, archivo.nombre, archivo.sha256]);
  });
}

/** Marca como aplicadas SIN ejecutar el SQL. Solo para la línea base (archivos ya aplicados a mano). */
export async function marcarComoAplicadas(c: ConexionMigracion, archivos: ArchivoMigracion[]): Promise<void> {
  await c.transaccion(async (tx) => {
    for (const archivo of archivos) {
      await tx.consultar(SQL_INSERT_REGISTRO, [archivo.version, archivo.nombre, archivo.sha256]);
    }
  });
}

export interface OpcionesMigrador {
  /** Sin esto, solo se listan pendientes. Nada se escribe. */
  aplicar?: boolean;
  /** Con `aplicar`: en vez de ejecutar, solo registra estas versiones (deben estar pendientes). */
  marcarComoAplicadas?: string[];
}

export interface ResultadoMigrador {
  modo: 'listar' | 'aplicar' | 'marcar';
  pendientes: string[];
  ejecutadas: string[];
  registradas: string[];
}

export async function migrar(
  c: ConexionMigracion,
  archivos: ArchivoMigracion[],
  opciones: OpcionesMigrador,
  log: (linea: string) => void,
): Promise<ResultadoMigrador> {
  const registradas = await leerRegistradas(c);
  const plan = planificar(archivos, registradas);

  if (plan.discrepancias.length > 0) {
    for (const d of plan.discrepancias) {
      log(`DISCREPANCIA ${d.version}: registrado ${d.registrado} ≠ archivo ${d.archivo}`);
    }
    throw new Error('Hay archivos ya registrados cuyo contenido cambió. No se escribe nada hasta resolverlo.');
  }
  for (const h of plan.huerfanas) log(`AVISO registrada sin archivo en el repo: ${h}`);

  const pendientes = plan.pendientes.map((a) => a.version);
  const modo: ResultadoMigrador['modo'] = !opciones.aplicar
    ? 'listar'
    : opciones.marcarComoAplicadas
      ? 'marcar'
      : 'aplicar';

  if (modo === 'listar') {
    log(`Pendientes (${pendientes.length}):`);
    for (const a of plan.pendientes) log(`  ${a.version}  sha256=${a.sha256}`);
    return { modo, pendientes, ejecutadas: [], registradas: [] };
  }

  if (modo === 'marcar') {
    const pedidas = opciones.marcarComoAplicadas ?? [];
    const porVersion = new Map(plan.pendientes.map((a) => [a.version, a]));
    const aMarcar: ArchivoMigracion[] = [];
    for (const v of pedidas) {
      const archivo = porVersion.get(v);
      if (!archivo) throw new Error(`"${v}" no está pendiente (no existe en el repo o ya está registrada).`);
      aMarcar.push(archivo);
    }
    log(`Filas que se insertan en schema_migrations (${aMarcar.length}), SIN ejecutar su SQL:`);
    for (const a of aMarcar) log(`  (${a.version}, ${a.nombre}, ${a.sha256})`);
    await c.consultar(DDL_REGISTRO);
    await marcarComoAplicadas(c, aMarcar);
    log('Registro escrito en una transacción.');
    return { modo, pendientes, ejecutadas: [], registradas: aMarcar.map((a) => a.version) };
  }

  // modo aplicar: ejecuta cada pendiente, en orden, y se detiene al primer error.
  log(`Se ejecutarán y registrarán ${plan.pendientes.length} archivo(s), en este orden:`);
  for (const a of plan.pendientes) log(`  ${a.version}  sha256=${a.sha256}`);
  await c.consultar(DDL_REGISTRO);
  const ejecutadas: string[] = [];
  for (const a of plan.pendientes) {
    log(`→ ${a.version}`);
    await ejecutarMigracion(c, a);
    ejecutadas.push(a.version);
    log(`✓ ${a.version}`);
  }
  return { modo, pendientes, ejecutadas, registradas: ejecutadas };
}
