-- 2026-12-05 運営として投稿する (Yuta: 「adminで同じような仕組みの投稿+写真提供者を入力する欄があるようにして。
-- そこに入力したのが投稿者代わりになるように」).
--
-- The admin screen 「運営として載せる → 新しく投稿」 opens the site's own posting form (the same steps, tiles and
-- checks as everyone's) with one more card: 提供者, the person whose plant, photos or knowledge it is. Their name
-- stands where the poster's name stands:
--   - the record:          author = {isAI:false, official:true, role:'provider', name:'運営', teller, teller_instagram,
--                                    posted_by, date}  → 「投稿 <name> @<Instagram> · 許可を得て掲載 [運営]」
--   - the photos:          as_official + credit + credit_instagram (20261205120000_official_photos.sql)
--   - the entry's foot:    「投稿 <name> @<Instagram> · 許可を得て掲載 [運営]」, read with get_official_poster
--   - はれ's profile:      the entry is tagged official_post and is not listed there
--
-- What this adds
--   1. photo_permissions: kind 'post' (one row for the post: who provided it, when and how they allowed it), with
--      cultivar_id; and post_id on the photo rows that came with the post.
--   2. get_official_poster(p_cultivar_id): the provider's name and Instagram for the entry's foot. Anyone can read it
--      (the site shows it anyway); nothing else of the permission record is shown.
--   3. revoke_official_post: 「外してほしいと言われた」 for a post. The provider's records on the entry and their votes
--      go, the entry's foot then reads 「投稿 運営」, and the permission row stays with the day and a note. The photos
--      that came with the post are taken down by the admin screen in the same step (their files are removed there).
--   4. revoke_official_origin (20261205130000) again, with one fix: taking a story down kept only the records that had
--      an id, so an entry's parents (the formula, which has no id) would have gone with it. Now everything else stays.
--
-- Run once in the Supabase SQL editor, after 20261205130000_official_origins.sql. Running it again changes nothing.

-- ---------- 1. the permission record for posts ----------
alter table public.photo_permissions drop constraint if exists photo_permissions_kind_check;
alter table public.photo_permissions add constraint photo_permissions_kind_check check (kind in ('photo', 'origin', 'post'));
alter table public.photo_permissions add column if not exists cultivar_id bigint;
alter table public.photo_permissions add column if not exists post_id bigint;
alter table public.photo_permissions drop constraint if exists photo_permissions_post_id_fkey;
alter table public.photo_permissions add constraint photo_permissions_post_id_fkey
  foreign key (post_id) references public.photo_permissions (id) on delete set null;
create index if not exists photo_permissions_cultivar_idx on public.photo_permissions (cultivar_id);
create index if not exists photo_permissions_post_idx on public.photo_permissions (post_id);

-- ---------- 2. who provided an entry (the entry's foot) ----------
create or replace function public.get_official_poster(p_cultivar_id bigint)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
           when p.id is null then null
           when p.revoked_on is not null then jsonb_build_object('official', true)
           else jsonb_strip_nulls(jsonb_build_object('official', true, 'name', p.photographer, 'instagram', p.photographer_instagram))
         end
    from (select 1) one
    left join lateral (
      select id, photographer, photographer_instagram, revoked_on
        from public.photo_permissions
       where kind = 'post' and cultivar_id = p_cultivar_id
       order by (revoked_on is null) desc, id desc
       limit 1
    ) p on true;
$$;
revoke all on function public.get_official_poster(bigint) from public;
grant execute on function public.get_official_poster(bigint) to anon, authenticated;

-- ---------- 3. take a post down when its provider asks (admins only) ----------
create or replace function public.revoke_official_post(p_permission_id bigint, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_perm public.photo_permissions%rowtype;
  v_ids text[] := '{}';
  v_removed int := 0;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Admins only');
  end if;
  select * into v_perm from public.photo_permissions where id = p_permission_id for update;
  if not found or v_perm.kind <> 'post' then
    return jsonb_build_object('success', false, 'error', 'Not a post permission');
  end if;
  if v_perm.revoked_on is not null then
    return jsonb_build_object('success', false, 'error', 'Already taken down');
  end if;

  if v_perm.cultivar_id is not null then
    -- the provider's own records on the entry (the ones the post wrote); other people's records stay
    select coalesce(array_agg(o ->> 'id'), '{}') into v_ids
      from public.cultivars c, jsonb_array_elements(case when jsonb_typeof(c.origins) = 'array' then c.origins else '[]'::jsonb end) o
     where c.id = v_perm.cultivar_id
       and jsonb_typeof(o) = 'object'
       and (o -> 'author' ->> 'official') = 'true' and (o -> 'author' ->> 'role') = 'provider';
    v_removed := coalesce(array_length(v_ids, 1), 0);
    if v_removed > 0 then
      -- the provider asked for their words to go: the one case where a contributor's text may be removed by the team
      perform set_config('app.allow_contributor_edit', 'on', true);
      update public.cultivars c
         set origins = (
               select coalesce(jsonb_agg(o order by ord), '[]'::jsonb)
                 from jsonb_array_elements(c.origins) with ordinality as t(o, ord)
                where not coalesce(jsonb_typeof(o) = 'object'
                                    and (o -> 'author' ->> 'official') = 'true' and (o -> 'author' ->> 'role') = 'provider', false))
       where c.id = v_perm.cultivar_id;
      delete from public.origin_votes where origin_id::text = any (v_ids);
    end if;
  end if;

  update public.photo_permissions
     set revoked_on = (now() at time zone 'Asia/Tokyo')::date,
         revoked_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where id = p_permission_id;

  return jsonb_build_object('success', true, 'removed', v_removed);
end;
$$;
revoke all on function public.revoke_official_post(bigint, text) from public, anon;
grant execute on function public.revoke_official_post(bigint, text) to authenticated;

-- ---------- 4. revoke_official_origin: everything but the one story stays (the parents' entry has no id) ----------
create or replace function public.revoke_official_origin(p_permission_id bigint, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_perm public.photo_permissions%rowtype;
  v_removed int := 0;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Admins only');
  end if;
  select * into v_perm from public.photo_permissions where id = p_permission_id for update;
  if not found or v_perm.kind <> 'origin' then
    return jsonb_build_object('success', false, 'error', 'Not a story permission');
  end if;
  if v_perm.revoked_on is not null then
    return jsonb_build_object('success', false, 'error', 'Already taken down');
  end if;

  if v_perm.origin_id is not null then
    perform set_config('app.allow_contributor_edit', 'on', true);
    update public.cultivars c
       set origins = (
             select coalesce(jsonb_agg(o order by ord), '[]'::jsonb)
               from jsonb_array_elements(c.origins) with ordinality as t(o, ord)
              where not coalesce(jsonb_typeof(o) = 'object' and o ->> 'id' = v_perm.origin_id::text, false))
     where jsonb_typeof(c.origins) = 'array'
       and exists (select 1 from jsonb_array_elements(c.origins) o
                    where jsonb_typeof(o) = 'object' and o ->> 'id' = v_perm.origin_id::text);
    get diagnostics v_removed = row_count;
    delete from public.origin_votes where origin_id = v_perm.origin_id;
  end if;

  update public.photo_permissions
     set revoked_on = (now() at time zone 'Asia/Tokyo')::date,
         revoked_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where id = p_permission_id;

  return jsonb_build_object('success', true, 'removed', v_removed > 0);
end;
$$;
revoke all on function public.revoke_official_origin(bigint, text) from public, anon;
grant execute on function public.revoke_official_origin(bigint, text) to authenticated;
