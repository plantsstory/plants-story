#!/bin/bash
# 12-25 「自分の株」の「記録が古い順」 (20261225110000_my_plants_last_record.sql) on a local throwaway Postgres (PG* env vars,
# e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres). stubs → the plant files → this file twice → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_lastrectest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-admin-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-reports-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plant-events-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219300000_plants_phase3.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219400000_plants_admin.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219500000_plants_reports.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219600000_plant_events.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261225110000_my_plants_last_record.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261225110000_my_plants_last_record.sql > /dev/null
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/my-plants-last-record.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
