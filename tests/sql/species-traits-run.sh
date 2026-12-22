#!/bin/bash
# 12-22 原種の「生え方」と「葉柄の断面」 (20261222200000_species_traits.sql) on a local throwaway Postgres
# (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres). The migration runs twice (it must run again).
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_traitstest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB encoding 'UTF8' template template0"
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/species-traits-stub.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261222200000_species_traits.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261222200000_species_traits.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261222210000_species_traits_no_sizes.sql > /dev/null
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/species-traits.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
