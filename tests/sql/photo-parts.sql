-- who may write a photo's part, and what get_plant says
grant insert, update on public.cultivar_images to authenticated;
create or replace function pg_temp.ok(p text, b boolean) returns void language plpgsql as $$ begin if b is not true then raise exception 'FAILED: %', p; end if; raise notice 'ok %', p; end $$;
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
insert into public.plants (cultivar_id, cultivar_name) values (1, 'x');
insert into public.plant_photos (plant_id, image_id, sort_order) select max(id), '10000000-0000-0000-0000-000000000003', 0 from public.plants;
insert into public.plant_photos (plant_id, storage_path, sort_order, part)
  select max(id), 'pv:00000000-0000-0000-0000-00000000000b/plants/' || max(id) || '/a.jpg', 1, 'petiole' from public.plants;
do $$ declare j jsonb; begin
  select public.get_plant(max(id)) into j from public.plants;
  perform pg_temp.ok('nothing written: no part', j->'photos'->0->>'part' is null and j->'photos'->0 ? 'part');
  perform pg_temp.ok('a photo of the page alone', j->'photos'->1->>'part' = 'petiole');
  update public.cultivar_images set part = 'flower' where id = '10000000-0000-0000-0000-000000000003';
  update public.plant_photos set part = 'leaf_back' where storage_path is not null;
  select public.get_plant(max(id)) into j from public.plants;
  perform pg_temp.ok('the 図鑑 photo''s own part', j->'photos'->0->>'part' = 'flower');
  perform pg_temp.ok('changed on the page', j->'photos'->1->>'part' = 'leaf_back');
  update public.cultivar_images set part = null where id = '10000000-0000-0000-0000-000000000003';
  perform pg_temp.ok('the photo with no part is the face, though the close-up is newer', public.list_plants(1)->0->>'cover_path' = 'b/3.jpg');
  update public.plants set cover_photo_id = (select id from public.plant_photos where storage_path is not null);
  perform pg_temp.ok('the cover the owner chose stays', public.list_plants(1)->0->>'cover_path' like 'pv:%');
  begin update public.plant_photos set part = 'root'; perform pg_temp.ok('an unknown part is refused', false); exception when check_violation then perform pg_temp.ok('an unknown part is refused', true); end;
  update public.plant_photos set part = null;
  perform pg_temp.ok('and can be taken off', not exists (select 1 from public.plant_photos where part is not null));
end $$;
reset role;

-- 管理画面 (20261226210000): only the admin, only a photo of a public plant page alone
create temp table t_ph as select max(id) filter (where image_id is null) as own, max(id) filter (where image_id is not null) as arc, max(plant_id) as plant from public.plant_photos;
grant select on t_ph to authenticated;
set role authenticated;
do $$ begin
  begin perform public.admin_set_plant_photo_part((select own from t_ph), 'flower'); perform pg_temp.ok('another person cannot use the admin''s function', false);
  exception when raise_exception then perform pg_temp.ok('another person cannot use the admin''s function', sqlerrm = 'admin only'); end;
end $$;
reset role;
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
do $$ begin
  perform pg_temp.ok('the admin sets it', public.admin_set_plant_photo_part((select own from t_ph), 'flower'));
  perform pg_temp.ok('it is written', (select part from public.plant_photos where id = (select own from t_ph)) = 'flower');
  perform public.admin_set_plant_photo_part((select own from t_ph), '');
  perform pg_temp.ok('and taken off', (select part from public.plant_photos where id = (select own from t_ph)) is null);
  perform pg_temp.ok('a photo that is in the 図鑑 is left alone', not public.admin_set_plant_photo_part((select arc from t_ph), 'flower'));
  begin perform public.admin_set_plant_photo_part((select own from t_ph), 'root'); perform pg_temp.ok('the admin too: an unknown part is refused', false);
  exception when check_violation then perform pg_temp.ok('the admin too: an unknown part is refused', true); end;
end $$;
reset role;
update public.plants set visibility = 'private' where id = (select plant from t_ph);
set role authenticated;
do $$ begin perform pg_temp.ok('a private plant''s photo is left alone', not public.admin_set_plant_photo_part((select own from t_ph), 'flower')); end $$;
reset role;
