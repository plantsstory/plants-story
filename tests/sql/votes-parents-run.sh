#!/bin/bash
# 12-13 votes / parent photo SQL scenarios on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
set -e -o pipefail
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ao_vptest" -c "create database ao_vptest"
psql -q -v ON_ERROR_STOP=1 -d ao_vptest -f tests/sql/votes-parents-stub.sql
psql -q -v ON_ERROR_STOP=1 -d ao_vptest -f supabase/migrations/20261213100000_votes_private_parent_photos.sql > /dev/null
psql -q -t -A -v ON_ERROR_STOP=1 -d ao_vptest -f tests/sql/votes_parents.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database ao_vptest"
