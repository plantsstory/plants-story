-- 2026-12-22 ブロック (Yuta 12-21; the two points agreed: 運営はブロックできない・ログアウトすれば公開のものは見える).
-- Safe to run twice.
--
-- A blocks B:
--   * A sees nothing B made: B's profile, plant pages, 図鑑 photos, records, comments; B is left out of search and lists.
--   * B can open A's profile, but nothing A posted is shown to B.
--   * the follows between the two go, both ways, and neither can follow the other while the block stands.
--   * B is not told. Only A can list or take off A's blocks (設定 → ブロック).
-- The site is public: what is public stays readable signed out. The hiding is done by the site for signed-in people,
-- from my_block_sets() below; the database here keeps the list, the follows and the rule that the admin can't be blocked.
--
--   user_blocks       one row = blocker_id blocks blocked_id
--   block_user(uuid)  make a block (signed in; not oneself, not the admin, not a missing person); drops the follows
--   unblock_user(uuid) take one off (also a plain delete of one's own row works)
--   my_block_sets()   { blocked: [the people I blocked], hidden: [everyone whose things are not shown to me] }
--   list_blocks()     the people I blocked, newest first, with their name and picture (設定)
-- Account deletion: the rows go (on delete cascade).
-- Rollback: drop function public.block_user(uuid); drop function public.unblock_user(uuid); drop function public.my_block_sets();
--   drop function public.list_blocks(); drop table public.user_blocks; and follows_check() as in 20261219900000.

-- ---------- table ----------
create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;

-- read and take off: one's own rows only. Made only through block_user (it checks the admin and drops the follows)
revoke all on public.user_blocks from public, anon, authenticated;
grant select, delete on public.user_blocks to authenticated;
drop policy if exists "Blocks: own rows" on public.user_blocks;
create policy "Blocks: own rows" on public.user_blocks for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "Blocks: take off" on public.user_blocks;
create policy "Blocks: take off" on public.user_blocks for delete to authenticated using (blocker_id = auth.uid());

-- ---------- functions ----------
create or replace function public.block_user(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
set statement_timeout = '10s'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then return jsonb_build_object('success', false, 'error', 'not_signed_in'); end if;
  if p_user is null or p_user = v_me then return jsonb_build_object('success', false, 'error', 'self'); end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;
  -- the admin's records and photos are much of the 図鑑: the admin can't be blocked (Yuta 12-21)
  if exists (select 1 from auth.users u where u.id = p_user and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin') then
    return jsonb_build_object('success', false, 'error', 'admin');
  end if;
  if (select count(*) from public.user_blocks b where b.blocker_id = v_me) >= 500 then
    return jsonb_build_object('success', false, 'error', 'limit');
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  delete from public.follows f
   where (f.follower_id = v_me and f.followee_id = p_user) or (f.follower_id = p_user and f.followee_id = v_me);
  return jsonb_build_object('success', true);
end $$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns jsonb
language sql
security invoker
set search_path = public
as $$
  with d as (delete from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = p_user returning 1)
  select jsonb_build_object('success', true, 'removed', (select count(*) from d));
$$;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- what the site hides for me: the people I blocked, and (without saying which) everyone who blocked me
create or replace function public.my_block_sets()
returns jsonb
language sql
stable
security definer
set search_path = public
set statement_timeout = '5s'
as $$
  select case when auth.uid() is null then jsonb_build_object('blocked', '[]'::jsonb, 'hidden', '[]'::jsonb) else
    jsonb_build_object(
      'blocked', coalesce((select jsonb_agg(b.blocked_id) from public.user_blocks b where b.blocker_id = auth.uid()), '[]'::jsonb),
      'hidden', coalesce((select jsonb_agg(distinct x.id) from (
          select b.blocked_id as id from public.user_blocks b where b.blocker_id = auth.uid()
          union select b.blocker_id from public.user_blocks b where b.blocked_id = auth.uid()) x), '[]'::jsonb))
  end;
$$;
revoke all on function public.my_block_sets() from public, anon;
grant execute on function public.my_block_sets() to authenticated;

create or replace function public.list_blocks()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked_id, 'created_at', b.created_at,
           'display_name', p.display_name, 'username', p.username, 'avatar_url', p.avatar_url) order by b.created_at desc), '[]'::jsonb)
    from public.user_blocks b left join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid();
$$;
revoke all on function public.list_blocks() from public, anon;
grant execute on function public.list_blocks() to authenticated;

-- ---------- follows: no follow either way while a block stands (the rest of follows_check as live on 12-22) ----------
create or replace function public.follows_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.user_blocks b
              where (b.blocker_id = new.follower_id and b.blocked_id = new.followee_id)
                 or (b.blocker_id = new.followee_id and b.blocked_id = new.follower_id)) then
    raise exception using errcode = '23514', hint = 'follow_blocked', message = 'blocked';
  end if;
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
