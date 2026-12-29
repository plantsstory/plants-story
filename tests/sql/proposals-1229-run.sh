#!/bin/bash
# 12-29 (owner 「1〜9を全部進める」): my_updates, the posting limits and the merge guard on a local throwaway Postgres
# (PG* env vars, e.g. PGHOST=/path/sock PGPORT=5544 PGUSER=postgres). Each file runs twice, then the scenarios.
set -e -o pipefail
cd "$(dirname "$0")/../.."
DB=ao_p1229test
psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB" -c "create database $DB encoding 'UTF8' template template0"
export PGOPTIONS="-c client_min_messages=warning"
for s in plants-stub plants-admin-stub plants-reports-stub plant-events-stub plants-register-stub proposals-1229-stub; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/sql/$s.sql > /dev/null
done
for f in 20261008190000_my_updates 20261219100000_plants 20261219200000_plants_phase2 20261219300000_plants_phase3 20261219400000_plants_admin \
         20261219500000_plants_reports 20261219600000_plant_events 20261219700000_plants_seedling_private \
         20261219800000_plants_register 20261219900000_plant_follows 20261219960000_grow_wishes 20261221110000_plants_open_for_everyone 20261222100000_user_blocks \
         ${NEW-20261229200000_my_updates_asks 20261229210000_post_limits 20261229220000_merge_guard 20261229200000_my_updates_asks 20261229210000_post_limits 20261229220000_merge_guard 20261229230000_share_plants 20261229230000_share_plants}; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/migrations/$f.sql > /dev/null
done
PGOPTIONS= psql -q -t -A -v ON_ERROR_STOP=${STOP-1} -d $DB -f tests/sql/proposals-1229.sql 2>&1 | grep -v "^$" | sed "s/^psql:[^ ]* //"
psql -q -c "drop database $DB"
