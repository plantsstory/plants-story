-- 2026-12-19 個人の株ページ（第3段階・設計案）: 育てている / 手放した, 鉢数, 品種ごとの株の数.
-- PROPOSAL, NOT APPLIED. Runs after 20261219100000_plants.sql and 20261219200000_plants_phase2.sql, behind the same
-- trial gate (public.plants_open() or public.is_admin()). Nothing new for non-admins while the gate is closed.
--
--   plants.status            'growing' 「育てている」 / 'gone' 「手放した」 (sold, given away or died: no reason is kept)
--   plants.status_changed_on the day the status last changed (filled in with today, Japan time, when the owner changes
--                            the status without giving a day; the owner may also give or correct it)
--   plants.count             how many pots of this plant the owner keeps under the one page (1–999)
--   list_plants / get_plant  as before, plus status and count (get_plant also status_changed_on)
--   cultivar_plant_stats     one row for a species page: people / plants / gone
--
-- Who may change status / count: the existing policy "Plants: owner changes" (phase 1) already decides it —
-- using (user_id = auth.uid() and (plants_open() or is_admin())), with check (user_id = auth.uid()) — so only the
-- plant's owner, and only while open (or as admin), and an admin cannot change another person's plant. No policy
-- changes here. Only the column grants are added, the same way phase 2 added lineage_hidden: phase 1 grants
-- insert/update column by column, so a new column is not writable from the browser until it is named.

-- ---------- columns ----------
alter table public.plants add column if not exists status text not null default 'growing'
  constraint plants_status_kind check (status in ('growing', 'gone'));
alter table public.plants add column if not exists status_changed_on date;
alter table public.plants add column if not exists count smallint not null default 1
  constraint plants_count_range check (count between 1 and 999);

-- the day of a status change: today (Japan time) unless the owner gave a day with it
create or replace function public.plants_status_day()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.status is distinct from old.status and new.status_changed_on is not distinct from old.status_changed_on then
    new.status_changed_on := (now() at time zone 'Asia/Tokyo')::date;
  end if;
  return new;
end $$;
drop trigger if exists plants_status_day on public.plants;
create trigger plants_status_day before update on public.plants for each row execute function public.plants_status_day();
revoke all on function public.plants_status_day() from public, anon, authenticated;

-- the owner writes them with the other fields (insert too: a plant already let go can be recorded)
grant insert (status, status_changed_on, count) on public.plants to authenticated;
grant update (status, status_changed_on, count) on public.plants to authenticated;

-- ---------- get_plant: phase 2 as it is, plus status, status_changed_on, count ----------
create or replace function public.get_plant(p_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v public.plants%rowtype;
  v_me uuid := auth.uid();
  v_own boolean;
  v_out jsonb;
  v_show boolean;
begin
  if not (public.plants_open() or public.is_admin()) then return null; end if;
  select * into v from public.plants where id = p_id;
  if not found then return null; end if;
  v_own := v_me is not null and v.user_id = v_me;
  if v.visibility <> 'public' and not v_own then return null; end if;
  v_show := v_own or not v.lineage_hidden;
  select jsonb_build_object(
    'id', v.id, 'user_id', v.user_id, 'cultivar_id', v.cultivar_id,
    -- a renamed entry: its present name
    'cultivar_name', coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = v.cultivar_id), v.cultivar_name),
    'nickname', v.nickname, 'acquired_ym', v.acquired_ym,
    'source', case when v_own or not v.source_hidden then v.source end,
    'source_hidden', v.source_hidden, 'propagation', v.propagation, 'memo', v.memo,
    'visibility', v.visibility, 'cover_photo_id', v.cover_photo_id, 'created_at', v.created_at,
    'updated_at', v.updated_at, 'mine', v_own,
    'owner', (select jsonb_build_object('display_name', pr.display_name, 'username', pr.username, 'avatar_url', pr.avatar_url)
              from public.profiles pr where pr.id = v.user_id),
    'photos', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', ph.id, 'image_id', ph.image_id,
                 'storage_path', coalesce(ph.storage_path, i.storage_path),
                 'on_archive', ph.image_id is not null,
                 'taken_on', coalesce(ph.taken_on, i.taken_on), 'caption', coalesce(ph.caption, i.caption),
                 -- the raw values: the edit sheet tells this page's own date/note from the 図鑑's (12-19 成長記録)
                 'own_taken_on', ph.taken_on, 'own_caption', ph.caption,
                 'archive_taken_on', i.taken_on, 'archive_caption', i.caption,
                 'sort_order', ph.sort_order) order by ph.sort_order, ph.id)
               from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
               where ph.plant_id = v.id), '[]'::jsonb),
    -- ---- phase 2: lineage ----
    'lineage_hidden', v.lineage_hidden,
    'parents', case when not v_show then '[]'::jsonb else coalesce((
        select jsonb_agg(case when p.visibility = 'public' or p.user_id = v_me
                              then jsonb_build_object('link_id', l.id, 'role', l.role, 'state', l.parent_state, 'card', public.plant_card(p.id))
                              -- the child's owner only: the id lets the edit sheet keep this link when another slot changes
                              else jsonb_build_object('link_id', l.id, 'role', l.role, 'state', l.parent_state, 'hidden', true, 'parent_id', l.parent_id) end
                         order by array_position(array['mother', 'father', 'from'], l.role))
          from public.plant_links l join public.plants p on p.id = l.parent_id
         where l.child_id = v.id
           and (p.visibility = 'public' or p.user_id = v_me or v_own)), '[]'::jsonb) end,
    'children', case when not v_show then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('link_id', t.id, 'role', t.role, 'state', t.parent_state, 'card', public.plant_card(t.child_id))
                         order by t.created_at, t.id)
          from (select l.id, l.role, l.parent_state, l.child_id, l.created_at
                  from public.plant_links l join public.plants ch on ch.id = l.child_id
                 where l.parent_id = v.id
                   and (ch.visibility = 'public' or ch.user_id = v_me)
                   and (l.parent_state = 'ok' or ch.user_id = v.user_id)
                   and (not ch.lineage_hidden or ch.user_id = v_me)
                 order by l.created_at, l.id
                 limit 200) t), '[]'::jsonb) end,
    'pending_children', case when not v_own then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('link_id', l.id, 'role', l.role, 'state', l.parent_state, 'card', public.plant_card(ch.id))
                         order by l.created_at, l.id)
          from public.plant_links l join public.plants ch on ch.id = l.child_id
         where l.parent_id = v.id and l.parent_state = 'pending'
           and ch.user_id <> v.user_id and ch.visibility = 'public' and not ch.lineage_hidden), '[]'::jsonb) end,
    -- ---- phase 3: 育てている / 手放した, 鉢数 ----
    'status', v.status, 'status_changed_on', v.status_changed_on, 'count', v.count
  ) into v_out;
  return v_out;
end $$;

-- ---------- list_plants: phase 1 as it is, plus status and count ----------
-- (gone plants stay in the list, as before; the page decides how to show them)
create or replace function public.list_plants(p_cultivar_id bigint default null, p_user_id uuid default null, p_limit int default 60)
returns jsonb
language plpgsql stable security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
begin
  if not (public.plants_open() or public.is_admin()) then return '[]'::jsonb; end if;
  if p_cultivar_id is null and p_user_id is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc)
    from (
      select pl.id, pl.user_id, pl.cultivar_id,
             coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name) as cultivar_name,
             pl.nickname, pl.visibility, pl.created_at,
             (pl.user_id = v_me) as mine,
             pr.display_name, pr.username, pr.avatar_url,
             (select coalesce(ph.storage_path, i.storage_path)
                from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
               where ph.plant_id = pl.id
               -- the cover: the one chosen, else the newest dated photo, else the last added (12-19 成長記録)
               order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc limit 1) as cover_path,
             (select count(*) from public.plant_photos ph where ph.plant_id = pl.id) as photo_count,
             -- the species-page photos of this plant: the 図鑑 gallery links them to the plant page (12-19 Yuta)
             (select coalesce(jsonb_agg(ph.image_id), '[]'::jsonb) from public.plant_photos ph
               where ph.plant_id = pl.id and ph.image_id is not null) as image_ids,
             -- phase 3
             pl.status, pl.count
        from public.plants pl left join public.profiles pr on pr.id = pl.user_id
       where (p_cultivar_id is null or pl.cultivar_id = p_cultivar_id)
         and (p_user_id is null or pl.user_id = p_user_id)
         and (pl.visibility = 'public' or (v_me is not null and pl.user_id = v_me))
       order by pl.created_at desc
       limit greatest(1, least(coalesce(p_limit, 60), 200))
    ) t), '[]'::jsonb);
end $$;

-- ---------- cultivar_plant_stats: the numbers on a species page ----------
-- One row, always: people = owners with at least one growing plant the viewer may see, plants = growing plant pages
-- the viewer may see, gone = 手放した pages the viewer may see. A page counts once whatever its count (鉢数).
-- Who may see which plant is list_plants' rule word for word: nothing (all zero) while closed to a non-admin; then
-- public plants and the viewer's own private ones (an admin too sees only public + own, as in list_plants).
create or replace function public.cultivar_plant_stats(p_cultivar_id bigint)
returns table (people int, plants int, gone int)
language sql stable security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
  select (count(distinct pl.user_id) filter (where pl.status = 'growing'))::int,
         (count(*) filter (where pl.status = 'growing'))::int,
         (count(*) filter (where pl.status = 'gone'))::int
    from public.plants pl
   where (public.plants_open() or public.is_admin())
     and pl.cultivar_id = p_cultivar_id
     and (pl.visibility = 'public' or (auth.uid() is not null and pl.user_id = auth.uid()))
$$;

-- ---------- function rights ----------
revoke all on function public.get_plant(bigint) from public;
revoke all on function public.list_plants(bigint, uuid, int) from public;
revoke all on function public.cultivar_plant_stats(bigint) from public;
grant execute on function public.get_plant(bigint) to anon, authenticated;
grant execute on function public.list_plants(bigint, uuid, int) to anon, authenticated;
grant execute on function public.cultivar_plant_stats(bigint) to anon, authenticated;
