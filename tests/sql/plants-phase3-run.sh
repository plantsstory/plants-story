#!/bin/bash
# 12-19 plants phase 3 (育てている / 手放した, 鉢数, cultivar_plant_stats) SQL scenarios on a local throwaway Postgres
# (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stub → phase 1 → phase 2 → (phase-2 get_plant kept as get_plant_v2, phase-1 list_plants as list_plants_v1, for
# comparison) → phase 1 and 2 again → phase 3 twice (the second run checks that the file can run again) → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_pl3test
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -c "alter function public.get_plant(bigint) rename to get_plant_v2" \
                                  -c "alter function public.list_plants(bigint, uuid, int) rename to list_plants_v1"
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null 2>&1
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null 2>&1
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219300000_plants_phase3.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219300000_plants_phase3.sql > /dev/null 2>&1
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-phase3.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
