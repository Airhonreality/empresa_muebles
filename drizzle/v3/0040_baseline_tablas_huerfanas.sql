-- 0040 · Baseline de la tabla huérfana `eventos_conversion_offline` (plan maestro F1, 2026-11-29).
-- La tabla existe en producción desde antes de este archivo y no tenía ningún CREATE TABLE en drizzle/v3/.
-- La definición se reconstruyó de producción (information_schema y pg_constraint, solo lectura),
-- NO de lib/db/schema.ts: en schema.ts la FK lead_id apunta a la propia tabla, en producción apunta a leads(id).
-- Re-ejecutable: CREATE TABLE IF NOT EXISTS; el tipo va en un bloque DO que ignora duplicate_object.
-- Aplicar con: npx tsx scripts/migrar.ts --url-var DATABASE_URL_V3_PREVIEW --aplicar   (ver arnes/planes/evidencia/F1.md)

DO $$ BEGIN
 CREATE TYPE "public"."estado_envio_google" AS ENUM('pendiente', 'procesando', 'enviado_exitoso', 'error_matching');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "eventos_conversion_offline" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"contrato_id" uuid,
	"nombre_evento_google" text NOT NULL,
	"valor_conversion" numeric(14, 2) DEFAULT '0' NOT NULL,
	"gclid_usado" text,
	"hashed_phone_usado" text,
	"estado_envio" "estado_envio_google" DEFAULT 'pendiente' NOT NULL,
	"respuesta_google_api" jsonb,
	"reintentos" integer DEFAULT 0,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"enviado_en" timestamp,
	CONSTRAINT "eventos_conversion_offline_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "eventos_conversion_offline_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos"("id") ON DELETE set null ON UPDATE no action
);
