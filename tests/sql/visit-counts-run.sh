#!/bin/bash
# Visit-count SQL scenarios on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
set -e
set -o pipefail 2>/dev/null || true
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ao_vctest" -c "create database ao_vctest"
psql -q -v ON_ERROR_STOP=1 -d ao_vctest -f tests/sql/visit-counts-stub.sql
psql -q -v ON_ERROR_STOP=1 -d ao_vctest -f supabase/migrations/20261201120000_visit_counts.sql > /dev/null
psql -q -t -A -v ON_ERROR_STOP=1 -d ao_vctest -f tests/sql/visit_counts.sql 2>&1 | grep -v "^$" | sort | uniq -c | sed "s/^psql:[^ ]* //"
psql -q -c "drop database ao_vctest"
echo "visit-count sql tests passed"
