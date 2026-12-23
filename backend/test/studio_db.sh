#!/usr/bin/env bash
# Astria Studio database tests on a local Postgres (PGHOST/PGPORT/PGUSER as usual): makes a scratch database, applies a
# stand-in for Supabase and Primegram X, Aurora AI's migrations and Astria Studio's, then runs studio_db.test.sql.
set -euo pipefail
cd "$(dirname "$0")"
DB=${STUDIO_TEST_DB:-astria_studio_test}
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null 2>&1
$P -d "$DB" -f studio_base.sql >/dev/null
for f in 20261211180000_aurora_ai_free_and_my_chats 20261211210000_aurora_ai_models 20261211230000_aurora_ai_plans 20261217150000_aurora_ai_admin \
         20261217180000_aurora_ai_guest_two 20261222090000_aurora_ai_credits 20261222100000_aurora_ai_credits_app 20261222110000_aurora_ai_credits_admin \
         20261223130000_aurora_ai_media 20261223180000_astria_studio; do
  $P -d "$DB" -f "../migrations/$f.sql" >/dev/null 2>&1 || { echo "migration $f failed"; $P -d "$DB" -f "../migrations/$f.sql"; exit 1; }
done
# the studio migration runs twice without trouble
$P -d "$DB" -f ../migrations/20261223180000_astria_studio.sql >/dev/null 2>&1
$P -d "$DB" -f studio_db.test.sql 2>&1 | sed -e 's/^.*NOTICE:  //' | grep -v '^$'
echo "all database tests passed"
$P -d postgres -c "drop database $DB" >/dev/null
