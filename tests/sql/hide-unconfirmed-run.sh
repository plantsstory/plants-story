#!/bin/bash
# 12-19 20261219950000_hide_unconfirmed_names.sql (the opening day: new names waiting for their kind stay out of the
# database's lists) on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
# stubs (the functions as the repo last defined them) → scenarios, which run the file twice.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_hidenewtest
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB encoding 'UTF8' template template0"
export PGOPTIONS="-c client_min_messages=warning"
for s in plants-stub plants-register-stub hide-unconfirmed-stub; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/$s.sql > /dev/null
done
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/20261030130000_alias_search.sql > /dev/null
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=1 -d $DB -f tests/sql/hide-unconfirmed.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
