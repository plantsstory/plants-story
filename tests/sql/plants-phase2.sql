-- 12-19 個人の株ページ 第2段階: 元の株・親株のつながり (plant_links, set_plant_links, answer_plant_link, get_plant).
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
-- plant id by nickname, read as the database (the browser roles can't read the table)
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
-- "error/role" of an RPC answer, or "ok"
create function pg_temp.res(j jsonb) returns text language sql as $$
  select case when (j ->> 'success')::boolean then 'ok' else (j ->> 'error') || '/' || coalesce(j ->> 'role', '-') end $$;
-- ids of the cards in a get_plant list
create function pg_temp.ids(j jsonb) returns bigint[] language sql as $$
  select coalesce(array_agg((e -> 'card' ->> 'id')::bigint order by o), '{}') from jsonb_array_elements(j) with ordinality x(e, o) $$;
create function pg_temp.link_state(c text, r text) returns text language sql security definer as $$
  select parent_state from public.plant_links where child_id = pg_temp.pid(c) and role = r $$;
create function pg_temp.link_count(c text) returns bigint language sql security definer as $$
  select count(*) from public.plant_links where child_id = pg_temp.pid(c) $$;
-- phase-1 fields of get_plant are unchanged: compare with the phase-1 function kept as get_plant_v1
create function pg_temp.total_links() returns bigint language sql security definer as $$ select count(*) from public.plant_links $$;
create function pg_temp.all_ids() returns setof bigint language sql security definer as $$ select id from public.plants $$;
create function pg_temp.same_as_v1() returns boolean language plpgsql as $$
declare i bigint; begin
  for i in select pg_temp.all_ids() loop
    if (public.get_plant(i) - 'parents' - 'children' - 'pending_children' - 'lineage_hidden') is distinct from public.get_plant_v1(i) then return false; end if;
    if public.get_plant(i) is not null and not (public.get_plant(i) ?& array['parents', 'children', 'pending_children', 'lineage_hidden']) then return false; end if;
  end loop; return true; end $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- setup (as the database) ----------
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', 'https://x/c.png');
insert into public.cultivars (id, cultivar_name, type) values (4, 'Anthurium other', 'species');
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation, visibility) values
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'A1', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'A2', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 4, 'x', 'A3', 'seed', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'A4', null, 'public'),
 ('00000000-0000-0000-0000-00000000000a', 4, 'x', 'A5', 'seed', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 4, 'x', 'A6', 'seed', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'AP', 'clone', 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'B1', 'clone', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 4, 'x', 'B2', 'seed', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BP', 'clone', 'private'),
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C1', 'clone', 'public');
-- A1's photos: an archive photo (no date), two plant-only photos with dates
insert into public.plant_photos (plant_id, user_id, image_id, sort_order) values (pg_temp.pid('A1'), '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 0);
insert into public.plant_photos (plant_id, user_id, storage_path, taken_on, sort_order) values
 (pg_temp.pid('A1'), '00000000-0000-0000-0000-00000000000a', 'pv:00000000-0000-0000-0000-00000000000a/plants/' || pg_temp.pid('A1') || '/new.jpg', '2025-01-01', 1),
 (pg_temp.pid('A1'), '00000000-0000-0000-0000-00000000000a', 'pv:00000000-0000-0000-0000-00000000000a/plants/' || pg_temp.pid('A1') || '/old.jpg', '2024-01-01', 2);

-- ---------- 1 gate closed: a member gets nothing ----------
:asB
select pg_temp.ok('closed-set', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('C1'))) = 'not_found/-');
select pg_temp.ok('closed-answer', pg_temp.res(public.answer_plant_link(1, true)) = 'not_found/-');
select pg_temp.ok('closed-get', public.get_plant(pg_temp.pid('B1')) is null);
-- the admin can while closed
:asA
select pg_temp.ok('closed-admin-set', pg_temp.res(public.set_plant_links(pg_temp.pid('A2'), pg_temp.pid('A1'))) = 'ok');
select pg_temp.ok('closed-admin-get', jsonb_array_length(public.get_plant(pg_temp.pid('A2')) -> 'parents') = 1);
select pg_temp.ok('closed-admin-clear', pg_temp.res(public.set_plant_links(pg_temp.pid('A2'))) = 'ok' and pg_temp.link_count('A2') = 0);
:asDb
create or replace function public.plants_open() returns boolean language sql stable as $$ select true $$;

-- ---------- 2 no direct table access ----------
:asB
select pg_temp.fails('direct-insert', $q$insert into public.plant_links (child_id, parent_id, role) values (1, 2, 'from')$q$, 'permission denied');
select pg_temp.fails('direct-select', $q$select count(*) from public.plant_links$q$, 'permission denied');
select pg_temp.fails('direct-update', $q$update public.plant_links set parent_state = 'ok'$q$, 'permission denied');
select pg_temp.fails('helper-card', $q$select public.plant_card(1)$q$, 'permission denied');
select pg_temp.fails('helper-problem', $q$select public.plant_link_problem(1, 2, 'from')$q$, 'permission denied');
:asAnon
select pg_temp.fails('anon-set', $q$select public.set_plant_links(1, 2)$q$, 'permission denied');
select pg_temp.fails('anon-answer', $q$select public.answer_plant_link(1, true)$q$, 'permission denied');

-- ---------- 3 error codes ----------
:asA
select pg_temp.ok('err-child-missing', pg_temp.res(public.set_plant_links(999999, pg_temp.pid('A1'))) = 'not_found/-');
select pg_temp.ok('err-not-owner', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('A1'))) = 'not_owner/-');
select pg_temp.ok('err-kind-from-on-seed', pg_temp.res(public.set_plant_links(pg_temp.pid('A3'), p_from => pg_temp.pid('A5'))) = 'kind/from');
select pg_temp.ok('err-kind-mother-on-clone', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_mother => pg_temp.pid('A3'))) = 'kind/mother');
select pg_temp.ok('err-kind-father-on-clone', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_father => pg_temp.pid('A3'))) = 'kind/father');
select pg_temp.ok('err-kind-unknown-propagation', pg_temp.res(public.set_plant_links(pg_temp.pid('A4'), p_from => pg_temp.pid('A1'))) = 'kind/from');
select pg_temp.ok('err-self', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_from => pg_temp.pid('A1'))) = 'self/from');
select pg_temp.ok('err-parent-missing', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_from => 999999)) = 'not_found/from');
select pg_temp.ok('err-others-private', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_from => pg_temp.pid('BP'))) = 'not_found/from');
select pg_temp.ok('err-other-name', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), p_from => pg_temp.pid('A3'))) = 'other_name/from');
select pg_temp.ok('errors-wrote-nothing', pg_temp.total_links() = 0);
:asDb
-- a plant whose entry was deleted (no cultivar_id) can't take a 元の株
insert into public.cultivars (id, cultivar_name, type) values (5, 'Anthurium gone', 'species');
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation) values ('00000000-0000-0000-0000-00000000000c', 5, 'x', 'C2', 'clone');
delete from public.cultivars where id = 5;
:asC
select pg_temp.ok('err-other-name-no-entry', pg_temp.res(public.set_plant_links(pg_temp.pid('C2'), p_from => pg_temp.pid('A1'))) = 'other_name/from');

-- ---------- 4 same owner → ok at once; own private parent allowed ----------
:asA
select pg_temp.ok('same-owner-ok', (select pg_temp.res(r) = 'ok' and r -> 'links' -> 0 ->> 'state' = 'ok' and r -> 'links' -> 0 ->> 'role' = 'from'
                                      and (r -> 'links' -> 0 ->> 'parent_id')::bigint = pg_temp.pid('A1')
                                      from (select public.set_plant_links(pg_temp.pid('A2'), pg_temp.pid('A1')) r) x));
select pg_temp.ok('own-private-parent', pg_temp.res(public.set_plant_links(pg_temp.pid('A1'), pg_temp.pid('AP'))) = 'ok' and pg_temp.link_state('A1', 'from') = 'ok');

-- ---------- 5 loops ----------
select pg_temp.ok('loop-direct', pg_temp.res(public.set_plant_links(pg_temp.pid('AP'), pg_temp.pid('A2'))) = 'loop/from');
select pg_temp.ok('chain-a5', pg_temp.res(public.set_plant_links(pg_temp.pid('A5'), p_mother => pg_temp.pid('A3'))) = 'ok');
select pg_temp.ok('chain-a6', pg_temp.res(public.set_plant_links(pg_temp.pid('A6'), p_mother => pg_temp.pid('A5'))) = 'ok');
select pg_temp.ok('loop-deep-mother', pg_temp.res(public.set_plant_links(pg_temp.pid('A3'), p_mother => pg_temp.pid('A6'))) = 'loop/mother');
select pg_temp.ok('loop-deep-father', pg_temp.res(public.set_plant_links(pg_temp.pid('A3'), p_father => pg_temp.pid('A6'))) = 'loop/father');
-- selfing (母 = 父) is allowed
select pg_temp.ok('selfing', pg_temp.res(public.set_plant_links(pg_temp.pid('A5'), p_mother => pg_temp.pid('A3'), p_father => pg_temp.pid('A3'))) = 'ok'
                             and pg_temp.link_count('A5') = 2);
-- all or nothing: a bad slot leaves the good one unwritten
select pg_temp.ok('atomic', pg_temp.res(public.set_plant_links(pg_temp.pid('A6'), p_mother => pg_temp.pid('A3'), p_father => 999999)) = 'not_found/father'
                            and pg_temp.link_count('A6') = 1);
:asDb
select pg_temp.ok('atomic-kept', (select parent_id = pg_temp.pid('A5') from public.plant_links where child_id = pg_temp.pid('A6') and role = 'mother'));
-- a loop through another person's pending link still counts
:asB
select pg_temp.ok('cross-owner-pending', pg_temp.res(public.set_plant_links(pg_temp.pid('B2'), p_mother => pg_temp.pid('A6'))) = 'ok' and pg_temp.link_state('B2', 'mother') = 'pending');
:asA
select pg_temp.ok('loop-through-pending', pg_temp.res(public.set_plant_links(pg_temp.pid('A3'), p_father => pg_temp.pid('B2'))) = 'loop/father');

-- ---------- 6 other owner → pending; answer; state kept when unchanged ----------
:asB
select pg_temp.ok('other-owner-pending', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('A1'))) = 'ok' and pg_temp.link_state('B1', 'from') = 'pending');
-- B1 on its own page: A1 shows at once (the child owner's record)
select pg_temp.ok('child-page-shows-pending', (select g -> 'parents' -> 0 ->> 'state' = 'pending' and pg_temp.ids(g -> 'parents') = array[pg_temp.pid('A1')]
                                                from (select public.get_plant(pg_temp.pid('B1')) g) x));
:asC
select pg_temp.ok('child-page-pending-visitor', pg_temp.ids(public.get_plant(pg_temp.pid('B1')) -> 'parents') = array[pg_temp.pid('A1')]);
-- A1's page: B1 not among the children for anyone yet; in pending_children for A only
select pg_temp.ok('pending-not-child-visitor', (select not (pg_temp.pid('B1') = any(pg_temp.ids(g -> 'children'))) and g -> 'pending_children' = '[]'::jsonb
                                                 from (select public.get_plant(pg_temp.pid('A1')) g) x));
:asA
select pg_temp.ok('pending-for-parent-owner', (select pg_temp.ids(g -> 'pending_children') = array[pg_temp.pid('B1')]
                                                and not (pg_temp.pid('B1') = any(pg_temp.ids(g -> 'children')))
                                                and pg_temp.ids(g -> 'children') = array[pg_temp.pid('A2')]
                                                and g -> 'pending_children' -> 0 ->> 'role' = 'from'
                                                and g -> 'pending_children' -> 0 -> 'card' ->> 'display_name' = 'B'
                                                from (select public.get_plant(pg_temp.pid('A1')) g) x));
-- only the parent's owner answers
:asB
select pg_temp.ok('answer-by-child-owner', pg_temp.res(public.answer_plant_link((select (public.get_plant(pg_temp.pid('B1')) -> 'parents' -> 0 ->> 'link_id')::bigint), true)) = 'not_found/-');
:asC
select pg_temp.ok('answer-by-stranger', pg_temp.res(public.answer_plant_link((select (public.get_plant(pg_temp.pid('B1')) -> 'parents' -> 0 ->> 'link_id')::bigint), true)) = 'not_found/-');
:asA
select pg_temp.ok('answer-null', pg_temp.res(public.answer_plant_link((public.get_plant(pg_temp.pid('A1')) -> 'pending_children' -> 0 ->> 'link_id')::bigint, null)) = 'not_found/-');
select pg_temp.ok('answer-missing', pg_temp.res(public.answer_plant_link(999999, true)) = 'not_found/-');
select pg_temp.ok('answer-ok', (select r ->> 'state' = 'ok' from (select public.answer_plant_link((public.get_plant(pg_temp.pid('A1')) -> 'pending_children' -> 0 ->> 'link_id')::bigint, true) r) x)
                               and pg_temp.link_state('B1', 'from') = 'ok');
select pg_temp.ok('answered-not-pending', public.get_plant(pg_temp.pid('A1')) -> 'pending_children' = '[]'::jsonb);
:asAnon
select pg_temp.ok('ok-child-visible-anon', (select pg_temp.ids(g -> 'children') = array[pg_temp.pid('A2'), pg_temp.pid('B1')] and g -> 'pending_children' = '[]'::jsonb
                                             and g -> 'children' -> 1 ->> 'state' = 'ok' from (select public.get_plant(pg_temp.pid('A1')) g) x));
select pg_temp.ok('parent-visible-anon', pg_temp.ids(public.get_plant(pg_temp.pid('B1')) -> 'parents') = array[pg_temp.pid('A1')]);
-- B sends the same plant again: the OK stays
:asB
select pg_temp.ok('unchanged-keeps-state', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('A1'))) = 'ok' and pg_temp.link_state('B1', 'from') = 'ok');
-- another plant, then back: asked again
select pg_temp.ok('changed-asks-again', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('C1'))) = 'ok' and pg_temp.link_state('B1', 'from') = 'pending');
select pg_temp.ok('back-asks-again', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('A1'))) = 'ok' and pg_temp.link_state('B1', 'from') = 'pending');
-- 載せない: not a child, not pending; the child page still shows its own record
:asA
select pg_temp.ok('answer-no', public.answer_plant_link((public.get_plant(pg_temp.pid('A1')) -> 'pending_children' -> 0 ->> 'link_id')::bigint, false) ->> 'state' = 'no');
select pg_temp.ok('no-not-listed-owner', (select not (pg_temp.pid('B1') = any(pg_temp.ids(g -> 'children'))) and g -> 'pending_children' = '[]'::jsonb
                                           from (select public.get_plant(pg_temp.pid('A1')) g) x));
:asC
select pg_temp.ok('no-child-page-still-shows', (select g -> 'parents' -> 0 ->> 'state' = 'no' and pg_temp.ids(g -> 'parents') = array[pg_temp.pid('A1')]
                                                 from (select public.get_plant(pg_temp.pid('B1')) g) x));
:asA
select pg_temp.ok('answer-ok-again', public.answer_plant_link((select id from (select (public.get_plant(pg_temp.pid('B1')) -> 'parents' -> 0 ->> 'link_id')::bigint id) x), true) ->> 'state' = 'ok');

-- ---------- 7 private plants ----------
-- the parent made private: its owner's page is gone for others; the child's owner sees a hidden slot
:asDb
update public.plants set visibility = 'private' where nickname = 'A1';
:asB
select pg_temp.ok('private-parent-owner-hidden', (select g -> 'parents' = jsonb_build_array(jsonb_build_object('link_id', (g -> 'parents' -> 0 ->> 'link_id')::bigint, 'role', 'from', 'state', 'ok', 'hidden', true, 'parent_id', pg_temp.pid('A1')))
                                                   from (select public.get_plant(pg_temp.pid('B1')) g) x));
-- the same id sent back unchanged keeps the hidden link (the edit sheet saves another slot)
select pg_temp.ok('private-parent-kept-on-resave', (public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('A1'), null, null) ->> 'success')::boolean
                                                   and jsonb_array_length(public.get_plant(pg_temp.pid('B1')) -> 'parents') = 1);
:asC
select pg_temp.ok('private-parent-visitor-none', public.get_plant(pg_temp.pid('B1')) -> 'parents' = '[]'::jsonb);
:asA
-- the parent's owner sees their own private plant on B1's page
select pg_temp.ok('private-parent-own-viewer', pg_temp.ids(public.get_plant(pg_temp.pid('B1')) -> 'parents') = array[pg_temp.pid('A1')]);
-- A2 (A's, public) under A's private AP: A sees the card; others don't see AP
select pg_temp.ok('own-private-parent-card', pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'parents') = array[pg_temp.pid('AP')]);
:asDb
update public.plants set visibility = 'public' where nickname = 'A1';
-- the child made private: not under the parent for others; its owner still sees it
update public.plants set visibility = 'private' where nickname = 'B1';
:asA
select pg_temp.ok('private-child-hidden-from-parent-owner', not (pg_temp.pid('B1') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children'))));
:asB
select pg_temp.ok('private-child-own-viewer', pg_temp.pid('B1') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children')));
:asDb
update public.plants set visibility = 'public' where nickname = 'B1';
-- a same-owner private child shows to the owner without any answer
update public.plants set visibility = 'private' where nickname = 'A2';
:asA
select pg_temp.ok('same-owner-private-child', pg_temp.pid('A2') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children')));
:asC
select pg_temp.ok('same-owner-private-child-visitor', not (pg_temp.pid('A2') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children'))));
:asDb
update public.plants set visibility = 'public' where nickname = 'A2';

-- ---------- 8 lineage_hidden ----------
-- the owner sets it through the table (column grant)
:asB
update public.plants set lineage_hidden = true where nickname = 'B1';
select pg_temp.ok('hidden-owner-still-sees', pg_temp.ids(public.get_plant(pg_temp.pid('B1')) -> 'parents') = array[pg_temp.pid('A1')]
                                             and (public.get_plant(pg_temp.pid('B1')) ->> 'lineage_hidden')::boolean);
select pg_temp.ok('hidden-child-own-viewer-on-parent', pg_temp.pid('B1') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children')));
:asC
select pg_temp.ok('hidden-visitor-no-parents', public.get_plant(pg_temp.pid('B1')) -> 'parents' = '[]'::jsonb);
select pg_temp.ok('hidden-child-not-under-parent', not (pg_temp.pid('B1') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children'))));
:asA
select pg_temp.ok('hidden-child-not-for-parent-owner', not (pg_temp.pid('B1') = any(pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children'))));
-- a hidden child is not asked for either
:asB
select pg_temp.ok('hidden-relink', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'), pg_temp.pid('C1'))) = 'ok' and pg_temp.link_state('B1', 'from') = 'pending');
:asC
select pg_temp.ok('hidden-not-pending', public.get_plant(pg_temp.pid('C1')) -> 'pending_children' = '[]'::jsonb);
:asB
update public.plants set lineage_hidden = false where nickname = 'B1';
:asC
select pg_temp.ok('unhidden-pending', pg_temp.ids(public.get_plant(pg_temp.pid('C1')) -> 'pending_children') = array[pg_temp.pid('B1')]);
-- the parent's own lineage_hidden: visitors see no lineage on its page, the owner does
:asA
update public.plants set lineage_hidden = true where nickname = 'A1';
select pg_temp.ok('page-hidden-owner', pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'children') = array[pg_temp.pid('A2')]
                                       and pg_temp.ids(public.get_plant(pg_temp.pid('A1')) -> 'parents') = array[pg_temp.pid('AP')]);
:asC
select pg_temp.ok('page-hidden-visitor', (select g -> 'children' = '[]'::jsonb and g -> 'parents' = '[]'::jsonb and (g ->> 'lineage_hidden')::boolean
                                           from (select public.get_plant(pg_temp.pid('A1')) g) x));
:asA
update public.plants set lineage_hidden = false where nickname = 'A1';
-- a member can't touch the column of someone else's plant (RLS on plants)
:asC
update public.plants set lineage_hidden = true where nickname = 'A1';
select pg_temp.ok('hidden-others-untouched', (select not (public.get_plant(pg_temp.pid('A1')) ->> 'lineage_hidden')::boolean));

-- ---------- 9 card: present name, owner, cover rule ----------
:asB
select pg_temp.ok('card-shape', (select c ?& array['id', 'cultivar_name', 'nickname', 'visibility', 'user_id', 'display_name', 'username', 'avatar_url', 'cover_path']
                                       and c ->> 'cultivar_name' = 'Anthurium carlablackiae' and c ->> 'username' = 'c' and c ->> 'avatar_url' = 'https://x/c.png'
                                  from (select public.get_plant(pg_temp.pid('B1')) -> 'parents' -> 0 -> 'card' c) x));
:asC
select pg_temp.ok('card-cover-newest-dated', public.get_plant(pg_temp.pid('A2')) -> 'parents' -> 0 -> 'card' ->> 'cover_path' like '%/new.jpg');
:asDb
update public.plants set cover_photo_id = (select id from public.plant_photos where image_id is not null) where nickname = 'A1';
:asC
select pg_temp.ok('card-cover-chosen', public.get_plant(pg_temp.pid('A2')) -> 'parents' -> 0 -> 'card' ->> 'cover_path' = 'a/1.jpg');
:asDb
update public.cultivars set cultivar_name = 'Anthurium carlablackiae Renamed' where id = 1;
:asC
select pg_temp.ok('card-present-name', public.get_plant(pg_temp.pid('A2')) -> 'parents' -> 0 -> 'card' ->> 'cultivar_name' = 'Anthurium carlablackiae Renamed');
:asDb
update public.cultivars set cultivar_name = 'Anthurium carlablackiae' where id = 1;

-- ---------- 10 phase-1 fields unchanged (owner, member, other, anon) ----------
:asA
select pg_temp.ok('v1-same-admin', pg_temp.same_as_v1());
:asB
select pg_temp.ok('v1-same-member', pg_temp.same_as_v1());
:asC
select pg_temp.ok('v1-same-other', pg_temp.same_as_v1());
:asAnon
select pg_temp.ok('v1-same-anon', pg_temp.same_as_v1());
select pg_temp.ok('anon-no-pending', public.get_plant(pg_temp.pid('C1')) -> 'pending_children' = '[]'::jsonb);
select pg_temp.ok('anon-private-null', public.get_plant(pg_temp.pid('AP')) is null);

-- ---------- 11 removing; 増え方 change; delete ----------
:asB
select pg_temp.ok('null-removes', pg_temp.res(public.set_plant_links(pg_temp.pid('B1'))) = 'ok' and pg_temp.link_count('B1') = 0);
:asA
-- clone → seed drops 元の株 (as the browser, through the plants update grant)
update public.plants set propagation = 'seed' where nickname = 'A2';
select pg_temp.ok('prop-clone-to-seed', pg_temp.link_count('A2') = 0);
-- seed → clone drops 母/父
update public.plants set propagation = 'clone' where nickname = 'A5';
select pg_temp.ok('prop-seed-to-clone', pg_temp.link_count('A5') = 0);
-- seed → わからない drops all; other changes keep links
select pg_temp.ok('relink-a5', (select propagation from public.plants where nickname = 'A5') = 'clone'
                               and pg_temp.res(public.set_plant_links(pg_temp.pid('A5'))) = 'ok');
update public.plants set propagation = 'seed' where nickname = 'A5';
select pg_temp.ok('relink-a5-seed', pg_temp.res(public.set_plant_links(pg_temp.pid('A5'), p_mother => pg_temp.pid('A3'), p_father => pg_temp.pid('A3'))) = 'ok');
update public.plants set memo = 'メモ' where nickname = 'A5';
select pg_temp.ok('other-change-keeps', pg_temp.link_count('A5') = 2);
update public.plants set propagation = null where nickname = 'A5';
select pg_temp.ok('prop-to-unknown', pg_temp.link_count('A5') = 0);
-- deleting a parent removes the link under it (A6 → A5 was the mother link); deleting a child removes its own
update public.plants set propagation = 'seed' where nickname = 'A5';
select pg_temp.ok('relink-a6', pg_temp.res(public.set_plant_links(pg_temp.pid('A6'), p_mother => pg_temp.pid('A5'))) = 'ok' and pg_temp.link_count('A6') = 1);
delete from public.plants where nickname = 'A5';
select pg_temp.ok('parent-delete-cascade', pg_temp.link_count('A6') = 0);
:asB
delete from public.plants where nickname = 'B2';
:asDb
select pg_temp.ok('child-delete-cascade', (select count(*) = 0 from public.plant_links l where not exists (select 1 from public.plants p where p.id = l.child_id)));

-- ---------- 12 the trigger guards writes that skip the functions ----------
:asDb
select pg_temp.fails('trigger-loop', format($q$insert into public.plant_links (child_id, parent_id, role) values (%s, %s, 'from')$q$, pg_temp.pid('AP'), pg_temp.pid('A1')), 'plant_link:loop');
select pg_temp.fails('trigger-kind', format($q$insert into public.plant_links (child_id, parent_id, role) values (%s, %s, 'mother')$q$, pg_temp.pid('A1'), pg_temp.pid('A3')), 'plant_link:kind');
select pg_temp.fails('trigger-role-check', format($q$insert into public.plant_links (child_id, parent_id, role) values (%s, %s, 'uncle')$q$, pg_temp.pid('A1'), pg_temp.pid('A3')), 'plant_link:kind');
-- state and owner are the database's: a direct insert with ok for another person's plant becomes pending, owned by the child's owner
insert into public.plant_links (child_id, parent_id, role, user_id, parent_state) values (pg_temp.pid('B1'), pg_temp.pid('C1'), 'from', '00000000-0000-0000-0000-00000000000c', 'ok');
select pg_temp.ok('trigger-forces-state-owner', (select parent_state = 'pending' and user_id = '00000000-0000-0000-0000-00000000000b' from public.plant_links where child_id = pg_temp.pid('B1')));
-- moving a link re-checks it; an answer alone does not move anything else
select pg_temp.fails('trigger-move-check', format($q$update public.plant_links set parent_id = %s where child_id = %s$q$, pg_temp.pid('A3'), pg_temp.pid('B1')), 'plant_link:other_name');
update public.plant_links set parent_state = 'ok', user_id = '00000000-0000-0000-0000-00000000000c' where child_id = pg_temp.pid('B1');
select pg_temp.ok('trigger-answer-only-state', (select parent_state = 'ok' and user_id = '00000000-0000-0000-0000-00000000000b' from public.plant_links where child_id = pg_temp.pid('B1')));
-- a signed-in session can only link its own plant, even past the functions
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000c';
select pg_temp.fails('trigger-not-owner', format($q$insert into public.plant_links (child_id, parent_id, role) values (%s, %s, 'from')$q$, pg_temp.pid('A2'), pg_temp.pid('A4')), 'plant_link:not_owner');
update auth.ctx set uid = null;
