-- Límite de envíos del formulario público por IP (anti-abuso). La IP se guarda solo como HMAC.
-- Idempotente: CREATE TABLE IF NOT EXISTS. Sin datos de negocio.
CREATE TABLE IF NOT EXISTS "limite_formulario_publico" (
	"ip_hash" text NOT NULL,
	"ventana" timestamptz NOT NULL,
	"cuenta" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "limite_formulario_publico_pk" PRIMARY KEY ("ip_hash", "ventana")
);
