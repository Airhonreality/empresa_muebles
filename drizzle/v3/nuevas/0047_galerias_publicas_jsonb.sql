-- 0047 · galeria_portafolio_url (portafolio) y galeria_imagenes_url (productos_catalogo) con alt y pie (WS-D, deuda cero, 2026-11-30).
-- Ambas columnas YA son jsonb desde la línea base: no hay cambio de tipo. Lo que cambia es el contenido:
--   de ["https://...webp", ...]  a  [{"url": "https://...webp"}, ...]
-- Reescritura sin pérdida de URLs: cada string se envuelve como {"url"}; los objetos ya migrados se conservan
-- tal cual; las cadenas vacías (o solo espacios) se descartan porque no son imágenes (igual que leerImagenes()).
-- El orden de la galería se conserva (WITH ORDINALITY). Una segunda corrida no toca filas: ya no quedan strings.
-- Usa UPDATE con subconsulta correlacionada (Postgres no admite subconsultas dentro de USING de ALTER COLUMN).
-- Aplicar: NO aplicar aún. Requiere checkpoint de Supervisor (Javier). Ver drizzle/v3/meta/README.md.
--
-- ROLLBACK (manual, pierde alt y pie; devuelve la forma vieja de lista de URLs):
--   UPDATE "portafolio" p SET "galeria_portafolio_url" = COALESCE((
--     SELECT jsonb_agg(COALESCE(e.v ->> 'url', e.v #>> '{}') ORDER BY e.o)
--     FROM jsonb_array_elements(p."galeria_portafolio_url") WITH ORDINALITY AS e(v, o)
--   ), '[]'::jsonb)
--   WHERE jsonb_typeof(p."galeria_portafolio_url") = 'array';
--   (mismo patrón para "productos_catalogo"."galeria_imagenes_url")

-- Portafolio
UPDATE "portafolio" p
SET "galeria_portafolio_url" = COALESCE((
  SELECT jsonb_agg(x.v ORDER BY x.o)
  FROM (
    SELECT
      CASE
        WHEN jsonb_typeof(e.v) = 'string' THEN
          CASE WHEN btrim(e.v #>> '{}') = '' THEN NULL
               ELSE jsonb_build_object('url', btrim(e.v #>> '{}')) END
        WHEN jsonb_typeof(e.v) = 'object' THEN e.v
        ELSE NULL
      END AS v,
      e.o
    FROM jsonb_array_elements(p."galeria_portafolio_url") WITH ORDINALITY AS e(v, o)
  ) x
  WHERE x.v IS NOT NULL
), '[]'::jsonb)
WHERE jsonb_typeof(p."galeria_portafolio_url") = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p."galeria_portafolio_url") z(v)
    WHERE jsonb_typeof(z.v) = 'string'
  );
--> statement-breakpoint

-- Catálogo de productos
UPDATE "productos_catalogo" c
SET "galeria_imagenes_url" = COALESCE((
  SELECT jsonb_agg(x.v ORDER BY x.o)
  FROM (
    SELECT
      CASE
        WHEN jsonb_typeof(e.v) = 'string' THEN
          CASE WHEN btrim(e.v #>> '{}') = '' THEN NULL
               ELSE jsonb_build_object('url', btrim(e.v #>> '{}')) END
        WHEN jsonb_typeof(e.v) = 'object' THEN e.v
        ELSE NULL
      END AS v,
      e.o
    FROM jsonb_array_elements(c."galeria_imagenes_url") WITH ORDINALITY AS e(v, o)
  ) x
  WHERE x.v IS NOT NULL
), '[]'::jsonb)
WHERE jsonb_typeof(c."galeria_imagenes_url") = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(c."galeria_imagenes_url") z(v)
    WHERE jsonb_typeof(z.v) = 'string'
  );
