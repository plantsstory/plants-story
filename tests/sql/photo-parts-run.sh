#!/bin/bash
# 12-26 写真の部位 (20261226200000_photo_parts.sql) on a local throwaway Postgres (PG* env vars, e.g.
# PGHOST=/path/sock PGPORT=5544 PGUSER=postgres). stubs → the plant files → this file twice → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_parttest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
for f in tests/sql/plants-stub.sql tests/sql/plants-admin-stub.sql tests/sql/plants-reports-stub.sql \
  supabase/migrations/20261219{100000_plants,200000_plants_phase2,300000_plants_phase3,400000_plants_admin,500000_plants_reports,970000_plant_link}.sql \
  supabase/migrations/20261220120000_plant_seed_mark.sql supabase/migrations/20261221110000_plants_open_for_everyone.sql \
  supabase/migrations/20261226200000_photo_parts.sql supabase/migrations/20261226200000_photo_parts.sql \
  supabase/migrations/20261226210000_admin_plant_photo_part.sql supabase/migrations/20261226210000_admin_plant_photo_part.sql; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f "$f" > /dev/null
done
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/photo-parts.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
