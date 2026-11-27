-- 0039 · Plantillas de espacio: variantes (nombre_variante) e ítems vinculados a catálogo (catalogo_id)
-- ADITIVO salvo el CHECK, que valida filas existentes (ver nota).
-- Depende de 0037_plantillas_espacio.sql (tablas plantillas_espacio / plantilla_items).
--
-- Aplicar solo tras aprobación del Supervisor. Ejecución manual; NO aplicado en este cambio.
--
-- NOTA CRÍTICA antes de aplicar: el CHECK exige que cada fila existente de plantilla_items tenga
-- catalogo_id NO NULL, o bien sea referencial con fuente. Como catalogo_id es columna nueva, TODAS las
-- filas previas tienen catalogo_id NULL, así que cualquier ítem previo con es_referencial = false
-- hará fallar el ALTER. Diagnóstico previo (solo lectura):
--   SELECT count(*) FROM plantilla_items
--    WHERE catalogo_id IS NULL AND NOT (es_referencial = true AND fuente_referencial IS NOT NULL);
-- Si el conteo es > 0, decidir antes del ALTER (vincular a catálogo, marcar referencial, o borrar).

-- ── Variantes de una plantilla: mismo nombre, distinto nombre_variante (igual que espacio_variantes) ──
ALTER TABLE plantillas_espacio
  ADD COLUMN IF NOT EXISTS nombre_variante TEXT DEFAULT 'Inicial' NOT NULL;

-- ── Ítem de plantilla vinculado a producto del catálogo (nombre y precio se leen vivos) ──
ALTER TABLE plantilla_items
  ADD COLUMN IF NOT EXISTS catalogo_id UUID;

ALTER TABLE plantilla_items
  ADD CONSTRAINT plantilla_items_catalogo_id_productos_catalogo_id_fk
  FOREIGN KEY (catalogo_id) REFERENCES productos_catalogo(id);

-- Todo ítem es de catálogo, o es referencial con fuente (electrodomestico | obra_civil | servicio_tercero | otro).
ALTER TABLE plantilla_items
  ADD CONSTRAINT plantilla_items_catalogo_o_referencial_check
  CHECK (catalogo_id IS NOT NULL OR (es_referencial = true AND fuente_referencial IS NOT NULL));
