-- 0041 · Control del servidor MCP y procedencia (plan MCP axiomático, F2; decisiones D-G y D-H).
-- ADITIVA e IDEMPOTENTE: todo usa IF NOT EXISTS, bloques DO que ignoran duplicate_object, o UPDATE acotado.
-- No borra filas: las filas de procedencia antiguas en llamadas_herramienta_asistente quedan como auditoría.
--
-- 1) tokens_mcp: vencimiento (90 días) y alcance por dominio (null = todos los permitidos al usuario).
--    Las filas existentes reciben vencimiento desde la fecha de aplicación de esta migración.
-- 2) procedencia_asistente: tabla propia con vencimiento de 60 minutos, separada de la auditoría.
-- 3) limite_uso_mcp: contador por token y minuto (límite de 60 peticiones por minuto).

ALTER TABLE "tokens_mcp" ADD COLUMN IF NOT EXISTS "expira_en" timestamptz;
--> statement-breakpoint
ALTER TABLE "tokens_mcp" ADD COLUMN IF NOT EXISTS "dominios" text[];
--> statement-breakpoint
UPDATE "tokens_mcp" SET "expira_en" = now() + interval '90 days' WHERE "expira_en" IS NULL;
--> statement-breakpoint
ALTER TABLE "tokens_mcp" ALTER COLUMN "expira_en" SET DEFAULT (now() + interval '90 days');
--> statement-breakpoint
ALTER TABLE "tokens_mcp" ALTER COLUMN "expira_en" SET NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "procedencia_asistente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"valor" uuid NOT NULL,
	"creado_en" timestamptz DEFAULT now() NOT NULL,
	"vence_en" timestamptz NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "procedencia_asistente" ADD CONSTRAINT "procedencia_asistente_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procedencia_asistente_usuario_tipo_valor_idx" ON "procedencia_asistente" ("usuario_id", "tipo", "valor");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procedencia_asistente_vence_en_idx" ON "procedencia_asistente" ("vence_en");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "limite_uso_mcp" (
	"token_id" uuid NOT NULL,
	"ventana" timestamptz NOT NULL,
	"cuenta" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "limite_uso_mcp_token_ventana_pk" PRIMARY KEY ("token_id", "ventana")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "limite_uso_mcp" ADD CONSTRAINT "limite_uso_mcp_token_id_tokens_mcp_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."tokens_mcp"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
