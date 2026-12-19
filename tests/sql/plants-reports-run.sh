#!/bin/bash
# 12-19 plant page 報告 (通報) SQL scenarios on a local throwaway Postgres (PG* env vars, e.g.
# PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stub → phase 1 → 2 → 3 → admin → reports file twice (the second run checks that the file can run again) → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_plreptest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-admin-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-reports-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219100000_plants.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219200000_plants_phase2.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219300000_plants_phase3.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219400000_plants_admin.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219500000_plants_reports.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219500000_plants_reports.sql > /dev/null 2>&1
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-reports.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
