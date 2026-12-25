#!/usr/bin/env bash
# Runs the publishing checks on a throwaway local Postgres. Needs PostgreSQL's server programs.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="$(dirname "$(ls /usr/lib/postgresql/*/bin/pg_ctl | tail -1)")"
dir="$(mktemp -d)"
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$dir"
trap 'run "$bin/pg_ctl -D $dir/db stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
run "$bin/initdb -D $dir/db -A trust -U postgres" >/dev/null
run "$bin/pg_ctl -D $dir/db -o '-p 54399 -k $dir -c listen_addresses=' -l $dir/log start" >/dev/null
m="$here/../migrations/20261225120000_store_publishing.sql"
cat "$here/store_publishing_stub.sql" "$m" "$m" "$here/store_publishing.test.sql" | psql -q -h "$dir" -p 54399 -U postgres -v ON_ERROR_STOP=1 -At 2>&1 | grep -E "PASSED|ERROR|FAIL"
