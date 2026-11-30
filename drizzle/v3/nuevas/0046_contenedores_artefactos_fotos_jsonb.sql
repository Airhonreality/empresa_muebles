-- 0046 · contenedores_artefactos.foto_urls de text[] a jsonb con alt y pie (WS-C, t-200 imágenes internas, 2026-11-30).
-- Conversión con USING mediante función auxiliar (un USING no admite subconsultas):
--   cada elemento u -> {"url": btrim(u)}; elementos vacíos se descartan; NULL o [] -> [].
-- Columna NOT NULL con default '[]'. El default text[] se quita antes del cambio de tipo.
-- NO es idempotente a propósito: un cambio de tipo corre una sola vez; el ejecutor lo registra en schema_migrations.
-- Aplicar: NO aplicar aún. Requiere checkpoint de Supervisor (Javier). Ver drizzle/v3/meta/README.md.
--
-- ROLLBACK (manual, pierde alt y pie):
--   CREATE OR REPLACE FUNCTION "public"."_ws_c_fotos_a_urls"(jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
--     SELECT COALESCE(array_agg(x ->> 'url' ORDER BY ord), '{}'::text[]) FROM jsonb_array_elements($1) WITH ORDINALITY AS t(x, ord)
--   $$;
--   ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" DROP DEFAULT;
--   ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" TYPE text[] USING "public"."_ws_c_fotos_a_urls"("foto_urls");
--   ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" SET DEFAULT '{}'::text[];
--   DROP FUNCTION "public"."_ws_c_fotos_a_urls"(jsonb);

CREATE OR REPLACE FUNCTION "public"."_ws_c_urls_a_fotos"(text[]) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('url', btrim(u)) ORDER BY ord), '[]'::jsonb)
  FROM unnest($1) WITH ORDINALITY AS t(u, ord)
  WHERE btrim(u) <> ''
$$;
--> statement-breakpoint
ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" TYPE jsonb USING "public"."_ws_c_urls_a_fotos"("foto_urls");
--> statement-breakpoint
ALTER TABLE "contenedores_artefactos" ALTER COLUMN "foto_urls" SET DEFAULT '[]'::jsonb;
--> statement-breakpoint
DROP FUNCTION "public"."_ws_c_urls_a_fotos"(text[]);
