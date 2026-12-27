-- 2026-12-27 「図鑑から外す」 (Yuta さん 12-27「決めつけることはできないが…自分の株はそのままだが、図鑑には外すadminを作りたい」
-- 「図鑑から外すみたいにわかりやすいようにして」).
-- The team takes a photo, or a whole plant, out of the 図鑑 without deleting anything and without calling it wrong:
--   * the plant page stays as it is, with every photo, for everyone who could see it before
--   * the 図鑑 (its pages, lists, search pages, share pictures: everything that reads cultivar_images) no longer shows the photo
--   * a plant that is out is not in 「みんなの株」 and its count on the name's page; photos added to it later stay out too
-- It can be put back at any time. Only the admin writes it; the owner is told on their own plant page.
-- Safe to run twice. Undo: select admin_set_off_archive(...) back first, then
--   drop policy "Photos off the archive" on public.cultivar_images;

alter table public.cultivar_images add column if not exists off_archive_at timestamptz;
alter table public.plants add column if not exists off_archive_at timestamptz;   -- no insert/update grant: the functions below only
create index if not exists cultivar_images_off_archive_idx on public.cultivar_images (off_archive_at) where off_archive_at is not null;

-- ---------- who reads such a photo row: its owner and the admin (the site leaves it out of the 図鑑 for them too) ----------
-- restrictive: it only takes away, whatever the other read rules say
drop policy if exists "Photos off the archive" on public.cultivar_images;
create policy "Photos off the archive" on public.cultivar_images
  as restrictive for select
  using (off_archive_at is null or user_id = auth.uid() or public.is_admin());

-- ---------- nobody writes the mark straight to the table ----------
create or replace function public.cultivar_images_off_archive_guard()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if TG_OP = 'INSERT' then NEW.off_archive_at := null; else NEW.off_archive_at := OLD.off_archive_at; end if;
  end if;
  return NEW;
end $$;
revoke all on function public.cultivar_images_off_archive_guard() from public, anon, authenticated;
drop trigger if exists cultivar_images_off_archive_guard on public.cultivar_images;
create trigger cultivar_images_off_archive_guard before insert or update on public.cultivar_images
  for each row execute function public.cultivar_images_off_archive_guard();

-- a photo added to a plant that is out of the 図鑑 is out of it from the start
create or replace function public.plant_photos_off_archive()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if NEW.image_id is not null then
    update public.cultivar_images i set off_archive_at = now()
     where i.id = NEW.image_id and i.off_archive_at is null
       and exists (select 1 from public.plants p where p.id = NEW.plant_id and p.off_archive_at is not null);
  end if;
  return null;
end $$;
revoke all on function public.plant_photos_off_archive() from public, anon, authenticated;
drop trigger if exists plant_photos_off_archive on public.plant_photos;
create trigger plant_photos_off_archive after insert on public.plant_photos
  for each row execute function public.plant_photos_off_archive();

-- ---------- the admin's button ----------
-- p_image_id: this photo alone; null: the whole plant. A photo that is on no plant page is not taken (it would be nowhere)
create or replace function public.admin_set_off_archive(p_plant_id bigint, p_image_id uuid default null, p_off boolean default true, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v public.plants%rowtype;
  v_off boolean := coalesce(p_off, true);
  n int;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  select * into v from public.plants where id = p_plant_id for update;
  if not found then return jsonb_build_object('success', false, 'error', '株ページが見つかりません'); end if;
  if p_image_id is not null and not exists (select 1 from public.plant_photos where plant_id = v.id and image_id = p_image_id) then
    return jsonb_build_object('success', false, 'error', 'この株の写真ではありません');
  end if;
  if p_image_id is not null and not v_off and v.off_archive_at is not null then
    return jsonb_build_object('success', false, 'error', '株ごと外しています。株を図鑑に戻してください');
  end if;
  if p_image_id is null then
    update public.plants set off_archive_at = case when v_off then coalesce(off_archive_at, now()) end where id = v.id;
  end if;
  update public.cultivar_images i set off_archive_at = case when v_off then coalesce(i.off_archive_at, now()) end
   where i.id in (select ph.image_id from public.plant_photos ph where ph.plant_id = v.id and ph.image_id is not null)
     and (p_image_id is null or i.id = p_image_id)
     and (i.off_archive_at is null) = v_off;
  get diagnostics n = row_count;
  perform public.admin_log(case when v_off then 'archive_off' else 'archive_on' end, 'plant', v.id::text,
    jsonb_strip_nulls(jsonb_build_object('owner', v.user_id, 'name', v.cultivar_name, 'nickname', v.nickname,
                                         'image', p_image_id, 'photos', n, 'reason', left(p_reason, 1000))));
  return jsonb_build_object('success', true, 'off', v_off, 'photos', n);
end $$;
revoke all on function public.admin_set_off_archive(bigint, uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_off_archive(bigint, uuid, boolean, text) to authenticated;

-- ---------- the site's functions, each changed in place from production's own text ----------
do $$
declare
  e record; d text;
begin
  for e in select * from (values
    -- the owner (only) is told on their plant page
    ('get_plant(bigint)', '''on_archive'', ph.image_id is not null,', '''on_archive'', ph.image_id is not null, ''off_archive'', v_own and i.off_archive_at is not null,'),
    ('get_plant(bigint)', '''mine'', v_own,', '''mine'', v_own, ''off_archive'', v_own and v.off_archive_at is not null,'),
    -- 「みんなの株」 of a name: not a plant that is out, and never a photo that is out as a card's face. A person's own list keeps both
    ('list_plants(bigint,uuid,integer)', 'and (p_user_id is null or pl.user_id = p_user_id)', 'and (p_user_id is null or pl.user_id = p_user_id) and (p_cultivar_id is null or p_user_id is not null or pl.off_archive_at is null)'),
    ('list_plants(bigint,uuid,integer)', 'left join public.cultivar_images i on i.id = ph.image_id', 'left join public.cultivar_images i on i.id = ph.image_id and (p_cultivar_id is null or p_user_id is not null or i.off_archive_at is null)'),
    ('list_plants(bigint,uuid,integer)', 'order by (ph.id = pl.cover_photo_id) desc,', 'order by (coalesce(ph.storage_path, i.storage_path) is not null) desc, (ph.id = pl.cover_photo_id) desc,'),
    ('cultivar_plant_stats(bigint)', 'and pl.cultivar_id = p_cultivar_id', 'and pl.cultivar_id = p_cultivar_id and pl.off_archive_at is null')
  ) as t(fn, was, now_) loop
    d := pg_get_functiondef(('public.' || e.fn)::regprocedure);
    if position(e.now_ in d) > 0 then continue; end if;   -- run before
    if (length(d) - length(replace(d, e.was, ''))) / length(e.was) <> 1 then
      raise exception '% does not have the expected line once, nothing was changed: %', e.fn, e.was;
    end if;
    execute replace(d, e.was, e.now_);
  end loop;
end $$;
