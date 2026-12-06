# DT-06b — verificación de solo lectura (2026-12-05)
Consulta de solo lectura (transacción READ ONLY) sobre la base de producción:
- `tokens_mcp.creado_en`, `ultimo_uso_en`, `revocado_en`, `expira_en`: `timestamp with time zone`.
- `schema_migrations` incluye `0048_tokens_mcp_timestamptz` y `0041`–`0049`.
