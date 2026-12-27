-- 12-19 フォロー と 「フォロー中の人の株」 (20261219900000_plant_follows.sql): who follows, who sees what, what is
-- refused, and which plants the feed shows.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
create function pg_temp.open_gate(p_on boolean) returns void language plpgsql security definer as $$
begin
  execute format('create or replace function public.plants_open() returns boolean language sql stable set search_path to ''public'' as $f$ select %L::boolean $f$', p_on);
end $$;
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
-- every follow row (as the database) / the ones the current role sees
create function pg_temp.all_rows() returns int language sql security definer as $$ select count(*)::int from public.follows $$;
create function pg_temp.seen() returns int language sql as $$ select count(*)::int from public.follows $$;
create function pg_temp.follow(u text) returns void language sql as $$
  insert into public.follows (followee_id) values (('00000000-0000-0000-0000-0000000000' || u)::uuid) $$;
create function pg_temp.unfollow(u text) returns int language plpgsql as $$
declare n int;
begin delete from public.follows where followee_id = ('00000000-0000-0000-0000-0000000000' || u)::uuid; get diagnostics n = row_count; return n; end $$;
create function pg_temp.age(followee text, follower text, at timestamptz) returns void language sql security definer as $$
  update public.follows set created_at = at where followee_id = ('00000000-0000-0000-0000-0000000000' || followee)::uuid and follower_id = ('00000000-0000-0000-0000-0000000000' || follower)::uuid $$;
create function pg_temp.gf(u text) returns jsonb language sql as $$ select public.get_follow(('00000000-0000-0000-0000-0000000000' || u)::uuid) $$;
create function pg_temp.feed_names(j jsonb) returns text[] language sql as $$
  select coalesce(array_agg(e ->> 'nickname' order by o), '{}') from jsonb_array_elements(j) with ordinality x(e, o) $$;
create function pg_temp.feed_one(j jsonb, n text) returns jsonb language sql as $$
  select e from jsonb_array_elements(j) e where e ->> 'nickname' = n limit 1 $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asD 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000d'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
:asDb
insert into auth.users values ('00000000-0000-0000-0000-00000000000d');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000d', 'D', 'd', null);
select pg_temp.ok('rls-on', (select relrowsecurity from pg_class where oid = 'public.follows'::regclass));
select pg_temp.ok('anon-nothing', not has_table_privilege('anon', 'public.follows', 'select')
                                  and not has_table_privilege('anon', 'public.follows', 'insert')
                                  and not has_table_privilege('anon', 'public.follows', 'delete'));
select pg_temp.ok('column-grants', has_column_privilege('authenticated', 'public.follows', 'followee_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.follows', 'follower_id', 'insert')
                                   and not has_column_privilege('authenticated', 'public.follows', 'created_at', 'insert')
                                   and not has_table_privilege('authenticated', 'public.follows', 'update'));
select pg_temp.ok('helper-closed', not has_function_privilege('authenticated', 'public.follows_check()', 'execute')
                                   and not has_function_privilege('anon', 'public.follows_check()', 'execute'));
select pg_temp.ok('fn-rights', has_function_privilege('anon', 'public.get_follow(uuid)', 'execute')
                               and not has_function_privilege('anon', 'public.follow_feed(timestamptz, int)', 'execute')
                               and not has_function_privilege('anon', 'public.list_following(int)', 'execute')
                               and has_function_privilege('authenticated', 'public.follow_feed(timestamptz, int)', 'execute')
                               and has_function_privilege('authenticated', 'public.list_following(int)', 'execute'));
select pg_temp.ok('one-trigger-each', (select count(*) from pg_trigger where tgrelid = 'public.follows'::regclass and not tgisinternal) = 2);

-- ---------- 1 closed (the trial): only the admin ----------
:asB
select pg_temp.fails('closed-member-follow', $s$ select pg_temp.follow('0c') $s$, 'row-level security');
select pg_temp.ok('closed-member-state-null', pg_temp.gf('0c') is null);
select pg_temp.ok('closed-member-feed-empty', public.follow_feed() = '[]'::jsonb);
select pg_temp.ok('closed-member-list-empty', public.list_following() = '[]'::jsonb);
:asAnon
select pg_temp.ok('closed-anon-state-null', pg_temp.gf('0b') is null);
:asA
select pg_temp.follow('0b');
select pg_temp.ok('admin-follows', pg_temp.seen() = 1);
select pg_temp.ok('admin-state', pg_temp.gf('0b') = '{"signed_in": true, "self": false, "following": true}'::jsonb);
select pg_temp.ok('admin-state-other', (pg_temp.gf('0c') ->> 'following')::boolean = false and not (pg_temp.gf('0c') ? 'follower_count'));
select pg_temp.fails('twice', $s$ select pg_temp.follow('0b') $s$, 'duplicate key');
select pg_temp.fails('not-self', $s$ select pg_temp.follow('0a') $s$, 'follows_not_self');
select pg_temp.fails('no-such-person', $s$ insert into public.follows (followee_id) values ('00000000-0000-0000-0000-0000000000ff') $s$, 'foreign key');
select pg_temp.fails('follower-is-db', $s$ insert into public.follows (follower_id, followee_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b') $s$, 'permission denied');
select pg_temp.fails('no-update', $s$ update public.follows set created_at = now() - interval '1 year' $s$, 'permission denied');

-- ---------- 2 open ----------
:asDb
select pg_temp.open_gate(true);
:asB
select pg_temp.follow('0c');
select pg_temp.follow('0d');
:asC
select pg_temp.follow('0b');
:asD
select pg_temp.follow('0c');
-- each person sees only their own rows; nobody can list who follows them
:asB
select pg_temp.ok('own-rows-only-B', pg_temp.seen() = 2 and pg_temp.all_rows() = 5);
select pg_temp.ok('no-followers-list', (select count(*) from public.follows where followee_id = '00000000-0000-0000-0000-00000000000b') = 0);
:asC
select pg_temp.ok('own-rows-only-C', pg_temp.seen() = 1);
-- the counts: only to oneself
:asB
select pg_temp.ok('self-counts', pg_temp.gf('0b') = '{"signed_in": true, "self": true, "following": false, "following_count": 2, "follower_count": 2}'::jsonb);
select pg_temp.ok('others-no-counts', not (pg_temp.gf('0c') ? 'follower_count') and not (pg_temp.gf('0c') ? 'following_count'));
:asC
select pg_temp.ok('C-counts', (pg_temp.gf('0c') ->> 'follower_count')::int = 2 and (pg_temp.gf('0c') ->> 'following_count')::int = 1);
:asAnon
select pg_temp.ok('anon-state', pg_temp.gf('0b') = '{"signed_in": false, "following": false}'::jsonb);
select pg_temp.fails('anon-follow', $s$ select pg_temp.follow('0b') $s$, 'permission denied');
select pg_temp.fails('anon-feed', $s$ select public.follow_feed() $s$, 'permission denied');
-- the list of people I follow
:asB
select pg_temp.ok('list-following', (select array_agg(e ->> 'username' order by e ->> 'username') from jsonb_array_elements(public.list_following()) e) = array['c', 'd']);
select pg_temp.ok('list-following-fields', (select array_agg(k order by k) from jsonb_object_keys(public.list_following() -> 0) k)
                                         = array['avatar_url', 'display_name', 'followed_at', 'user_id', 'username']);

-- the people who follow me (20261227220000): for me only, named from the day the page says so
:asB
select pg_temp.ok('followers-self-only', public.list_followers() ->> 'unnamed' is not null and jsonb_array_length(public.list_followers() -> 'people') + (public.list_followers() ->> 'unnamed')::int = 2);
select pg_temp.age('0b', '0c', '2026-12-20 00:00+00');
select pg_temp.age('0b', '0a', '2026-12-28 00:00+00');
select pg_temp.ok('followers-named-from', jsonb_array_length(public.list_followers() -> 'people') = 1 and (public.list_followers() ->> 'unnamed')::int = 1);
select pg_temp.ok('followers-fields', (select array_agg(k order by k) from jsonb_object_keys(public.list_followers() -> 'people' -> 0) k)
                                    = array['avatar_url', 'display_name', 'followed_at', 'following', 'user_id', 'username']);
select pg_temp.ok('followers-not-followed-back', not (public.list_followers() -> 'people' -> 0 ->> 'following')::boolean);
:asC
select pg_temp.age('0c', '0b', '2026-12-28 00:00+00');
select pg_temp.ok('followers-followed-back', (select (e ->> 'following')::boolean from jsonb_array_elements(public.list_followers() -> 'people') e where e ->> 'username' = 'b'));
:asAnon
select pg_temp.fails('anon-followers', $s$ select public.list_followers() $s$, 'permission denied');

-- ---------- 3 the feed ----------
:asC
insert into public.plants (cultivar_id, cultivar_name, nickname, propagation, visibility) values
 (1, 'x', 'C-pub', 'clone', 'public'),
 (1, 'x', 'C-seedpriv', 'seed', 'private'),
 (1, 'x', 'C-gone', 'clone', 'public'),
 (1, 'x', 'C-hidden', 'clone', 'public');
update public.plants set status = 'gone' where id = pg_temp.pid('C-gone');
:asA
select pg_temp.ok('admin-hides', (public.admin_hide_plant(pg_temp.pid('C-hidden'), true) ->> 'success')::boolean);
:asDb
-- an older plant of C's: made 3 days ago, photos added 2 days ago (two at once) and yesterday (three at once)
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, propagation, created_at) values
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C-old', 'clone', now() - interval '3 days'),
 ('00000000-0000-0000-0000-00000000000c', 1, 'x', 'C-ev', 'clone', now() - interval '5 days'),
 ('00000000-0000-0000-0000-00000000000d', 1, 'x', 'D-pub', 'clone', now() - interval '10 days'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'B-own', 'clone', now() - interval '1 minute');
insert into public.plant_photos (plant_id, user_id, storage_path, created_at)
select pg_temp.pid('C-old'), '00000000-0000-0000-0000-00000000000c',
       'pv:00000000-0000-0000-0000-00000000000c/plants/' || pg_temp.pid('C-old') || '/' || n || '.jpg', t
  from (values (1, now() - interval '2 days'), (2, now() - interval '2 days'),
               (3, now() - interval '1 day 20 minutes'), (4, now() - interval '1 day 10 minutes'), (5, now() - interval '1 day')) v(n, t);
insert into public.plant_events (plant_id, user_id, kind, on_date, created_at) values
 (pg_temp.pid('C-ev'), '00000000-0000-0000-0000-00000000000c', 'flower', current_date - 1, now() - interval '2 hours');
:asB
select pg_temp.ok('feed-order', pg_temp.feed_names(public.follow_feed()) = array['C-pub', 'C-ev', 'C-old', 'D-pub']);
select pg_temp.ok('feed-no-private-gone-hidden-own',
  not (pg_temp.feed_names(public.follow_feed()) && array['C-seedpriv', 'C-gone', 'C-hidden', 'B-own']));
select pg_temp.ok('feed-new', pg_temp.feed_one(public.follow_feed(), 'C-pub') ->> 'kind' = 'new'
                              and pg_temp.feed_one(public.follow_feed(), 'C-pub') -> 'new_photos' = 'null'::jsonb);
select pg_temp.ok('feed-photo', pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'kind' = 'photo'
                                and (pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'new_photos')::int = 3
                                and (pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'photo_count')::int = 5
                                and pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'cover_path' like 'pv:%/5.jpg');
select pg_temp.ok('feed-event', pg_temp.feed_one(public.follow_feed(), 'C-ev') ->> 'kind' = 'event'
                                and pg_temp.feed_one(public.follow_feed(), 'C-ev') ->> 'event_kind' = 'flower');
select pg_temp.ok('feed-owner-fields', pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'username' = 'c'
                                       and pg_temp.feed_one(public.follow_feed(), 'C-old') ->> 'cultivar_name' = 'Anthurium carlablackiae');
select pg_temp.ok('feed-no-private-fields', not (pg_temp.feed_one(public.follow_feed(), 'C-old') ? 'source')
                                            and not (pg_temp.feed_one(public.follow_feed(), 'C-old') ? 'memo')
                                            and not (pg_temp.feed_one(public.follow_feed(), 'C-old') ? 'visibility'));
-- the next page: older than the last card shown
select pg_temp.ok('feed-page', pg_temp.feed_names(public.follow_feed(null, 2)) = array['C-pub', 'C-ev']
  and pg_temp.feed_names(public.follow_feed((pg_temp.feed_one(public.follow_feed(), 'C-ev') ->> 'activity_at')::timestamptz, 2)) = array['C-old', 'D-pub']);
-- C's own feed: B's plant (C follows B), never C's own
:asC
select pg_temp.ok('feed-C', pg_temp.feed_names(public.follow_feed()) = array['B-own']);
-- a plant turned 自分だけ (実生) leaves the feed
:asC
update public.plants set propagation = 'seed', visibility = 'private' where id = pg_temp.pid('C-old');
:asB
select pg_temp.ok('feed-private-later', not (pg_temp.feed_names(public.follow_feed()) && array['C-old']));
-- D (not following anyone)
:asD
select pg_temp.ok('feed-D', pg_temp.feed_names(public.follow_feed()) = array['C-pub', 'C-ev']);

-- ---------- 4 stopping ----------
:asB
select pg_temp.ok('unfollow', pg_temp.unfollow('0d') = 1 and pg_temp.seen() = 1);
select pg_temp.ok('unfollow-feed', not (pg_temp.feed_names(public.follow_feed()) && array['D-pub']));
select pg_temp.ok('unfollow-other-row', pg_temp.unfollow('0b') = 0);   -- C's row on B: not B's to delete
:asC
select pg_temp.ok('C-row-kept', pg_temp.seen() = 1);
-- 利用停止: no new follow, stopping still works
:asDb
insert into public.account_suspensions values ('00000000-0000-0000-0000-00000000000b', null);
:asB
select pg_temp.fails('suspended-follow', $s$ select pg_temp.follow('0d') $s$, '利用を停止');
select pg_temp.ok('suspended-unfollow', pg_temp.unfollow('0c') = 1);
:asDb
delete from public.account_suspensions;
-- the gate closes again: stopping still works, nothing new
:asD
select pg_temp.follow('0b');
:asDb
select pg_temp.open_gate(false);
:asD
select pg_temp.fails('closed-again-follow', $s$ select pg_temp.follow('0a') $s$, 'row-level security');
select pg_temp.ok('closed-again-unfollow', pg_temp.unfollow('0b') = 1);
:asDb
select pg_temp.open_gate(true);

-- ---------- 5 spam limits ----------
:asDb
insert into auth.users select ('00000000-0000-0000-0000-00000000' || lpad(to_hex(n), 4, '0'))::uuid from generate_series(4096, 4096 + 1100) n;
:asD
do $$ begin
  for n in 4096 .. 4096 + 58 loop   -- with the follow of C from part 2: 60 within the hour
    insert into public.follows (followee_id) values (('00000000-0000-0000-0000-00000000' || lpad(to_hex(n), 4, '0'))::uuid);
  end loop;
end $$;
select pg_temp.fails('rate-limit', $s$ insert into public.follows (followee_id) values ('00000000-0000-0000-0000-000000001100') $s$, 'too many follows in a short time');
:asDb
-- the hour has passed; then 1000 in all
update public.follows set created_at = now() - interval '2 hours';
alter table public.follows disable trigger follows_check;
insert into public.follows (follower_id, followee_id, created_at)
select '00000000-0000-0000-0000-00000000000d', ('00000000-0000-0000-0000-00000000' || lpad(to_hex(n), 4, '0'))::uuid, now() - interval '2 days'
  from generate_series(4096 + 59, 4096 + 997) n;   -- with C (row from part 2) and the 59 above: 999
alter table public.follows enable trigger follows_check;
:asD
select pg_temp.ok('limit-999', pg_temp.seen() = 999);
insert into public.follows (followee_id) values ('00000000-0000-0000-0000-000000001440');
select pg_temp.fails('total-limit', $s$ insert into public.follows (followee_id) values ('00000000-0000-0000-0000-000000001441') $s$, 'too many follows');
select pg_temp.ok('created-at-is-now', (select max(created_at) from public.follows) > now() - interval '1 minute');

-- ---------- 6 account deletion ----------
:asDb
delete from auth.users where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.ok('deletion-cascades', not exists (select 1 from public.follows where follower_id = '00000000-0000-0000-0000-00000000000c' or followee_id = '00000000-0000-0000-0000-00000000000c'));
