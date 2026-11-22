#!/usr/bin/env bash
# Recreates the throwaway test database and applies every migration in order.
# Usage: TEST_DATABASE_ADMIN_URL=postgres://postgres@127.0.0.1:54329 tests/db/reset.sh
set -euo pipefail
ADMIN_URL="${TEST_DATABASE_ADMIN_URL:-postgres://postgres@127.0.0.1:54329}"
DB=academy_test
psql "$ADMIN_URL/postgres" -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
psql "$ADMIN_URL/$DB" -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/supabase-stub.sql"
for f in "$(dirname "$0")"/../../supabase/migrations/*.sql; do
  psql "$ADMIN_URL/$DB" -q -v ON_ERROR_STOP=1 -f "$f"
done
echo "✓ $DB ready"
