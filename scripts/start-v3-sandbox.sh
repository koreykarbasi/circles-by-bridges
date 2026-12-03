#!/usr/bin/env bash
set -euo pipefail
if [ "${NODE_ENV:-development}" = "production" ]; then
  echo "The fictional-account sandbox must not run in production." >&2
  exit 1
fi
ROOT="$(pwd)"
LOCAL_USER="$(id -un)"
DATA="$ROOT/.local/v3-postgres"
mkdir -p "$DATA/socket"
chmod 700 "$DATA" "$DATA/socket"
if [ ! -f "$DATA/cluster/PG_VERSION" ]; then
  initdb -D "$DATA/cluster" -U "$LOCAL_USER" --auth=trust --no-locale --encoding=UTF8 > "$DATA/init.log"
fi
if ! pg_ctl -D "$DATA/cluster" status >/dev/null 2>&1; then
  pg_ctl -D "$DATA/cluster" -l "$DATA/postgres.log" -o "-k $DATA/socket -p 55439 -h ''" start
fi
if ! psql -U "$LOCAL_USER" -h "$DATA/socket" -p 55439 -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='bridges_v3_sandbox'" | grep -q 1; then
  createdb -U "$LOCAL_USER" -h "$DATA/socket" -p 55439 bridges_v3_sandbox
fi
psql -U "$LOCAL_USER" -h "$DATA/socket" -p 55439 -d bridges_v3_sandbox -v ON_ERROR_STOP=1 -f scripts/v3-sandbox-schema.sql >/dev/null
NODE_ENV=development npx tsx server/public-hangouts/sandbox.ts
