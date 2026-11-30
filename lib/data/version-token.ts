// Cálculo barato del token de versión de reactividad, SIN validación de sesión.
// Vive fuera de lib/data/actions/*.ts a propósito: los archivos 'use server' exponen
// todas sus funciones async como server actions invocables desde el cliente. Los
// callers internos (hidratación SSR, long-poll, lectura tras NOTIFY) ya corren detrás
// de una sesión validada o no necesitan una; la acción pública
// fetchVersionTokenAction (lib/data/actions/hydrate.ts) sí valida sesión antes de llamar acá.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db/client'

export async function calcularVersionToken(): Promise<string> {
  // Query barata: MAX(updated_at) de proyectos (toca casi todo flujo de negocio) +
  // COUNT(*) de un puñado de tablas de alto volumen de escritura, sumados en una
  // sola fila. No es un hash exhaustivo de las 55 tablas (eso volvería el poll tan
  // caro como el snapshot completo) — es suficiente para detectar "algo cambió"
  // en la enorme mayoría de los flujos (cotizador, gates, finanzas, compras).
  const rows = await db.execute(sql`
    SELECT
      (SELECT COALESCE(MAX(updated_at), '1970-01-01'::timestamptz) FROM proyectos)::text AS max_updated,
      (
        (SELECT COUNT(*) FROM proyectos) + (SELECT COUNT(*) FROM espacio_variantes) +
        (SELECT COUNT(*) FROM items_variante) + (SELECT COUNT(*) FROM contratos) +
        (SELECT COUNT(*) FROM checks_produccion) + (SELECT COUNT(*) FROM novedades_criticas) +
        (SELECT COUNT(*) FROM schemas_proyecto) + (SELECT COUNT(*) FROM verificaciones) +
        (SELECT COUNT(*) FROM ordenes_compra) + (SELECT COUNT(*) FROM movimientos_financieros) +
        (SELECT COUNT(*) FROM instalaciones) + (SELECT COUNT(*) FROM casos_garantia)
      )::text AS total
  `)
  const row = rows[0] as { max_updated: string; total: string } | undefined
  return `${row?.max_updated ?? '0'}:${row?.total ?? '0'}`
}
