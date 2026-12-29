-- 12-29: 3 what waits for me shows in my_updates, 4 how many plants and photos one person may add, 5 a merge never loses what people wrote
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.pl(p_user uuid, p_cv bigint, p_prop text default 'clone') returns bigint language sql security definer as $$
  insert into public.plants (user_id, cultivar_id, cultivar_name, propagation) values (p_user, p_cv, 'x', p_prop) returning id $$;
\set a '''00000000-0000-0000-0000-00000000000a'''
\set b '''00000000-0000-0000-0000-00000000000b'''
\set c '''00000000-0000-0000-0000-00000000000c'''
\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 3 my_updates ----------
:asDb
update public.cultivars set user_id = :b where id = 10;
insert into public.cultivars (id, cultivar_name, type, user_id, genus) values (40, 'Anthurium sp. #12', 'species', :b, 'Anthurium');
select pg_temp.pl(:b, 10) as mum, pg_temp.pl(:c, 11, 'seed') as kid, pg_temp.pl(:c, 11, 'seed') as kid2 \gset
:asC
select pg_temp.ok('link asked for', (public.set_plant_links(:kid, null, :mum, null) ->> 'success')::boolean);
:asB
select public.my_updates(now()) as u \gset
select pg_temp.ok('ask: shown though it is older than the last visit', jsonb_array_length(:'u'::jsonb -> 'parent_asks') = 1
  and (:'u'::jsonb -> 'parent_asks' -> 0) @> jsonb_build_object('plant_id', :mum, 'parent', 'Anthurium crystallinum', 'name', 'Anthurium ''Dark Mama'''));
:asC
select pg_temp.ok('ask: not to the one who asked', public.my_updates('2020-01-01') -> 'parent_asks' = '[]'::jsonb);
:asDb
insert into public.user_blocks values (:c, :b);
:asB
select pg_temp.ok('ask: not when one of the two blocked the other', public.my_updates(now()) -> 'parent_asks' = '[]'::jsonb);
:asDb
delete from public.user_blocks; insert into public.user_blocks values (:b, :c);
:asB
select pg_temp.ok('ask: nor the other way round', public.my_updates(now()) -> 'parent_asks' = '[]'::jsonb);
:asDb
delete from public.user_blocks;
update public.plants set lineage_hidden = true where id = :kid;
:asB
select pg_temp.ok('ask: not when the child hides its lineage', public.my_updates(now()) -> 'parent_asks' = '[]'::jsonb);
:asDb
update public.plants set lineage_hidden = false, visibility = 'private' where id = :kid;
:asB
select pg_temp.ok('ask: not for a private child', public.my_updates(now()) -> 'parent_asks' = '[]'::jsonb);
:asDb
update public.plants set visibility = 'public' where id = :kid;
select id as link from public.plant_links where child_id = :kid \gset
:asB
select pg_temp.ok('answered', (public.answer_plant_link(:link, false) ->> 'success')::boolean);
select pg_temp.ok('ask: gone once answered (載せない too)', public.my_updates('2020-01-01') -> 'parent_asks' = '[]'::jsonb);
:asDb
insert into public.ask_comments (cultivar_id, user_id, body, created_at, hidden) values
  (40, :c, 'mine?', now() - interval '1 hour', false), (40, :c, 'again', now() - interval '1 minute', false),
  (40, :b, 'the poster', now(), false), (40, :c, 'hidden', now(), true), (40, :c, 'old', now() - interval '9 days', false), (11, :c, 'not mine', now(), false);
:asB
select pg_temp.ok('comments: others'' since the last visit, one line a name, no text', (public.my_updates(now() - interval '1 day') -> 'comments') @> '[{"name":"Anthurium sp. #12","n":2}]' and jsonb_array_length(public.my_updates(now() - interval '1 day') -> 'comments') = 1);
select pg_temp.ok('comments: none since', public.my_updates(now() + interval '1 second') -> 'comments' = '[]'::jsonb);
:asDb
insert into public.user_blocks values (:b, :c);
:asB
select pg_temp.ok('comments: not from someone blocked', public.my_updates(now() - interval '1 day') -> 'comments' = '[]'::jsonb);
select pg_temp.ok('the old keys are all there', public.my_updates(now()) ?& array['success', 'photos', 'records', 'verified', 'as_parent']);
:asDb
delete from public.user_blocks;
select pg_temp.ok('signed out: no', (public.my_updates(now()) ->> 'success')::boolean is false);
select pg_temp.ok('anon has no right', not has_function_privilege('anon', 'public.my_updates(timestamptz)', 'execute'));

-- ---------- 4 limits ----------
delete from public.plants;
:asB
insert into public.plants (cultivar_id, cultivar_name) select 10, 'x' from generate_series(1, 15);
select pg_temp.ok('15 plants at once', (select count(*) from public.plants) = 15);
insert into public.plants (cultivar_id, cultivar_name) select 10, 'x' from generate_series(1, 35);
do $$ declare h text; begin
  insert into public.plants (cultivar_id, cultivar_name) values (10, 'x'); raise exception 'should not pass';
exception when check_violation then get stacked diagnostics h = pg_exception_hint; perform pg_temp.ok('the 51st in a day is refused', h = 'plants_day'); end $$;
do $$ declare h text; begin
  perform public.register_plant('crystallinum', 'species'); raise exception 'should not pass';
exception when check_violation then get stacked diagnostics h = pg_exception_hint; perform pg_temp.ok('by register_plant too', h = 'plants_day'); end $$;
update public.plants set nickname = 'n';
select pg_temp.ok('editing is not counted', true);
:asC
insert into public.plants (cultivar_id, cultivar_name) values (10, 'x');
select pg_temp.ok('another person is not held back', true);
:asDb
alter table public.plants disable trigger user;
update public.plants set created_at = now() - interval '25 hours' where user_id = :b;
alter table public.plants enable trigger user;
:asB
select pg_temp.ok('the next day it works again', (public.register_plant('crystallinum', 'species') ->> 'success')::boolean);
:asA
insert into public.plants (cultivar_id, cultivar_name) select 10, 'x' from generate_series(1, 60);
select pg_temp.ok('the admin is not counted', true);
:asDb
insert into public.plants (user_id, cultivar_id, cultivar_name) select :c, 10, 'x' from generate_series(1, 55);
select pg_temp.ok('nor SQL run by the database', true);
insert into storage.objects (bucket_id, owner_id, created_at) select 'gallery-images', :b, now() - interval '2 days' from generate_series(1, 1500);
insert into storage.objects (bucket_id, owner_id, created_at) select 'private-images', :b, now() - interval '2 days' from generate_series(1, 499);
:asB
select pg_temp.ok('photos: under the total', public.photo_upload_allowed('private-images') and public.photo_upload_allowed('gallery-images'));
:asDb
insert into storage.objects (bucket_id, owner_id, created_at) values ('avatars', :b, now()), ('private-images', :b, now() - interval '2 days');
:asB
select pg_temp.ok('photos: 2,000 in all is the end', not public.photo_upload_allowed('private-images') and not public.photo_upload_allowed('gallery-images'));
:asC
select pg_temp.ok('photos: another person still can', public.photo_upload_allowed('gallery-images'));
:asDb
insert into storage.objects (bucket_id, owner_id) select 'gallery-images', :c from generate_series(1, 60);
:asC
select pg_temp.ok('photos: 60 a day stays', not public.photo_upload_allowed('gallery-images') and public.photo_upload_allowed('private-images'));
:asDb
insert into public.account_suspensions values (:c, null);
:asC
select pg_temp.ok('photos: a stopped account cannot', not public.photo_upload_allowed('private-images'));
:asDb
delete from public.account_suspensions;
insert into storage.objects (bucket_id, owner_id) select 'gallery-images', :a from generate_series(1, 2100);
:asA
select pg_temp.ok('photos: the admin can', public.photo_upload_allowed('gallery-images'));
:asDb
select pg_temp.ok('one photo: 5 MB, the photo buckets only', (select array_agg(file_size_limit order by id) from storage.buckets) = array[1000, 5242880, 5242880]::bigint[]);

-- ---------- 5 merge ----------
delete from public.plants; delete from public.ask_comments;
insert into public.cultivars (id, cultivar_name, type, user_id, genus, tags, origins) values
  (50, 'Anthurium ''Nite Sky''', 'clone', :b, 'Anthurium', array['from_plant', 'needs_kind'], '[{"id":"1","body":"I made it","provenance":"user","author":{"name":"B"}},{"id":"2","provenance":"ai","author":{"isAI":true}}]'),
  (51, 'Anthurium ''Night Sky''', 'clone', null, 'Anthurium', null, '[]'),
  (52, 'Anthurium ''N Sky''', 'clone', :c, 'Anthurium', array['from_plant', 'needs_kind'], '[{"id":"2","provenance":"ai","author":{"isAI":true}}]');
insert into public.plants (user_id, cultivar_id, cultivar_name) values (:b, 50, 'x'), (:c, 52, 'x');
insert into public.ask_comments (cultivar_id, user_id, body) values (50, :c, 'hello');
insert into public.cultivars (id, cultivar_name, type, genus, parent_a_id) values (53, 'Anthurium Child', 'hybrid', 'Anthurium', 50);
:asA
select public.admin_merge_cultivar(50, 51) as m \gset
select pg_temp.ok('merge: stops, and says what is on it', :'m'::jsonb = '{"success":false,"error":"has_records","origins":1,"comments":1,"linked":1}'::jsonb);
:asDb
select pg_temp.ok('merge: nothing moved', (select cultivar_id from public.plants where user_id = :b) = 50 and exists (select 1 from public.cultivars where id = 50) and (select aliases from public.cultivars where id = 51) is null);
insert into public.grow_wishes (user_id, cultivar_id) values (:b, 52), (:a, 52), (:a, 51);
insert into public.favorites (user_id, cultivar_name) values (:b, 'Anthurium ''N Sky'''), (:a, 'Anthurium ''N Sky'''), (:a, 'Anthurium ''Night Sky''');
:asA
select public.admin_merge_cultivar(52, 51) as m \gset
select pg_temp.ok('merge: a name with only an AI record goes through', (:'m'::jsonb ->> 'success')::boolean and (:'m'::jsonb ->> 'plants')::int = 1);
:asDb
select pg_temp.ok('merge: 育ててみたい and favourites go along, once each',
  (select array_agg(user_id order by user_id) from public.grow_wishes where cultivar_id = 51) = array[:a, :b]::uuid[] and (select count(*) from public.grow_wishes) = 2
  and (select array_agg(user_id order by user_id) from public.favorites where cultivar_name = 'Anthurium ''Night Sky''') = array[:a, :b]::uuid[] and (select count(*) from public.favorites) = 2);
select pg_temp.ok('merge: the old name is an alias, its row is gone', (select aliases from public.cultivars where id = 51) = array['''N Sky'''] and not exists (select 1 from public.cultivars where id = 52));

-- ---------- 2 share_plants ----------
delete from public.plants;
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation) values (:b, 10, 'x', 'Big', 'clone');
insert into public.plants (user_id, cultivar_id, cultivar_name, propagation, visibility) values (:b, 11, 'x', 'seed', 'private');
insert into public.plants (user_id, cultivar_id, cultivar_name, propagation, hidden_by_admin) values (:b, 11, 'x', 'clone', true);
insert into public.plant_photos (plant_id, user_id, storage_path, sort_order) select id, :b, 'pv:00000000-0000-0000-0000-00000000000b/plants/' || id || '/' || n || 'abcdefgh.jpg', n from public.plants, generate_series(1, 2) n;
reset role; set role anon;
select pg_temp.ok('share: the public plant only, with its cover', jsonb_array_length(public.share_plants()) = 1
  and (public.share_plants() -> 0) - 'id' - 'cover' = '{"name":"Anthurium crystallinum","nick":"Big","owner":"B"}'::jsonb and public.share_plants() -> 0 ->> 'cover' like 'pv:%/2abcdefgh.jpg');
:asB
select pg_temp.ok('share: the same for its owner (no private one)', jsonb_array_length(public.share_plants()) = 1);
