#!/usr/bin/env bash
# DX-02: levanta una base efímera postgres:18 (M0), la prepara, arranca `next dev` contra ella en modo drizzle,
# corre los specs de navegador y destruye todo al salir. Nunca apunta a producción.
set -uo pipefail
cd "$(dirname "$0")/../.."
NOMBRE="dx02-m0-$$"
PUERTO="${DX02_PUERTO_PG:-55439}"
PUERTO_WEB="${DX02_PUERTO_WEB:-3101}"
CLAVE_PG="$(openssl rand -hex 16)"
DEV_PID=""
CAT_PID=""
limpiar() {
  [ -n "$DEV_PID" ] && kill "$DEV_PID" 2>/dev/null
  [ -n "$CAT_PID" ] && kill "$CAT_PID" 2>/dev/null
  docker rm -f "$NOMBRE" >/dev/null 2>&1
}
trap limpiar EXIT

docker run -d --rm --name "$NOMBRE" -e POSTGRES_PASSWORD="$CLAVE_PG" -p "127.0.0.1:$PUERTO:5432" postgres:18 >/dev/null || { echo "no se pudo levantar postgres:18"; exit 2; }
for _ in $(seq 1 60); do
  docker exec "$NOMBRE" pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 1
done
sleep 3

export PRUEBA_INT_DATABASE_URL="postgres://postgres:${CLAVE_PG}@127.0.0.1:${PUERTO}/postgres"
URL_M0="$(npx tsx tests/dx02/preparar-m0.ts | tail -1)" || { echo "fallo al preparar M0"; exit 3; }
export DATABASE_URL="$URL_M0"
export DATA_IMPL=drizzle
export SESSION_SECRET="$(openssl rand -hex 32)"

node tests/dx02/catalogo-falso.mjs > /dev/null 2>&1 &
CAT_PID=$!
export OPENROUTER_CATALOGO_URL_PRUEBA="http://127.0.0.1:${DX02_PUERTO_CATALOGO:-3198}/api/v1/models"
npx next dev -p "$PUERTO_WEB" > "/tmp/dx02-next-$$.log" 2>&1 &
DEV_PID=$!
for _ in $(seq 1 150); do
  curl -s -o /dev/null "http://localhost:$PUERTO_WEB/erp/login" && break
  sleep 2
done

DX02_BASE_URL="http://localhost:$PUERTO_WEB" npx playwright test -c playwright.dx02.config.ts
