// Comprobaciones de efecto de datos para las migraciones cuyo SQL contiene sentencias de DATOS
// (DT-05, 2026-11-30). El verificador de línea base no puede comprobar INSERT/UPDATE por existencia;
// estas consultas comprueban en solo lectura que el efecto de cada sentencia ya está en la base.
//
// Regla: cada consulta es un SELECT dentro de una transacción READ ONLY. Nunca escribe.
// Si una consulta falla, la versión queda sin efecto comprobado (no se asume).

import type { ConexionMigracion } from './migrador';

export interface ComprobacionDatos {
  version: string;
  /** Qué sentencia de datos cubre esta comprobación y por qué la consulta demuestra su efecto. */
  descripcion: string;
  sql: string;
  parametros?: unknown[];
  /** Recibe la primera fila de resultados y dice si el efecto está presente. */
  cumple(fila: Record<string, unknown>): boolean;
}

/** Bancos del INSERT de 0030_proveedor_cuentas_bancarias.sql. Tests: cotejados contra el archivo. */
export const BANCOS_0030 = [
  'Bancolombia',
  'Banco de Bogotá',
  'Davivienda',
  'BBVA Colombia',
  'Banco Popular',
  'Banco Agrario',
  'Banco Caja Social',
  'Scotiabank Colpatria',
  'Itaú',
  'Banco Falabella',
  'Banco Pichincha',
  'Banco AV Villas',
  'Bancoomeva',
  'Bancamía',
  'Banco W',
];

export const COMPROBACIONES_DATOS: ComprobacionDatos[] = [
  {
    version: '0018_artefactos_fotos_archivos_descripcion',
    descripcion:
      'UPDATE espacios_artefactos SET foto_urls = ARRAY[foto_url] WHERE foto_url IS NOT NULL: el efecto está presente si ninguna fila con foto_url deja esa foto fuera de foto_urls (backfill sin pendientes).',
    // 2026-11-30 (WS-C): la migración 0045 convierte foto_urls a jsonb. Esta comprobación de 0018
    // solo compara arreglos; si la columna ya no es text[], no hay nada que comparar por tipo.
    sql: `SELECT (CASE WHEN (SELECT data_type FROM information_schema.columns
                             WHERE table_schema = 'public' AND table_name = 'espacios_artefactos' AND column_name = 'foto_urls') = 'ARRAY'
                       THEN (SELECT count(*)::int FROM espacios_artefactos
                             WHERE foto_url IS NOT NULL AND NOT (foto_url = ANY(foto_urls)))
                       ELSE 0 END) AS pendientes,
                 (SELECT count(*)::int FROM espacios_artefactos WHERE foto_url IS NOT NULL) AS con_foto_url`,
    cumple: (f) => Number(f.pendientes) === 0,
  },
  {
    version: '0030_proveedor_cuentas_bancarias',
    descripcion:
      'INSERT INTO bancos (nombre) de 15 bancos ON CONFLICT DO NOTHING: el efecto está presente si los 15 nombres existen y la tabla no tiene otros.',
    sql: `SELECT (SELECT count(*)::int FROM bancos WHERE nombre = ANY($1::text[])) AS presentes,
                 (SELECT count(*)::int FROM bancos) AS total`,
    parametros: [BANCOS_0030],
    cumple: (f) => Number(f.presentes) === BANCOS_0030.length && Number(f.total) === BANCOS_0030.length,
  },
  {
    version: '0034_grupos_contenedores',
    descripcion:
      'INSERT INTO contenedores_descriptivos ... SELECT FROM espacio_variantes WHERE descripción o fotos no vacías ON CONFLICT DO NOTHING: el efecto está presente si ninguna variante con contenido queda sin contenedor (re-ejecutarla no insertaría nada).',
    sql: `SELECT count(*)::int AS pendientes
          FROM espacio_variantes ev
          WHERE (ev.descripcion IS NOT NULL
                 OR COALESCE(ev."fotosEspacio", '[]'::jsonb) <> '[]'::jsonb
                 OR COALESCE(ev."fotosDisenio", '[]'::jsonb) <> '[]'::jsonb
                 OR COALESCE(ev."fotosReferencia", '[]'::jsonb) <> '[]'::jsonb)
            AND NOT EXISTS (SELECT 1 FROM contenedores_descriptivos cd WHERE cd.espacio_variante_id = ev.id)`,
    cumple: (f) => Number(f.pendientes) === 0,
  },
];

export interface ResultadoComprobacion {
  version: string;
  descripcion: string;
  cumple: boolean;
  fila: Record<string, unknown> | null;
  error: string | null;
}

/** Ejecuta cada comprobación dentro de una transacción de solo lectura. No escribe nada. */
export async function evaluarEfectosDatos(
  c: ConexionMigracion,
  comprobaciones: ComprobacionDatos[] = COMPROBACIONES_DATOS,
): Promise<ResultadoComprobacion[]> {
  return c.transaccion(
    async (tx) => {
      const salida: ResultadoComprobacion[] = [];
      for (const k of comprobaciones) {
        try {
          const filas = await tx.consultar(k.sql, k.parametros ?? []);
          const fila = filas[0] ?? null;
          salida.push({
            version: k.version,
            descripcion: k.descripcion,
            cumple: fila !== null && k.cumple(fila),
            fila,
            error: null,
          });
        } catch (error) {
          salida.push({
            version: k.version,
            descripcion: k.descripcion,
            cumple: false,
            fila: null,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return salida;
    },
    { soloLectura: true },
  );
}

/** Versión -> si el efecto de datos está comprobado. Entrada de `evaluarLineaBase`. */
export function efectosComprobados(resultados: ResultadoComprobacion[]): Map<string, boolean> {
  return new Map(resultados.map((r) => [r.version, r.cumple]));
}
