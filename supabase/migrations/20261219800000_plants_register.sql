-- 2026-12-19 「自分の株を登録」: one sheet to register one's own plant. NOT APPLIED. Runs after
-- 20261219100000 … 20261219700000 (same night, in that order). Safe to run twice.
--
-- Yuta 12-19: 「入力の形も簡単尚且つしっかり全体の図鑑に既存の同じ種があれば紐づける形で、なければ新規として作成。
-- 時間をかけて全体図鑑を構築。ユーザーは自分の株の投稿だけに集中できる形。」
--
--   1. register_plant: finds the 図鑑 name (or makes it, name only) and makes the person's plant in ONE step.
--      Before, the browser made the name first and the plant second: a failure in between left a name with no plant,
--      and two people (or two taps) typing the same new name at once could make it twice. Here the name is looked up
--      under a lock, the same however it is written (case, ‘’ “” quotes, × / x, spaces), through its other names
--      (aliases), and a synonym (tags synonym + synonym_of:<id>) hands the plant to the accepted name.
--      A new name is a row with the name only (no origin text): 原種 → type species; それ以外 → type clone with
--      parentage:unknown (house rule: 不明 is always Clone). Tags from_plant, quick_post, needs_kind: the admin's
--      「写真と名前だけの投稿」 list shows it, and the admin decides the real kind later (原種 / Hybrid / 不明 / Clone /
--      ネームド個体). No AI research starts from here (it costs; the admin can ask for it).
--   2. admin_relink_plant: the admin moves a plant chosen under the wrong name to another name.
--   3. admin_merge_cultivar: the admin folds a new name (needs_kind) into an existing one: its plants and photos
--      move there, the old spelling becomes one of that entry's other names (alias), and the new row goes.
--   plants_keep_owner (20261219100000) is redefined so that 2 and 3, and only they (admin, inside these functions),
--   may change a plant's name.
-- Same trial gate as the other plant files: plants_open() or is_admin().
--   4. (QA 12-19) register_plant takes a request key (a uuid the browser makes once per sheet): the same key from the
--      same person within an hour answers with the plant the first call made, so a retry after a lost answer never
--      makes a second plant. Kept in plant_register_requests (no access for the browser roles; rows older than a day
--      go on the next call).
-- Rollback: drop function public.register_plant(text, text, text, text, text, text, text);
--           drop table public.plant_register_requests;
--           drop function public.admin_relink_plant(bigint, bigint);
--           drop function public.admin_merge_cultivar(bigint, bigint);
--           drop function public.plant_name_key(text);
--           and run plants_keep_owner from 20261219100000_plants.sql again.

-- ---------- the same name, however it is written (case, width, quote marks, × / x, spaces) ----------
create or replace function public.plant_name_key(p text)
returns text language sql immutable set search_path to 'public' as $$
  -- quote marks are left out, so 'Dark Mama', "Dark Mama" and Dark Mama are one name
  select btrim(regexp_replace(regexp_replace(regexp_replace(
           lower(translate(normalize(coalesce(p, ''), NFKC), '‘’“”''"', '')),
           '\s*×\s*', ' × ', 'g'),
           '\s+x\s+', ' × ', 'g'),
           '\s+', ' ', 'g'))
$$;
revoke all on function public.plant_name_key(text) from public;
grant execute on function public.plant_name_key(text) to anon, authenticated;

-- ---------- a plant's name changes only through the admin functions below ----------
create or replace function public.plants_keep_owner()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_relink boolean := coalesce(current_setting('ao.plant_relink', true), '') = 'on' and public.is_admin();
begin
  -- (cultivar_id may only go to null: the entry was deleted, on delete set null; or the admin relinks it)
  if new.user_id is distinct from old.user_id or new.created_at is distinct from old.created_at
     or (not v_relink and ((new.cultivar_id is distinct from old.cultivar_id and new.cultivar_id is not null)
                           or new.cultivar_name is distinct from old.cultivar_name)) then
    raise exception 'plant owner and name cannot change';
  end if;
  -- the cover is one of this plant's own photos
  if new.cover_photo_id is not null and not exists (
    select 1 from public.plant_photos p where p.id = new.cover_photo_id and p.plant_id = new.id) then
    raise exception 'cover must be a photo of this plant';
  end if;
  return new;
end $$;
revoke all on function public.plants_keep_owner() from public, anon, authenticated;

-- ---------- the answers already given, by request key (4) ----------
create table if not exists public.plant_register_requests (
  user_id uuid not null,
  request_key text not null,
  plant_id bigint not null references public.plants(id) on delete cascade,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_key)
);
create index if not exists plant_register_requests_created_idx on public.plant_register_requests (created_at);
alter table public.plant_register_requests enable row level security;
revoke all on table public.plant_register_requests from public, anon, authenticated;

-- ---------- 1. register_plant ----------
-- (an earlier draft of this file had no request key: that signature goes, so one register_plant answers)
drop function if exists public.register_plant(text, text, text, text, text, text);
-- p_name: the name as the 図鑑 will show it, genus first ('Anthurium crystallinum', "Anthurium 'Dark Mama'",
--         'Anthurium crystallinum × magnificum'). p_kind: 'species' (原種) or 'other' (それ以外), used only when the
--         name is new. p_visibility: 'public' / 'private' (only a 実生 keeps private: 20261219700000).
-- p_request_key: optional, 16–64 of A-Z a-z 0-9 - (a uuid). The same key again (same person, within an hour) answers
--         with the first call's plant, plus repeat: true; nothing new is made.
-- Answers {success, plant_id, cultivar_id, cultivar_name, created_name} or {success:false, error}.
create or replace function public.register_plant(
  p_name text, p_kind text, p_nickname text default null, p_visibility text default 'public',
  p_propagation text default null, p_genus text default 'Anthurium', p_request_key text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_genus text := btrim(coalesce(p_genus, ''));
  v_name text := btrim(regexp_replace(translate(normalize(coalesce(p_name, ''), NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g'));
  v_body text;
  v_key text;
  v_id bigint;
  v_cname text;
  v_tags text[];
  v_private boolean;
  v_owner uuid;
  v_created boolean := false;
  v_plant bigint;
  v_acc bigint;
  v_key_in text := nullif(btrim(coalesce(p_request_key, '')), '');
  v_prev jsonb;
  v_res jsonb;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'error', 'login'); end if;
  if not (public.plants_open() or public.is_admin()) then return jsonb_build_object('success', false, 'error', 'closed'); end if;
  if public.is_suspended(v_uid) and not public.is_admin() then return jsonb_build_object('success', false, 'error', 'suspended'); end if;
  if v_key_in is not null and v_key_in !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('success', false, 'error', 'request_key'); end if;
  -- the same request again (an answer lost on the way, もう一度): the plant the first call made
  if v_key_in is not null then
    perform pg_advisory_xact_lock(hashtext('ao_plant_req:' || v_uid::text || ':' || v_key_in));
    delete from public.plant_register_requests where user_id = v_uid and created_at < now() - interval '1 day';
    select r.result into v_prev from public.plant_register_requests r
     where r.user_id = v_uid and r.request_key = v_key_in and r.created_at > now() - interval '1 hour';
    if v_prev is not null then return v_prev || jsonb_build_object('repeat', true); end if;
  end if;
  if v_genus !~ '^[A-Z][a-z]+$' then return jsonb_build_object('success', false, 'error', 'genus'); end if;
  if p_kind is null or p_kind not in ('species', 'other') then return jsonb_build_object('success', false, 'error', 'kind'); end if;
  if p_visibility is null or p_visibility not in ('public', 'private') then return jsonb_build_object('success', false, 'error', 'visibility'); end if;
  if p_propagation is not null and p_propagation not in ('seed', 'clone') then return jsonb_build_object('success', false, 'error', 'propagation'); end if;
  -- the genus is written once, in front
  if lower(v_name) like lower(v_genus) || ' %' then v_name := v_genus || substr(v_name, length(v_genus) + 1);
  else v_name := v_genus || ' ' || v_name; end if;
  v_body := btrim(substr(v_name, length(v_genus) + 2));
  -- a name the 図鑑 can show: letters, 2–120 characters, nothing that is a seedling record's or markup
  if length(v_body) < 2 or length(v_body) > 120 or v_body !~ '[A-Za-z]' or v_body ~ '[<>\[\]{}\\]' or v_body ~ '[[:cntrl:]]' then
    return jsonb_build_object('success', false, 'error', 'name');
  end if;
  v_key := public.plant_name_key(v_name);

  -- one new name at a time per spelling (two taps, two people)
  perform pg_advisory_xact_lock(hashtext('ao_plant_name:' || v_key));

  -- the entry already here: its own name, else one of its other names. Another person's private seedling is not
  -- told (it is skipped, as if it were not there).
  select c.id, c.cultivar_name, c.tags, coalesce(c.is_private, false), c.user_id
    into v_id, v_cname, v_tags, v_private, v_owner
    from public.cultivars c
   where c.genus = v_genus
     and (public.plant_name_key(c.cultivar_name) = v_key
          or exists (select 1 from unnest(coalesce(c.aliases, '{}'::text[])) a
                      where public.plant_name_key(case when a ~* ('^' || v_genus || ' ') then a else v_genus || ' ' || a end) = v_key))
     and not (coalesce(c.is_private, false) and c.user_id is distinct from v_uid)
   order by (public.plant_name_key(c.cultivar_name) = v_key) desc, c.id
   limit 1;

  -- a synonym hands the plant to its accepted name
  if v_id is not null and 'synonym' = any(coalesce(v_tags, '{}'::text[])) then
    select nullif(substr(t, 12), '')::bigint into v_acc
      from unnest(v_tags) t where t ~ '^synonym_of:[0-9]+$' limit 1;
    if v_acc is not null then
      select c.id, c.cultivar_name into v_acc, v_cname from public.cultivars c where c.id = v_acc;
      if v_acc is not null then v_id := v_acc; end if;
    end if;
  end if;

  if v_id is null then
    -- new names a day, per person (the admin is not counted)
    if not public.is_admin() and (select count(*) from public.cultivars c
                                   where c.user_id = v_uid and 'from_plant' = any(coalesce(c.tags, '{}'::text[]))
                                     and c.created_at > now() - interval '1 day') >= 20 then
      return jsonb_build_object('success', false, 'error', 'too_many');
    end if;
    -- a species name: no ×, and quote marks only after sp. / aff. / cf. (sp. "Peru")
    if p_kind = 'species' and (v_body ~ '×' or (v_body ~ '[''"]' and v_body !~* '(^|\s)(sp|aff|cf)\.')) then
      return jsonb_build_object('success', false, 'error', 'species_name');
    end if;
    begin
      insert into public.cultivars (genus, cultivar_name, type, origins, votes, ai_status, user_id, is_private, tags)
      values (v_genus, v_name, case when p_kind = 'species' then 'species' else 'clone' end, '[]'::jsonb, '{}'::json,
              case when p_kind = 'species' then 'completed' else null end, v_uid, false,
              case when p_kind = 'species' then array['from_plant', 'quick_post', 'needs_kind']
                   else array['parentage:unknown', 'from_plant', 'quick_post', 'needs_kind'] end)
      returning id, cultivar_name into v_id, v_cname;
    exception when unique_violation then
      -- the exact name is someone's record this person cannot see (a private one): nothing is made
      return jsonb_build_object('success', false, 'error', 'name_taken');
    end;
    v_created := true;
  end if;

  insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility, propagation, source_hidden)
  values (v_uid, v_id, v_cname, nullif(left(btrim(coalesce(p_nickname, '')), 40), ''), p_visibility, p_propagation, true)
  returning id into v_plant;

  v_res := jsonb_build_object('success', true, 'plant_id', v_plant, 'cultivar_id', v_id,
                             'cultivar_name', replace(v_cname, ' [Seedling]', ''), 'created_name', v_created);
  if v_key_in is not null then
    -- an older row under the same key (past the hour) is replaced
    insert into public.plant_register_requests (user_id, request_key, plant_id, result)
    values (v_uid, v_key_in, v_plant, v_res)
    on conflict (user_id, request_key) do update set plant_id = excluded.plant_id, result = excluded.result, created_at = now();
  end if;
  return v_res;
end $$;
revoke all on function public.register_plant(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.register_plant(text, text, text, text, text, text, text) to authenticated;

-- ---------- 2. admin_relink_plant ----------
create or replace function public.admin_relink_plant(p_plant_id bigint, p_cultivar_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.plants%rowtype;
  c public.cultivars%rowtype;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select * into v from public.plants where id = p_plant_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'plant_not_found'); end if;
  select * into c from public.cultivars where id = p_cultivar_id;
  if not found then return jsonb_build_object('success', false, 'error', 'name_not_found'); end if;
  -- someone else's private seedling record is not a name to hang another person's plant on
  if coalesce(c.is_private, false) and c.user_id is distinct from v.user_id then
    return jsonb_build_object('success', false, 'error', 'private_entry');
  end if;
  if v.cultivar_id is not distinct from c.id then return jsonb_build_object('success', true, 'cultivar_name', replace(c.cultivar_name, ' [Seedling]', ''), 'same', true); end if;
  perform set_config('ao.plant_relink', 'on', true);
  update public.plants set cultivar_id = c.id, cultivar_name = replace(c.cultivar_name, ' [Seedling]', '') where id = p_plant_id;
  perform set_config('ao.plant_relink', '', true);
  -- a Clone's source must carry the same name: links that no longer do go
  delete from public.plant_links l
   where l.role = 'from' and (l.child_id = p_plant_id or l.parent_id = p_plant_id)
     and exists (select 1 from public.plants a, public.plants b
                  where a.id = l.child_id and b.id = l.parent_id and a.cultivar_id is distinct from b.cultivar_id);
  perform public.admin_log('plant_relink', 'plant', p_plant_id::text,
    jsonb_build_object('owner', v.user_id, 'from', v.cultivar_name, 'from_id', v.cultivar_id, 'to', c.cultivar_name, 'to_id', c.id));
  return jsonb_build_object('success', true, 'cultivar_name', replace(c.cultivar_name, ' [Seedling]', ''));
end $$;
revoke all on function public.admin_relink_plant(bigint, bigint) from public, anon;
grant execute on function public.admin_relink_plant(bigint, bigint) to authenticated;

-- ---------- 3. admin_merge_cultivar ----------
-- Only a name still waiting for its kind (needs_kind, made by register_plant or a quick post) is folded in, so a
-- written record is never deleted this way (an entry with records is renamed or merged in the record editor).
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
  delete from public.cultivars where id = f.id;
  perform public.admin_log('cultivar_merge', 'cultivar', t.id::text,
    jsonb_build_object('from', f.cultivar_name, 'from_id', f.id, 'into', t.cultivar_name, 'plants', v_plants, 'photos', v_photos));
  return jsonb_build_object('success', true, 'into', t.cultivar_name, 'plants', v_plants, 'photos', v_photos, 'alias', nullif(v_alias, ''));
end $$;
revoke all on function public.admin_merge_cultivar(bigint, bigint) from public, anon;
grant execute on function public.admin_merge_cultivar(bigint, bigint) to authenticated;
