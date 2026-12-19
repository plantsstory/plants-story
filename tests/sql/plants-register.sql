-- 12-19 「自分の株を登録」 (20261219800000_plants_register.sql): one call finds the 図鑑 name however it is written
-- (or makes it, name only) and makes the plant; a synonym goes to its accepted name; another person's private
-- seedling is never found; the admin relinks a plant and folds a new name into an existing one.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.res(j jsonb) returns text language sql as $$
  select case when (j ->> 'success')::boolean then 'ok' else (j ->> 'error') end $$;
-- read as the database (the browser roles may not see the row)
create function pg_temp.pl(p_id bigint) returns public.plants language sql security definer as $$ select * from public.plants where id = p_id $$;
create function pg_temp.cv(p_name text) returns public.cultivars language sql security definer as $$ select * from public.cultivars where cultivar_name = p_name $$;
create function pg_temp.ncv() returns bigint language sql security definer as $$ select count(*) from public.cultivars $$;
create function pg_temp.lastlog() returns text language sql security definer as $$ select action from public.admin_actions order by id desc limit 1 $$;
create table pg_temp.r (k text primary key, j jsonb);
grant all on pg_temp.r to authenticated, anon;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
:asDb
select pg_temp.ok('anon-cannot-register', not has_function_privilege('anon', 'public.register_plant(text, text, text, text, text, text, text)', 'execute'));
select pg_temp.ok('one-register-plant', (select count(*) from pg_proc where proname = 'register_plant' and pronamespace = 'public'::regnamespace) = 1);
select pg_temp.ok('requests-closed', not has_table_privilege('authenticated', 'public.plant_register_requests', 'select')
                                 and not has_table_privilege('anon', 'public.plant_register_requests', 'select')
                                 and not has_table_privilege('authenticated', 'public.plant_register_requests', 'insert'));
select pg_temp.ok('anon-cannot-relink', not has_function_privilege('anon', 'public.admin_relink_plant(bigint, bigint)', 'execute'));
select pg_temp.ok('anon-cannot-merge', not has_function_privilege('anon', 'public.admin_merge_cultivar(bigint, bigint)', 'execute'));
select pg_temp.ok('keep-owner-closed', not has_function_privilege('authenticated', 'public.plants_keep_owner()', 'execute'));
select pg_temp.ok('key-quotes-x', public.plant_name_key('Anthurium ‘Dark  Mama’') = public.plant_name_key('anthurium "dark mama"')
                              and public.plant_name_key('Anthurium A x B') = public.plant_name_key('Anthurium a×b')
                              and public.plant_name_key('Ａｎｔｈｕｒｉｕｍ ｃｒｙｓｔａｌｌｉｎｕｍ') = 'anthurium crystallinum');
select pg_temp.ok('key-x-in-word-kept', public.plant_name_key('Anthurium xanthophyllum') = 'anthurium xanthophyllum');

-- ---------- 1 closed to members while the trial runs ----------
:asB
select pg_temp.ok('member-closed', pg_temp.res(public.register_plant('crystallinum', 'species')) = 'closed');
:asAnon
select pg_temp.ok('anon-login', true);

-- ---------- 2 the admin: an existing name, however it is written ----------
:asA
insert into pg_temp.r values ('a2', public.register_plant('Ａｎｔｈｕｒｉｕｍ  CRYSTALLINUM', 'other', ' 1号 ', 'public', 'clone'));
:asDb
select pg_temp.ok('width-case-space-found', (select (j ->> 'cultivar_id')::bigint = 10 and not (j ->> 'created_name')::boolean from pg_temp.r where k = 'a2'));
select pg_temp.ok('plant-made', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).nickname = '1号' and (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_id = 10 from pg_temp.r where k = 'a2'));
select pg_temp.ok('plant-name-is-entry', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_name = 'Anthurium crystallinum' from pg_temp.r where k = 'a2'));
:asA
insert into pg_temp.r values ('a3', public.register_plant('Anthurium "Dark Mama"', 'other'));
insert into pg_temp.r values ('a4', public.register_plant('Anthurium DarkMama Red', 'other'));
insert into pg_temp.r values ('a5', public.register_plant('Anthurium oldname', 'species'));
:asDb
select pg_temp.ok('quotes-found', (select (j ->> 'cultivar_id')::bigint = 11 from pg_temp.r where k = 'a3'));
select pg_temp.ok('alias-found', (select (j ->> 'cultivar_id')::bigint = 11 and (j ->> 'cultivar_name') = 'Anthurium ''Dark Mama''' from pg_temp.r where k = 'a4'));
select pg_temp.ok('synonym-to-accepted', (select (j ->> 'cultivar_id')::bigint = 10 and (j ->> 'cultivar_name') = 'Anthurium crystallinum' from pg_temp.r where k = 'a5'));

-- ---------- 3 a new name: name only, the kind for the admin to decide ----------
:asA
insert into pg_temp.r values ('n1', public.register_plant('Anthurium ''Night Sky''', 'other', null, 'private', 'seed'));
insert into pg_temp.r values ('n2', public.register_plant('Anthurium ‘night  sky’', 'other'));
insert into pg_temp.r values ('n3', public.register_plant('newspecies', 'species'));
:asDb
select pg_temp.ok('new-made', (select (j ->> 'created_name')::boolean and (j ->> 'cultivar_name') = 'Anthurium ''Night Sky''' from pg_temp.r where k = 'n1'));
select pg_temp.ok('new-other-is-unknown-clone', (pg_temp.cv('Anthurium ''Night Sky''')).type = 'clone'
                  and (pg_temp.cv('Anthurium ''Night Sky''')).tags = array['parentage:unknown', 'from_plant', 'quick_post', 'needs_kind']);
select pg_temp.ok('new-no-origin', (pg_temp.cv('Anthurium ''Night Sky''')).origins = '[]'::jsonb and not (pg_temp.cv('Anthurium ''Night Sky''')).is_private);
select pg_temp.ok('new-owner', (pg_temp.cv('Anthurium ''Night Sky''')).user_id = '00000000-0000-0000-0000-00000000000a');
select pg_temp.ok('seed-private-kept', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).visibility = 'private' from pg_temp.r where k = 'n1'));
select pg_temp.ok('second-spelling-same-row', (select (j ->> 'cultivar_id') = (select j ->> 'cultivar_id' from pg_temp.r where k = 'n1') and not (j ->> 'created_name')::boolean from pg_temp.r where k = 'n2'));
select pg_temp.ok('new-species', (pg_temp.cv('Anthurium newspecies')).type = 'species' and (pg_temp.cv('Anthurium newspecies')).tags = array['from_plant', 'quick_post', 'needs_kind']
                  and (pg_temp.cv('Anthurium newspecies')).ai_status = 'completed');

-- ---------- 4 what is refused ----------
:asA
select pg_temp.ok('bad-kind', pg_temp.res(public.register_plant('foo', 'hybrid')) = 'kind');
select pg_temp.ok('bad-name-markup', pg_temp.res(public.register_plant('<b>x</b>', 'other')) = 'name');
select pg_temp.ok('bad-name-seedling', pg_temp.res(public.register_plant('x [Seedling]', 'other')) = 'name');
select pg_temp.ok('bad-name-kana', pg_temp.res(public.register_plant('クリスタ', 'other')) = 'name');
select pg_temp.ok('bad-name-short', pg_temp.res(public.register_plant('a', 'other')) = 'name');
select pg_temp.ok('species-with-quotes', pg_temp.res(public.register_plant('''Blue''', 'species')) = 'species_name');
select pg_temp.ok('species-cross', pg_temp.res(public.register_plant('a × b', 'species')) = 'species_name');
select pg_temp.ok('species-sp-quoted-ok', pg_temp.res(public.register_plant('sp. "Peru"', 'species')) = 'ok');
select pg_temp.ok('bad-vis', pg_temp.res(public.register_plant('foo', 'other', null, 'friends')) = 'visibility');
select pg_temp.ok('bad-prop', pg_temp.res(public.register_plant('foo', 'other', null, 'public', 'graft')) = 'propagation');
select pg_temp.ok('bad-genus', pg_temp.res(public.register_plant('foo', 'other', null, 'public', null, 'anthurium; drop')) = 'genus');
-- a non-seed plant asked as private is public (20261219700000)
insert into pg_temp.r values ('v1', public.register_plant('crystallinum', 'species', 'v', 'private', 'clone'));
:asDb
select pg_temp.ok('clone-private-becomes-public', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).visibility = 'public' from pg_temp.r where k = 'v1'));

-- ---------- 5 open to members: another person's private seedling is not found ----------
:asDb
create or replace function public.plants_open() returns boolean language sql stable set search_path to 'public' as $$ select true $$;
:asB
-- (another person's private record of the very same name: nothing is found and nothing is made)
select pg_temp.ok('private-seedling-not-found', pg_temp.res(public.register_plant('Secret', 'other')) = 'name_taken');
insert into pg_temp.r values ('b1', public.register_plant('Secret Garden', 'other', null, 'public', 'clone'));
:asDb
select pg_temp.ok('member-new-name', (select (j ->> 'created_name')::boolean from pg_temp.r where k = 'b1'));
select pg_temp.ok('private-row-untouched', (select count(*) from public.plants where cultivar_id in (13, 14)) = 0);
:asC
insert into pg_temp.r values ('c1', public.register_plant('Secret', 'other'));
:asDb
select pg_temp.ok('own-private-found', (select (j ->> 'cultivar_id')::bigint = 14 from pg_temp.r where k = 'c1'));
select pg_temp.ok('own-private-plant-private', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).visibility = 'private' from pg_temp.r where k = 'c1'));
-- the setting that lets the admin functions rename does nothing for a member
:asB
do $$ begin
  perform set_config('ao.plant_relink', 'on', true);
  update public.plants set cultivar_id = 10 where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'b1');
  raise exception 'should not pass';
exception when others then
  -- (the column is not even writable for the browser roles)
  if sqlerrm not in ('plant owner and name cannot change', 'permission denied for table plants') then raise; end if;
end $$;
select pg_temp.ok('member-setting-useless', true);
-- members: 20 new names a day
:asB
do $$ begin for i in 1..19 loop perform public.register_plant('daily' || i, 'other'); end loop; end $$;
select pg_temp.ok('day-limit', pg_temp.res(public.register_plant('daily-over', 'other')) = 'too_many');
select pg_temp.ok('day-limit-existing-ok', pg_temp.res(public.register_plant('crystallinum', 'species')) = 'ok');
-- suspended
:asDb
insert into public.account_suspensions values ('00000000-0000-0000-0000-00000000000c', null);
:asC
select pg_temp.ok('suspended', pg_temp.res(public.register_plant('crystallinum', 'species')) = 'suspended');
:asDb
delete from public.account_suspensions;
create or replace function public.plants_open() returns boolean language sql stable set search_path to 'public' as $$ select false $$;

-- ---------- 6 a plant's name still cannot change by hand ----------
-- (the browser roles cannot write the column at all; here as the database, where only the trigger stands)
\set asAdb 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true;'
:asDb
do $$ begin
  update public.plants set cultivar_id = 11 where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a2');
  raise exception 'should not pass';
exception when others then
  if sqlerrm <> 'plant owner and name cannot change' then raise; end if;
end $$;
do $$ begin
  perform set_config('ao.plant_relink', 'on', true);
  update public.plants set cultivar_id = 11 where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a2');
  raise exception 'should not pass';
exception when others then
  if sqlerrm <> 'plant owner and name cannot change' then raise; end if;
end $$;
select pg_temp.ok('name-locked-without-admin', true);
:asAdb
do $$ begin
  update public.plants set cultivar_id = 11 where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a2');
  raise exception 'should not pass';
exception when others then
  if sqlerrm <> 'plant owner and name cannot change' then raise; end if;
end $$;
select pg_temp.ok('name-locked-for-admin-too', true);
do $$ begin
  perform set_config('ao.plant_relink', 'on', true);
  update public.plants set cultivar_id = 11, cultivar_name = 'Anthurium ''Dark Mama''' where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a2');
end $$;
select pg_temp.ok('admin-with-setting', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_id = 11 from pg_temp.r where k = 'a2'));

-- ---------- 7 admin_relink_plant ----------
:asB
do $$ begin perform public.admin_relink_plant(1, 10); raise exception 'should not pass';
exception when others then if sqlerrm <> 'admin only' then raise; end if; end $$;
select pg_temp.ok('relink-admin-only', true);
:asA
select pg_temp.ok('relink-ok', pg_temp.res(public.admin_relink_plant((select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a3'), 10)) = 'ok');
select pg_temp.ok('relink-private-entry', pg_temp.res(public.admin_relink_plant((select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'a3'), 14)) = 'private_entry');
select pg_temp.ok('relink-missing', pg_temp.res(public.admin_relink_plant(999999, 10)) = 'plant_not_found');
:asDb
select pg_temp.ok('relinked', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_id = 10
                                   and (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_name = 'Anthurium crystallinum' from pg_temp.r where k = 'a3'));
select pg_temp.ok('relink-logged', pg_temp.lastlog() = 'plant_relink');

-- ---------- 8 admin_merge_cultivar ----------
:asDb
insert into public.cultivar_images (id, cultivar_name, storage_path, user_id, cultivar_id) values
 ('10000000-0000-0000-0000-0000000000f1', 'Anthurium ''Night Sky''', 'a/ns.jpg', '00000000-0000-0000-0000-00000000000a', (pg_temp.cv('Anthurium ''Night Sky''')).id);
:asA
select pg_temp.ok('merge-not-new', pg_temp.res(public.admin_merge_cultivar(10, 11)) = 'not_new');
select pg_temp.ok('merge-same', pg_temp.res(public.admin_merge_cultivar(11, 11)) = 'same');
select pg_temp.ok('merge-into-private', pg_temp.res(public.admin_merge_cultivar((pg_temp.cv('Anthurium ''Night Sky''')).id, 14)) = 'private_or_seedling');
insert into pg_temp.r values ('m1', public.admin_merge_cultivar((pg_temp.cv('Anthurium ''Night Sky''')).id, 11));
:asDb
select pg_temp.ok('merged', (select pg_temp.res(j) = 'ok' and (j ->> 'plants')::int = 2 and (j ->> 'photos')::int = 1 from pg_temp.r where k = 'm1'));
select pg_temp.ok('merged-row-gone', (pg_temp.cv('Anthurium ''Night Sky''')).id is null);
select pg_temp.ok('merged-plants-moved', (select (pg_temp.pl((j ->> 'plant_id')::bigint)).cultivar_id = 11
                                             and (pg_temp.pl((j ->> 'plant_id')::bigint)).visibility = 'private' from pg_temp.r where k = 'n1'));
select pg_temp.ok('merged-photo-moved', (select cultivar_id = 11 and cultivar_name = 'Anthurium ''Dark Mama''' from public.cultivar_images where id = '10000000-0000-0000-0000-0000000000f1'));
select pg_temp.ok('merged-alias', (pg_temp.cv('Anthurium ''Dark Mama''')).aliases = array['DarkMama Red', '''Night Sky''']);
select pg_temp.ok('merge-logged', pg_temp.lastlog() = 'cultivar_merge');
-- the old spelling now finds the entry it was folded into
:asA
select pg_temp.ok('merged-spelling-finds', (public.register_plant('night sky', 'other') ->> 'cultivar_id')::bigint = 11);
:asB
do $$ begin perform public.admin_merge_cultivar(1, 2); raise exception 'should not pass';
exception when others then if sqlerrm <> 'admin only' then raise; end if; end $$;
select pg_temp.ok('merge-admin-only', true);

-- ---------- 9 a retry with the same request key answers with the same plant (QA 12-19) ----------
\set k1 '''11111111-2222-4333-8444-555555555555'''
:asA
insert into pg_temp.r values ('k1', public.register_plant('Anthurium ''Retry Test''', 'other', 'first', 'public', null, 'Anthurium', :k1));
insert into pg_temp.r values ('k1b', public.register_plant('Anthurium ''Retry Test''', 'other', 'second', 'public', null, 'Anthurium', :k1));
:asDb
select pg_temp.ok('key-first-made', (select pg_temp.res(j) = 'ok' and (j ->> 'created_name')::boolean and not (j ? 'repeat') from pg_temp.r where k = 'k1'));
select pg_temp.ok('key-same-plant', (select (j ->> 'plant_id') = (select j ->> 'plant_id' from pg_temp.r where k = 'k1')
                                            and (j ->> 'cultivar_id') = (select j ->> 'cultivar_id' from pg_temp.r where k = 'k1')
                                            and (j ->> 'repeat')::boolean and (j ->> 'created_name')::boolean from pg_temp.r where k = 'k1b'));
select pg_temp.ok('key-one-plant', (select count(*) from public.plants where cultivar_name = 'Anthurium ''Retry Test''') = 1
                                and (select nickname from public.plants where cultivar_name = 'Anthurium ''Retry Test''') = 'first');
select pg_temp.ok('key-one-name', (select count(*) from public.cultivars where cultivar_name = 'Anthurium ''Retry Test''') = 1);
-- another key (a new sheet) makes another plant of the same name
:asA
insert into pg_temp.r values ('k2', public.register_plant('Anthurium ''Retry Test''', 'other', null, 'public', null, 'Anthurium', '99999999-2222-4333-8444-555555555555'));
-- no key: as before, a plant each time
insert into pg_temp.r values ('k3', public.register_plant('Anthurium ''Retry Test''', 'other'));
:asDb
select pg_temp.ok('key-other-new-plant', (select count(*) from public.plants where cultivar_name = 'Anthurium ''Retry Test''') = 3
                  and (select (j ->> 'plant_id') <> (select j ->> 'plant_id' from pg_temp.r where k = 'k1') and not (j ->> 'created_name')::boolean from pg_temp.r where k = 'k2'));
-- the same key from another person is that person's own request
:asDb
create or replace function public.plants_open() returns boolean language sql stable set search_path to 'public' as $$ select true $$;
:asC
insert into pg_temp.r values ('kc', public.register_plant('Anthurium ''Retry Test''', 'other', null, 'public', null, 'Anthurium', :k1));
:asDb
select pg_temp.ok('key-per-person', (select (j ->> 'plant_id') <> (select j ->> 'plant_id' from pg_temp.r where k = 'k1') and not (j ? 'repeat')
                                            and (pg_temp.pl((j ->> 'plant_id')::bigint)).user_id = '00000000-0000-0000-0000-00000000000c' from pg_temp.r where k = 'kc'));
create or replace function public.plants_open() returns boolean language sql stable set search_path to 'public' as $$ select false $$;
-- a key of the wrong shape is refused; a refused call keeps nothing, so the same key may try again
:asA
select pg_temp.ok('key-bad-shape', pg_temp.res(public.register_plant('crystallinum', 'species', null, 'public', null, 'Anthurium', 'short')) = 'request_key'
                               and pg_temp.res(public.register_plant('crystallinum', 'species', null, 'public', null, 'Anthurium', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeee;drop')) = 'request_key');
select pg_temp.ok('key-refused-not-kept', pg_temp.res(public.register_plant('<b>', 'other', null, 'public', null, 'Anthurium', '22222222-2222-4333-8444-555555555555')) = 'name'
                  and pg_temp.res(public.register_plant('crystallinum', 'species', null, 'public', null, 'Anthurium', '22222222-2222-4333-8444-555555555555')) = 'ok');
-- past the hour: the key makes a new plant again; rows past a day are cleared
:asDb
update public.plant_register_requests set created_at = now() - interval '2 hours' where request_key = '11111111-2222-4333-8444-555555555555' and user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.plant_register_requests (user_id, request_key, plant_id, result, created_at)
  select '00000000-0000-0000-0000-00000000000a', 'old-old-old-old-old-old', (j ->> 'plant_id')::bigint, j, now() - interval '3 days' from pg_temp.r where k = 'k2';
:asA
insert into pg_temp.r values ('k4', public.register_plant('Anthurium ''Retry Test''', 'other', null, 'public', null, 'Anthurium', :k1));
:asDb
select pg_temp.ok('key-expired-new-plant', (select (j ->> 'plant_id') <> (select j ->> 'plant_id' from pg_temp.r where k = 'k1') and not (j ? 'repeat') from pg_temp.r where k = 'k4'));
select pg_temp.ok('key-row-replaced', (select plant_id from public.plant_register_requests where request_key = '11111111-2222-4333-8444-555555555555' and user_id = '00000000-0000-0000-0000-00000000000a')
                                      = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'k4'));
select pg_temp.ok('key-old-rows-cleared', not exists (select 1 from public.plant_register_requests where request_key = 'old-old-old-old-old-old'));
-- a plant deleted: its request row goes with it
delete from public.plants where id = (select (j ->> 'plant_id')::bigint from pg_temp.r where k = 'k4');
select pg_temp.ok('key-row-follows-plant', not exists (select 1 from public.plant_register_requests where request_key = '11111111-2222-4333-8444-555555555555' and user_id = '00000000-0000-0000-0000-00000000000a'));
