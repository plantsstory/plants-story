-- 12-19 夜 2 (owner): a photo on a plant page keeps its own 関連リンク and the time it was taken (from the photo).
-- NOT APPLIED: waits for Yuta. The site works without it (plants.js asks once whether these columns exist).
-- get_plant below is rebuilt from the live definition (12-19 夜), only the photos' two fields are added.
begin;

alter table public.plant_photos
  add column if not exists link_url text,
  add column if not exists taken_time time;

-- the same rule as the 図鑑's photos (cultivar_images_link_url_web): a web address only
alter table public.plant_photos drop constraint if exists plant_photos_link_url_web;
alter table public.plant_photos add constraint plant_photos_link_url_web
  check (link_url is null or link_url = '' or (length(link_url) <= 500 and link_url ~* '^https?://[^\s<>""]+$'));

-- the browser may write the two new fields (the rest of the grants are as in 20261219100000_plants.sql)
grant insert (link_url, taken_time) on public.plant_photos to authenticated;
grant update (link_url, taken_time) on public.plant_photos to authenticated;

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
                 'sort_order', ph.sort_order,
                 -- 12-19 夜 2: each photo's own link (a 図鑑 photo: the 図鑑's link) and the time from the photo
                 'link_url', coalesce(nullif(ph.link_url, ''), i.link_url), 'taken_time', to_char(ph.taken_time, 'HH24:MI')) order by ph.sort_order, ph.id)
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

commit;
