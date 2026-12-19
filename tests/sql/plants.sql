-- 12-19 個人の株ページ: closed to everyone but an admin; owner rules; what a visitor reads.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then if sqlerrm like 'FAIL %' then raise; end if; raise notice 'ok %', label; end $$;

-- anon: no table access, functions give nothing
set role anon;
do $$ begin perform count(*) from public.plants; raise exception 'FAIL anon-read'; exception when insufficient_privilege then raise notice 'ok anon-read'; end $$;
select pg_temp.ok('anon-list-empty', public.list_plants(1, null, 10) = '[]'::jsonb);
reset role;

-- member B while closed: cannot add, read nothing
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
select pg_temp.fails('member-add-closed', $q$insert into public.plants (cultivar_id, cultivar_name) values (1, 'x')$q$);
reset role;

-- admin A adds a plant; the name comes from the entry
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
insert into public.plants (cultivar_id, cultivar_name, nickname, acquired_ym, source, propagation) values (1, 'spoofed', '1号', '2025-06', 'Shop X', 'clone');
select pg_temp.ok('name-from-entry', (select cultivar_name = 'Anthurium carlablackiae' and source_hidden from public.plants where nickname = '1号'));
select pg_temp.fails('bad-month', $q$insert into public.plants (cultivar_id, cultivar_name, acquired_ym) values (1, 'x', '2025-13')$q$);
select pg_temp.fails('others-private-seedling', $q$insert into public.plants (cultivar_id, cultivar_name) values (2, 'x')$q$);
select pg_temp.fails('for-someone-else', $q$insert into public.plants (user_id, cultivar_id, cultivar_name) values ('00000000-0000-0000-0000-00000000000b', 1, 'x')$q$);
-- photos: own archive photo yes; 運営 photo no; someone else's no; own folder path yes; other path no
insert into public.plant_photos (plant_id, image_id, sort_order) select id, '10000000-0000-0000-0000-000000000001', 0 from public.plants where nickname = '1号';
select pg_temp.fails('official-photo', $q$insert into public.plant_photos (plant_id, image_id) select id, '10000000-0000-0000-0000-000000000002' from public.plants where nickname = '1号'$q$);
select pg_temp.fails('others-photo', $q$insert into public.plant_photos (plant_id, image_id) select id, '10000000-0000-0000-0000-000000000003' from public.plants where nickname = '1号'$q$);
insert into public.plant_photos (plant_id, storage_path, sort_order) select id, 'pv:00000000-0000-0000-0000-00000000000a/plants/' || id || '/1_ab.jpg', 1 from public.plants where nickname = '1号';
select pg_temp.fails('other-folder', $q$insert into public.plant_photos (plant_id, storage_path) select id, 'pv:00000000-0000-0000-0000-00000000000b/plants/' || id || '/x.jpg' from public.plants where nickname = '1号'$q$);
select pg_temp.fails('same-image-twice', $q$insert into public.plant_photos (plant_id, image_id) select id, '10000000-0000-0000-0000-000000000001' from public.plants where nickname = '1号'$q$);
select pg_temp.fails('rename', $q$update public.plants set cultivar_name = 'x' where nickname = '1号'$q$);
select pg_temp.fails('move-photo', $q$update public.plant_photos set storage_path = 'pv:00000000-0000-0000-0000-00000000000a/plants/9/x.jpg' where storage_path is not null$q$);
update public.plants set cover_photo_id = (select id from public.plant_photos where storage_path is not null) where nickname = '1号';
select pg_temp.ok('admin-get', (select (public.get_plant(id) ->> 'mine')::boolean and public.get_plant(id) ->> 'source' = 'Shop X' and jsonb_array_length(public.get_plant(id) -> 'photos') = 2 from public.plants where nickname = '1号'));
select pg_temp.ok('admin-list-cover', (select (public.list_plants(1, null, 10) -> 0 ->> 'cover_path') like 'pv:%'));
select pg_temp.ok('admin-list-image-ids', (select public.list_plants(1, null, 10) -> 0 -> 'image_ids' = '["10000000-0000-0000-0000-000000000001"]'::jsonb));
reset role;

select pg_temp.fails('set-id', $q$insert into public.plants (id, cultivar_id, cultivar_name) values (999, 1, 'x')$q$);
select pg_temp.fails('set-owner-col', $q$update public.plants set user_id = '00000000-0000-0000-0000-00000000000b' where nickname = '1号'$q$);
reset role;
-- an admin can still delete an entry that has plants: the plant keeps its name, the link goes
insert into public.cultivars (id, cultivar_name, type) values (3, 'Anthurium gone', 'species');
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
insert into public.plants (cultivar_id, cultivar_name, nickname) values (3, 'x', 'gone');
reset role;
delete from public.cultivars where id = 3;
select pg_temp.ok('entry-delete', (select cultivar_id is null and cultivar_name = 'Anthurium gone' from public.plants where nickname = 'gone'));
delete from public.plants where nickname = 'gone';
-- a renamed entry: the plant shows the new name
update public.cultivars set cultivar_name = 'Anthurium carlablackiae Renamed' where id = 1;
set role authenticated;
select pg_temp.ok('rename-follows', (select public.get_plant(id) ->> 'cultivar_name' = 'Anthurium carlablackiae Renamed' from public.plants where nickname = '1号'));
reset role;
update public.cultivars set cultivar_name = 'Anthurium carlablackiae' where id = 1;
-- a private seedling's own plant stays 自分だけ
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = true;
set role authenticated;
insert into public.plants (cultivar_id, cultivar_name, nickname, visibility) values (2, 'x', 'seedling', 'public');
select pg_temp.ok('private-seedling', (select visibility = 'private' from public.plants where nickname = 'seedling'));
update public.plants set visibility = 'public' where nickname = 'seedling';
select pg_temp.ok('private-seedling-stays', (select visibility = 'private' from public.plants where nickname = 'seedling'));
delete from public.plants where nickname = 'seedling';
reset role;
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;

-- open it (as at launch) and look as member B
create or replace function public.plants_open() returns boolean language sql stable as $$ select true $$;
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
select pg_temp.ok('b-no-table-read', (select count(*) = 0 from public.plants));
select pg_temp.ok('b-source-hidden', (select public.get_plant(min(p.id)) ->> 'source' is null from (select 1) x, lateral (select (public.list_plants(1, null, 10) -> 0 ->> 'id')::bigint as id) p));
reset role;
-- A makes it private: B gets nothing
update public.plants set visibility = 'private';
set role authenticated;
select pg_temp.ok('b-private-gone', public.list_plants(1, null, 10) = '[]'::jsonb);
reset role;

-- deleting the plant removes its photo rows, the archive photo stays
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
delete from public.plants where nickname = '1号';
reset role;
select pg_temp.ok('cascade', (select count(*) = 0 from public.plant_photos) and (select count(*) = 3 from public.cultivar_images));
