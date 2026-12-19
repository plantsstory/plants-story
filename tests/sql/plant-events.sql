-- 12-19 個人の株ページ: 成長記録の出来事 (20261219600000_plant_events.sql) — who reads, who writes, what is refused.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
-- every event of a plant (as the database) / the ones the current role sees
create function pg_temp.all_evs(p bigint) returns int language sql security definer as $$ select count(*)::int from public.plant_events where plant_id = p $$;
create function pg_temp.seen(p bigint) returns int language sql as $$ select count(*)::int from public.plant_events where plant_id = p $$;
create function pg_temp.add(p bigint, k text, d date, n text default null) returns bigint language sql as $$
  insert into public.plant_events (plant_id, kind, on_date, note) values (p, k, d, n) returning id $$;
create function pg_temp.ev(n text) returns public.plant_events language sql security definer as $$ select * from public.plant_events where note = n order by id desc limit 1 $$;
create function pg_temp.open_gate(p_on boolean) returns void language plpgsql security definer as $$
begin
  execute format('create or replace function public.plants_open() returns boolean language sql stable set search_path to ''public'' as $f$ select %L::boolean $f$', p_on);
end $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
select pg_temp.ok('rls-on', (select relrowsecurity from pg_class where oid = 'public.plant_events'::regclass));
select pg_temp.ok('anon-read-only', has_table_privilege('anon', 'public.plant_events', 'select')
                                    and not has_table_privilege('anon', 'public.plant_events', 'insert')
                                    and not has_table_privilege('anon', 'public.plant_events', 'update')
                                    and not has_table_privilege('anon', 'public.plant_events', 'delete'));
select pg_temp.ok('column-grants', has_column_privilege('authenticated', 'public.plant_events', 'note', 'insert')
                                   and has_column_privilege('authenticated', 'public.plant_events', 'plant_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.plant_events', 'user_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.plant_events', 'created_at', 'insert')
                                   and not has_column_privilege('authenticated', 'public.plant_events', 'plant_id', 'update')
                                   and not has_column_privilege('authenticated', 'public.plant_events', 'user_id', 'update')
                                   and has_column_privilege('authenticated', 'public.plant_events', 'on_date', 'update'));
select pg_temp.ok('helpers', not has_function_privilege('authenticated', 'public.plant_events_check()', 'execute')
                             and has_function_privilege('anon', 'public.plant_events_readable(bigint)', 'execute'));
select pg_temp.ok('suspend-trigger', exists (select 1 from pg_trigger where tgrelid = 'public.plant_events'::regclass and tgname = 'a_block_suspended_trg'));

-- ---------- 1 setup (as the database) ----------
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility) values
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'APUB', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BPUB', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BPRIV', 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BHID', 'public'),
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'CPUB', 'public');
insert into public.plant_events (plant_id, user_id, kind, on_date, note) values
 (pg_temp.pid('BPUB'), '00000000-0000-0000-0000-00000000000b', 'repot', '2025-09-01', 'b-pub-1'),
 (pg_temp.pid('BPRIV'), '00000000-0000-0000-0000-00000000000b', 'leaf', '2025-10-01', 'b-priv-1'),
 (pg_temp.pid('BHID'), '00000000-0000-0000-0000-00000000000b', 'flower', '2025-11-01', 'b-hid-1');

-- ---------- 2 the trial: the gate is closed ----------
:asB
select pg_temp.ok('closed-owner-reads-nothing', pg_temp.seen(pg_temp.pid('BPUB')) = 0);
select pg_temp.fails('closed-owner-cannot-add', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, 'row-level security');
with d as (delete from public.plant_events where note = 'b-pub-1' returning 1)
select pg_temp.ok('closed-owner-cannot-delete', (select count(*) from d) = 0 and pg_temp.all_evs(pg_temp.pid('BPUB')) = 1);
:asAnon
select pg_temp.ok('closed-anon', pg_temp.seen(pg_temp.pid('BPUB')) = 0);
:asA
select pg_temp.ok('closed-admin-reads-all', pg_temp.seen(pg_temp.pid('BPUB')) = 1 and pg_temp.seen(pg_temp.pid('BPRIV')) = 1);
select pg_temp.ok('closed-admin-adds-own', pg_temp.add(pg_temp.pid('APUB'), 'flower', current_date, 'a-1') is not null);
select pg_temp.ok('stored-owner', (pg_temp.ev('a-1')).user_id = '00000000-0000-0000-0000-00000000000a');
select pg_temp.fails('admin-not-on-others', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, 'row-level security');
with u as (update public.plant_events set note = 'x' where note = 'b-pub-1' returning 1)
select pg_temp.ok('admin-cannot-change-others', (select count(*) from u) = 0);

-- ---------- 3 open to everyone ----------
select pg_temp.open_gate(true);
:asB
select pg_temp.ok('owner-adds', pg_temp.add(pg_temp.pid('BPUB'), 'leaf', current_date, '  3枚目  ') is not null);
select pg_temp.ok('note-trimmed', (pg_temp.ev('3枚目')).note = '3枚目');
select pg_temp.ok('blank-add', pg_temp.add(pg_temp.pid('BPUB'), 'division', current_date - 3, '   ') is not null);
select pg_temp.ok('blank-note-none', (select count(*) = 1 and bool_and(e.note is null) from public.plant_events e where e.plant_id = pg_temp.pid('BPUB') and e.kind = 'division'));
select pg_temp.ok('owner-adds-private', pg_temp.add(pg_temp.pid('BPRIV'), 'repot', '2024-04-01', 'b-priv-2') is not null);
select pg_temp.ok('tomorrow-ok', pg_temp.add(pg_temp.pid('BPUB'), 'repot', ((now() at time zone 'Asia/Tokyo')::date + 1), 'tomorrow') is not null);
select pg_temp.fails('bad-kind', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'water', current_date)$q$, 'plant_events_kind');
select pg_temp.fails('other-needs-note', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'other', current_date)$q$, 'plant_events_other_says');
select pg_temp.fails('other-blank-note', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'other', current_date, '  ')$q$, 'plant_events_other_says');
select pg_temp.ok('other-with-note', pg_temp.add(pg_temp.pid('BPUB'), 'other', current_date, '肥料を変えた') is not null);
select pg_temp.fails('note-too-long', format('select pg_temp.add(pg_temp.pid(%L), %L, current_date, %L)', 'BPUB', 'repot', repeat('あ', 201)), 'plant_events_note_len');
select pg_temp.ok('note-200-ok', pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date, repeat('い', 200)) is not null);
select pg_temp.fails('date-too-old', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', '1900-01-01')$q$, 'plant_events_date_range');
select pg_temp.fails('date-future', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date + 5)$q$, 'future');
select pg_temp.fails('date-null', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', null)$q$, 'on_date');
select pg_temp.fails('no-owner-column', $q$insert into public.plant_events (plant_id, user_id, kind, on_date) values (pg_temp.pid('BPUB'), '00000000-0000-0000-0000-00000000000c', 'repot', current_date)$q$, 'permission denied');
select pg_temp.fails('missing-plant', $q$select pg_temp.add(999999, 'repot', current_date)$q$, 'row-level security');
-- changes: kind, day and note only
with u as (update public.plant_events set kind = 'flower', note = 'b-pub-1 changed', on_date = '2025-09-02' where note = 'b-pub-1' returning 1)
select pg_temp.ok('owner-changes', (select count(*) from u) = 1 and (pg_temp.ev('b-pub-1 changed')).on_date = '2025-09-02');
select pg_temp.fails('no-move-plant', $q$update public.plant_events set plant_id = pg_temp.pid('BPRIV') where note = 'b-pub-1 changed'$q$, 'permission denied');
select pg_temp.fails('change-to-future', $q$update public.plant_events set on_date = current_date + 9 where note = 'b-pub-1 changed'$q$, 'future');
select pg_temp.fails('change-other-no-note', $q$update public.plant_events set kind = 'other', note = null where note = 'b-pub-1 changed'$q$, 'plant_events_other_says');
:asC
select pg_temp.fails('other-person-cannot-add', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, 'row-level security');
select pg_temp.ok('other-person-own', pg_temp.add(pg_temp.pid('CPUB'), 'repot', current_date, 'c-1') is not null);
-- someone else's events: seen on a public page, not on a private or hidden one; never changed or deleted
select pg_temp.ok('member-sees-public', pg_temp.seen(pg_temp.pid('BPUB')) = 6);
select pg_temp.ok('member-not-private', pg_temp.seen(pg_temp.pid('BPRIV')) = 0);
with u as (update public.plant_events set note = 'hacked' where plant_id = pg_temp.pid('BPUB') returning 1)
select pg_temp.ok('member-cannot-change', (select count(*) from u) = 0);
with d as (delete from public.plant_events where plant_id = pg_temp.pid('BPUB') returning 1)
select pg_temp.ok('member-cannot-delete', (select count(*) from d) = 0 and pg_temp.all_evs(pg_temp.pid('BPUB')) = 6);
-- C cannot move its own event onto B's plant (plant_id has no update grant), and update cannot take another owner
select pg_temp.fails('member-no-owner-update', $q$update public.plant_events set user_id = '00000000-0000-0000-0000-00000000000b' where note = 'c-1'$q$, 'permission denied');
:asAnon
select pg_temp.ok('anon-sees-public', pg_temp.seen(pg_temp.pid('BPUB')) = 6);
select pg_temp.ok('anon-not-private', pg_temp.seen(pg_temp.pid('BPRIV')) = 0);
select pg_temp.fails('anon-cannot-add', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, 'permission denied');
:asB
select pg_temp.ok('owner-sees-private', pg_temp.seen(pg_temp.pid('BPRIV')) = 2);
-- 非表示 by the admin: the page is private, so its events go with it
:asA
select pg_temp.ok('hide', (public.admin_hide_plant(pg_temp.pid('BHID'), true) ->> 'success')::boolean);
:asC
select pg_temp.ok('hidden-not-seen', pg_temp.seen(pg_temp.pid('BHID')) = 0);
:asAnon
select pg_temp.ok('hidden-not-seen-anon', pg_temp.seen(pg_temp.pid('BHID')) = 0);
:asB
select pg_temp.ok('hidden-owner-still-sees', pg_temp.seen(pg_temp.pid('BHID')) = 1);
-- made private by the owner: gone for others at once
update public.plants set visibility = 'private' where nickname = 'BPUB';
:asC
select pg_temp.ok('made-private', pg_temp.seen(pg_temp.pid('BPUB')) = 0);
:asB
update public.plants set visibility = 'public' where nickname = 'BPUB';

-- ---------- 4 利用停止 ----------
:asDb
insert into public.account_suspensions values ('00000000-0000-0000-0000-00000000000b', null);
:asB
select pg_temp.fails('suspended-cannot-add', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, '利用を停止');
select pg_temp.fails('suspended-cannot-change', $q$update public.plant_events set note = 'x' where note = 'b-pub-1 changed'$q$, '利用を停止');
with d as (delete from public.plant_events where note = 'tomorrow' returning 1)
select pg_temp.ok('suspended-can-delete', (select count(*) from d) = 1);
:asDb
delete from public.account_suspensions;

-- ---------- 5 at most 500 on one plant ----------
insert into public.plant_events (plant_id, user_id, kind, on_date)
  select pg_temp.pid('CPUB'), '00000000-0000-0000-0000-00000000000c', 'leaf', current_date - g from generate_series(1, 499) g;
:asC
select pg_temp.fails('limit-500', $q$select pg_temp.add(pg_temp.pid('CPUB'), 'repot', current_date)$q$, 'too many events');
with d as (delete from public.plant_events where plant_id = pg_temp.pid('CPUB') and note is null and on_date = current_date - 1 returning 1)
select pg_temp.ok('limit-room-after-delete', (select count(*) from d) = 1 and pg_temp.add(pg_temp.pid('CPUB'), 'repot', current_date, 'c-2') is not null);

-- ---------- 6 the plant going takes its events ----------
:asB
with d as (delete from public.plants where nickname = 'BPRIV' returning 1)
select pg_temp.ok('owner-delete-plant', (select count(*) from d) = 1);
:asDb
select pg_temp.ok('cascade-owner', (select count(*) from public.plant_events where note like 'b-priv-%') = 0);
:asA
select pg_temp.ok('admin-delete-plant', (public.admin_delete_plant(pg_temp.pid('CPUB')) ->> 'success')::boolean);
:asDb
select pg_temp.ok('cascade-admin', (select count(*) from public.plant_events where user_id = '00000000-0000-0000-0000-00000000000c') = 0);

-- ---------- 7 closed again: back to admin only ----------
select pg_temp.open_gate(false);
:asAnon
select pg_temp.ok('reclosed-anon', pg_temp.seen(pg_temp.pid('BPUB')) = 0);
:asB
select pg_temp.ok('reclosed-owner', pg_temp.seen(pg_temp.pid('BPUB')) = 0);
select pg_temp.fails('reclosed-owner-add', $q$select pg_temp.add(pg_temp.pid('BPUB'), 'repot', current_date)$q$, 'row-level security');
:asA
select pg_temp.ok('reclosed-admin', pg_temp.seen(pg_temp.pid('BPUB')) = 5);
