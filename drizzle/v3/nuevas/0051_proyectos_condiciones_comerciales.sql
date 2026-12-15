-- Condiciones comerciales propias del proyecto (garantía, días de entrega, abonos, textos de garantía).
-- Aditiva: columna nueva, nullable, sin default y sin tocar datos existentes. NULL = hereda del contrato
-- y de los parámetros `condiciones_*` (ver 0052 y lib/propuesta/condiciones-comerciales.ts).
-- Idempotente.
ALTER TABLE "proyectos" ADD COLUMN IF NOT EXISTS "condiciones_comerciales" jsonb;
