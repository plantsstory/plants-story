-- 12-19 「実生だけ自分だけにできる」 (20261219700000_plants_seedling_private.sql): only a 実生 plant keeps 自分だけ;
-- the admin's hide and a private seedling entry still force 自分だけ; a private seedling never shows up (or counts)
-- under its parent for others; a public child of a private parent tells visitors nothing about that parent.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
-- read as the database (the browser roles may not see the row)
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
create function pg_temp.vis(n text) returns text language sql security definer as $$ select visibility from public.plants where nickname = n $$;
create function pg_temp.res(j jsonb) returns text language sql as $$
  select case when (j ->> 'success')::boolean then 'ok' else (j ->> 'error') || '/' || coalesce(j ->> 'role', '-') end $$;
create function pg_temp.ids(j jsonb) returns bigint[] language sql as $$
  select coalesce(array_agg((e -> 'card' ->> 'id')::bigint order by o), '{}') from jsonb_array_elements(j) with ordinality x(e, o) $$;
create function pg_temp.list_ids(j jsonb) returns bigint[] language sql as $$
  select coalesce(array_agg((e ->> 'id')::bigint order by (e ->> 'id')::bigint), '{}') from jsonb_array_elements(j) e $$;
create function pg_temp.link_id(c text, r text) returns bigint language sql security definer as $$
  select id from public.plant_links where child_id = pg_temp.pid(c) and role = r $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
:asDb
select pg_temp.ok('helper-closed', not has_function_privilege('authenticated', 'public.plants_seed_only_private()', 'execute')
                                   and not has_function_privilege('anon', 'public.plants_seed_only_private()', 'execute'));
-- fires before the admin hide and the private-entry rule, so those two win
select pg_temp.ok('trigger-order', (select array_agg(tgname::text order by tgname) from pg_trigger
                                     where tgrelid = 'public.plants'::regclass and not tgisinternal
                                       and tgname in ('plants_a_seed_only_private', 'plants_admin_hidden', 'plants_set_name'))
                                   = array['plants_a_seed_only_private', 'plants_admin_hidden', 'plants_set_name']);
select pg_temp.ok('one-trigger', (select count(*) from pg_trigger where tgname = 'plants_a_seed_only_private') = 1);

-- ---------- 1 rows written before the file ----------
select pg_temp.ok('legacy-clone-public', pg_temp.vis('L-clone') = 'public');
select pg_temp.ok('legacy-none-public', pg_temp.vis('L-none') = 'public');
select pg_temp.ok('legacy-seed-kept', pg_temp.vis('L-seed') = 'private');
select pg_temp.ok('legacy-public-kept', pg_temp.vis('L-pub') = 'public');
select pg_temp.ok('legacy-entry-kept', pg_temp.vis('L-entry') = 'private');
select pg_temp.ok('legacy-hidden-kept', pg_temp.vis('L-hidden') = 'private');

create or replace function public.plants_open() returns boolean language sql stable as $$ select true $$;
insert into public.cultivars (id, cultivar_name, type) values (4, 'Anthurium other', 'species');
insert into public.cultivars (id, cultivar_name, type, is_private, user_id) values
 (6, 'Anthurium T [Seedling]', 'seedling', true, '00000000-0000-0000-0000-00000000000b');

-- ---------- 2 the owner's writes ----------
:asB
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values
 (1, 'x', 'B-clone', 'clone', 'private'),
 (1, 'x', 'B-none', null, 'private'),
 (4, 'x', 'B-seed', 'seed', 'private'),
 (4, 'x', 'B-seedpub', 'seed', 'public'),
 (6, 'x', 'B-entry', 'clone', 'public');
select pg_temp.ok('insert-clone-public', pg_temp.vis('B-clone') = 'public');
select pg_temp.ok('insert-none-public', pg_temp.vis('B-none') = 'public');
select pg_temp.ok('insert-seed-private', pg_temp.vis('B-seed') = 'private');
select pg_temp.ok('insert-seed-public', pg_temp.vis('B-seedpub') = 'public');
select pg_temp.ok('insert-entry-private', pg_temp.vis('B-entry') = 'private');
update public.plants set visibility = 'private' where nickname = 'B-clone';
select pg_temp.ok('update-clone-stays-public', pg_temp.vis('B-clone') = 'public');
update public.plants set visibility = 'private' where nickname = 'B-none';
select pg_temp.ok('update-none-stays-public', pg_temp.vis('B-none') = 'public');
update public.plants set visibility = 'private' where nickname = 'B-seedpub';
select pg_temp.ok('update-seed-private', pg_temp.vis('B-seedpub') = 'private');
update public.plants set visibility = 'public' where nickname = 'B-seedpub';
select pg_temp.ok('update-seed-public-again', pg_temp.vis('B-seedpub') = 'public');
-- 増え方 changed away from 実生: public, whatever was sent
update public.plants set propagation = 'clone' where nickname = 'B-seed';
select pg_temp.ok('seed-to-clone-public', pg_temp.vis('B-seed') = 'public');
update public.plants set propagation = 'seed' where nickname = 'B-seed';
select pg_temp.ok('back-to-seed-stays-public', pg_temp.vis('B-seed') = 'public');
update public.plants set visibility = 'private' where nickname = 'B-seed';
update public.plants set propagation = null, visibility = 'private' where nickname = 'B-seed';
select pg_temp.ok('seed-to-unknown-public', pg_temp.vis('B-seed') = 'public');
update public.plants set propagation = 'seed', visibility = 'private' where nickname = 'B-seed';
select pg_temp.ok('seed-private-again', pg_temp.vis('B-seed') = 'private');
-- a plant on a private seedling entry stays private whatever its 増え方
update public.plants set propagation = 'seed', visibility = 'public' where nickname = 'B-entry';
select pg_temp.ok('entry-seed-private', pg_temp.vis('B-entry') = 'private');
update public.plants set propagation = null where nickname = 'B-entry';
select pg_temp.ok('entry-none-private', pg_temp.vis('B-entry') = 'private');

-- ---------- 3 the admin's hide still wins ----------
:asA
select pg_temp.ok('hide-clone', (public.admin_hide_plant(pg_temp.pid('B-clone'), true) ->> 'success')::boolean and pg_temp.vis('B-clone') = 'private');
select pg_temp.ok('hide-seed', (public.admin_hide_plant(pg_temp.pid('B-seedpub'), true) ->> 'success')::boolean and pg_temp.vis('B-seedpub') = 'private');
:asB
update public.plants set visibility = 'public', memo = 'm' where nickname = 'B-clone';
select pg_temp.ok('hidden-clone-owner-cannot-open', pg_temp.vis('B-clone') = 'private');
update public.plants set propagation = null where nickname = 'B-clone';
select pg_temp.ok('hidden-clone-prop-change-stays', pg_temp.vis('B-clone') = 'private');
update public.plants set visibility = 'public' where nickname = 'B-seedpub';
select pg_temp.ok('hidden-seed-owner-cannot-open', pg_temp.vis('B-seedpub') = 'private');
:asAnon
select pg_temp.ok('hidden-clone-not-read', public.get_plant(pg_temp.pid('B-clone')) is null);
:asA
-- lifting the hide: a non-seed plant has no 自分だけ any more, so it is public at once; a seedling stays 自分だけ
-- until its owner opens it (as before)
select pg_temp.ok('unhide-clone-public', (public.admin_hide_plant(pg_temp.pid('B-clone'), false) ->> 'success')::boolean and pg_temp.vis('B-clone') = 'public');
select pg_temp.ok('unhide-seed-stays', (public.admin_hide_plant(pg_temp.pid('B-seedpub'), false) ->> 'success')::boolean and pg_temp.vis('B-seedpub') = 'private');
:asB
update public.plants set visibility = 'public' where nickname = 'B-seedpub';
select pg_temp.ok('unhidden-seed-owner-opens', pg_temp.vis('B-seedpub') = 'public');

-- ---------- 4 the entry is deleted: a private plant does not open by itself ----------
:asDb
delete from public.cultivars where id = 6;
select pg_temp.ok('entry-gone-stays-private', pg_temp.vis('B-entry') = 'private'
                  and (select cultivar_id is null from public.plants where nickname = 'B-entry'));
:asB
update public.plants set memo = 'after' where nickname = 'B-entry';
select pg_temp.ok('entry-gone-owner-save-public', pg_temp.vis('B-entry') = 'public');

-- ---------- 5 「この株から増えた株」: a private seedling is not listed or counted for others ----------
:asA
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values (1, 'x', 'A-mom', 'clone', 'public');
:asB
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values
 (4, 'x', 'B-kid-priv', 'seed', 'private'),
 (4, 'x', 'B-kid-pub', 'seed', 'public');
select pg_temp.ok('link-priv-kid', pg_temp.res(public.set_plant_links(pg_temp.pid('B-kid-priv'), null, pg_temp.pid('A-mom'))) = 'ok');
select pg_temp.ok('link-pub-kid', pg_temp.res(public.set_plant_links(pg_temp.pid('B-kid-pub'), null, pg_temp.pid('A-mom'))) = 'ok');
:asA
-- the parent's owner: only the public seedling waits for 認める; the private one is not even pending
select pg_temp.ok('pending-only-public', pg_temp.ids(public.get_plant(pg_temp.pid('A-mom')) -> 'pending_children') = array[pg_temp.pid('B-kid-pub')]);
select pg_temp.ok('answer-ok', (public.answer_plant_link(pg_temp.link_id('B-kid-pub', 'mother'), true) ->> 'success')::boolean);
-- a private seedling's link can't be answered by the parent's owner either way (it is invisible), but even an
-- 'ok' state must not show it: set it as the database
:asDb
update public.plant_links set parent_state = 'ok' where id = pg_temp.link_id('B-kid-priv', 'mother');
:asA
select pg_temp.ok('parent-owner-children', pg_temp.ids(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = array[pg_temp.pid('B-kid-pub')]);
:asC
select pg_temp.ok('member-children', pg_temp.ids(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = array[pg_temp.pid('B-kid-pub')]);
:asAnon
select pg_temp.ok('anon-children', pg_temp.ids(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = array[pg_temp.pid('B-kid-pub')]);
select pg_temp.ok('anon-children-count', jsonb_array_length(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = 1);
select pg_temp.ok('anon-no-private-text', public.get_plant(pg_temp.pid('A-mom'))::text not like '%B-kid-priv%');
-- the 図鑑 numbers and list: the private seedling is not counted or listed
select pg_temp.ok('anon-stats', (select plants from public.cultivar_plant_stats(4)) =
                                (select count(*)::int from jsonb_array_elements(public.list_plants(4)) e where e ->> 'status' = 'growing'));
select pg_temp.ok('anon-list-no-private', not (pg_temp.pid('B-kid-priv') = any(pg_temp.list_ids(public.list_plants(4))))
                                          and pg_temp.pid('B-kid-pub') = any(pg_temp.list_ids(public.list_plants(4))));
select pg_temp.ok('anon-events-closed', not public.plant_events_readable(pg_temp.pid('B-kid-priv')));
:asB
-- the seedling's own owner still sees their own private one under the parent (marked 自分だけ by its card)
select pg_temp.ok('owner-sees-own', pg_temp.pid('B-kid-priv') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A-mom')) -> 'children')));
select pg_temp.ok('owner-card-private', (select e -> 'card' ->> 'visibility' from jsonb_array_elements(public.get_plant(pg_temp.pid('A-mom')) -> 'children') e
                                         where (e -> 'card' ->> 'id')::bigint = pg_temp.pid('B-kid-priv')) = 'private');
-- the public seedling made private later leaves the list too
update public.plants set visibility = 'private' where nickname = 'B-kid-pub';
:asAnon
select pg_temp.ok('made-private-leaves', jsonb_array_length(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = 0);
:asA
select pg_temp.ok('made-private-leaves-parent-owner', jsonb_array_length(public.get_plant(pg_temp.pid('A-mom')) -> 'children') = 0);

-- ---------- 6 a public plant whose parent is a private seedling ----------
:asB
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility, memo) values
 (4, 'x', 'ZZsecretmom', 'seed', 'private', 'secret memo');
insert into public.plant_photos (plant_id, storage_path)
  select pg_temp.pid('ZZsecretmom'),
         'pv:00000000-0000-0000-0000-00000000000b/plants/' || pg_temp.pid('ZZsecretmom') || '/ZZsecretpath.jpg';
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values
 (1, 'x', 'B-f2', 'seed', 'public'),
 (4, 'x', 'B-div', 'clone', 'public');
select pg_temp.ok('link-f2', pg_temp.res(public.set_plant_links(pg_temp.pid('B-f2'), null, pg_temp.pid('ZZsecretmom'), pg_temp.pid('ZZsecretmom'))) = 'ok');
select pg_temp.ok('link-div', pg_temp.res(public.set_plant_links(pg_temp.pid('B-div'), pg_temp.pid('ZZsecretmom'))) = 'ok');
select pg_temp.ok('f2-public', pg_temp.vis('B-f2') = 'public' and pg_temp.vis('B-div') = 'public');
-- the owner sees the full parent cards
select pg_temp.ok('owner-parents', pg_temp.ids(public.get_plant(pg_temp.pid('B-f2')) -> 'parents') = array[pg_temp.pid('ZZsecretmom'), pg_temp.pid('ZZsecretmom')]);
:asAnon
select pg_temp.ok('anon-f2-parents-empty', jsonb_array_length(public.get_plant(pg_temp.pid('B-f2')) -> 'parents') = 0);
select pg_temp.ok('anon-f2-no-leak', public.get_plant(pg_temp.pid('B-f2'))::text not like '%ZZsecret%'
                                     and public.get_plant(pg_temp.pid('B-f2'))::text not like '%"parent_id"%');
select pg_temp.ok('anon-div-no-leak', jsonb_array_length(public.get_plant(pg_temp.pid('B-div')) -> 'parents') = 0
                                      and public.get_plant(pg_temp.pid('B-div'))::text not like '%ZZsecret%');
select pg_temp.ok('anon-mom-null', public.get_plant(pg_temp.pid('ZZsecretmom')) is null);
:asC
select pg_temp.ok('member-f2-no-leak', jsonb_array_length(public.get_plant(pg_temp.pid('B-f2')) -> 'parents') = 0
                                       and public.get_plant(pg_temp.pid('B-f2'))::text not like '%ZZsecret%');
-- another person's private seedling can't be picked as a parent (answers as if it did not exist)
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values (4, 'x', 'C-kid', 'seed', 'public');
select pg_temp.ok('other-private-not-found', pg_temp.res(public.set_plant_links(pg_temp.pid('C-kid'), null, pg_temp.pid('ZZsecretmom'))) = 'not_found/mother');
:asA
-- the admin as a visitor: get_plant does not open another person's private parent either
select pg_temp.ok('admin-f2-no-leak', public.get_plant(pg_temp.pid('B-f2'))::text not like '%ZZsecret%');

-- ---------- 7 another person's public seedling parent made private later ----------
:asB
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values (4, 'x', 'B-dad', 'seed', 'public');
:asC
select pg_temp.ok('link-c-dad', pg_temp.res(public.set_plant_links(pg_temp.pid('C-kid'), null, null, pg_temp.pid('B-dad'))) = 'ok');
:asB
select pg_temp.ok('answer-c-dad', (public.answer_plant_link(pg_temp.link_id('C-kid', 'father'), true) ->> 'success')::boolean);
update public.plants set visibility = 'private', nickname = 'ZZsecretdad' where nickname = 'B-dad';
:asC
-- the child's owner gets a bare 「今は見られない株」 slot (no card, no name, no owner)
select pg_temp.ok('c-owner-hidden-slot', (select (e ->> 'hidden')::boolean and not (e ? 'card') from jsonb_array_elements(public.get_plant(pg_temp.pid('C-kid')) -> 'parents') e) = true
                                         and public.get_plant(pg_temp.pid('C-kid'))::text not like '%ZZsecret%');
:asAnon
select pg_temp.ok('anon-c-kid-no-leak', jsonb_array_length(public.get_plant(pg_temp.pid('C-kid')) -> 'parents') = 0
                                        and public.get_plant(pg_temp.pid('C-kid'))::text not like '%ZZsecret%');
-- the clone rule: a Clone can't be made private, so its parent page can't vanish that way
:asB
update public.plants set visibility = 'private' where nickname = 'A-mom';
:asDb
select pg_temp.ok('others-row-untouched', pg_temp.vis('A-mom') = 'public');
