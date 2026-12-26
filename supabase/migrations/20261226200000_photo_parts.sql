-- 2026-12-26 写真に部位（葉・葉柄・新葉・葉の裏・花・株全体）. Owner (Yuta) 12-26:「葉だけじゃちょっと情報量としては低いサイトに
-- なってしまうので、いろんな部位を見たいので追加してほしいです」.
--
-- One nullable column on each photo table. NULL = nobody has said which part it shows; the photos already there stay
-- NULL (no part is guessed). A photo that is also in the 図鑑 keeps its part on cultivar_images only (one value, shown
-- in both places); plant_photos.part is for a photo of the plant page alone.
-- Who may write it: the rules already there (the uploader, or an admin). Safe to run twice.
begin;

-- get_plant is replaced below: stop if production's is not the one this file was written from
do $$
declare v text;
begin
  select md5(regexp_replace(p.prosrc, '[ \t\r\n]+', '', 'g')) into v from pg_proc p
   where p.proname = 'get_plant' and p.pronamespace = 'public'::regnamespace;
  if v is null or v not in ('50782e75c2d754dc4d960992b3b10bed', 'fe651a40a4b1cfbc031a5db45f767d52') then
    raise exception 'get_plant is not the expected definition (%), nothing was changed', v;
  end if;
end $$;

alter table public.cultivar_images add column if not exists part text;
alter table public.cultivar_images drop constraint if exists cultivar_images_part_kind;
alter table public.cultivar_images add constraint cultivar_images_part_kind
  check (part is null or part in ('leaf', 'petiole', 'new_leaf', 'leaf_back', 'flower', 'whole'));
alter table public.plant_photos add column if not exists part text;
alter table public.plant_photos drop constraint if exists plant_photos_part_kind;
alter table public.plant_photos add constraint plant_photos_part_kind
  check (part is null or part in ('leaf', 'petiole', 'new_leaf', 'leaf_back', 'flower', 'whole'));
-- plant_photos is written column by column (20261219100000)
grant insert (part) on public.plant_photos to authenticated;
grant update (part) on public.plant_photos to authenticated;

-- as 20261220120000, plus 'part' on each photo
CREATE OR REPLACE FUNCTION public.get_plant(p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10s'
AS $function$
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
    -- 12-19 夜 3: the plant's own 関連リンク
    'link_url', v.link_url,
    -- 12-20: 「この株は」 self / S2 … (shown after the name and its 'nickname')
    'seed_mark', v.seed_mark,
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
                 -- 12-26: the plant part the photo shows (one value: the 図鑑 photo's own, or this page's)
                 'part', coalesce(i.part, ph.part),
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
end $function$;

revoke all on function public.get_plant(bigint) from public;
grant execute on function public.get_plant(bigint) to anon, authenticated;

-- the face of a plant in lists (list_plants, plant_card, follow_feed, list_grow_wishes): a photo of the leaf, of the whole
-- plant or with no part said comes before a close-up of a petiole, a leaf underside, a new leaf or a flower. The cover
-- the owner chose stays first. Each function is changed in place, from production's own text (one line of it).
do $$
declare
  r record; n int := 0;
  k constant text := '(ph.id = pl.cover_photo_id) desc,';
  add constant text := ' (coalesce(i.part, ph.part, ''leaf'') in (''leaf'', ''whole'')) desc,';
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and position(k in p.prosrc) > 0 loop
    if position(k || add in r.def) = 0 then execute replace(r.def, k, k || add); end if;
    n := n + 1;
    raise notice 'cover order: %', r.proname;
  end loop;
  if n = 0 then raise exception 'no function with the cover order was found, nothing was changed'; end if;
end $$;

commit;
