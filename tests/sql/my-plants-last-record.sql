-- 12-25 「記録が古い順」 (20261225110000_my_plants_last_record.sql): one's own plants only, and which day counts.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.pid(n text) returns text language sql security definer as $$ select id::text from public.plants where nickname = n $$;
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role authenticated;'
select pg_temp.ok('grants', has_function_privilege('authenticated', 'public.my_plants_last_record()', 'execute')
                            and not has_function_privilege('anon', 'public.my_plants_last_record()', 'execute'));
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility, created_at) values
 (:A, 1, 'x', 'OWN', 'public', '2026-01-01'), (:A, 1, 'x', 'ARC', 'public', '2026-01-01'), (:A, 1, 'x', 'NODATE', 'public', '2026-01-01'),
 (:A, 1, 'x', 'EV', 'public', '2026-01-01'), (:A, 1, 'x', 'FUTURE', 'public', '2026-01-01'), (:A, 1, 'x', 'NONE', 'public', '2026-01-31 20:00+00'),
 (:B, 1, 'x', 'BPUB', 'public', '2026-01-01'), (:B, 1, 'x', 'BPRIV', 'private', '2026-01-01');
update public.cultivar_images set taken_on = '2025-05-05' where id = '10000000-0000-0000-0000-000000000001';
create function pg_temp.ph(n text, k text, d date, img uuid default null, c timestamptz default now()) returns void language sql security definer as $$
  insert into public.plant_photos (plant_id, user_id, storage_path, image_id, taken_on, created_at)
  select id, user_id, case when img is null then 'pv:' || user_id || '/plants/' || id || '/' || k || '.jpg' end, img, d, c from public.plants where nickname = n $$;
select pg_temp.ph('OWN', 'a', '2024-02-02'); select pg_temp.ph('OWN', 'b', '2026-03-03'); select pg_temp.ph('OWN', 'c', '2025-01-01');
select pg_temp.ph('ARC', 'a', null, '10000000-0000-0000-0000-000000000001');
select pg_temp.ph('NODATE', 'a', '2020-01-01'); select pg_temp.ph('NODATE', 'b', null, null, '2026-04-04 16:00+00');
select pg_temp.ph('EV', 'a', '2026-01-10'); insert into public.plant_events (plant_id, user_id, kind, on_date) select id, user_id, 'repot', '2026-06-06' from public.plants where nickname = 'EV';
select pg_temp.ph('FUTURE', 'a', '2090-01-01');
:asA
select pg_temp.ok('the newest dated photo', public.my_plants_last_record() ->> pg_temp.pid('OWN') = '2026-03-03');
select pg_temp.ok('the archive photo''s own day', public.my_plants_last_record() ->> pg_temp.pid('ARC') = '2025-05-05');
select pg_temp.ok('no date: the day it was added, in Japan', public.my_plants_last_record() ->> pg_temp.pid('NODATE') = '2026-04-05');
select pg_temp.ok('an event later than the photo', public.my_plants_last_record() ->> pg_temp.pid('EV') = '2026-06-06');
select pg_temp.ok('never later than today', public.my_plants_last_record() ->> pg_temp.pid('FUTURE') = to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD'));
select pg_temp.ok('nothing yet: the plant is there, with no day', public.my_plants_last_record() -> pg_temp.pid('NONE') = 'null'::jsonb);
select pg_temp.ok('own plants only, also for the admin', (select count(*) from jsonb_object_keys(public.my_plants_last_record())) = 6);
:asB
select pg_temp.ok('B sees B''s two', (select count(*) from jsonb_object_keys(public.my_plants_last_record())) = 2 and public.my_plants_last_record() ? pg_temp.pid('BPRIV'));
:asAnon
select pg_temp.ok('nobody signed in: empty', public.my_plants_last_record() = '{}'::jsonb);
reset role;
