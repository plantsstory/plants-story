-- 12-29 (owner 「1〜9を全部進める」, 5): folding a new name into another entry (admin 「まとめる」) deleted that name's row with
-- everything on it. Now, when a person wrote an origin there, someone commented, or another entry points at it, nothing
-- is moved and the answer is {success:false, error:'has_records', origins, comments, linked}: the admin moves or
-- removes those in the record editor first. 育ててみたい and favourites go along to the other name.
-- Everything else is as it was (20261219800000_plants_register.sql).
create or replace function public.admin_merge_cultivar(p_from bigint, p_into bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  f public.cultivars%rowtype;
  t public.cultivars%rowtype;
  v_plants int := 0;
  v_photos int := 0;
  v_alias text;
  v_origins int := 0;
  v_comments int := 0;
  v_linked int := 0;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_from is null or p_into is null or p_from = p_into then return jsonb_build_object('success', false, 'error', 'same'); end if;
  -- both rows, in id order (two merges at once never wait on each other)
  perform 1 from public.cultivars where id in (p_from, p_into) order by id for update;
  select * into f from public.cultivars where id = p_from;
  if not found then return jsonb_build_object('success', false, 'error', 'from_not_found'); end if;
  select * into t from public.cultivars where id = p_into;
  if not found then return jsonb_build_object('success', false, 'error', 'into_not_found'); end if;
  if not ('needs_kind' = any(coalesce(f.tags, '{}'::text[]))) then return jsonb_build_object('success', false, 'error', 'not_new'); end if;
  if coalesce(t.is_private, false) or t.type = 'seedling' or coalesce(f.is_private, false) then
    return jsonb_build_object('success', false, 'error', 'private_or_seedling');
  end if;
  -- what people wrote would go with the row (12-29): stop, move nothing, and say what is there
  select count(*) into v_origins
    from jsonb_array_elements(case when jsonb_typeof(f.origins) = 'array' then f.origins when f.origins is null then '[]'::jsonb else jsonb_build_array(f.origins) end) o
   where not (jsonb_typeof(o) = 'object' and coalesce(o ->> 'provenance', '') in ('ai', 'database') and coalesce(o -> 'author' ->> 'isAI', '') = 'true');
  select count(*) into v_comments from public.ask_comments a where a.cultivar_id = f.id;
  select count(*) into v_linked from public.cultivars x
   where x.id <> f.id and (x.parent_a_id = f.id or x.parent_b_id = f.id or x.selected_from_id = f.id
                           or ('synonym_of:' || f.id) = any(coalesce(x.tags, '{}'::text[])));
  if v_origins + v_comments + v_linked > 0 then
    return jsonb_build_object('success', false, 'error', 'has_records', 'origins', v_origins, 'comments', v_comments, 'linked', v_linked);
  end if;
  perform set_config('ao.plant_relink', 'on', true);
  update public.plants set cultivar_id = t.id, cultivar_name = t.cultivar_name where cultivar_id = f.id;
  get diagnostics v_plants = row_count;
  perform set_config('ao.plant_relink', '', true);
  update public.cultivar_images set cultivar_name = t.cultivar_name, cultivar_id = t.id
   where cultivar_name = f.cultivar_name or cultivar_id = f.id;
  get diagnostics v_photos = row_count;
  -- the old spelling stays findable as one of the entry's other names (genus left off, as aliases are written)
  v_alias := btrim(regexp_replace(f.cultivar_name, '^' || f.genus || '\s+', ''));
  if v_alias <> '' and public.plant_name_key(t.genus || ' ' || v_alias) <> public.plant_name_key(t.cultivar_name)
     and not exists (select 1 from unnest(coalesce(t.aliases, '{}'::text[])) a where public.plant_name_key(a) = public.plant_name_key(v_alias)) then
    update public.cultivars set aliases = array_append(coalesce(aliases, '{}'::text[]), v_alias) where id = t.id;
  end if;
  -- 育ててみたい and favourites go along, once a person
  update public.grow_wishes w set cultivar_id = t.id
   where w.cultivar_id = f.id and not exists (select 1 from public.grow_wishes w2 where w2.user_id = w.user_id and w2.cultivar_id = t.id);
  delete from public.favorites v where v.cultivar_name = f.cultivar_name
     and exists (select 1 from public.favorites v2 where v2.user_id = v.user_id and v2.cultivar_name = t.cultivar_name);
  update public.favorites set cultivar_name = t.cultivar_name where cultivar_name = f.cultivar_name;
  delete from public.cultivars where id = f.id;
  perform public.admin_log('cultivar_merge', 'cultivar', t.id::text,
    jsonb_build_object('from', f.cultivar_name, 'from_id', f.id, 'into', t.cultivar_name, 'plants', v_plants, 'photos', v_photos));
  return jsonb_build_object('success', true, 'into', t.cultivar_name, 'plants', v_plants, 'photos', v_photos, 'alias', nullif(v_alias, ''));
end $$;
revoke all on function public.admin_merge_cultivar(bigint, bigint) from public, anon;
grant execute on function public.admin_merge_cultivar(bigint, bigint) to authenticated;
