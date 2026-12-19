-- 2026-12-19 個人の株ページ（第2段階）: 元の株・親株のつながり (lineage). Runs right after
-- 20261219100000_plants.sql (same night, one go in the SQL editor). Still behind the same trial gate:
-- public.plants_open() or public.is_admin(). Nothing new for non-admins while the gate is closed.
--
-- One link table instead of three columns on plants (design-phase2.md 0-2):
--   * a link to another person's plant needs a state (pending / ok / no), so nobody can hang a plant under
--     someone's well-known plant and have it show on that person's page without their OK;
--   * 「この株から増えた株」 is one indexed lookup (parent_id = X);
--   * later link kinds (引き継ぎ, 交配記録) don't touch plants again.
--
-- The browser never writes plant_links (no table grants at all). Writes go through set_plant_links (the child's
-- owner) and answer_plant_link (the parent's owner); reads come back inside get_plant.

-- ---------- table ----------
create table if not exists public.plant_links (
  id bigint generated always as identity primary key,
  child_id  bigint not null references public.plants(id) on delete cascade,
  parent_id bigint not null references public.plants(id) on delete cascade,
  -- from = Clone の元の株, mother = 母（種子親）, father = 父（花粉親）
  role text not null,
  -- always the child's owner (set by the check trigger, whatever was sent)
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- the parent owner's answer. Same owner = ok at once; another owner = pending until 認める / 載せない
  parent_state text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint plant_links_role_kind check (role in ('from', 'mother', 'father')),
  constraint plant_links_state_kind check (parent_state in ('pending', 'ok', 'no')),
  constraint plant_links_one_per_role unique (child_id, role),
  constraint plant_links_not_self check (child_id <> parent_id)
);
create index if not exists plant_links_parent_idx on public.plant_links (parent_id);

-- 「つないだ株は自分だけに表示する」: visitors see no lineage on this plant's page, and this plant does not
-- appear under its parents for anyone but its owner
alter table public.plants add column if not exists lineage_hidden boolean not null default false;

-- ---------- the rules for one link ----------
-- What is wrong with linking p_parent to p_child as p_role, or null when it is fine. Used by set_plant_links
-- (to answer with an error code) and by the trigger (so nothing gets in another way). Order: kind, self,
-- not_found, other_name, loop.
create or replace function public.plant_link_problem(p_child bigint, p_parent bigint, p_role text)
returns text
language plpgsql stable
set search_path to 'public'
as $$
declare
  c public.plants%rowtype;
  p public.plants%rowtype;
begin
  select * into c from public.plants where id = p_child;
  if not found then return 'not_found'; end if;
  -- the role must fit how the child was propagated: Clone → its source plant; 実生 → mother / father
  if p_role is null or p_role not in ('from', 'mother', 'father')
     or (p_role = 'from' and c.propagation is distinct from 'clone')
     or (p_role in ('mother', 'father') and c.propagation is distinct from 'seed') then
    return 'kind';
  end if;
  if p_parent is null or p_parent = p_child then return 'self'; end if;
  select * into p from public.plants where id = p_parent;
  -- another person's private plant answers the same as a missing one (its existence is not told)
  if not found or not (p.user_id = c.user_id or p.visibility = 'public') then return 'not_found'; end if;
  -- a Clone is the same plant: its source carries the same entry (mother / father may be any name)
  if p_role = 'from' and (c.cultivar_id is null or p.cultivar_id is distinct from c.cultivar_id) then
    return 'other_name';
  end if;
  -- no loops: the parent's ancestors (any state, up to 30 generations) must not reach the child.
  -- union on (id, depth) keeps shared ancestors (selfing, inbreeding) from multiplying the rows.
  if exists (
    with recursive anc(id, depth) as (
      select p_parent, 0
      union
      select l.parent_id, a.depth + 1
        from public.plant_links l join anc a on l.child_id = a.id
       where a.depth < 30
    )
    select 1 from anc where id = p_child
  ) then
    return 'loop';
  end if;
  return null;
end $$;

-- every insert, and every update that moves a link, passes the rules; an update that only answers (state)
-- keeps everything else. Errors are 'plant_link:<code>' so set_plant_links can hand the code back.
create or replace function public.plant_links_check()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_child_owner uuid;
  v_parent_owner uuid;
  v_err text;
begin
  if tg_op = 'UPDATE' and new.child_id = old.child_id and new.parent_id = old.parent_id and new.role = old.role then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    return new;
  end if;
  -- one link write at a time: two links written at once (A under B, B under A) can't both pass the loop check
  perform pg_advisory_xact_lock(hashtext('public.plant_links'));
  select user_id into v_child_owner from public.plants where id = new.child_id;
  -- the child is the caller's own (auth.uid() is null only for the database's own sessions, e.g. the SQL editor)
  if v_child_owner is null or (auth.uid() is not null and v_child_owner <> auth.uid()) then
    raise exception 'plant_link:not_owner';
  end if;
  v_err := public.plant_link_problem(new.child_id, new.parent_id, new.role);
  if v_err is not null then raise exception 'plant_link:%', v_err; end if;
  select user_id into v_parent_owner from public.plants where id = new.parent_id;
  new.user_id := v_child_owner;
  new.parent_state := case when v_parent_owner = v_child_owner then 'ok' else 'pending' end;
  if tg_op = 'UPDATE' then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists plant_links_check on public.plant_links;
create trigger plant_links_check before insert or update on public.plant_links
  for each row execute function public.plant_links_check();

-- 増え方 changed: links that no longer fit go (seed → no 元の株; clone → no 母/父; わからない → none).
-- security definer: the browser updates plants but has no rights on plant_links.
create or replace function public.plants_propagation_links()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  delete from public.plant_links l
   where l.child_id = new.id
     and (new.propagation is null
          or (new.propagation = 'seed' and l.role = 'from')
          or (new.propagation = 'clone' and l.role in ('mother', 'father')));
  return null;
end $$;
drop trigger if exists plants_propagation_links on public.plants;
create trigger plants_propagation_links after update of propagation on public.plants
  for each row when (old.propagation is distinct from new.propagation)
  execute function public.plants_propagation_links();

-- ---------- who may do what ----------
-- RLS on with no policies and no grants: the table is reached only through the functions below
alter table public.plant_links enable row level security;
revoke all on public.plant_links from anon;
revoke all on public.plant_links from authenticated;
-- the owner sets 「つないだ株は自分だけに表示する」 with the other fields (insert too: a new plant's sheet has it)
grant insert (lineage_hidden) on public.plants to authenticated;
grant update (lineage_hidden) on public.plants to authenticated;

-- ---------- set / answer ----------
-- The child's owner sets all three slots in one go. A slot's id = link to that plant, null = no link.
-- A slot whose plant is unchanged keeps its row (and the other owner's answer). Nothing is written unless
-- every slot passes. Answers {success:true, links:[{link_id, role, parent_id, state}]} or
-- {success:false, error:'not_found'|'not_owner'|'self'|'kind'|'other_name'|'loop', role:<slot or null>}.
create or replace function public.set_plant_links(p_plant_id bigint, p_from bigint default null,
                                                  p_mother bigint default null, p_father bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
  c public.plants%rowtype;
  r text;
  v_new bigint;
  v_cur bigint;
  v_err text;
begin
  if not (public.plants_open() or public.is_admin()) then
    return jsonb_build_object('success', false, 'error', 'not_found', 'role', null);
  end if;
  select * into c from public.plants where id = p_plant_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'not_found', 'role', null); end if;
  if v_me is null or c.user_id <> v_me then
    return jsonb_build_object('success', false, 'error', 'not_owner', 'role', null);
  end if;
  perform pg_advisory_xact_lock(hashtext('public.plant_links'));
  -- check every slot first
  foreach r in array array['from', 'mother', 'father'] loop
    v_new := case r when 'from' then p_from when 'mother' then p_mother else p_father end;
    continue when v_new is null;
    select parent_id into v_cur from public.plant_links where child_id = c.id and role = r;
    continue when v_cur is not distinct from v_new;
    v_err := public.plant_link_problem(c.id, v_new, r);
    if v_err is not null then return jsonb_build_object('success', false, 'error', v_err, 'role', r); end if;
  end loop;
  -- then write (the trigger checks again; its error is handed back the same way, with nothing written)
  begin
    foreach r in array array['from', 'mother', 'father'] loop
      v_new := case r when 'from' then p_from when 'mother' then p_mother else p_father end;
      v_cur := null;
      select parent_id into v_cur from public.plant_links where child_id = c.id and role = r;
      if v_new is null then
        delete from public.plant_links where child_id = c.id and role = r;
      elsif v_cur is null then
        insert into public.plant_links (child_id, parent_id, role, user_id) values (c.id, v_new, r, c.user_id);
      elsif v_cur <> v_new then
        update public.plant_links set parent_id = v_new where child_id = c.id and role = r;
      end if;
    end loop;
  exception when raise_exception then
    if sqlerrm like 'plant_link:%' then
      return jsonb_build_object('success', false, 'error', substr(sqlerrm, 12), 'role', r);
    end if;
    raise;
  end;
  return jsonb_build_object('success', true, 'links', coalesce((
    select jsonb_agg(jsonb_build_object('link_id', l.id, 'role', l.role, 'parent_id', l.parent_id, 'state', l.parent_state)
                     order by array_position(array['mother', 'father', 'from'], l.role))
      from public.plant_links l where l.child_id = c.id), '[]'::jsonb));
end $$;

-- The parent's owner answers a link to their plant: p_ok true = 認める (shown under the plant),
-- false = 載せない. Answers {success:true, state} or {success:false, error:'not_found'} (no such link, or the
-- parent is not the caller's).
create or replace function public.answer_plant_link(p_link_id bigint, p_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_state text := case when p_ok then 'ok' when not p_ok then 'no' end;
  v_id bigint;
begin
  if not (public.plants_open() or public.is_admin()) or v_me is null or v_state is null then
    return jsonb_build_object('success', false, 'error', 'not_found');
  end if;
  update public.plant_links l set parent_state = v_state
    from public.plants p
   where l.id = p_link_id and p.id = l.parent_id and p.user_id = v_me
  returning l.id into v_id;
  if v_id is null then return jsonb_build_object('success', false, 'error', 'not_found'); end if;
  return jsonb_build_object('success', true, 'state', v_state);
end $$;

-- ---------- reading ----------
-- A small card of one plant for the lineage block: present name, nickname, owner, cover.
-- Cover = the chosen one, else the newest dated photo, else the last added (same rule as list_plants).
-- Internal: called only from get_plant, which decides who may see which plant.
create or replace function public.plant_card(p_id bigint)
returns jsonb
language sql stable
set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', pl.id,
    'cultivar_name', coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name),
    'nickname', pl.nickname, 'visibility', pl.visibility, 'user_id', pl.user_id,
    'display_name', pr.display_name, 'username', pr.username, 'avatar_url', pr.avatar_url,
    'cover_path', (select coalesce(ph.storage_path, i.storage_path)
                     from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                    where ph.plant_id = pl.id
                    order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc
                    limit 1))
  from public.plants pl left join public.profiles pr on pr.id = pl.user_id
  where pl.id = p_id
$$;

-- get_plant as in phase 1 (every field kept), plus:
--   lineage_hidden
--   parents           [{link_id, role, state, card}] — parents the viewer may see (public, or the viewer's own).
--                     The owner also gets [{link_id, role, state, hidden:true}] for a parent that has since been
--                     made private. Visitors get [] when lineage_hidden is on.
--   children          [{link_id, role, state, card}] — plants linked under this one that the viewer may see, where
--                     the parent's owner said ok (or both are the same person's), and the child's owner has not hidden
--                     its lineage (unless the viewer is that owner). Visitors get [] when this plant's lineage_hidden is on.
--   pending_children  [{link_id, role, state, card}] — this plant's owner only: other people's public plants waiting
--                     for 認める / 載せない (not hidden ones). Others get [].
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
           and ch.user_id <> v.user_id and ch.visibility = 'public' and not ch.lineage_hidden), '[]'::jsonb) end
  ) into v_out;
  return v_out;
end $$;

-- ---------- function rights ----------
-- the internal helpers are not callable from the browser (plant_card would skip get_plant's visibility rules)
revoke all on function public.plant_link_problem(bigint, bigint, text) from public, anon, authenticated;
revoke all on function public.plant_card(bigint) from public, anon, authenticated;
revoke all on function public.plant_links_check() from public, anon, authenticated;
revoke all on function public.plants_propagation_links() from public, anon, authenticated;
revoke all on function public.set_plant_links(bigint, bigint, bigint, bigint) from public, anon;
revoke all on function public.answer_plant_link(bigint, boolean) from public, anon;
revoke all on function public.get_plant(bigint) from public;
grant execute on function public.set_plant_links(bigint, bigint, bigint, bigint) to authenticated;
grant execute on function public.answer_plant_link(bigint, boolean) to authenticated;
grant execute on function public.get_plant(bigint) to anon, authenticated;
