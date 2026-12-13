-- 2026-12-13 daily proposals 2 and 3
--
-- 2) Who voted how was public. origin_votes and image_votes kept their first policies
--    ("Anyone can read votes" / "Anyone can read image votes", 2026-04) and anon held SELECT, so the REST API
--    gave anyone, without logging in, every member's user_id with their 正確 / 疑問 and 本物 / 偽物.
--    The site never reads other people's votes: the counts are kept on the records (origins.votes,
--    cultivar_images.real_votes / fake_votes) by the vote functions, which are security definer and
--    unaffected. From now on a signed-in person reads only their own votes (the page marks the button they
--    pressed), and an admin reads all of them.
--
-- 3) A private (非公開) seedling's mother and father photos went to the public gallery-images bucket.
--    The site now puts them in private-images under the owner's folder (pv:<owner id>/seedling-parents/...)
--    and moves an existing photo when the owner opens the seedling or switches it between 公開 and 非公開.
--    set_parent_photo_path changes only that one path in the record's cross (formula), and only when it is
--    still the path the browser moved, so nothing else in the record can be written through it.

-- ---------- 2. votes: each person reads their own ----------
drop policy if exists "Anyone can read votes" on public.origin_votes;
drop policy if exists "Read own origin votes" on public.origin_votes;
create policy "Read own origin votes" on public.origin_votes for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke select on public.origin_votes from anon;

drop policy if exists "Anyone can read image votes" on public.image_votes;
drop policy if exists "Read own image votes" on public.image_votes;
create policy "Read own image votes" on public.image_votes for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
revoke select on public.image_votes from anon;

-- ---------- 3. a parent photo's file moves between the public and the private bucket ----------
create or replace function public.set_parent_photo_path(p_cultivar_id bigint, p_role text, p_from text, p_to text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_row public.cultivars%rowtype;
  v_key text;
  v_idx int;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  if p_role not in ('mother', 'father') or coalesce(p_from, '') = '' or coalesce(p_to, '') = '' then
    return jsonb_build_object('success', false, 'error', 'Invalid input');
  end if;
  v_key := case p_role when 'mother' then 'motherPhoto' else 'fatherPhoto' end;

  select * into v_row from public.cultivars where id = p_cultivar_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Not found');
  end if;
  if v_row.user_id is distinct from auth.uid() and not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Not the owner');
  end if;
  if v_row.type is distinct from 'seedling' then
    return jsonb_build_object('success', false, 'error', 'Only seedlings have parent photos');
  end if;
  -- the new place: the public parents' folder, or the owner's own folder in private-images
  if p_to ~ '\.\.' or p_to ~ '[[:space:]]' or not (
       p_to like 'seedling-parents/%'
       or (v_row.user_id is not null and p_to like 'pv:' || v_row.user_id::text || '/seedling-parents/%')) then
    return jsonb_build_object('success', false, 'error', 'Invalid path');
  end if;

  select (t.ord - 1)::int into v_idx
    from jsonb_array_elements(coalesce(v_row.origins, '[]'::jsonb)) with ordinality as t(o, ord)
   where jsonb_typeof(t.o) = 'object' and t.o ->> '_type' = 'formula' and t.o -> 'formula' ->> v_key = p_from
   limit 1;
  if v_idx is null then
    return jsonb_build_object('success', false, 'error', 'Changed');
  end if;

  update public.cultivars
     set origins = jsonb_set(origins, array[v_idx::text, 'formula', v_key], to_jsonb(p_to))
   where id = p_cultivar_id;
  return jsonb_build_object('success', true, 'path', p_to);
end;
$$;
revoke all on function public.set_parent_photo_path(bigint, text, text, text) from public, anon;
grant execute on function public.set_parent_photo_path(bigint, text, text, text) to authenticated;

-- an admin may move a private seedling's existing parent photo into its owner's folder (admin page:
-- 交配式画像 → 非公開の置き場へ移す); the owner can then read it, and delete it like their own
drop policy if exists "Private images upload own" on storage.objects;
create policy "Private images upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'private-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "Private images delete own" on storage.objects;
create policy "Private images delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'private-images' and (owner_id = auth.uid()::text or (storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
