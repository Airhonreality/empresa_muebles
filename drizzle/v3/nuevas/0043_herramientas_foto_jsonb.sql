-- 0043 · herramientas.foto_url de text a jsonb con alt y pie (WS-C, t-200 imágenes internas, 2026-11-30).
-- Conversión con USING, sin pérdida: NULL o vacío -> []; URL -> [{"url": "..."}].
-- NO es idempotente a propósito: un cambio de tipo corre una sola vez; el ejecutor lo registra en schema_migrations.
-- Aplicar: NO aplicar aún. Requiere checkpoint de Supervisor (Javier). Ver drizzle/v3/meta/README.md.
--
-- ROLLBACK (manual, pierde alt y pie, que no existían antes):
--   ALTER TABLE "herramientas" ALTER COLUMN "foto_url" DROP DEFAULT;
--   ALTER TABLE "herramientas" ALTER COLUMN "foto_url" DROP NOT NULL;
--   ALTER TABLE "herramientas" ALTER COLUMN "foto_url" TYPE text USING (CASE WHEN jsonb_array_length("foto_url") > 0 THEN "foto_url" -> 0 ->> 'url' END);

ALTER TABLE "herramientas" ALTER COLUMN "foto_url" TYPE jsonb USING (
  CASE
    WHEN "foto_url" IS NULL OR btrim("foto_url") = '' THEN '[]'::jsonb
    ELSE jsonb_build_array(jsonb_build_object('url', btrim("foto_url")))
  END
);
--> statement-breakpoint
ALTER TABLE "herramientas" ALTER COLUMN "foto_url" SET DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE "herramientas" ALTER COLUMN "foto_url" SET NOT NULL;
