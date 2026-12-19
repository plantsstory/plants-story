-- 2026-12-19 個人の株ページ（第1段階）. Owner (Yuta) 12-19: 「その形で作り始めて」 — built on the live site, seen and
-- used only by the admin account (はれ) until he says to open it to everyone.
--
-- Two new tables. Nothing in the existing archive tables changes (cultivars and cultivar_images are only
-- referenced, never altered), so stopping here leaves the archive as it is.
--   plants        one row = one plant someone owns (1株1ページ, /plant/<id>/)
--   plant_photos  the plant's photos: either a link to the owner's own cultivar_images row (the photo is also
--                 on the species page, 「図鑑にも載せる」) or a photo kept only on the plant page (private-images,
--                 under the owner's folder: <uid>/plants/<plant id>/...)
--
-- Trial gate: public.plants_open() is false. While it is false only an admin reads or writes these tables and
-- the read functions return nothing to anyone else. Opening to everyone = replace plants_open() with `select true`
-- (and decide how other people see plant-only photos, which private-images does not serve them).
--
-- Visitors (after opening) read through the security definer functions below, never the table: RLS cannot hide
-- one column, and 入手元 (source) is hidden from others when source_hidden is on.

create or replace function public.plants_open()
returns boolean language sql stable set search_path to 'public' as $$ select false $$;

-- ---------- plants ----------
create table if not exists public.plants (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cultivar_id bigint references public.cultivars(id) on delete set null,
  cultivar_name text not null,
  nickname text,
  acquired_ym text,
  source text,
  source_hidden boolean not null default true,
  propagation text,
  memo text,
  visibility text not null default 'public',
  cover_photo_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plants_name_len check (length(cultivar_name) between 1 and 200),
  constraint plants_nickname_len check (nickname is null or length(nickname) <= 40),
  constraint plants_acquired_ym_shape check (acquired_ym is null or acquired_ym ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  constraint plants_source_len check (source is null or length(source) <= 80),
  constraint plants_propagation_kind check (propagation is null or propagation in ('seed', 'clone')),
  constraint plants_memo_len check (memo is null or length(memo) <= 2000),
  constraint plants_visibility_kind check (visibility in ('public', 'private'))
);
create index if not exists plants_user_idx on public.plants (user_id, created_at desc);
create index if not exists plants_cultivar_idx on public.plants (cultivar_id, created_at desc);

-- ---------- plant_photos ----------
create table if not exists public.plant_photos (
  id bigint generated always as identity primary key,
  plant_id bigint not null references public.plants(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  image_id uuid references public.cultivar_images(id) on delete cascade,
  storage_path text,
  taken_on date,
  caption text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  -- exactly one of: a species-page photo, or a photo of this plant page only
  constraint plant_photos_one_source check ((image_id is null) <> (storage_path is null)),
  -- a plant-only photo is in private-images under the owner's own folder, no '..'
  constraint plant_photos_path_shape check (storage_path is null or (storage_path ~ '^pv:[0-9a-f-]{36}/plants/[0-9]+/[A-Za-z0-9_.-]+$' and storage_path !~ '\.\.')),
  constraint plant_photos_caption_len check (caption is null or length(caption) <= 300)
);
create index if not exists plant_photos_plant_idx on public.plant_photos (plant_id, sort_order, id);
-- a species-page photo belongs to at most one plant
create unique index if not exists plant_photos_image_once on public.plant_photos (image_id) where image_id is not null;

alter table public.plants drop constraint if exists plants_cover_photo_fk;
alter table public.plants add constraint plants_cover_photo_fk
  foreign key (cover_photo_id) references public.plant_photos(id) on delete set null;

-- updated_at follows every change
create or replace function public.plants_touch()
returns trigger language plpgsql set search_path to 'public' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists plants_touch on public.plants;
create trigger plants_touch before update on public.plants for each row execute function public.plants_touch();

-- the shown name is the entry's own (a seedling's ' [Seedling]' is not part of it), whatever the browser sent;
-- a plant of a private (非公開) seedling is always 自分だけ
create or replace function public.plants_set_name()
returns trigger language plpgsql set search_path to 'public' as $$
declare v_name text; v_private boolean;
begin
  if tg_op = 'INSERT' then
    select replace(c.cultivar_name, ' [Seedling]', ''), coalesce(c.is_private, false) into v_name, v_private
      from public.cultivars c where c.id = new.cultivar_id;
    if v_name is null then raise exception 'unknown cultivar'; end if;
    new.cultivar_name := v_name;
  else
    select coalesce(c.is_private, false) into v_private from public.cultivars c where c.id = new.cultivar_id;
  end if;
  if coalesce(v_private, false) then new.visibility := 'private'; end if;
  return new;
end $$;
drop trigger if exists plants_set_name on public.plants;
create trigger plants_set_name before insert or update on public.plants for each row execute function public.plants_set_name();

-- the owner, the name and the creation time never move once written
create or replace function public.plants_keep_owner()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  -- (cultivar_id may only go to null: the entry was deleted, on delete set null)
  if new.user_id is distinct from old.user_id or (new.cultivar_id is distinct from old.cultivar_id and new.cultivar_id is not null)
     or new.cultivar_name is distinct from old.cultivar_name or new.created_at is distinct from old.created_at then
    raise exception 'plant owner and name cannot change';
  end if;
  -- the cover is one of this plant's own photos
  if new.cover_photo_id is not null and not exists (
    select 1 from public.plant_photos p where p.id = new.cover_photo_id and p.plant_id = new.id) then
    raise exception 'cover must be a photo of this plant';
  end if;
  return new;
end $$;
drop trigger if exists plants_keep_owner on public.plants;
create trigger plants_keep_owner before update on public.plants for each row execute function public.plants_keep_owner();

-- ---------- who may do what (trial: admin only) ----------
alter table public.plants enable row level security;
alter table public.plant_photos enable row level security;
revoke all on public.plants from anon;
revoke all on public.plant_photos from anon;
revoke all on public.plants from authenticated;
revoke all on public.plant_photos from authenticated;
-- only these columns may be written by the browser (the id, owner and times are the database's own)
grant select, delete on public.plants to authenticated;
grant insert (cultivar_id, cultivar_name, nickname, acquired_ym, source, source_hidden, propagation, memo, visibility) on public.plants to authenticated;
grant update (nickname, acquired_ym, source, source_hidden, propagation, memo, visibility, cover_photo_id) on public.plants to authenticated;
grant select, delete on public.plant_photos to authenticated;
grant insert (plant_id, image_id, storage_path, taken_on, caption, sort_order) on public.plant_photos to authenticated;
grant update (taken_on, caption, sort_order) on public.plant_photos to authenticated;

drop policy if exists "Plants: owner reads" on public.plants;
create policy "Plants: owner reads" on public.plants for select to authenticated
  using ((user_id = auth.uid() and (public.plants_open() or public.is_admin())) or public.is_admin());

drop policy if exists "Plants: owner adds" on public.plants;
create policy "Plants: owner adds" on public.plants for insert to authenticated
  with check (
    user_id = auth.uid() and (public.plants_open() or public.is_admin())
    -- the name is a real entry; another person's private seedling is not
    and exists (select 1 from public.cultivars c where c.id = cultivar_id
                 and (coalesce(c.is_private, false) = false or c.user_id = auth.uid()))
  );

drop policy if exists "Plants: owner changes" on public.plants;
create policy "Plants: owner changes" on public.plants for update to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()))
  with check (user_id = auth.uid());

drop policy if exists "Plants: owner deletes" on public.plants;
create policy "Plants: owner deletes" on public.plants for delete to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()));

drop policy if exists "Plant photos: owner reads" on public.plant_photos;
create policy "Plant photos: owner reads" on public.plant_photos for select to authenticated
  using ((user_id = auth.uid() and (public.plants_open() or public.is_admin())) or public.is_admin());

drop policy if exists "Plant photos: owner adds" on public.plant_photos;
create policy "Plant photos: owner adds" on public.plant_photos for insert to authenticated
  with check (
    user_id = auth.uid() and (public.plants_open() or public.is_admin())
    and exists (select 1 from public.plants p where p.id = plant_id and p.user_id = auth.uid())
    -- a species-page photo: the owner's own, not one posted as 運営
    and (image_id is null or exists (select 1 from public.cultivar_images i join public.plants p on p.id = plant_id
                                     where i.id = image_id and i.user_id = auth.uid() and coalesce(i.as_official, false) = false
                                       -- the photo is of the plant's own name (its present name, after a rename)
                                       and i.cultivar_name = coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c
                                                                        where c.id = p.cultivar_id), p.cultivar_name)))
    -- a plant-only photo: in the owner's own folder, under this plant
    and (storage_path is null or storage_path like 'pv:' || auth.uid()::text || '/plants/' || plant_id::text || '/%')
  );

drop policy if exists "Plant photos: owner changes" on public.plant_photos;
create policy "Plant photos: owner changes" on public.plant_photos for update to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()))
  with check (user_id = auth.uid());

drop policy if exists "Plant photos: owner removes" on public.plant_photos;
create policy "Plant photos: owner removes" on public.plant_photos for delete to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()));

-- a photo row may only move its caption, date and order (never to another plant, image or file)
create or replace function public.plant_photos_keep()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.plant_id is distinct from old.plant_id or new.image_id is distinct from old.image_id
     or new.storage_path is distinct from old.storage_path or new.user_id is distinct from old.user_id then
    raise exception 'plant photo source cannot change';
  end if;
  return new;
end $$;
drop trigger if exists plant_photos_keep on public.plant_photos;
create trigger plant_photos_keep before update on public.plant_photos for each row execute function public.plant_photos_keep();

-- ---------- reading (what a visitor may see) ----------
-- one plant as a page: the plant, its owner's public profile fields and its photos. Nothing for a plant that is
-- private to someone else, or while closed to a non-admin. 入手元 is null for others when source_hidden.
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
begin
  if not (public.plants_open() or public.is_admin()) then return null; end if;
  select * into v from public.plants where id = p_id;
  if not found then return null; end if;
  v_own := v_me is not null and v.user_id = v_me;
  if v.visibility <> 'public' and not v_own then return null; end if;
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
               where ph.plant_id = v.id), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- the plant cards of one name (species page 「みんなの株」) or of one person (profile): public ones, and the
-- viewer's own private ones. Cover = the chosen cover, else the first photo.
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
               where ph.plant_id = pl.id and ph.image_id is not null) as image_ids
        from public.plants pl left join public.profiles pr on pr.id = pl.user_id
       where (p_cultivar_id is null or pl.cultivar_id = p_cultivar_id)
         and (p_user_id is null or pl.user_id = p_user_id)
         and (pl.visibility = 'public' or (v_me is not null and pl.user_id = v_me))
       order by pl.created_at desc
       limit greatest(1, least(coalesce(p_limit, 60), 200))
    ) t), '[]'::jsonb);
end $$;

revoke all on function public.get_plant(bigint) from public;
revoke all on function public.list_plants(bigint, uuid, int) from public;
grant execute on function public.get_plant(bigint) to anon, authenticated;
grant execute on function public.list_plants(bigint, uuid, int) to anon, authenticated;
grant execute on function public.plants_open() to anon, authenticated;
