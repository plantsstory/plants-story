-- 2026-12-19 個人の株ページ: フォロー と 「フォロー中の人の株」. NOT APPLIED. Runs after 20261219100000 …
-- 20261219800000 (same night, in that order). Safe to run twice.
--
-- Yuta 12-19: 「もう少しSNSぽくするのが良さそう」「利用者が増えるようなクオリティが高く、バグがないように」, and earlier
-- (12-14) that rankings and 同調圧力 make the hobby less fun. The roles' talk (12-19) chose a quiet follow over a
-- reaction count: a follow only changes what the follower sees (the plants of the people they follow, newest
-- activity first); nobody is ranked and nobody else sees who follows whom.
--
--   follows       one row = one person following another (follower_id → followee_id)
--   get_follow    the follow button's state: am I following this person? On one's own profile: how many I follow,
--                 and how many follow me — a bare number, only to oneself (no names, never to anyone else)
--   list_following  the people I follow (to find them again / stop following)
--   follow_feed   「フォロー中の人の株」: the public, still-grown plants of the people I follow, by their newest
--                 activity (made, photos added, 出来事 written), 30 at a time
--
-- Who sees what:
--   * a row is readable only by its follower (also after the gate closes, so the unfollow below works). Nobody can list another person's followers or follows, the followee
--     included (they get the count only). The admin gets no list either (not needed for the trial).
--   * the feed shows a plant only if get_plant would show it to a visitor: visibility 'public' (a private 実生, a
--     plant on a private seedling entry and a page 非表示 by the admin are all 'private'), and not 手放した.
-- Who writes:
--   * follow: signed in, while plants_open() or as the admin (the trial gate, as the other plant files); never
--     oneself; never while 利用停止 (block_suspended_writer, as plant_photos / plant_events).
--   * unfollow: one's own rows, always (also while 利用停止 or after the gate closes: stopping is never blocked).
--   * spam: one row per pair (primary key), at most 60 new follows an hour and 1000 in all per person. There are no
--     notifications, so a follow sends nothing to anyone.
-- Account deletion takes the person's rows on both sides (on delete cascade).
-- Rollback: drop table public.follows; drop function public.get_follow(uuid); drop function public.list_following(int);
--           drop function public.follow_feed(timestamptz, int); drop function public.follows_check();

-- ---------- table ----------
create table if not exists public.follows (
  follower_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);
-- the count on one's own profile, and the feed's join from the other side
create index if not exists follows_followee_idx on public.follows (followee_id);
create index if not exists follows_recent_idx on public.follows (follower_id, created_at desc);

-- ---------- the rules the policies cannot say: how many ----------
create or replace function public.follows_check()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if (select count(*) from public.follows f where f.follower_id = new.follower_id
                                             and f.created_at > now() - interval '1 hour') >= 60 then
    raise exception using errcode = '23514', hint = 'follow_rate', message = 'too many follows in a short time';
  end if;
  if (select count(*) from public.follows f where f.follower_id = new.follower_id) >= 1000 then
    raise exception using errcode = '23514', hint = 'follow_limit', message = 'too many follows';
  end if;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.follows_check() from public, anon, authenticated;
drop trigger if exists follows_check on public.follows;
create trigger follows_check before insert on public.follows
  for each row execute function public.follows_check();

-- 利用停止: the same trigger as plant_photos; its name sorts first, so it runs first
drop trigger if exists a_block_suspended_trg on public.follows;
create trigger a_block_suspended_trg before insert on public.follows
  for each row execute function public.block_suspended_writer();

-- ---------- rights ----------
alter table public.follows enable row level security;
revoke all on public.follows from public, anon, authenticated;
grant select, delete on public.follows to authenticated;
-- only the person followed is the browser's to say (the follower and the time are the database's own); no update
grant insert (followee_id) on public.follows to authenticated;

drop policy if exists "Follows: own rows" on public.follows;
-- (not behind the gate: a delete with a where clause must also pass this policy, and stopping is never blocked;
-- one's own rows say nothing new to oneself)
create policy "Follows: own rows" on public.follows for select to authenticated
  using (follower_id = auth.uid());

drop policy if exists "Follows: follow" on public.follows;
create policy "Follows: follow" on public.follows for insert to authenticated
  with check (follower_id = auth.uid() and (public.plants_open() or public.is_admin()));

drop policy if exists "Follows: unfollow" on public.follows;
create policy "Follows: unfollow" on public.follows for delete to authenticated
  using (follower_id = auth.uid());

-- ---------- the button's state ----------
-- null while closed to a non-admin (the page shows no button). Signed out: {signed_in:false, following:false}.
-- Another person: {signed_in:true, self:false, following}. Oneself: {signed_in:true, self:true, following:false,
-- following_count, follower_count} — the follower count only ever goes to the person themselves.
create or replace function public.get_follow(p_user uuid)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
begin
  if not (public.plants_open() or public.is_admin()) then return null; end if;
  if v_me is null then return jsonb_build_object('signed_in', false, 'following', false); end if;
  if p_user is null then return null; end if;
  if p_user = v_me then
    return jsonb_build_object('signed_in', true, 'self', true, 'following', false,
      'following_count', (select count(*) from public.follows f where f.follower_id = v_me)::int,
      'follower_count', (select count(*) from public.follows f where f.followee_id = v_me)::int);
  end if;
  return jsonb_build_object('signed_in', true, 'self', false,
    'following', exists (select 1 from public.follows f where f.follower_id = v_me and f.followee_id = p_user));
end $$;

-- ---------- the people I follow ----------
-- Rows: user_id, display_name, username, avatar_url, followed_at; newest follow first. [] signed out or closed.
create or replace function public.list_following(p_limit int default 200)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not (public.plants_open() or public.is_admin()) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.followed_at desc)
    from (
      select f.followee_id as user_id, pr.display_name, pr.username, pr.avatar_url, f.created_at as followed_at
        from public.follows f left join public.profiles pr on pr.id = f.followee_id
       where f.follower_id = v_me
       order by f.created_at desc
       limit greatest(1, least(coalesce(p_limit, 200), 1000))
    ) t), '[]'::jsonb);
end $$;

-- ---------- 「フォロー中の人の株」 ----------
-- The public, still-grown (status <> 'gone') plants of the people I follow, newest activity first. Activity = the
-- latest of: the plant made, a photo added, a 出来事 written (the time it was added here, not the photo's own date).
-- p_before: the activity_at of the last card already shown (the next 30 are older). [] signed out or closed.
-- Rows: id, user_id, cultivar_id, cultivar_name (the entry's present name), nickname, created_at, display_name,
--   username, avatar_url, cover_path (list_plants' cover rule), photo_count, activity_at,
--   kind ('new' = made in the last 30 minutes before its activity; 'photo' = photos added; 'event' = 出来事),
--   new_photos (photos added in the hour before the latest one; with 'photo'), event_kind (with 'event').
create or replace function public.follow_feed(p_before timestamptz default null, p_limit int default 30)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not (public.plants_open() or public.is_admin()) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.activity_at desc, t.id desc)
    from (
      select x.id, x.user_id, x.cultivar_id, x.cultivar_name, x.nickname, x.created_at,
             x.display_name, x.username, x.avatar_url, x.cover_path, x.photo_count, x.activity_at,
             case when x.activity_at <= x.created_at + interval '30 minutes' then 'new'
                  when x.event_at is not null and x.event_at = x.activity_at then 'event'
                  else 'photo' end as kind,
             case when x.photo_at is not null and x.photo_at = x.activity_at and x.activity_at > x.created_at + interval '30 minutes'
                  then (select count(*) from public.plant_photos ph where ph.plant_id = x.id
                                                                     and ph.created_at > x.photo_at - interval '1 hour')::int end as new_photos,
             case when x.event_at is not null and x.event_at = x.activity_at and x.activity_at > x.created_at + interval '30 minutes'
                  then (select e.kind from public.plant_events e where e.plant_id = x.id order by e.created_at desc, e.id desc limit 1) end as event_kind
        from (
          select pl.id, pl.user_id, pl.cultivar_id,
                 coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name) as cultivar_name,
                 pl.nickname, pl.created_at, pr.display_name, pr.username, pr.avatar_url,
                 (select coalesce(ph.storage_path, i.storage_path)
                    from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                   where ph.plant_id = pl.id
                   order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc limit 1) as cover_path,
                 (select count(*) from public.plant_photos ph where ph.plant_id = pl.id)::int as photo_count,
                 pa.photo_at, ea.event_at,
                 greatest(pl.created_at, coalesce(pa.photo_at, pl.created_at), coalesce(ea.event_at, pl.created_at)) as activity_at
            from public.follows f
            join public.plants pl on pl.user_id = f.followee_id
            left join public.profiles pr on pr.id = pl.user_id
            left join lateral (select max(ph.created_at) as photo_at from public.plant_photos ph where ph.plant_id = pl.id) pa on true
            left join lateral (select max(e.created_at) as event_at from public.plant_events e where e.plant_id = pl.id) ea on true
           where f.follower_id = v_me
             and pl.visibility = 'public'
             and pl.status <> 'gone'
        ) x
       where p_before is null or x.activity_at < p_before
       order by x.activity_at desc, x.id desc
       limit greatest(1, least(coalesce(p_limit, 30), 60))
    ) t), '[]'::jsonb);
end $$;

-- ---------- function rights ----------
revoke all on function public.get_follow(uuid) from public;
revoke all on function public.list_following(int) from public, anon;
revoke all on function public.follow_feed(timestamptz, int) from public, anon;
grant execute on function public.get_follow(uuid) to anon, authenticated;
grant execute on function public.list_following(int) to authenticated;
grant execute on function public.follow_feed(timestamptz, int) to authenticated;
