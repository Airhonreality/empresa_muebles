// Ejecutor de migraciones SQL (plan maestro F1, decisión D-B y decisión 4 de decisiones_ejecucion_total).
//
// Tres modos, y ninguno ejecuta SQL salvo `ejecutar` con todas sus confirmaciones:
//   listar   (DEFAULT) lee schema_migrations y drizzle/v3. No escribe nada.
//   marcar   inserta en schema_migrations las versiones indicadas, SIN ejecutar su SQL.
//            Exige que el verificador de línea base diga `completo` para cada una, y
//            --confirmar <hash> con el hash de la lista impresa.
//   ejecutar aplica el SQL pendiente, cada archivo en su transacción. Exige la bandera
//            explícita de SQL, --confirmar <hash> y, contra producción, --permitir-produccion.
//
// Este módulo no abre conexiones: recibe una `ConexionMigracion`. La implementación real
// (postgres.js) vive en scripts/migrar.ts, así los tests no necesitan base de datos.

import { createHash } from 'node:crypto';
import { dividirSentencias, type Veredicto } from './verificador-migraciones';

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

/** Fragmento del host de la base de producción. Cualquier URL que lo contenga es producción. */
export const FRAGMENTO_HOST_PRODUCCION = 'ep-muddy-cherry';

/**
 * Versiones que nunca se registran con `marcar`, sin importar el veredicto. Vacía a propósito.
 * Antes incluía 0034 (sentencias de datos sin revisar). Ahora el veredicto `completo` de una
 * sentencia de datos exige una comprobación de solo lectura del efecto (lib/db/comprobaciones-datos.ts).
 */
export const VERSIONES_NO_MARCABLES: Record<string, string> = {};

export function sha256Texto(contenido: string | Uint8Array): string {
  return createHash('sha256').update(contenido).digest('hex');
}

/** True si la URL apunta a la base de producción. Nunca imprime ni devuelve la URL. */
export function esHostProduccion(url: string): boolean {
  try {
    return new URL(url).hostname.includes(FRAGMENTO_HOST_PRODUCCION);
  } catch {
    // Una URL ilegible no puede demostrar que no sea producción: se trata como tal.
    return true;
  }
}

/** Construye la lista ordenada por nombre a partir de (nombre, contenido). Pura: sin disco. */
export function construirMigraciones(entradas: { nombre: string; contenido: string | Uint8Array }[]): ArchivoMigracion[] {
  const archivos = entradas
    .filter((e) => e.nombre.endsWith('.sql'))
    .slice()
    .sort((a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0))
    .map((e) => {
      const version = e.nombre.replace(/\.sql$/, '');
      const sql = typeof e.contenido === 'string' ? e.contenido : Buffer.from(e.contenido).toString('utf8');
      return { version, nombre: e.nombre, sql, sha256: sha256Texto(e.contenido) };
    });
  // Dos archivos con el mismo nombre (p. ej. baseline/ y nuevas/) harían ambigua la clave de registro.
  const vistos = new Set<string>();
  for (const a of archivos) {
    if (vistos.has(a.version)) throw new Error(`versión duplicada en la lista de migraciones: ${a.version}`);
    vistos.add(a.version);
  }
  return archivos;
}

/** Texto canónico de la lista: una línea `version sha256` por archivo. Es lo que se imprime y lo que se hashea. */
export function textoLista(archivos: ArchivoMigracion[]): string {
  return archivos.map((a) => `${a.version} ${a.sha256}`).join('\n') + '\n';
}

/** Hash de confirmación de una lista. El operador lo copia de la salida y lo pasa en --confirmar. */
export function hashConfirmacion(archivos: ArchivoMigracion[]): string {
  return sha256Texto(textoLista(archivos));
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

export type OpcionesMigrador =
  | { modo: 'listar' }
  | {
      modo: 'marcar';
      /** Versiones que se registran sin ejecutar su SQL. */
      versiones: string[];
      /** Veredicto de la línea base por versión (salida de `evaluarLineaBase`). Debe ser `completo`. */
      veredictos: Map<string, Veredicto>;
      /** Hash impreso en la lista. Sin él, o con otro valor, no se escribe nada. */
      confirmar?: string;
    }
  | {
      modo: 'ejecutar';
      /** Hash impreso en la lista de pendientes. Sin él, o con otro valor, no se ejecuta nada. */
      confirmar?: string;
    };

export interface ResultadoMigrador {
  modo: Modo;
  pendientes: string[];
  /** Versiones ejecutadas (modo ejecutar) o registradas sin ejecutar (modo marcar). */
  escritas: string[];
  /** Hash de la lista que se confirmó. Vacío en modo listar. */
  hash: string;
}

export type Modo = OpcionesMigrador['modo'];

/** Imprime cada sentencia del archivo, truncada, para que el operador la vea antes de confirmar. */
function imprimirSentencias(archivo: ArchivoMigracion, log: (linea: string) => void) {
  const sentencias = dividirSentencias(archivo.sql);
  log(`  ${archivo.version}: ${sentencias.length} sentencia(s)`);
  for (const s of sentencias) {
    const plana = s.replace(/\s+/g, ' ');
    log(`      ${plana.length > 160 ? plana.slice(0, 157) + '...' : plana}`);
  }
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

  if (opciones.modo === 'listar') {
    log(`Pendientes (${pendientes.length}):`);
    for (const a of plan.pendientes) log(`  ${a.version}  sha256=${a.sha256}`);
    return { modo: 'listar', pendientes, escritas: [], hash: '' };
  }

  if (opciones.modo === 'marcar') {
    if (opciones.versiones.length === 0) throw new Error('marcar necesita --version con al menos una versión.');
    const porVersion = new Map(plan.pendientes.map((a) => [a.version, a]));
    const aMarcar: ArchivoMigracion[] = [];
    for (const v of opciones.versiones) {
      const archivo = porVersion.get(v);
      if (!archivo) throw new Error(`"${v}" no está pendiente (no existe en el repo o ya está registrada).`);
      const motivo = VERSIONES_NO_MARCABLES[v];
      if (motivo) throw new Error(`"${v}" no se puede marcar: ${motivo}.`);
      const veredicto = opciones.veredictos.get(v);
      if (veredicto !== 'completo') {
        throw new Error(`"${v}" no se puede marcar: su veredicto de línea base es ${veredicto ?? 'desconocido'}, no completo.`);
      }
      aMarcar.push(archivo);
    }
    const hash = hashConfirmacion(aMarcar);
    log(`MARCAR como aplicadas (${aMarcar.length}). SIN ejecutar su SQL. Se insertará en schema_migrations:`);
    for (const a of aMarcar) log(`  (${a.version}, ${a.nombre}, ${a.sha256})`);
    log(`Hash de confirmación: ${hash}`);
    if (opciones.confirmar !== hash) {
      throw new Error(`Falta --confirmar ${hash} (o no coincide con la lista). No se escribió nada.`);
    }
    await c.consultar(DDL_REGISTRO);
    await c.transaccion(async (tx) => {
      for (const a of aMarcar) await tx.consultar(SQL_INSERT_REGISTRO, [a.version, a.nombre, a.sha256]);
    });
    log('Registro escrito en una transacción.');
    return { modo: 'marcar', pendientes, escritas: aMarcar.map((a) => a.version), hash };
  }

  // modo ejecutar: lista y sentencias antes de cualquier escritura.
  if (plan.pendientes.length === 0) {
    log('Nada pendiente: no hay nada que ejecutar.');
    return { modo: 'ejecutar', pendientes, escritas: [], hash: '' };
  }
  const hash = hashConfirmacion(plan.pendientes);
  log(`EJECUTAR (${plan.pendientes.length}) archivo(s), en este orden, cada uno en su transacción:`);
  for (const a of plan.pendientes) imprimirSentencias(a, log);
  log(`Hash de confirmación: ${hash}`);
  if (opciones.confirmar !== hash) {
    throw new Error(`Falta --confirmar ${hash} (o no coincide con la lista). No se ejecutó nada.`);
  }
  await c.consultar(DDL_REGISTRO);
  const ejecutadas: string[] = [];
  for (const a of plan.pendientes) {
    log(`→ ${a.version}`);
    await ejecutarMigracion(c, a);
    ejecutadas.push(a.version);
    log(`✓ ${a.version}`);
  }
  return { modo: 'ejecutar', pendientes, escritas: ejecutadas, hash };
}
