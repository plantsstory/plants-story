#!/bin/bash
# 12-19 plants phase 2 (元の株・親株のつながり) SQL scenarios on a local throwaway Postgres
# (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stub → phase 1 → (phase-1 get_plant kept as get_plant_v1 for comparison) → phase 1 again → phase 2 twice
# (the second run checks that the file can run again) → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_pl2test
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -c "alter function public.get_plant(bigint) rename to get_plant_v1"
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null 2>&1
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null 2>&1
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-phase2.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
