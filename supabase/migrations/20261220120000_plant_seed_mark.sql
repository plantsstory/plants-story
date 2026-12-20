-- 12-20 (owner) 株を追加: 原種 / それ以外 / 実生 and 「この株は」 Clone / self / その他.
-- NOT APPLIED: waits for the owner's OK (a file pushed here goes to production). The site works without it:
-- plants.js asks once whether plants.seed_mark exists; until then the mark is left out of the save (propagation
-- 'seed' is still saved) and the 実生 entrance is not offered.
--
-- 1. plants.seed_mark: how a 実生 of a named plant was made (self, S2, F2, sib, Lot A …), shown after the name and
--    its 'nickname': Anthurium papillilaminum 'Ralph Lynam' self. Only a 実生 (propagation 'seed') keeps one.
-- 2. a plant with no 図鑑 name (cultivar_id null): the 実生 entrance writes the name as typed after the genus
--    (Anthurium forgetii × 'Titanium', Anthurium 友人の種子 2026 #3). Only a 実生 may have no 図鑑 name; nothing is
--    added to the 図鑑. Before this file plants_set_name refused it ('unknown cultivar') and the insert policy asked
--    for an existing entry.
-- 3. get_plant / list_plants / plant_card: rebuilt from the live definitions (read 12-20); only seed_mark is added.
--    They already read a plant with cultivar_id null (coalesce(entry's name, plants.cultivar_name)).
begin;

alter table public.plants add column if not exists seed_mark text;
alter table public.plants drop constraint if exists plants_seed_mark_shape;
alter table public.plants add constraint plants_seed_mark_shape
  check (seed_mark is null or (length(seed_mark) between 1 and 40 and seed_mark = btrim(seed_mark)
                               and seed_mark !~ '[<>\[\]{}\\]' and seed_mark !~ '[[:cntrl:]]'));

-- the owner may write it (the rest of the grants are as in 20261219100000_plants.sql)
grant insert (seed_mark) on public.plants to authenticated;
grant update (seed_mark) on public.plants to authenticated;

-- the name: a 図鑑 entry's present name, as before; with no entry (a 実生 from the 実生 entrance) the name as written,
-- with its genus in front. A plant that is not a 実生 keeps no seed_mark.
CREATE OR REPLACE FUNCTION public.plants_set_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_name text; v_private boolean;
begin
  if tg_op = 'INSERT' then
    if new.cultivar_id is null then
      -- 12-20: only a 実生 may have no 図鑑 name
      if new.propagation is distinct from 'seed' then raise exception 'unknown cultivar'; end if;
      v_name := btrim(regexp_replace(translate(normalize(coalesce(new.cultivar_name, ''), NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g'));
      if v_name !~ '^[A-Z][a-z]+ \S' or length(v_name) > 200 or v_name ~ '[<>\[\]{}\\]' or v_name ~ '[[:cntrl:]]'
         or v_name ~* '\[seedling\]' then
        raise exception 'bad plant name';
      end if;
      new.cultivar_name := v_name;
    else
      select replace(c.cultivar_name, ' [Seedling]', ''), coalesce(c.is_private, false) into v_name, v_private
        from public.cultivars c where c.id = new.cultivar_id;
      if v_name is null then raise exception 'unknown cultivar'; end if;
      new.cultivar_name := v_name;
    end if;
  else
    select coalesce(c.is_private, false) into v_private from public.cultivars c where c.id = new.cultivar_id;
  end if;
  if coalesce(v_private, false) then new.visibility := 'private'; end if;
  new.seed_mark := case when new.propagation = 'seed' then nullif(btrim(new.seed_mark), '') end;
  return new;
end $function$;

-- an entry the person may use, as before; or no entry at all for a 実生
drop policy if exists "Plants: owner adds" on public.plants;
create policy "Plants: owner adds" on public.plants for insert to authenticated
  with check (
    user_id = auth.uid() and (public.plants_open() or public.is_admin())
    and ((cultivar_id is null and propagation = 'seed')
         or exists (select 1 from public.cultivars c where c.id = cultivar_id
                     and (coalesce(c.is_private, false) = false or c.user_id = auth.uid())))
  );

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
             pl.nickname, pl.seed_mark, pl.visibility, pl.created_at,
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

CREATE OR REPLACE FUNCTION public.plant_card(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', pl.id,
    'cultivar_name', coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name),
    'nickname', pl.nickname, 'seed_mark', pl.seed_mark, 'visibility', pl.visibility, 'user_id', pl.user_id,
    'display_name', pr.display_name, 'username', pr.username, 'avatar_url', pr.avatar_url,
    'cover_path', (select coalesce(ph.storage_path, i.storage_path)
                     from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                    where ph.plant_id = pl.id
                    order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc
                    limit 1))
  from public.plants pl left join public.profiles pr on pr.id = pl.user_id
  where pl.id = p_id
$function$;

commit;
