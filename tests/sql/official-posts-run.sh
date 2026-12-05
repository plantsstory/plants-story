#!/bin/bash
# 運営として投稿する SQL scenarios on a local throwaway Postgres (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres).
set -e -o pipefail
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ao_optest" -c "create database ao_optest"
psql -q -v ON_ERROR_STOP=1 -d ao_optest -f tests/sql/official-origins-stub.sql
psql -q -v ON_ERROR_STOP=1 -d ao_optest -f supabase/migrations/20261205120000_official_photos.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d ao_optest -f supabase/migrations/20261205130000_official_origins.sql > /dev/null
psql -q -v ON_ERROR_STOP=1 -d ao_optest -f supabase/migrations/20261205140000_official_posts.sql > /dev/null
# twice: running it again changes nothing
psql -q -v ON_ERROR_STOP=1 -d ao_optest -f supabase/migrations/20261205140000_official_posts.sql > /dev/null
psql -q -t -A -v ON_ERROR_STOP=1 -d ao_optest -f tests/sql/official_posts.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database ao_optest"
echo "official-posts sql tests passed"
