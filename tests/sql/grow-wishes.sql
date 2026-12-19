-- 12-19 「育ててみたい」 (20261219960000_grow_wishes.sql): only the owner sees their list, what is refused, what the list
-- shows when a plant or a name changes later, the limits, and that taking one off is never blocked.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
create function pg_temp.open_gate(p_on boolean) returns void language plpgsql security definer as $$
begin
  execute format('create or replace function public.plants_open() returns boolean language sql stable set search_path to ''public'' as $f$ select %L::boolean $f$', p_on);
end $$;
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
create function pg_temp.all_rows() returns int language sql security definer as $$ select count(*)::int from public.grow_wishes $$;
create function pg_temp.seen() returns int language sql as $$ select count(*)::int from public.grow_wishes $$;
create function pg_temp.wish(c bigint, p bigint default null) returns void language sql as $$
  insert into public.grow_wishes (cultivar_id, plant_id) values (c, p) $$;
create function pg_temp.unwish(c bigint) returns int language plpgsql as $$
declare n int;
begin delete from public.grow_wishes where cultivar_id = c; get diagnostics n = row_count; return n; end $$;
create function pg_temp.names(j jsonb) returns text[] language sql as $$
  select coalesce(array_agg(e ->> 'cultivar_name' order by o), '{}') from jsonb_array_elements(j) with ordinality x(e, o) $$;
create function pg_temp.one(j jsonb, n text) returns jsonb language sql as $$
  select e from jsonb_array_elements(j) e where e ->> 'cultivar_name' = n limit 1 $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
:asDb
insert into auth.users values ('00000000-0000-0000-0000-00000000000c') on conflict do nothing;
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', null) on conflict do nothing;
insert into public.cultivars (id, cultivar_name, type, is_private, user_id) values
 (3, 'Anthurium warocqueanum', 'species', false, null),
 (4, 'Anthurium CS [Seedling]', 'seedling', true, '00000000-0000-0000-0000-00000000000c'),
 (5, 'Anthurium ''Later''', 'clone', false, null);
select pg_temp.ok('rls-on', (select relrowsecurity from pg_class where oid = 'public.grow_wishes'::regclass));
select pg_temp.ok('anon-nothing', not has_table_privilege('anon', 'public.grow_wishes', 'select')
                                  and not has_table_privilege('anon', 'public.grow_wishes', 'insert')
                                  and not has_table_privilege('anon', 'public.grow_wishes', 'delete'));
select pg_temp.ok('column-grants', has_column_privilege('authenticated', 'public.grow_wishes', 'cultivar_id', 'insert')
                                   and has_column_privilege('authenticated', 'public.grow_wishes', 'plant_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.grow_wishes', 'user_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.grow_wishes', 'created_at', 'insert')
                                   and not has_table_privilege('authenticated', 'public.grow_wishes', 'update'));
select pg_temp.ok('helper-closed', not has_function_privilege('authenticated', 'public.grow_wishes_check()', 'execute')
                                   and not has_function_privilege('anon', 'public.grow_wishes_check()', 'execute'));
select pg_temp.ok('fn-rights', not has_function_privilege('anon', 'public.list_grow_wishes(int)', 'execute')
                               and has_function_privilege('authenticated', 'public.list_grow_wishes(int)', 'execute'));
select pg_temp.ok('two-triggers', (select count(*) from pg_trigger where tgrelid = 'public.grow_wishes'::regclass and not tgisinternal) = 2);
-- nothing in the file tells anyone about another person's rows: the only function reads auth.uid()'s own
select pg_temp.ok('one-function', (select count(*) from pg_proc where proname in ('list_grow_wishes', 'grow_wishes_check')) = 2
                                  and (select count(*) from pg_proc where proname like '%grow_wish%') = 2);

-- C's plants (C grows carlablackiae in public, a private 実生 of it, 'Later' and warocqueanum); B grows carlablackiae
:asDb
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation, visibility) values
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C-pub', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C-seedpriv', 'seed', 'private'),
 ('00000000-0000-0000-0000-00000000000c', 5, 'x', 'C-later', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000c', 3, 'x', 'C-waro', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'B-own', 'clone', 'public');

-- ---------- 1 closed (the trial): only the admin ----------
:asB
select pg_temp.fails('closed-member-add', $s$ select pg_temp.wish(1) $s$, 'row-level security');
select pg_temp.ok('closed-member-list-empty', public.list_grow_wishes() = '[]'::jsonb);
:asA
select pg_temp.wish(1, pg_temp.pid('C-pub'));
select pg_temp.ok('admin-adds', pg_temp.seen() = 1);
select pg_temp.ok('admin-list', pg_temp.names(public.list_grow_wishes()) = array['Anthurium carlablackiae']);

-- ---------- 2 open ----------
:asDb
select pg_temp.open_gate(true);
:asB
select pg_temp.wish(5, pg_temp.pid('C-later'));
select pg_temp.wish(3);
select pg_temp.wish(1, pg_temp.pid('C-pub'));
select pg_temp.wish(2);   -- one's own private seedling: allowed (it is one's own)
select pg_temp.fails('others-private-seedling', $s$ select pg_temp.wish(4) $s$, 'no such name');
select pg_temp.fails('no-such-name', $s$ select pg_temp.wish(999) $s$, 'no such name');
select pg_temp.fails('plant-of-other-name', $s$ select pg_temp.wish(3, pg_temp.pid('C-pub')) $s$, 'no such plant');
:asB
select pg_temp.ok('take-off-to-retry', pg_temp.unwish(1) = 1);
select pg_temp.fails('own-plant', $s$ select pg_temp.wish(1, pg_temp.pid('B-own')) $s$, 'no such plant');
select pg_temp.fails('private-plant', $s$ select pg_temp.wish(1, pg_temp.pid('C-seedpriv')) $s$, 'no such plant');
select pg_temp.fails('no-such-plant', $s$ select pg_temp.wish(1, 999999) $s$, 'no such plant');
select pg_temp.wish(1, pg_temp.pid('C-pub'));
select pg_temp.fails('twice', $s$ select pg_temp.wish(1) $s$, 'duplicate key');
select pg_temp.fails('owner-is-db', $s$ insert into public.grow_wishes (user_id, cultivar_id) values ('00000000-0000-0000-0000-00000000000c', 3) $s$, 'permission denied');
select pg_temp.fails('no-update', $s$ update public.grow_wishes set created_at = now() - interval '1 year' $s$, 'permission denied');
select pg_temp.ok('B-four', pg_temp.seen() = 4);
-- the list: newest first, B's own only, the plant's link while it is C's public plant
select pg_temp.ok('B-list-order', pg_temp.names(public.list_grow_wishes()) = array['Anthurium carlablackiae', 'Anthurium S', 'Anthurium warocqueanum', 'Anthurium ''Later''']);
select pg_temp.ok('B-list-fields', (select array_agg(k order by k) from jsonb_object_keys(public.list_grow_wishes() -> 0) k)
  = array['cover_path', 'created_at', 'cultivar_id', 'cultivar_name', 'cultivar_type', 'owner_name', 'owner_username', 'plant_id', 'plant_nickname']);
select pg_temp.ok('B-list-plant', (pg_temp.one(public.list_grow_wishes(), 'Anthurium carlablackiae') ->> 'plant_id')::bigint = pg_temp.pid('C-pub')
                                  and pg_temp.one(public.list_grow_wishes(), 'Anthurium carlablackiae') ->> 'owner_username' = 'c'
                                  and pg_temp.one(public.list_grow_wishes(), 'Anthurium warocqueanum') -> 'plant_id' = 'null'::jsonb);
select pg_temp.ok('B-list-limit', jsonb_array_length(public.list_grow_wishes(2)) = 2);
-- nobody else sees or touches B's rows (C is the owner of the plant B saved: still nothing)
:asC
select pg_temp.ok('C-sees-none', pg_temp.seen() = 0 and pg_temp.all_rows() = 5);
select pg_temp.ok('C-list-empty', public.list_grow_wishes() = '[]'::jsonb);
select pg_temp.ok('C-cannot-delete', pg_temp.unwish(1) = 0);
:asA
select pg_temp.ok('admin-sees-own-only', pg_temp.seen() = 1);
:asAnon
select pg_temp.fails('anon-list', $s$ select public.list_grow_wishes() $s$, 'permission denied');
select pg_temp.fails('anon-read', $s$ select count(*) from public.grow_wishes $s$, 'permission denied');
select pg_temp.fails('anon-add', $s$ select pg_temp.wish(3) $s$, 'permission denied');

-- ---------- 3 later changes ----------
-- C's plant is hidden by the admin, C's other plant is given away: B's rows stay, the links go
:asA
select pg_temp.ok('admin-hides', (public.admin_hide_plant(pg_temp.pid('C-pub'), true) ->> 'success')::boolean);
:asC
update public.plants set status = 'gone' where id = pg_temp.pid('C-later');
:asB
select pg_temp.ok('hidden-plant-unlinked', pg_temp.one(public.list_grow_wishes(), 'Anthurium carlablackiae') -> 'plant_id' = 'null'::jsonb
                                           and pg_temp.one(public.list_grow_wishes(), 'Anthurium carlablackiae') -> 'owner_name' = 'null'::jsonb
                                           and pg_temp.one(public.list_grow_wishes(), 'Anthurium carlablackiae') -> 'cover_path' = 'null'::jsonb);
select pg_temp.ok('gone-plant-unlinked', pg_temp.one(public.list_grow_wishes(), 'Anthurium ''Later''') -> 'plant_id' = 'null'::jsonb);
-- a name that becomes another person's private seedling leaves B's list (the row stays, unseen)
:asDb
update public.cultivars set is_private = true, user_id = '00000000-0000-0000-0000-00000000000c' where id = 3;
:asB
select pg_temp.ok('private-later-left-out', not ('Anthurium warocqueanum' = any(pg_temp.names(public.list_grow_wishes()))) and pg_temp.seen() = 4);
:asDb
update public.cultivars set is_private = false, user_id = null where id = 3;

-- ---------- 4 taking off ----------
:asB
select pg_temp.ok('take-off', pg_temp.unwish(5) = 1 and pg_temp.seen() = 3);
-- 利用停止: nothing new, taking off still works
:asDb
insert into public.account_suspensions values ('00000000-0000-0000-0000-00000000000b', null);
:asB
select pg_temp.fails('suspended-add', $s$ select pg_temp.wish(5) $s$, '利用を停止');
select pg_temp.ok('suspended-take-off', pg_temp.unwish(3) = 1);
:asDb
delete from public.account_suspensions;
-- the gate closes again: taking off still works, nothing new
:asDb
select pg_temp.open_gate(false);
:asB
select pg_temp.fails('closed-again-add', $s$ select pg_temp.wish(3) $s$, 'row-level security');
select pg_temp.ok('closed-again-list-empty', public.list_grow_wishes() = '[]'::jsonb);
select pg_temp.ok('closed-again-take-off', pg_temp.unwish(2) = 1);
:asDb
select pg_temp.open_gate(true);

-- ---------- 5 limits ----------
:asDb
insert into public.cultivars (id, cultivar_name, type) select n, 'Anthurium n' || n, 'species' from generate_series(1000, 1600) n;
:asC
do $$ begin
  for n in 1000 .. 1119 loop insert into public.grow_wishes (cultivar_id) values (n); end loop;
end $$;
select pg_temp.fails('rate-limit', $s$ select pg_temp.wish(1120) $s$, 'too many in a short time');
:asDb
update public.grow_wishes set created_at = now() - interval '2 hours';
alter table public.grow_wishes disable trigger grow_wishes_check;
insert into public.grow_wishes (user_id, cultivar_id, created_at)
select '00000000-0000-0000-0000-00000000000c', n, now() - interval '2 days' from generate_series(1120, 1498) n;   -- 499 in all
alter table public.grow_wishes enable trigger grow_wishes_check;
:asC
select pg_temp.ok('limit-499', pg_temp.seen() = 499);
select pg_temp.wish(1499);
select pg_temp.fails('total-limit', $s$ select pg_temp.wish(1500) $s$, 'too many');
select pg_temp.ok('created-at-is-now', (select max(created_at) from public.grow_wishes) > now() - interval '1 minute');
select pg_temp.ok('list-capped', jsonb_array_length(public.list_grow_wishes(10000)) = 500);

-- ---------- 6 deletions ----------
:asDb
delete from public.plants where id = pg_temp.pid('C-pub');
select pg_temp.ok('plant-deleted-link-cleared', (select plant_id from public.grow_wishes where user_id = '00000000-0000-0000-0000-00000000000b' and cultivar_id = 1) is null);
delete from public.cultivars where id = 1499;
select pg_temp.ok('name-deleted-row-gone', not exists (select 1 from public.grow_wishes where cultivar_id = 1499));
delete from auth.users where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.ok('account-deleted-rows-gone', not exists (select 1 from public.grow_wishes where user_id = '00000000-0000-0000-0000-00000000000c'));
