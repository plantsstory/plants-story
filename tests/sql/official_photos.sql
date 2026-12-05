-- Scenarios: who may set as_official / credit_instagram, and who may read photo_permissions.
\set QUIET on
-- a signed-in member tries to mark their photo as the team's
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', role = 'authenticated', admin = false;
set role authenticated;
insert into public.cultivar_images (cultivar_name, storage_path, user_id, credit, as_official, credit_instagram)
  values ('A', 'a/1.jpg', '00000000-0000-0000-0000-00000000000b', 'B', true, 'someone');
select 'member insert: ' || as_official || ' / ' || coalesce(credit_instagram, 'null') from public.cultivar_images where storage_path = 'a/1.jpg';
update public.cultivar_images set as_official = true, credit_instagram = 'x' where storage_path = 'a/1.jpg';
select 'member update: ' || as_official || ' / ' || coalesce(credit_instagram, 'null') from public.cultivar_images where storage_path = 'a/1.jpg';
-- a member cannot read or write the permission record
do $$ begin
  perform 1 from public.photo_permissions;
  raise notice 'member read: % rows', (select count(*) from public.photo_permissions);
exception when insufficient_privilege then raise notice 'member read: denied'; end $$;
do $$ begin
  insert into public.photo_permissions (photographer) values ('x');
  raise notice 'member insert permission: allowed (WRONG)';
exception when insufficient_privilege then raise notice 'member insert permission: denied'; end $$;
reset role;
-- the admin puts a photo up as the team
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
insert into public.cultivar_images (cultivar_name, storage_path, user_id, credit, as_official, credit_instagram)
  values ('A', 'a/2.jpg', '00000000-0000-0000-0000-00000000000a', '撮影者さん', true, 'photo.taker');
select 'admin insert: ' || as_official || ' / ' || credit_instagram from public.cultivar_images where storage_path = 'a/2.jpg';
insert into public.photo_permissions (image_id, cultivar_name, storage_path, photographer, photographer_instagram, granted_on, granted_via)
  select id, cultivar_name, storage_path, credit, credit_instagram, date '2026-12-05', 'Instagram DM' from public.cultivar_images where storage_path = 'a/2.jpg';
select 'admin record: ' || photographer || ' / ' || granted_via || ' / created_by ' || created_by from public.photo_permissions;
-- a bad Instagram name is refused
do $$ begin
  insert into public.cultivar_images (cultivar_name, storage_path, user_id, credit_instagram) values ('A', 'a/3.jpg', auth.uid(), 'bad name!');
  raise notice 'bad instagram: allowed (WRONG)';
exception when check_violation then raise notice 'bad instagram: refused'; end $$;
-- the photographer asks to take it down: the photo goes, the record stays with what it showed
delete from public.cultivar_images where storage_path = 'a/2.jpg';
update public.photo_permissions set revoked_on = date '2026-12-06', revoked_note = '外してほしいとDM';
select 'after delete: image_id ' || coalesce(image_id::text, 'null') || ' / ' || storage_path || ' / revoked ' || revoked_on from public.photo_permissions;
reset role;
-- a member still sees the admin's photo row with its marks (the site shows them)
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', role = 'authenticated', admin = false;
set role authenticated;
insert into public.cultivar_images (cultivar_name, storage_path, user_id) values ('A', 'a/4.jpg', '00000000-0000-0000-0000-00000000000b');
select 'member plain insert: ' || as_official from public.cultivar_images where storage_path = 'a/4.jpg';
select 'member sees permission rows: ' || count(*) from public.photo_permissions;
reset role;
