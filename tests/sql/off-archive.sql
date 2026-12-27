-- 「図鑑から外す」 (20261227200000, 20261227210000: 「みんなの株」 keeps the plant): who sees a photo that is out, what the plant page says, who may write it
grant insert, update, delete on public.cultivar_images to authenticated;
create or replace function pg_temp.ok(p text, b boolean) returns void language plpgsql as $$ begin if b is not true then raise exception 'FAILED: %', p; end if; raise notice 'ok %', p; end $$;
alter table public.cultivar_images enable row level security;
drop policy if exists "t read" on public.cultivar_images;
create policy "t read" on public.cultivar_images for select using (true);
create policy "t write" on public.cultivar_images for update to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "t add" on public.cultivar_images for insert to authenticated with check (user_id = auth.uid());
insert into public.cultivar_images (id, cultivar_name, storage_path, user_id) values
  ('10000000-0000-0000-0000-000000000004', 'Anthurium carlablackiae', 'b/4.jpg', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000005', 'Anthurium carlablackiae', 'b/5.jpg', '00000000-0000-0000-0000-00000000000b');

update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
insert into public.plants (cultivar_id, cultivar_name) values (1, 'x');
insert into public.plant_photos (plant_id, image_id, sort_order) select max(id), '10000000-0000-0000-0000-000000000003', 0 from public.plants;
insert into public.plant_photos (plant_id, image_id, sort_order) select max(id), '10000000-0000-0000-0000-000000000004', 1 from public.plants;
reset role;
create temp table t_p as select max(id) as id from public.plants;
grant select on t_p to anon, authenticated;

-- a member: neither the function nor the column
set role authenticated;
do $$ begin
  begin perform public.admin_set_off_archive((select id from t_p)); perform pg_temp.ok('a member cannot use it', false);
  exception when raise_exception then perform pg_temp.ok('a member cannot use it', sqlerrm = 'admin only'); end;
end $$;
reset role;

-- the admin: one photo
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
do $$ declare j jsonb; begin
  j := public.admin_set_off_archive((select id from t_p), '10000000-0000-0000-0000-000000000001');
  perform pg_temp.ok('a photo of no plant, or of another, is refused', j->>'success' = 'false');
  j := public.admin_set_off_archive((select id from t_p), '10000000-0000-0000-0000-000000000004', true, 'たしかめ中');
  perform pg_temp.ok('one photo is taken out', j->>'success' = 'true' and j->>'photos' = '1');
  perform pg_temp.ok('the admin still reads it', (select count(*) from public.cultivar_images where off_archive_at is not null) = 1);
end $$;
reset role;
update auth.ctx set uid = null, admin = false;
set role anon;
do $$ declare j jsonb; begin
  perform pg_temp.ok('a visitor does not read it', not exists (select 1 from public.cultivar_images where id = '10000000-0000-0000-0000-000000000004'));
  perform pg_temp.ok('the other photo is still read', exists (select 1 from public.cultivar_images where id = '10000000-0000-0000-0000-000000000003'));
  j := public.get_plant((select id from t_p));
  perform pg_temp.ok('the plant page keeps both photos', jsonb_array_length(j->'photos') = 2 and j->'photos'->1->>'storage_path' = 'b/4.jpg');
  perform pg_temp.ok('and says nothing to a visitor', not (j->'photos'->1->>'off_archive')::boolean and not (j->>'off_archive')::boolean);
  perform pg_temp.ok('the name''s list: the plant is there with its own cover', jsonb_array_length(public.list_plants(1)) = 1 and public.list_plants(1)->0->>'cover_path' = 'b/4.jpg');
  perform pg_temp.ok('the person''s own list keeps its cover', public.list_plants(null, '00000000-0000-0000-0000-00000000000b')->0->>'cover_path' = 'b/4.jpg');
end $$;
reset role;

-- the owner is told, and cannot put it back
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
do $$ declare j jsonb; begin
  j := public.get_plant((select id from t_p));
  perform pg_temp.ok('the owner is told which photo', (j->'photos'->1->>'off_archive')::boolean and not (j->'photos'->0->>'off_archive')::boolean);
  update public.cultivar_images set off_archive_at = null, caption = 'x' where id = '10000000-0000-0000-0000-000000000004';
  perform pg_temp.ok('the owner cannot put it back, the rest is written', (select off_archive_at is not null and caption = 'x' from public.cultivar_images where id = '10000000-0000-0000-0000-000000000004'));
  update public.cultivar_images set off_archive_at = now() where id = '10000000-0000-0000-0000-000000000003';
  perform pg_temp.ok('nor take one out', (select off_archive_at is null from public.cultivar_images where id = '10000000-0000-0000-0000-000000000003'));
end $$;
reset role;

-- the whole plant
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
do $$ declare j jsonb; begin
  j := public.admin_set_off_archive((select id from t_p));
  perform pg_temp.ok('the whole plant: the photo that was still in goes', j->>'photos' = '1');
  j := public.admin_set_off_archive((select id from t_p), '10000000-0000-0000-0000-000000000004', false);
  perform pg_temp.ok('one photo of a plant that is out cannot come back alone', j->>'success' = 'false');
end $$;
reset role;
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
insert into public.plant_photos (plant_id, image_id, sort_order) select id, '10000000-0000-0000-0000-000000000005', 2 from t_p;
do $$ begin perform pg_temp.ok('a photo added later is out from the start', (select off_archive_at is not null from public.cultivar_images where id = '10000000-0000-0000-0000-000000000005')); end $$;
reset role;
update auth.ctx set uid = null, admin = false;
set role anon;
do $$ begin
  perform pg_temp.ok('the plant stays in the name''s list, with its cover', jsonb_array_length(public.list_plants(1)) = 1 and public.list_plants(1)->0->>'cover_path' is not null);
  perform pg_temp.ok('and in its count', (select plants from public.cultivar_plant_stats(1)) = 1);
  perform pg_temp.ok('none of its photos is in the 図鑑', not exists (select 1 from public.cultivar_images where id in ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000005')));
  perform pg_temp.ok('it is in its owner''s list', jsonb_array_length(public.list_plants(null, '00000000-0000-0000-0000-00000000000b')) = 1);
  perform pg_temp.ok('its page opens with every photo', jsonb_array_length(public.get_plant((select id from t_p))->'photos') = 3);
end $$;
reset role;

-- back
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = true;
set role authenticated;
do $$ begin
  perform pg_temp.ok('put back: every photo', public.admin_set_off_archive((select id from t_p), null, false)->>'photos' = '3');
  perform pg_temp.ok('nothing is left out', not exists (select 1 from public.cultivar_images where off_archive_at is not null) and not exists (select 1 from public.plants where off_archive_at is not null));
  perform pg_temp.ok('and the plant is in the name''s list as before', jsonb_array_length(public.list_plants(1)) = 1);
end $$;
reset role;
