-- 12-19 個人の株ページ: the admin's part (20261219400000_plants_admin.sql) — 株 list, hide, delete, a 図鑑 photo
-- given to another person leaving the old owner's plant page, and 利用停止 for plants.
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
create function pg_temp.photos_of(n text) returns int language sql security definer as $$
  select count(*)::int from public.plant_photos ph join public.plants p on p.id = ph.plant_id where p.nickname = n $$;
create function pg_temp.image_linked(i uuid) returns boolean language sql security definer as $$ select exists (select 1 from public.plant_photos where image_id = i) $$;
create function pg_temp.logged(p_a text, p_id text, p_reason text default null) returns boolean language sql security definer as $$
  select exists (select 1 from public.admin_actions where action = p_a and target_id = p_id and (p_reason is null or detail ->> 'reason' = p_reason)) $$;
create function pg_temp.row_in(j jsonb, n text) returns jsonb language sql as $$ select e from jsonb_array_elements(j) e where e ->> 'nickname' = n $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
select pg_temp.ok('col-hidden', (select data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false'
                                   from information_schema.columns where table_name = 'plants' and column_name = 'hidden_by_admin'));
select pg_temp.ok('hidden-not-writable', not has_column_privilege('authenticated', 'public.plants', 'hidden_by_admin', 'UPDATE')
                                         and not has_column_privilege('authenticated', 'public.plants', 'hidden_by_admin', 'INSERT'));
select pg_temp.ok('rpc-rights', has_function_privilege('authenticated', 'public.admin_list_plants(text, int, int)', 'execute')
                                and not has_function_privilege('anon', 'public.admin_list_plants(text, int, int)', 'execute')
                                and not has_function_privilege('anon', 'public.admin_hide_plant(bigint, boolean, text)', 'execute')
                                and not has_function_privilege('anon', 'public.admin_delete_plant(bigint, text)', 'execute'));
select pg_temp.ok('helpers-closed', not has_function_privilege('authenticated', 'public.plants_block_suspended()', 'execute')
                                    and not has_function_privilege('authenticated', 'public.cultivar_images_plant_unlink()', 'execute')
                                    and not has_function_privilege('authenticated', 'public.plants_admin_hidden()', 'execute'));

-- ---------- 1 setup (as the database) ----------
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', null);
insert into public.cultivars (id, cultivar_name, type) values (5, 'Anthurium gone', 'species');
insert into public.cultivar_images (id, cultivar_name, storage_path, user_id) values
 ('10000000-0000-0000-0000-000000000005', 'Anthurium carlablackiae', 'b/5.jpg', '00000000-0000-0000-0000-00000000000b');
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility, propagation) values
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'AH', 'public', 'clone'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BX', 'public', 'clone'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BP', 'private', null),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BY', 'public', null),
 ('00000000-0000-0000-0000-00000000000b', 5, 'x', 'BG', 'public', null);
insert into public.plant_photos (user_id, plant_id, image_id) select '00000000-0000-0000-0000-00000000000a', pg_temp.pid('AH'), '10000000-0000-0000-0000-000000000001';
insert into public.plant_photos (user_id, plant_id, storage_path) select '00000000-0000-0000-0000-00000000000a', pg_temp.pid('AH'), 'pv:00000000-0000-0000-0000-00000000000a/plants/' || pg_temp.pid('AH') || '/a.jpg';
insert into public.plant_photos (user_id, plant_id, image_id) select '00000000-0000-0000-0000-00000000000b', pg_temp.pid('BX'), '10000000-0000-0000-0000-000000000003';
insert into public.plant_photos (user_id, plant_id, storage_path) select '00000000-0000-0000-0000-00000000000b', pg_temp.pid('BX'), 'pv:00000000-0000-0000-0000-00000000000b/plants/' || pg_temp.pid('BX') || '/b.jpg';
insert into public.plant_photos (user_id, plant_id, image_id) select '00000000-0000-0000-0000-00000000000b', pg_temp.pid('BY'), '10000000-0000-0000-0000-000000000005';
insert into public.plant_links (child_id, parent_id, role) values (pg_temp.pid('BX'), pg_temp.pid('AH'), 'from');

-- ---------- 2 the list ----------
:asB
select pg_temp.fails('list-member', $q$select public.admin_list_plants()$q$, 'admin only');
:asAnon
select pg_temp.fails('list-anon', $q$select public.admin_list_plants()$q$, 'permission denied');
:asA
select pg_temp.ok('list-all', jsonb_array_length(public.admin_list_plants()) = 5);
select pg_temp.ok('list-private-too', pg_temp.row_in(public.admin_list_plants(), 'BP') ->> 'visibility' = 'private');
select pg_temp.ok('list-counts', (select e ->> 'photo_count' = '2' and e ->> 'archive_photo_count' = '1' and e ->> 'link_count' = '1'
                                         and e ->> 'display_name' = 'B' and e ->> 'cultivar_name' = 'Anthurium carlablackiae'
                                         and e ->> 'entry_gone' = 'false' and e ->> 'hidden_by_admin' = 'false' and e ->> 'status' = 'growing'
                                    from (select pg_temp.row_in(public.admin_list_plants(), 'BX') e) t));
select pg_temp.ok('list-search-nickname', jsonb_array_length(public.admin_list_plants('BP')) = 1);
select pg_temp.ok('list-search-owner', jsonb_array_length(public.admin_list_plants('hare')) = 1);
select pg_temp.ok('list-search-blank', jsonb_array_length(public.admin_list_plants('  ')) = 5);
select pg_temp.ok('list-limit', jsonb_array_length(public.admin_list_plants(null, 2, 0)) = 2
                                and jsonb_array_length(public.admin_list_plants(null, 2, 4)) = 1);
select pg_temp.ok('list-newest-first', (public.admin_list_plants() -> 0 ->> 'nickname') = 'BG');

-- ---------- 3 hide ----------
:asB
select pg_temp.fails('hide-member', $q$select public.admin_hide_plant(pg_temp.pid('BX'), true)$q$, 'admin only');
select pg_temp.fails('hide-self-column', $q$update public.plants set hidden_by_admin = false where nickname = 'BX'$q$, 'permission denied');
:asA
select pg_temp.ok('hide', (public.admin_hide_plant(pg_temp.pid('BX'), true, '迷惑') ->> 'success')::boolean);
select pg_temp.ok('hide-made-private', (pg_temp.row_of('BX')).visibility = 'private' and (pg_temp.row_of('BX')).hidden_by_admin);
select pg_temp.ok('hide-logged', pg_temp.logged('plant_hide', pg_temp.pid('BX')::text, '迷惑'));
select pg_temp.ok('hide-missing', (public.admin_hide_plant(999999, true) ->> 'success') = 'false');
-- the gate opens (as it will one day): the owner cannot make a hidden page public, others do not see it
:asDb
create or replace function public.plants_open() returns boolean language sql stable set search_path to 'public' as $$ select true $$;
:asB
update public.plants set visibility = 'public' where nickname = 'BX';
select pg_temp.ok('hide-owner-cannot-open', (pg_temp.row_of('BX')).visibility = 'private');
select pg_temp.ok('hide-owner-still-sees', public.get_plant(pg_temp.pid('BX')) is not null);
:asC
select pg_temp.ok('hide-others-no-page', public.get_plant(pg_temp.pid('BX')) is null);
select pg_temp.ok('hide-others-no-card', not exists (select 1 from jsonb_array_elements(public.list_plants(1, null, 200)) e where e ->> 'nickname' = 'BX'));
:asAnon
select pg_temp.ok('hide-anon-no-page', public.get_plant(pg_temp.pid('BX')) is null);
:asA
select pg_temp.ok('unhide', (public.admin_hide_plant(pg_temp.pid('BX'), false) ->> 'hidden') = 'false');
select pg_temp.ok('unhide-stays-private', (pg_temp.row_of('BX')).visibility = 'private' and not (pg_temp.row_of('BX')).hidden_by_admin);
:asB
update public.plants set visibility = 'public' where nickname = 'BX';
select pg_temp.ok('unhide-owner-can-open', (pg_temp.row_of('BX')).visibility = 'public');

-- ---------- 4 delete ----------
:asB
select pg_temp.fails('delete-member', $q$select public.admin_delete_plant(pg_temp.pid('BX'))$q$, 'admin only');
:asA
create temp table del as select pg_temp.pid('BX') as id, public.admin_delete_plant(pg_temp.pid('BX'), 'テスト') as r;
select pg_temp.ok('delete', (select (r ->> 'success')::boolean from del));
select pg_temp.ok('delete-files', (select r -> 'files' = jsonb_build_array('00000000-0000-0000-0000-00000000000b/plants/' || id || '/b.jpg') from del));
select pg_temp.ok('delete-archive-kept-count', (select r ->> 'archive_photos' = '1' from del));
select pg_temp.ok('delete-row-gone', pg_temp.pid('BX') is null);
select pg_temp.ok('delete-photo-rows-gone', not exists (select 1 from public.plant_photos ph join del on ph.plant_id = del.id));
select pg_temp.ok('delete-archive-photo-kept', exists (select 1 from public.cultivar_images where id = '10000000-0000-0000-0000-000000000003'));
select pg_temp.ok('delete-link-gone', jsonb_array_length(public.get_plant(pg_temp.pid('AH')) -> 'children') = 0);
select pg_temp.ok('delete-logged', (select pg_temp.logged('plant_delete', id::text, 'テスト') from del));
select pg_temp.ok('delete-missing', (public.admin_delete_plant(999999) ->> 'success') = 'false');

-- ---------- 5 a 図鑑 photo given to another person leaves the old owner's plant page ----------
:asA
update public.cultivar_images set user_id = '00000000-0000-0000-0000-00000000000b' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.ok('give-unlinks', not pg_temp.image_linked('10000000-0000-0000-0000-000000000001'));
select pg_temp.ok('give-keeps-own-photo', pg_temp.photos_of('AH') = 1);
-- a change to anything else leaves it
:asDb
update public.cultivar_images set caption = 'x' where id = '10000000-0000-0000-0000-000000000005';
update public.cultivar_images set user_id = '00000000-0000-0000-0000-00000000000b' where id = '10000000-0000-0000-0000-000000000005';
select pg_temp.ok('other-change-keeps', pg_temp.image_linked('10000000-0000-0000-0000-000000000005'));
update public.cultivar_images set as_official = true where id = '10000000-0000-0000-0000-000000000005';
select pg_temp.ok('official-unlinks', not pg_temp.image_linked('10000000-0000-0000-0000-000000000005'));
insert into public.plant_photos (user_id, plant_id, image_id) select '00000000-0000-0000-0000-00000000000b', pg_temp.pid('BY'), '10000000-0000-0000-0000-000000000001';
select pg_temp.ok('relinked', pg_temp.image_linked('10000000-0000-0000-0000-000000000001'));
update public.cultivar_images set user_id = null where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.ok('to-name-only', not pg_temp.image_linked('10000000-0000-0000-0000-000000000001'));

-- ---------- 6 利用停止 ----------
insert into public.plant_photos (user_id, plant_id, storage_path) select '00000000-0000-0000-0000-00000000000b', pg_temp.pid('BY'), 'pv:00000000-0000-0000-0000-00000000000b/plants/' || pg_temp.pid('BY') || '/c.jpg';
update public.plants set cover_photo_id = (select id from public.plant_photos where plant_id = pg_temp.pid('BY')) where nickname = 'BY';
insert into public.account_suspensions (user_id) values ('00000000-0000-0000-0000-00000000000b');
:asB
select pg_temp.fails('stop-add-plant', $q$insert into public.plants (cultivar_id, cultivar_name) values (1, 'x')$q$, '利用を停止');
select pg_temp.fails('stop-edit-plant', $q$update public.plants set nickname = 'new' where nickname = 'BY'$q$, '利用を停止');
select pg_temp.fails('stop-add-photo', $q$insert into public.plant_photos (plant_id, storage_path) select pg_temp.pid('BY'), 'pv:00000000-0000-0000-0000-00000000000b/plants/' || pg_temp.pid('BY') || '/d.jpg'$q$, '利用を停止');
select pg_temp.fails('stop-edit-photo', $q$update public.plant_photos set caption = 'x' where plant_id = pg_temp.pid('BY')$q$, '利用を停止');
-- deleting stays open: the cover photo (cover_photo_id is cleared), then the plant
delete from public.plant_photos where plant_id = pg_temp.pid('BY');
select pg_temp.ok('stop-delete-photo', pg_temp.photos_of('BY') = 0 and (pg_temp.row_of('BY')).cover_photo_id is null);
-- an entry deleted by its stopped owner: the plant keeps, its link to the entry is cleared
reset role;
delete from public.cultivars where id = 5;
select pg_temp.ok('stop-entry-delete', (pg_temp.row_of('BG')).cultivar_id is null);
set role authenticated;
delete from public.plants where nickname = 'BY';
select pg_temp.ok('stop-delete-plant', pg_temp.pid('BY') is null);
-- a link (through set_plant_links) is refused too
:asDb
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility, propagation) values
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BZ', 'public', 'clone');
:asB
select pg_temp.fails('stop-link', $q$select public.set_plant_links(pg_temp.pid('BZ'), pg_temp.pid('AH'))$q$, '利用を停止');
-- someone not stopped goes on as before; the admin too
:asC
insert into public.plants (cultivar_id, cultivar_name, nickname) values (1, 'x', 'C1');
select pg_temp.ok('stop-others-fine', pg_temp.pid('C1') is not null);
:asA
select pg_temp.ok('stop-admin-hides', (public.admin_hide_plant(pg_temp.pid('BZ'), true) ->> 'success')::boolean);
-- lifted: B posts again
:asDb
delete from public.account_suspensions;
:asB
update public.plants set nickname = 'BZ2' where nickname = 'BZ';
select pg_temp.ok('stop-lifted', pg_temp.pid('BZ2') is not null);
