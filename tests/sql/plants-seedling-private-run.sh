#!/bin/bash
# 12-19 「実生だけ自分だけにできる」 (20261219700000_plants_seedling_private.sql) SQL scenarios on a local throwaway
# Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stub → phase 1 → 2 → 3 → admin → reports → events → rows written before the file (legacy) → the file twice
# (the second run checks that it can run again) → scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_plseedtest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-admin-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-reports-stub.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plant-events-stub.sql
for f in 20261219100000_plants 20261219200000_plants_phase2 20261219300000_plants_phase3 20261219400000_plants_admin \
         20261219500000_plants_reports 20261219600000_plant_events; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/$f.sql > /dev/null
done
# plants saved as 自分だけ before the rule (the file turns the non-seed ones public, but not hidden / private-entry ones)
psql -q -v ON_ERROR_STOP=1 -d $DB <<'SQL' > /dev/null
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation, visibility) values
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'L-clone', 'clone', 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'L-none', null, 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'L-seed', 'seed', 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'L-pub', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 2, 'x', 'L-entry', 'clone', 'private');
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation, visibility, hidden_by_admin) values
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'L-hidden', 'clone', 'private', true);
SQL
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219700000_plants_seedling_private.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261219700000_plants_seedling_private.sql > /dev/null 2>&1
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/plants-seedling-private.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
