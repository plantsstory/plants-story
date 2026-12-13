-- 12-13 scenarios: votes are read only by their owner (or an admin); a parent photo's path moves only as asked.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;

-- nobody signed in: no votes at all
set role anon;
do $$ begin perform count(*) from public.origin_votes; raise exception 'FAIL anon-origin-read'; exception when insufficient_privilege then raise notice 'ok anon-origin-read'; end $$;
do $$ begin perform count(*) from public.image_votes; raise exception 'FAIL anon-image-read'; exception when insufficient_privilege then raise notice 'ok anon-image-read'; end $$;
reset role;

-- member A: only A's own
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = false;
set role authenticated;
select pg_temp.ok('a-sees-own-origin-vote', (select count(*) = 1 and bool_and(vote_type = 'agree') from public.origin_votes));
select pg_temp.ok('a-sees-own-image-vote', (select count(*) = 1 and bool_and(vote_type = 'real') from public.image_votes));
reset role;

-- an admin: all
update auth.ctx set admin = true;
set role authenticated;
select pg_temp.ok('admin-sees-all', (select count(*) = 2 from public.origin_votes) and (select count(*) = 2 from public.image_votes));
reset role;

-- parent photo path: B (not the owner) cannot
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', admin = false;
set role authenticated;
select pg_temp.ok('not-owner', (select public.set_parent_photo_path(c.id, 'mother', 'seedling-parents/S/mother_1.jpg', 'pv:00000000-0000-0000-0000-00000000000b/seedling-parents/S/m.jpg') ->> 'error' = 'Not the owner' from public.cultivars c where c.type = 'seedling'));
reset role;

update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', admin = false;
set role authenticated;
-- a path outside the owner's folder, or with .., is refused
select pg_temp.ok('other-folder', (select public.set_parent_photo_path(c.id, 'mother', 'seedling-parents/S/mother_1.jpg', 'pv:00000000-0000-0000-0000-00000000000b/seedling-parents/S/m.jpg') ->> 'error' = 'Invalid path' from public.cultivars c where c.type = 'seedling'));
select pg_temp.ok('dotdot', (select public.set_parent_photo_path(c.id, 'mother', 'seedling-parents/S/mother_1.jpg', 'seedling-parents/../x.jpg') ->> 'error' = 'Invalid path' from public.cultivars c where c.type = 'seedling'));
-- a stale "from" changes nothing
select pg_temp.ok('stale', (select public.set_parent_photo_path(c.id, 'mother', 'seedling-parents/S/old.jpg', 'pv:00000000-0000-0000-0000-00000000000a/seedling-parents/S/m.jpg') ->> 'error' = 'Changed' from public.cultivars c where c.type = 'seedling'));
-- the owner moves the mother photo: only that path changes
select pg_temp.ok('owner-moves', (select (public.set_parent_photo_path(c.id, 'mother', 'seedling-parents/S/mother_1.jpg', 'pv:00000000-0000-0000-0000-00000000000a/seedling-parents/S/m.jpg') ->> 'success')::boolean from public.cultivars c where c.type = 'seedling'));
reset role;
select pg_temp.ok('only-mother-changed', (select origins = '[{"body":"my words","author":{"isAI":false}},{"_type":"formula","formula":{"parentA":"A","parentB":"B","motherPhoto":"pv:00000000-0000-0000-0000-00000000000a/seedling-parents/S/m.jpg","fatherPhoto":"seedling-parents/S/father_1.jpg"}}]'::jsonb from public.cultivars where type = 'seedling'));
-- and back to the public folder
set role authenticated;
select pg_temp.ok('owner-moves-back', (select (public.set_parent_photo_path(c.id, 'mother', 'pv:00000000-0000-0000-0000-00000000000a/seedling-parents/S/m.jpg', 'seedling-parents/S/mother_2.jpg') ->> 'success')::boolean from public.cultivars c where c.type = 'seedling'));
-- not for a clone
select pg_temp.ok('clone', (select public.set_parent_photo_path(c.id, 'mother', 'x', 'seedling-parents/x.jpg') ->> 'error' = 'Only seedlings have parent photos' from public.cultivars c where c.type = 'clone'));
reset role;
-- not callable without logging in
set role anon;
do $$ begin perform public.set_parent_photo_path(1, 'mother', 'a', 'b'); raise exception 'FAIL anon-rpc'; exception when insufficient_privilege then raise notice 'ok anon-rpc'; end $$;
reset role;

-- storage: an admin may put a file in an owner's private folder; the owner may then delete it
select pg_temp.ok('policy-upload', (select with_check like '%is_admin()%' from pg_policies where policyname = 'Private images upload own'));
select pg_temp.ok('policy-delete', (select qual like '%foldername%' from pg_policies where policyname = 'Private images delete own'));
select 'votes / parent photo sql tests passed';
