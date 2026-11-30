-- 0044 · documentos_proyecto.url de text a jsonb con alt y pie (WS-C, t-200 imágenes internas, 2026-11-30).
-- La columna sirve a dos alojadores: 'r2' (imagen) y 'drive_veta_erp' (enlace). Ambos quedan como [{"url": "..."}]
-- para que la columna tenga un solo tipo. El enlace de Drive no cambia, solo su envoltura.
-- Conversión con USING, sin pérdida. Columna NOT NULL: se mantiene.
-- NO es idempotente a propósito: un cambio de tipo corre una sola vez; el ejecutor lo registra en schema_migrations.
-- Aplicar: NO aplicar aún. Requiere checkpoint de Supervisor (Javier). Ver drizzle/v3/meta/README.md.
--
-- ROLLBACK (manual, pierde alt y pie; un documento sin elementos vuelve a ''):
--   ALTER TABLE "documentos_proyecto" ALTER COLUMN "url" TYPE text USING (COALESCE("url" -> 0 ->> 'url', ''));

ALTER TABLE "documentos_proyecto" ALTER COLUMN "url" TYPE jsonb USING (
  CASE
    WHEN btrim("url") = '' THEN '[]'::jsonb
    ELSE jsonb_build_array(jsonb_build_object('url', btrim("url")))
  END
);
