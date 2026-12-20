-- 2026-12-20 (Yuta さん承認 12-20「どうぞ」): 株の「種から」(propagation) と印 (seed_mark) を一覧の読み出しにも足す。
-- * list_plants: 自分の株の「株／実生」の棚を推定でなく propagation で分ける（いまは名前と印から推定）。
-- * admin_list_plants: 名前のない実生（cultivar_id なし）が「図鑑の記録は削除済み」と出てしまうのを直す材料。
-- * follow_feed: フォロー中の人の株にも self・S2 などの印を出す。
-- 列を足すだけ（読み出しの中身・権限・並びは本番の定義のまま。本番の定義を 12-20 に読んでから作った）。

CREATE OR REPLACE FUNCTION public.list_plants(p_cultivar_id bigint DEFAULT NULL::bigint, p_user_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10s'
AS $function$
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
             pl.nickname, pl.seed_mark, pl.propagation, pl.visibility, pl.created_at,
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
end $function$;

CREATE OR REPLACE FUNCTION public.admin_list_plants(p_search text DEFAULT NULL::text, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10s'
AS $function$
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
             pl.nickname, pl.seed_mark, pl.propagation, pl.visibility, pl.hidden_by_admin, pl.status, pl.count,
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
end $function$;

CREATE OR REPLACE FUNCTION public.follow_feed(p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '10s'
AS $function$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not (public.plants_open() or public.is_admin()) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.activity_at desc, t.id desc)
    from (
      select x.id, x.user_id, x.cultivar_id, x.cultivar_name, x.nickname, x.seed_mark, x.propagation, x.created_at,
             x.display_name, x.username, x.avatar_url, x.cover_path, x.photo_count, x.activity_at,
             case when x.activity_at <= x.created_at + interval '30 minutes' then 'new'
                  when x.event_at is not null and x.event_at = x.activity_at then 'event'
                  else 'photo' end as kind,
             case when x.photo_at is not null and x.photo_at = x.activity_at and x.activity_at > x.created_at + interval '30 minutes'
                  then (select count(*) from public.plant_photos ph where ph.plant_id = x.id
                                                                     and ph.created_at > x.photo_at - interval '1 hour')::int end as new_photos,
             case when x.event_at is not null and x.event_at = x.activity_at and x.activity_at > x.created_at + interval '30 minutes'
                  then (select e.kind from public.plant_events e where e.plant_id = x.id order by e.created_at desc, e.id desc limit 1) end as event_kind
        from (
          select pl.id, pl.user_id, pl.cultivar_id,
                 coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name) as cultivar_name,
                 pl.nickname, pl.seed_mark, pl.propagation, pl.created_at, pr.display_name, pr.username, pr.avatar_url,
                 (select coalesce(ph.storage_path, i.storage_path)
                    from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                   where ph.plant_id = pl.id
                   order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc limit 1) as cover_path,
                 (select count(*) from public.plant_photos ph where ph.plant_id = pl.id)::int as photo_count,
                 pa.photo_at, ea.event_at,
                 greatest(pl.created_at, coalesce(pa.photo_at, pl.created_at), coalesce(ea.event_at, pl.created_at)) as activity_at
            from public.follows f
            join public.plants pl on pl.user_id = f.followee_id
            left join public.profiles pr on pr.id = pl.user_id
            left join lateral (select max(ph.created_at) as photo_at from public.plant_photos ph where ph.plant_id = pl.id) pa on true
            left join lateral (select max(e.created_at) as event_at from public.plant_events e where e.plant_id = pl.id) ea on true
           where f.follower_id = v_me
             and pl.visibility = 'public'
             and pl.status <> 'gone'
        ) x
       where p_before is null or x.activity_at < p_before
       order by x.activity_at desc, x.id desc
       limit greatest(1, least(coalesce(p_limit, 30), 60))
    ) t), '[]'::jsonb);
end $function$;
