-- 12-19 個人の株ページ 第3段階（設計案）: status (育てている / 手放した), status_changed_on, count (鉢数),
-- list_plants / get_plant with the new fields, cultivar_plant_stats.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
-- read as the database (the browser roles may not see the row)
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
create function pg_temp.row_of(n text) returns public.plants language sql security definer as $$ select * from public.plants where nickname = n $$;
create function pg_temp.all_ids() returns setof bigint language sql security definer as $$ select id from public.plants $$;
create function pg_temp.today_jst() returns date language sql as $$ select (now() at time zone 'Asia/Tokyo')::date $$;
-- "people/plants/gone" from cultivar_plant_stats
create function pg_temp.stats(c bigint) returns text language sql as $$
  select people || '/' || plants || '/' || gone from public.cultivar_plant_stats(c) $$;
-- the same numbers counted from what list_plants shows the same viewer
create function pg_temp.from_list(c bigint) returns text language sql as $$
  select count(distinct e ->> 'user_id') filter (where e ->> 'status' = 'growing') || '/'
         || count(*) filter (where e ->> 'status' = 'growing') || '/'
         || count(*) filter (where e ->> 'status' = 'gone')
    from jsonb_array_elements(public.list_plants(c, null, 200)) e $$;
-- old fields unchanged: compare with phase 2's get_plant (get_plant_v2) and phase 1's list_plants (list_plants_v1)
create function pg_temp.sorted(j jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e order by (e ->> 'id')::bigint), '[]'::jsonb) from jsonb_array_elements(j) e $$;
create function pg_temp.same_as_before() returns boolean language plpgsql as $$
declare i bigint; c bigint; u uuid; g jsonb; begin
  for i in select pg_temp.all_ids() loop
    g := public.get_plant(i);
    if (g - 'status' - 'status_changed_on' - 'count') is distinct from public.get_plant_v2(i) then return false; end if;
    if g is not null and not (g ?& array['status', 'status_changed_on', 'count']) then return false; end if;
  end loop;
  foreach c in array array[1, 4, 999]::bigint[] loop
    if pg_temp.sorted((select coalesce(jsonb_agg(e - 'status' - 'count'), '[]'::jsonb) from jsonb_array_elements(public.list_plants(c, null, 200)) e))
       is distinct from pg_temp.sorted(public.list_plants_v1(c, null, 200)) then return false; end if;
    if exists (select 1 from jsonb_array_elements(public.list_plants(c, null, 200)) e where not (e ?& array['status', 'count'])) then return false; end if;
    -- the order is the same too
    if (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.list_plants(c, null, 200)) with ordinality x(e, o))
       is distinct from (select array_agg((e ->> 'id')::bigint order by o) from jsonb_array_elements(public.list_plants_v1(c, null, 200)) with ordinality x(e, o)) then return false; end if;
  end loop;
  foreach u in array array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c']::uuid[] loop
    if pg_temp.sorted((select coalesce(jsonb_agg(e - 'status' - 'count'), '[]'::jsonb) from jsonb_array_elements(public.list_plants(null, u, 200)) e))
       is distinct from pg_temp.sorted(public.list_plants_v1(null, u, 200)) then return false; end if;
  end loop;
  return true; end $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 1 shape: columns, defaults, function result, rights, policies unchanged ----------
select pg_temp.ok('col-status', (select data_type = 'text' and is_nullable = 'NO' and column_default like '''growing''%'
                                   from information_schema.columns where table_name = 'plants' and column_name = 'status'));
select pg_temp.ok('col-status-day', (select data_type = 'date' and is_nullable = 'YES' and column_default is null
                                       from information_schema.columns where table_name = 'plants' and column_name = 'status_changed_on'));
select pg_temp.ok('col-count', (select data_type = 'smallint' and is_nullable = 'NO' and column_default = '1'
                                  from information_schema.columns where table_name = 'plants' and column_name = 'count'));
select pg_temp.ok('stats-columns', pg_get_function_result('public.cultivar_plant_stats(bigint)'::regprocedure) = 'TABLE(people integer, plants integer, gone integer)');
select pg_temp.ok('stats-definer', (select prosecdef and provolatile = 's' and proconfig @> array['search_path=public']
                                      from pg_proc where oid = 'public.cultivar_plant_stats(bigint)'::regprocedure));
select pg_temp.ok('stats-exec-anon', has_function_privilege('anon', 'public.cultivar_plant_stats(bigint)', 'execute'));
select pg_temp.ok('stats-exec-auth', has_function_privilege('authenticated', 'public.cultivar_plant_stats(bigint)', 'execute'));
select pg_temp.ok('list-exec-anon', has_function_privilege('anon', 'public.list_plants(bigint, uuid, int)', 'execute'));
select pg_temp.ok('get-exec-anon', has_function_privilege('anon', 'public.get_plant(bigint)', 'execute'));
select pg_temp.ok('day-trigger-not-callable', not has_function_privilege('authenticated', 'public.plants_status_day()', 'execute'));
select pg_temp.ok('col-grants', has_column_privilege('authenticated', 'public.plants', 'status', 'update')
                                and has_column_privilege('authenticated', 'public.plants', 'count', 'update')
                                and has_column_privilege('authenticated', 'public.plants', 'status_changed_on', 'update')
                                and has_column_privilege('authenticated', 'public.plants', 'count', 'insert')
                                and not has_column_privilege('anon', 'public.plants', 'status', 'update'));
-- the four plants policies, as phase 1 wrote them
select pg_temp.ok('policies-unchanged', (select count(*) = 4 from pg_policies where tablename = 'plants')
                  and (select qual like '%user_id = auth.uid()%plants_open()%is_admin()%' and with_check = '(user_id = auth.uid())'
                         from pg_policies where tablename = 'plants' and policyname = 'Plants: owner changes'));

-- ---------- 2 setup (as the database) ----------
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', null);
insert into public.cultivars (id, cultivar_name, type) values (4, 'Anthurium other', 'species');
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility, status, count) values
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'A1',  'public',  'growing', 1),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'A2',  'public',  'gone',    1),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'AP',  'private', 'growing', 1),
 ('00000000-0000-0000-0000-00000000000a', 4, 'x', 'A4',  'public',  'growing', 1),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'B1',  'public',  'growing', 1),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'B2',  'public',  'growing', 2),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BP',  'private', 'growing', 1),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BG',  'public',  'gone',    1),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BPG', 'private', 'gone',    1),
 ('00000000-0000-0000-0000-00000000000b', 4, 'x', 'B4P', 'private', 'growing', 1),
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C1',  'public',  'growing', 3),
 ('00000000-0000-0000-0000-00000000000c', 4, 'x', 'C4G', 'public',  'gone',    1);
-- a plant made without status/count takes the defaults
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'DEF');
select pg_temp.ok('default-values', (select status = 'growing' and count = 1 and status_changed_on is null from public.plants where nickname = 'DEF'));
delete from public.plants where nickname = 'DEF';

-- ---------- 3 checks reject bad values ----------
select pg_temp.fails('bad-status', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, status) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'sold')$q$, 'plants_status_kind');
select pg_temp.fails('bad-status-case', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, status) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'Growing')$q$, 'plants_status_kind');
select pg_temp.fails('null-status', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, status) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', null)$q$, 'null value');
select pg_temp.fails('count-zero', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, count) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 0)$q$, 'plants_count_range');
select pg_temp.fails('count-negative', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, count) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', -1)$q$, 'plants_count_range');
select pg_temp.fails('count-1000', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, count) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 1000)$q$, 'plants_count_range');
select pg_temp.fails('count-null', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, count) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', null)$q$, 'null value');
select pg_temp.fails('count-too-big-for-smallint', $q$insert into public.plants (user_id, cultivar_id, cultivar_name, count) values ('00000000-0000-0000-0000-00000000000c', 1, 'x', 40000)$q$, 'out of range');
update public.plants set count = 999 where nickname = 'C1';
select pg_temp.ok('count-999-ok', (pg_temp.row_of('C1')).count = 999);
update public.plants set count = 3 where nickname = 'C1';

-- ---------- 4 gate closed: a non-admin gets zero, like list_plants gets [] ----------
:asB
select pg_temp.ok('closed-member-stats', pg_temp.stats(1) = '0/0/0' and pg_temp.stats(4) = '0/0/0');
select pg_temp.ok('closed-member-one-row', (select count(*) = 1 from public.cultivar_plant_stats(1)));
select pg_temp.ok('closed-member-list', public.list_plants(1, null, 200) = '[]'::jsonb and pg_temp.from_list(1) = '0/0/0');
select pg_temp.ok('closed-member-get', public.get_plant(pg_temp.pid('B1')) is null);
-- and can't change their own plant (the policy's gate)
update public.plants set status = 'gone', count = 7 where nickname = 'BP';
select pg_temp.ok('closed-member-no-update', (pg_temp.row_of('BP')).status = 'growing' and (pg_temp.row_of('BP')).count = 1);
:asC
select pg_temp.ok('closed-other-stats', pg_temp.stats(1) = '0/0/0');
:asAnon
select pg_temp.ok('closed-anon-stats', pg_temp.stats(1) = '0/0/0' and public.list_plants(1, null, 200) = '[]'::jsonb);
select pg_temp.ok('closed-anon-one-row', (select count(*) = 1 from public.cultivar_plant_stats(1)));
-- the admin while closed: public + own private (list_plants' rule; another person's private is not counted)
:asA
select pg_temp.ok('closed-admin-stats', pg_temp.stats(1) = '3/5/2');
select pg_temp.ok('closed-admin-matches-list', pg_temp.stats(1) = pg_temp.from_list(1) and pg_temp.stats(4) = pg_temp.from_list(4));
select pg_temp.ok('closed-admin-c4', pg_temp.stats(4) = '1/1/1');
-- the admin adds through the browser role: defaults, and status/count are writable on insert
insert into public.plants (cultivar_id, cultivar_name, nickname) values (1, 'x', 'ADEF');
insert into public.plants (cultivar_id, cultivar_name, nickname, status, count) values (1, 'x', 'AGONE', 'gone', 2);
select pg_temp.ok('browser-insert-defaults', (pg_temp.row_of('ADEF')).status = 'growing' and (pg_temp.row_of('ADEF')).count = 1
                                             and (pg_temp.row_of('ADEF')).status_changed_on is null);
select pg_temp.ok('browser-insert-gone', (pg_temp.row_of('AGONE')).status = 'gone' and (pg_temp.row_of('AGONE')).count = 2
                                         and (pg_temp.row_of('AGONE')).status_changed_on is null);
delete from public.plants where nickname in ('ADEF', 'AGONE');
-- old fields unchanged while closed
:asB
select pg_temp.ok('closed-same-member', pg_temp.same_as_before());
:asA
select pg_temp.ok('closed-same-admin', pg_temp.same_as_before());
:asDb
create or replace function public.plants_open() returns boolean language sql stable as $$ select true $$;

-- ---------- 5 open: who counts what ----------
:asB
-- B sees its own private BP (growing) and BPG (gone)
select pg_temp.ok('open-owner-stats', pg_temp.stats(1) = '3/5/3' and pg_temp.stats(1) = pg_temp.from_list(1));
-- B4P is B's private: B counts it, others don't
select pg_temp.ok('open-owner-c4', pg_temp.stats(4) = '2/2/1' and pg_temp.stats(4) = pg_temp.from_list(4));
:asC
select pg_temp.ok('open-other-stats', pg_temp.stats(1) = '3/4/2' and pg_temp.stats(1) = pg_temp.from_list(1));
-- C on c4: B's private plant not counted (people, plants); C's own gone plant does not make C one of the people
select pg_temp.ok('open-other-no-private', pg_temp.stats(4) = '1/1/1' and pg_temp.stats(4) = pg_temp.from_list(4));
:asAnon
select pg_temp.ok('open-anon-stats', pg_temp.stats(1) = '3/4/2' and pg_temp.stats(4) = '1/1/1' and pg_temp.stats(1) = pg_temp.from_list(1));
:asA
-- the admin: still public + own (list_plants does not give an admin other people's private plants)
select pg_temp.ok('open-admin-stats', pg_temp.stats(1) = '3/5/2' and pg_temp.stats(1) = pg_temp.from_list(1));
-- a page counts once, whatever its count (C1 holds 3 pots, B2 two)
select pg_temp.ok('count-not-summed', (select plants = 5 from public.cultivar_plant_stats(1)));
-- no entry / unknown entry: one row of zeros
select pg_temp.ok('null-cultivar', pg_temp.stats(null) = '0/0/0' and (select count(*) = 1 from public.cultivar_plant_stats(null)));
select pg_temp.ok('unknown-cultivar', pg_temp.stats(999) = '0/0/0');

-- ---------- 6 get_plant / list_plants carry the new fields ----------
:asC
select pg_temp.ok('get-gone', (select g ->> 'status' = 'gone' and (g ->> 'count')::int = 1 and g -> 'status_changed_on' = 'null'::jsonb
                                 from (select public.get_plant(pg_temp.pid('A2')) g) x));
select pg_temp.ok('get-count', (select g ->> 'status' = 'growing' and (g ->> 'count')::int = 3 from (select public.get_plant(pg_temp.pid('C1')) g) x));
select pg_temp.ok('get-others-private-null', public.get_plant(pg_temp.pid('BP')) is null);
select pg_temp.ok('list-fields', (select e ->> 'status' = 'growing' and (e ->> 'count')::int = 3
                                    from jsonb_array_elements(public.list_plants(1, null, 200)) e where (e ->> 'id')::bigint = pg_temp.pid('C1')));
-- 手放した plants stay in the list, as before
select pg_temp.ok('list-keeps-gone', exists (select 1 from jsonb_array_elements(public.list_plants(1, null, 200)) e
                                              where (e ->> 'id')::bigint = pg_temp.pid('A2') and e ->> 'status' = 'gone'));
select pg_temp.ok('list-by-user', (select e ->> 'status' = 'gone' from jsonb_array_elements(public.list_plants(null, '00000000-0000-0000-0000-00000000000b', 200)) e
                                    where (e ->> 'id')::bigint = pg_temp.pid('BG')));
-- every old field the same, for each viewer
select pg_temp.ok('open-same-other', pg_temp.same_as_before());
:asB
select pg_temp.ok('open-same-owner', pg_temp.same_as_before());
:asA
select pg_temp.ok('open-same-admin', pg_temp.same_as_before());
:asAnon
select pg_temp.ok('open-same-anon', pg_temp.same_as_before());

-- ---------- 7 the owner changes status / count; nobody else can ----------
:asB
update public.plants set status = 'gone' where nickname = 'B1';
select pg_temp.ok('owner-gone-day-today', (pg_temp.row_of('B1')).status = 'gone' and (pg_temp.row_of('B1')).status_changed_on = pg_temp.today_jst());
select pg_temp.ok('owner-gone-get', (select g ->> 'status' = 'gone' and g ->> 'status_changed_on' = pg_temp.today_jst()::text
                                       from (select public.get_plant(pg_temp.pid('B1')) g) x));
-- an unrelated change keeps the day
update public.plants set status_changed_on = '2026-01-02' where nickname = 'B1';
update public.plants set memo = 'メモ', count = 5 where nickname = 'B1';
select pg_temp.ok('owner-day-kept', (pg_temp.row_of('B1')).status_changed_on = '2026-01-02' and (pg_temp.row_of('B1')).count = 5);
-- a day given with the change is kept
update public.plants set status = 'growing', status_changed_on = '2026-03-04' where nickname = 'B1';
select pg_temp.ok('owner-given-day', (pg_temp.row_of('B1')).status = 'growing' and (pg_temp.row_of('B1')).status_changed_on = '2026-03-04');
-- back again without a day: today
update public.plants set status = 'gone' where nickname = 'B1';
select pg_temp.ok('owner-day-again', (pg_temp.row_of('B1')).status_changed_on = pg_temp.today_jst());
select pg_temp.fails('owner-bad-status', $q$update public.plants set status = 'died' where nickname = 'B1'$q$, 'plants_status_kind');
select pg_temp.fails('owner-bad-count', $q$update public.plants set count = 0 where nickname = 'B1'$q$, 'plants_count_range');
-- another person's plant: no row changes (RLS), as member or as admin
update public.plants set status = 'gone', count = 9 where nickname = 'A1';
select pg_temp.ok('member-not-others', (pg_temp.row_of('A1')).status = 'growing' and (pg_temp.row_of('A1')).count = 1);
:asA
update public.plants set status = 'growing', count = 9 where nickname = 'B1';
select pg_temp.ok('admin-not-others', (pg_temp.row_of('B1')).status = 'gone' and (pg_temp.row_of('B1')).count = 5);
:asAnon
select pg_temp.fails('anon-update', $q$update public.plants set status = 'gone'$q$, 'permission denied');
:asB
-- the owner's change shows in the numbers: B1 gone; then B2 gone too → B has no growing public plant
select pg_temp.ok('stats-after-gone', pg_temp.stats(1) = '3/4/4');
update public.plants set status = 'gone' where nickname = 'B2';
:asC
select pg_temp.ok('stats-owner-drops-out', pg_temp.stats(1) = '2/2/4' and pg_temp.stats(1) = pg_temp.from_list(1));
:asB
-- B still holds the private BP, so B still counts for B
select pg_temp.ok('stats-own-private-keeps', pg_temp.stats(1) = '3/3/5' and pg_temp.stats(1) = pg_temp.from_list(1));
-- making a plant private takes it out of the others' numbers
update public.plants set visibility = 'private' where nickname = 'BG';
:asC
select pg_temp.ok('stats-private-gone', pg_temp.stats(1) = '2/2/3');
