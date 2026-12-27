#!/bin/bash
# 12-19 フォロー と 「フォロー中の人の株」 (20261219900000_plant_follows.sql) SQL scenarios on a local throwaway Postgres
# (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stubs → the plant files 100000 … 800000 → this file twice (the second run checks that it can run again) → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_plfollowtest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB encoding 'UTF8' template template0"
export PGOPTIONS="-c client_min_messages=warning"
for s in plants-stub plants-admin-stub plants-reports-stub plant-events-stub plants-register-stub; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/$s.sql > /dev/null
done
for f in 20261219100000_plants 20261219200000_plants_phase2 20261219300000_plants_phase3 20261219400000_plants_admin \
         20261219500000_plants_reports 20261219600000_plant_events 20261219700000_plants_seedling_private \
         20261219800000_plants_register; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/$f.sql > /dev/null
done
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219900000_plant_follows.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219900000_plant_follows.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261227220000_list_followers.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261227220000_list_followers.sql > /dev/null
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plant-follows.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
