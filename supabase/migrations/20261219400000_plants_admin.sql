-- 2026-12-19 個人の株ページ: what the admin screen needs. NOT APPLIED. Runs after 20261219100000_plants.sql,
-- 20261219200000_plants_phase2.sql and 20261219300000_plants_phase3.sql (same night, in that order).
--
--   1. 株 list for the admin: admin_list_plants (every plant, private ones too, with owner and photo counts)
--   2. hide a plant page: plants.hidden_by_admin. While on, the page is 自分だけ (private) whatever the owner sets,
--      so every read function (get_plant, list_plants, plant_card, cultivar_plant_stats) already hides it from
--      everyone but the owner — none of them is redefined here.
--   3. delete a plant page: admin_delete_plant. The plant row goes with its photo rows and lineage links
--      (on delete cascade); the 図鑑 photos themselves (cultivar_images) stay. Answers the plant-only files
--      (private-images) so the admin screen removes them, as the owner's own delete does.
--   4. a 図鑑 photo given to another person (写真の持ち主) or turned into a 運営 photo leaves the old owner's plant
--      page: before, the plant_photos row stayed and the old owner's page went on showing someone else's photo.
--   5. 利用停止 also stops plant posting (plants, plant_photos, plant_links), like records, photos and profiles.
--      Deleting stays open, as for the other tables.
-- Admin = public.is_admin() (app_metadata role 'admin'), as everywhere else.

-- ---------- 2. hidden by the admin ----------
alter table public.plants add column if not exists hidden_by_admin boolean not null default false;
-- (no insert/update grant on the column: only the admin functions below write it)

create or replace function public.plants_admin_hidden()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.hidden_by_admin then new.visibility := 'private'; end if;
  return new;
end $$;
drop trigger if exists plants_admin_hidden on public.plants;
create trigger plants_admin_hidden before insert or update on public.plants
  for each row execute function public.plants_admin_hidden();
revoke all on function public.plants_admin_hidden() from public, anon, authenticated;

-- ---------- 5. 利用停止 ----------
-- plants: an update that only clears a link because something else was deleted (cultivar_id or cover_photo_id
-- set to null by on delete set null) is let through, so a stopped person can still delete their entry or photo.
create or replace function public.plants_block_suspended()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'cultivar_id' - 'cover_photo_id') = (to_jsonb(old) - 'cultivar_id' - 'cover_photo_id')
     and (new.cultivar_id is null or new.cultivar_id is not distinct from old.cultivar_id)
     and (new.cover_photo_id is null or new.cover_photo_id is not distinct from old.cover_photo_id) then
    return new;
  end if;
  if v_uid is not null and public.is_suspended(v_uid) and not public.is_admin() then
    raise exception using errcode = 'P0001', hint = 'account_suspended',
      message = 'このアカウントは利用を停止しているため、投稿や編集はできません。';
  end if;
  return new;
end $$;
revoke all on function public.plants_block_suspended() from public, anon, authenticated;
drop trigger if exists a_block_suspended_trg on public.plants;
create trigger a_block_suspended_trg before insert or update on public.plants
  for each row execute function public.plants_block_suspended();
drop trigger if exists a_block_suspended_trg on public.plant_photos;
create trigger a_block_suspended_trg before insert or update on public.plant_photos
  for each row execute function public.block_suspended_writer();
drop trigger if exists a_block_suspended_trg on public.plant_links;
create trigger a_block_suspended_trg before insert or update on public.plant_links
  for each row execute function public.block_suspended_writer();

-- ---------- 4. a 図鑑 photo that is no longer the plant owner's leaves the plant page ----------
create or replace function public.cultivar_images_plant_unlink()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  delete from public.plant_photos ph
   where ph.image_id = new.id
     and (ph.user_id is distinct from new.user_id or coalesce(new.as_official, false));
  return null;
end $$;
revoke all on function public.cultivar_images_plant_unlink() from public, anon, authenticated;
drop trigger if exists cultivar_images_plant_unlink on public.cultivar_images;
create trigger cultivar_images_plant_unlink after update of user_id, as_official on public.cultivar_images
  for each row
  when (old.user_id is distinct from new.user_id or (coalesce(new.as_official, false) and not coalesce(old.as_official, false)))
  execute function public.cultivar_images_plant_unlink();

-- ---------- 1. the admin's list ----------
-- Every plant (private ones and hidden ones too), newest first. p_search matches the name, the nickname, the
-- owner's display name or username. Rows: id, user_id, display_name, username, cultivar_id, cultivar_name (the
-- entry's present name), entry_gone (the entry was deleted), nickname, visibility, hidden_by_admin, status, count,
-- photo_count, archive_photo_count (図鑑にも載せた写真), link_count, created_at, updated_at.
create or replace function public.admin_list_plants(p_search text default null, p_limit int default 200, p_offset int default 0)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.created_at desc, t.id desc)
    from (
      select pl.id, pl.user_id, pr.display_name, pr.username, pl.cultivar_id,
             coalesce(replace(c.cultivar_name, ' [Seedling]', ''), pl.cultivar_name) as cultivar_name,
             (pl.cultivar_id is null) as entry_gone,
             pl.nickname, pl.visibility, pl.hidden_by_admin, pl.status, pl.count,
             (select count(*) from public.plant_photos ph where ph.plant_id = pl.id)::int as photo_count,
             (select count(*) from public.plant_photos ph where ph.plant_id = pl.id and ph.image_id is not null)::int as archive_photo_count,
             (select count(*) from public.plant_links l where l.child_id = pl.id or l.parent_id = pl.id)::int as link_count,
             pl.created_at, pl.updated_at
        from public.plants pl
        left join public.profiles pr on pr.id = pl.user_id
        left join public.cultivars c on c.id = pl.cultivar_id
       where v_q is null
          or coalesce(replace(c.cultivar_name, ' [Seedling]', ''), pl.cultivar_name) ilike '%' || v_q || '%'
          or pl.nickname ilike '%' || v_q || '%'
          or pr.display_name ilike '%' || v_q || '%'
          or pr.username ilike '%' || v_q || '%'
       order by pl.created_at desc, pl.id desc
       limit greatest(1, least(coalesce(p_limit, 200), 500))
      offset greatest(0, coalesce(p_offset, 0))
    ) t), '[]'::jsonb);
end $$;

-- ---------- 2. hide / show again ----------
-- p_on true: 非表示 (the page becomes 自分だけ and stays so). false: the hide is lifted; the page stays 自分だけ
-- until its owner makes it public again. Answers {success, hidden} or {success:false, error}.
create or replace function public.admin_hide_plant(p_id bigint, p_on boolean default true, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.plants%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  select * into v from public.plants where id = p_id for update;
  if not found then return jsonb_build_object('success', false, 'error', '株ページが見つかりません'); end if;
  update public.plants set hidden_by_admin = coalesce(p_on, true) where id = p_id;
  perform public.admin_log(case when coalesce(p_on, true) then 'plant_hide' else 'plant_unhide' end, 'plant', p_id::text,
    jsonb_strip_nulls(jsonb_build_object('owner', v.user_id, 'name', v.cultivar_name, 'nickname', v.nickname,
                                         'was', v.visibility, 'reason', left(p_reason, 1000))));
  return jsonb_build_object('success', true, 'hidden', coalesce(p_on, true));
end $$;

-- ---------- 3. delete ----------
-- The plant row, its photo rows and its links go; cultivar_images rows are not touched. Answers
-- {success, files:[private-images paths of this plant's own photos], archive_photos:<図鑑 photos kept>}.
create or replace function public.admin_delete_plant(p_id bigint, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.plants%rowtype;
  v_files jsonb;
  v_kept int;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  select * into v from public.plants where id = p_id for update;
  if not found then return jsonb_build_object('success', false, 'error', '株ページが見つかりません'); end if;
  select coalesce(jsonb_agg(substr(ph.storage_path, 4) order by ph.id) filter (where ph.storage_path is not null), '[]'::jsonb),
         (count(*) filter (where ph.image_id is not null))::int
    into v_files, v_kept
    from public.plant_photos ph where ph.plant_id = p_id;
  delete from public.plants where id = p_id;
  perform public.admin_log('plant_delete', 'plant', p_id::text,
    jsonb_strip_nulls(jsonb_build_object('owner', v.user_id, 'name', v.cultivar_name, 'nickname', v.nickname,
                                         'own_photos', jsonb_array_length(v_files), 'archive_photos_kept', v_kept,
                                         'reason', left(p_reason, 1000))));
  return jsonb_build_object('success', true, 'files', v_files, 'archive_photos', v_kept);
end $$;

-- ---------- function rights ----------
revoke all on function public.admin_list_plants(text, int, int) from public, anon;
revoke all on function public.admin_hide_plant(bigint, boolean, text) from public, anon;
revoke all on function public.admin_delete_plant(bigint, text) from public, anon;
grant execute on function public.admin_list_plants(text, int, int) to authenticated;
grant execute on function public.admin_hide_plant(bigint, boolean, text) to authenticated;
grant execute on function public.admin_delete_plant(bigint, text) to authenticated;
