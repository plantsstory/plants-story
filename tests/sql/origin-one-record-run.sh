#!/bin/bash
# Origin model SQL scenarios on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
set -e -o pipefail
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ao_ortest" -c "create database ao_ortest"
psql -q -v ON_ERROR_STOP=1 -d ao_ortest -f tests/sql/origin-one-record-stub.sql
psql -q -v ON_ERROR_STOP=1 -d ao_ortest -f supabase/migrations/20261130120000_origin_one_record.sql > /dev/null
psql -q -t -A -v ON_ERROR_STOP=1 -d ao_ortest -f tests/sql/origin_one_record.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database ao_ortest"
echo "origin model sql tests passed"
