// WS-C (t-200): réplica TypeScript del USING de las migraciones drizzle/v3/nuevas/0042-0046.
// SOLO para pruebas: la conversión real la hace Postgres. Si cambia una, cambia la otra.
import type { ImagenGuardada } from './tipos'

/** Equivale a: CASE WHEN btrim(col) = '' OR col IS NULL THEN '[]' ELSE [{"url": btrim(col)}] END. */
export function textoAFotos(valor: string | null): ImagenGuardada[] {
  const url = (valor ?? '').replace(/^ +| +$/g, '')
  return url === '' ? [] : [{ url }]
}

/** Equivale a: COALESCE(jsonb_agg({"url": btrim(u)}) WHERE btrim(u) <> '', '[]'). */
export function arrayAFotos(valores: readonly string[]): ImagenGuardada[] {
  return valores
    .map((u) => u.replace(/^ +| +$/g, ''))
    .filter((u) => u !== '')
    .map((url) => ({ url }))
}
