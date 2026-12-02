-- 0048 · DT-06b: tokens_mcp con zona horaria (timestamptz) en creado_en, ultimo_uso_en y revocado_en.
-- Idempotente: cada columna solo se convierte si hoy sigue siendo `timestamp without time zone`.
-- Los valores existentes se interpretan como UTC (la aplicación guardó esas marcas en UTC).
-- Con 0 filas en producción (verificado 2026-11-30 antes de escribir esta migración) el cambio no reescribe datos.

DO $$
DECLARE
  columna text;
  tipo_actual text;
BEGIN
  FOREACH columna IN ARRAY ARRAY['creado_en', 'ultimo_uso_en', 'revocado_en'] LOOP
    SELECT c.data_type INTO tipo_actual
      FROM information_schema.columns c
     WHERE c.table_schema = current_schema()
       AND c.table_name = 'tokens_mcp'
       AND c.column_name = columna;
    IF tipo_actual = 'timestamp without time zone' THEN
      EXECUTE format(
        'ALTER TABLE "tokens_mcp" ALTER COLUMN %I TYPE timestamptz USING %I AT TIME ZONE ''UTC''',
        columna, columna
      );
    END IF;
  END LOOP;
END $$;
