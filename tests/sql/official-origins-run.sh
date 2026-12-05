#!/bin/bash
# 運営として載せる由来の説 SQL scenarios on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
set -e -o pipefail
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ao_ootest" -c "create database ao_ootest"
psql -q -v ON_ERROR_STOP=1 -d ao_ootest -f tests/sql/official-origins-stub.sql
psql -q -v ON_ERROR_STOP=1 -d ao_ootest -f supabase/migrations/20261205120000_official_photos.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d ao_ootest -f supabase/migrations/20261205130000_official_origins.sql > /dev/null
# twice: running it again changes nothing
psql -q -v ON_ERROR_STOP=1 -d ao_ootest -f supabase/migrations/20261205130000_official_origins.sql > /dev/null
psql -q -t -A -v ON_ERROR_STOP=1 -d ao_ootest -f tests/sql/official_origins.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database ao_ootest"
echo "official-origins sql tests passed"
