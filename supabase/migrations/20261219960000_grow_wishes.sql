-- 2026-12-19 個人の株ページ: 「育ててみたい」 — a private list of names one would like to grow. NOT APPLIED. Runs after
-- 20261219100000 … 20261219950000 (same night, in that order). Safe to run twice.
--
-- Why (roles' talk, 12-19): a public いいね count was turned down (Yuta 12-14: rankings and 同調圧力 make the hobby less
-- fun). What people still want is to keep the plants they would like to grow one day. This is that, and nothing more:
-- a bookmark that only its owner ever sees. No counts to anyone (the owner of a plant included), no notice, no
-- ranking, nothing about it on any public page or function.
--
--   grow_wishes        one row = one name (図鑑 entry) a person would like to grow; plant_id = the public plant
--                      where they saw it (optional, a link back for themselves)
--   list_grow_wishes   the person's own list (自分の株 tab), newest first, with that plant's cover when still public
--
-- Who sees what:
--   * a row is readable only by its owner (also after the gate closes, so taking one off always works). Nobody else,
--     the admin included, can list or count other people's rows; no function here answers about anyone else.
--   * list_grow_wishes leaves out a name that became another person's private seedling, and drops the plant link
--     when that plant is no longer public (made 自分だけ, 非表示 by the admin) or is gone.
-- Who writes:
--   * add: signed in, while plants_open() or as the admin (the trial gate, as the other plant files); never while
--     利用停止 (block_suspended_writer, as plant_photos / follows). The name must be readable by the person (another
--     person's private seedling is refused with the same answer as a name that does not exist); the plant, when
--     given, must be someone else's public plant of that same name.
--   * take off: one's own rows, always (also while 利用停止 or after the gate closes).
--   * limits: one row per name (primary key), at most 120 new rows an hour and 500 in all per person.
-- When the person records their own plant of a name on the list, the site takes it off and says so (with 元に戻す);
-- the database does not do it by itself, so 元に戻す and an intended 「もう1株」 both stay possible.
-- Account deletion, a deleted name: the rows go (on delete cascade); a deleted plant: the link goes (set null).
-- Rollback: drop table public.grow_wishes; drop function public.list_grow_wishes(int); drop function public.grow_wishes_check();

-- ---------- table ----------
create table if not exists public.grow_wishes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cultivar_id bigint not null references public.cultivars(id) on delete cascade,
  plant_id bigint references public.plants(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, cultivar_id)
);
create index if not exists grow_wishes_recent_idx on public.grow_wishes (user_id, created_at desc);
-- a deleted plant clears its links (on delete set null) without a full scan
create index if not exists grow_wishes_plant_idx on public.grow_wishes (plant_id) where plant_id is not null;

-- ---------- the rules the policies cannot say ----------
create or replace function public.grow_wishes_check()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ok boolean;
begin
  -- the name: readable by this person (another person's private seedling reads as no such name)
  select (coalesce(c.is_private, false) = false or c.user_id = new.user_id) into v_ok
    from public.cultivars c where c.id = new.cultivar_id;
  if v_ok is not true then
    raise exception using errcode = '23503', hint = 'wish_no_name', message = 'no such name';
  end if;
  -- the plant: someone else's public plant of that same name
  if new.plant_id is not null then
    if not exists (select 1 from public.plants pl
                    where pl.id = new.plant_id and pl.user_id <> new.user_id
                      and pl.visibility = 'public' and pl.cultivar_id = new.cultivar_id) then
      raise exception using errcode = '23503', hint = 'wish_no_plant', message = 'no such plant';
    end if;
  end if;
  if (select count(*) from public.grow_wishes w where w.user_id = new.user_id
                                                and w.created_at > now() - interval '1 hour') >= 120 then
    raise exception using errcode = '23514', hint = 'wish_rate', message = 'too many in a short time';
  end if;
  if (select count(*) from public.grow_wishes w where w.user_id = new.user_id) >= 500 then
    raise exception using errcode = '23514', hint = 'wish_limit', message = 'too many';
  end if;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.grow_wishes_check() from public, anon, authenticated;
drop trigger if exists grow_wishes_check on public.grow_wishes;
create trigger grow_wishes_check before insert on public.grow_wishes
  for each row execute function public.grow_wishes_check();

-- 利用停止: the same trigger as plant_photos / follows; its name sorts first, so it runs first
drop trigger if exists a_block_suspended_trg on public.grow_wishes;
create trigger a_block_suspended_trg before insert on public.grow_wishes
  for each row execute function public.block_suspended_writer();

-- ---------- rights ----------
alter table public.grow_wishes enable row level security;
revoke all on public.grow_wishes from public, anon, authenticated;
grant select, delete on public.grow_wishes to authenticated;
-- only the name and the plant are the browser's to say (the owner and the time are the database's own); no update
grant insert (cultivar_id, plant_id) on public.grow_wishes to authenticated;

drop policy if exists "Grow wishes: own rows" on public.grow_wishes;
-- (not behind the gate: a delete with a where clause must also pass this policy, and taking one off is never blocked)
create policy "Grow wishes: own rows" on public.grow_wishes for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Grow wishes: add" on public.grow_wishes;
create policy "Grow wishes: add" on public.grow_wishes for insert to authenticated
  with check (user_id = auth.uid() and (public.plants_open() or public.is_admin()));

drop policy if exists "Grow wishes: take off" on public.grow_wishes;
create policy "Grow wishes: take off" on public.grow_wishes for delete to authenticated
  using (user_id = auth.uid());

-- ---------- the person's own list ----------
-- Rows: cultivar_id, cultivar_name (the entry's present name, no ' [Seedling]'), cultivar_type, created_at, and,
-- while the plant is still someone else's public plant that is not 手放した: plant_id, plant_nickname, owner_name,
-- owner_username, cover_path (list_plants' cover rule); otherwise those are null. Newest first.
-- [] signed out or while closed to a non-admin.
create or replace function public.list_grow_wishes(p_limit int default 500)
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
    select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc, t.cultivar_id desc)
    from (
      select w.cultivar_id, replace(c.cultivar_name, ' [Seedling]', '') as cultivar_name, c.type as cultivar_type, w.created_at,
             pl.id as plant_id, pl.nickname as plant_nickname, pr.display_name as owner_name, pr.username as owner_username,
             case when pl.id is not null then
               (select coalesce(ph.storage_path, i.storage_path)
                  from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                 where ph.plant_id = pl.id
                 order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc limit 1)
             end as cover_path
        from public.grow_wishes w
        join public.cultivars c on c.id = w.cultivar_id
        left join public.plants pl on pl.id = w.plant_id and pl.visibility = 'public' and pl.status <> 'gone' and pl.user_id <> v_me
        left join public.profiles pr on pr.id = pl.user_id
       where w.user_id = v_me
         and (coalesce(c.is_private, false) = false or c.user_id = v_me)
       order by w.created_at desc, w.cultivar_id desc
       limit greatest(1, least(coalesce(p_limit, 500), 500))
    ) t), '[]'::jsonb);
end $$;

-- ---------- function rights ----------
revoke all on function public.list_grow_wishes(int) from public, anon;
grant execute on function public.list_grow_wishes(int) to authenticated;
