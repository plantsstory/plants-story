-- 2026-11-30 由来モデル（1人1件の説・検証なし）: /mnt/project-files/origin-model-2026-11-30/由来モデル_設計メモ.md §3, §6
--
-- What this changes
--   1. every record of an entry has its own id (uuid); a trigger gives one to any record that lacks it
--   2. can_add_to_entry(name): seedlings and private entries take records and photos only from their poster
--      (and admins); every other entry from anyone signed in
--   3. append_origin checks can_add_to_entry and returns the new record's id
--   4. append_ai_origin(cultivar_id, record): the AI's one record, server only (service role)
--   5. cast_origin_vote_by_id: a vote goes to a record by its id, once per person (toggle), not by a position
--   6. cultivars_write_guard: no "waiting for AI" placeholder any more
--   7. cultivar_images: a photo row only where can_add_to_entry allows it (restrictive, so no other policy opens it)
--   8. existing records get their ids, and the votes already cast move from a position to that id
-- What it does not change: the records themselves. Removing the verified copies is a separate script, run only after
-- the owner has seen the count (由来の整理_削除.sql).
begin;

-- ---------- 1. record ids ----------
create or replace function public.ensure_origin_ids(p_new jsonb, p_old jsonb default null)
returns jsonb
language plpgsql
volatile
set search_path to 'public'
as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_used text[] := '{}';
  o jsonb;
  v_id text;
  p jsonb;
begin
  if p_new is null or jsonb_typeof(p_new) <> 'array' then
    return p_new;
  end if;
  for o in select e from jsonb_array_elements(p_new) e loop
    if jsonb_typeof(o) = 'object' and not (o ? '_type') then
      v_id := o ->> 'id';
      if v_id is null or v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or v_id = any(v_used) then
        v_id := null;
        -- an edit that dropped the ids keeps the id of the same words it had before
        if p_old is not null and jsonb_typeof(p_old) = 'array' and coalesce(o ->> 'body', '') <> '' then
          for p in select e2 from jsonb_array_elements(p_old) e2 loop
            if jsonb_typeof(p) = 'object' and p ->> 'body' = o ->> 'body'
               and (p ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               and not ((p ->> 'id') = any(v_used)) then
              v_id := p ->> 'id';
              exit;
            end if;
          end loop;
        end if;
        if v_id is null then
          v_id := gen_random_uuid()::text;
        end if;
        o := o || jsonb_build_object('id', v_id);
      end if;
      v_used := v_used || v_id;
    end if;
    v_out := v_out || jsonb_build_array(o);
  end loop;
  return v_out;
end;
$$;
revoke all on function public.ensure_origin_ids(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.cultivars_origin_ids()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if TG_OP = 'UPDATE' then
    NEW.origins := public.ensure_origin_ids(NEW.origins, OLD.origins);
  else
    NEW.origins := public.ensure_origin_ids(NEW.origins, null);
  end if;
  return NEW;
end;
$$;
revoke all on function public.cultivars_origin_ids() from public, anon, authenticated;

-- named to run after every other before-trigger (they fire in name order), so the ids are the last word
drop trigger if exists cultivars_zz_origin_ids_trg on public.cultivars;
create trigger cultivars_zz_origin_ids_trg
  before insert or update of origins on public.cultivars
  for each row execute function public.cultivars_origin_ids();

-- ---------- 2. who may add to an entry ----------
-- 実生と非公開のページは、本人と管理者だけ。それ以外は、ログインしていれば誰でも足せる。
-- Photos are filed under the shown name (without ' [Seedling]'), so both names are looked at, and a seedling or a
-- private entry of someone else under either name closes it.
create or replace function public.can_add_to_entry(p_cultivar_name text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
    when auth.uid() is null then false
    when public.is_admin() then true
    else exists (
           select 1 from public.cultivars c
            where c.cultivar_name in (p_cultivar_name, p_cultivar_name || ' [Seedling]'))
         and not exists (
           select 1 from public.cultivars c
            where c.cultivar_name in (p_cultivar_name, p_cultivar_name || ' [Seedling]')
              and (c.type = 'seedling' or coalesce(c.is_private, false))
              and c.user_id is distinct from auth.uid())
  end
$$;
revoke all on function public.can_add_to_entry(text) from public, anon;
grant execute on function public.can_add_to_entry(text) to authenticated;

-- ---------- 3. append_origin: the one way a person adds a record ----------
create or replace function public.append_origin(p_cultivar_name text, p_origin jsonb, p_ip text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_id bigint;
  v_origins jsonb;
  v_recent int;
  v_clean jsonb;
  v_structured jsonb := null;
  v_formula jsonb := null;
  v_sources jsonb := null;
  v_citations jsonb := null;
  v_s jsonb;
  v_rec_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;

  if p_origin is null or jsonb_typeof(p_origin) <> 'object' then
    return jsonb_build_object('success', false, 'error', 'Invalid origin payload');
  end if;

  if not public.can_add_to_entry(p_cultivar_name) then
    return jsonb_build_object('success', false, 'error', 'Not allowed for this entry');
  end if;

  -- per-user rate limit: max 30 appends per hour
  select count(*) into v_recent
    from public.origin_append_log
   where user_id = auth.uid()
     and created_at > now() - interval '1 hour';
  if v_recent >= 30 then
    return jsonb_build_object('success', false, 'error', 'Rate limit exceeded');
  end if;

  select id, coalesce(origins, '[]'::jsonb)
    into v_id, v_origins
    from cultivars
   where cultivar_name = p_cultivar_name
   limit 1
   for update;

  if v_id is null then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;

  -- per-cultivar cap to prevent unbounded growth
  if jsonb_array_length(v_origins) >= 50 then
    return jsonb_build_object('success', false, 'error', 'Origin limit reached for this cultivar');
  end if;

  -- the record is rebuilt from a whitelist of keys; trust / source_type / author / votes / id come from here
  if jsonb_typeof(p_origin->'formula') = 'object' then
    v_formula := jsonb_build_object(
      'parentA', left(coalesce(p_origin->'formula'->>'parentA', ''), 200),
      'parentB', left(coalesce(p_origin->'formula'->>'parentB', ''), 200)
    );
  end if;

  if p_origin->>'_type' = 'formula' then
    if v_formula is null then
      return jsonb_build_object('success', false, 'error', 'Invalid formula payload');
    end if;
    v_clean := jsonb_build_object('_type', 'formula', 'formula', v_formula);
    v_rec_id := null;
  else
    v_s := p_origin->'structured';
    if jsonb_typeof(v_s) = 'object' then
      v_structured := jsonb_strip_nulls(jsonb_build_object(
        'origin_type', left(v_s->>'origin_type', 20),
        'notes', left(v_s->>'notes', 4000),
        'author_name', left(v_s->>'author_name', 300),
        'publication_year', case when jsonb_typeof(v_s->'publication_year') = 'number' then v_s->'publication_year' end,
        'collector', left(v_s->>'collector', 300),
        'collection_year', case when jsonb_typeof(v_s->'collection_year') = 'number' then v_s->'collection_year' end,
        'type_locality', left(v_s->>'type_locality', 500),
        'known_habitats', left(v_s->>'known_habitats', 1000),
        'namer', left(v_s->>'namer', 300),
        'naming_year', case when jsonb_typeof(v_s->'naming_year') = 'number' then v_s->'naming_year' end,
        'breeder', left(v_s->>'breeder', 300),
        'sowing_date', left(v_s->>'sowing_date', 50),
        'species_subcategory', left(v_s->>'species_subcategory', 20)
      ));
      if jsonb_typeof(v_s->'formula') = 'object' then
        v_structured := v_structured || jsonb_build_object('formula', jsonb_build_object(
          'parentA', left(coalesce(v_s->'formula'->>'parentA', ''), 200),
          'parentB', left(coalesce(v_s->'formula'->>'parentB', ''), 200)
        ));
      end if;
      if jsonb_typeof(v_s->'citation_links') = 'array' then
        select jsonb_agg(jsonb_build_object('url', left(elem->>'url', 500)))
          into v_citations
          from (
            select value as elem
              from jsonb_array_elements(v_s->'citation_links')
             limit 10
          ) c
         where elem->>'url' ~* '^https?://';
        if v_citations is not null then
          v_structured := v_structured || jsonb_build_object('citation_links', v_citations);
        end if;
      end if;
      if v_structured = '{}'::jsonb then
        v_structured := null;
      end if;
    end if;

    if jsonb_typeof(p_origin->'sources') = 'array' then
      select jsonb_agg(jsonb_build_object(
               'icon', left(coalesce(elem->>'icon', ''), 8),
               'text', left(coalesce(elem->>'text', ''), 500)
             ))
        into v_sources
        from (
          select value as elem
            from jsonb_array_elements(p_origin->'sources')
           limit 10
        ) srcs;
    end if;

    v_clean := jsonb_strip_nulls(jsonb_build_object(
      'id', v_rec_id,
      'trust', 25,
      'trustClass', 'trust--low',
      'body', left(coalesce(p_origin->>'body', ''), 4000),
      'structured', v_structured,
      'source_type', 'manual',
      'sources', v_sources,
      'author', jsonb_build_object(
        'isAI', false,
        'name', coalesce(nullif(left((select p.display_name from public.profiles p where p.id = auth.uid()), 100), ''), 'User'),
        'user_id', auth.uid(),
        'date', to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD')
      ),
      'votes', jsonb_build_object('agree', 0, 'disagree', 0),
      -- who wrote it (board 9): the person's words, or a line the site made from their fields
      'body_generated', case when (p_origin->>'body_generated') = 'true' then true end,
      'provenance', case when (p_origin->>'body_generated') = 'true' then 'generated' else 'contributor' end
    ));
  end if;

  update cultivars
     set origins = v_origins || jsonb_build_array(v_clean),
         origin_added_ip = left(p_ip, 64)
   where id = v_id;

  insert into public.origin_append_log (user_id, cultivar_id)
  values (auth.uid(), v_id);

  -- opportunistic cleanup of old rate-limit rows
  delete from public.origin_append_log
   where created_at < now() - interval '2 days';

  return jsonb_build_object('success', true, 'id', v_id, 'origin_id', v_rec_id);
end;
$function$;
revoke all on function public.append_origin(text, jsonb, text) from public, anon;
grant execute on function public.append_origin(text, jsonb, text) to authenticated;

-- ---------- 4. the AI's one record (research-origin only) ----------
create or replace function public.append_ai_origin(p_cultivar_id bigint, p_origin jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_origins jsonb;
  v_clean jsonb;
  v_rec_id uuid := gen_random_uuid();
  v_trust numeric;
begin
  if p_origin is null or jsonb_typeof(p_origin) <> 'object' or p_origin ? '_type' then
    return jsonb_build_object('success', false, 'error', 'Invalid origin payload');
  end if;

  select coalesce(origins, '[]'::jsonb) into v_origins
    from public.cultivars where id = p_cultivar_id for update;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;
  if jsonb_typeof(v_origins) <> 'array' then
    v_origins := '[]'::jsonb;
  end if;
  if jsonb_array_length(v_origins) >= 50 then
    return jsonb_build_object('success', false, 'error', 'Origin limit reached for this cultivar');
  end if;

  v_trust := case when jsonb_typeof(p_origin->'trust') = 'number' then greatest(0, least(98, (p_origin->>'trust')::numeric)) else 30 end;

  -- what the function sends, with who wrote it, the id and a fresh vote count set here; no verification, no translation
  v_clean := (p_origin - 'id' - 'author' - 'provenance' - 'votes' - 'verification' - 'tr' - 'base_trust' - 'verified')
    || jsonb_build_object(
         'id', v_rec_id,
         'trust', round(v_trust),
         'author', jsonb_build_object('isAI', true, 'name', 'AI',
                     'date', to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD')),
         'provenance', 'ai',
         'votes', jsonb_build_object('agree', 0, 'disagree', 0));

  update public.cultivars
     set origins = v_origins || jsonb_build_array(v_clean)
   where id = p_cultivar_id;

  return jsonb_build_object('success', true, 'origin_id', v_rec_id);
end;
$function$;
revoke all on function public.append_ai_origin(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.append_ai_origin(bigint, jsonb) to service_role;

-- ---------- 5. votes by record id ----------
alter table public.origin_votes add column if not exists origin_id uuid;
alter table public.origin_votes alter column origin_idx drop not null;
create unique index if not exists origin_votes_name_origin_user_key
  on public.origin_votes (cultivar_name, origin_id, user_id) where origin_id is not null;
-- a vote is cast only through the function below (a row written by hand would let a person take others' votes away)
drop policy if exists "Authenticated users can vote" on public.origin_votes;
drop policy if exists "Users can update own vote" on public.origin_votes;
drop policy if exists "Users can delete own vote" on public.origin_votes;
revoke insert, update, delete on public.origin_votes from authenticated, anon;

create or replace function public.cast_origin_vote_by_id(p_cultivar_name text, p_origin_id uuid, p_vote_type text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
 set statement_timeout to '10s'
as $function$
declare
  v_cid bigint;
  v_origins jsonb;
  v_verified timestamptz;
  v_idx int;
  v_origin jsonb;
  v_prev text;
  v_user_vote text;
  v_agree int;
  v_disagree int;
  v_base_trust numeric;
  v_total int;
  v_new_trust int;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  if p_vote_type not in ('agree', 'disagree') or p_origin_id is null then
    return jsonb_build_object('success', false, 'error', 'Invalid vote');
  end if;

  select id, origins, verified_at into v_cid, v_origins, v_verified
    from public.cultivars
   where cultivar_name = p_cultivar_name
   for update;
  if v_cid is null or jsonb_typeof(v_origins) <> 'array' then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;

  select (t.ord - 1)::int into v_idx
    from jsonb_array_elements(v_origins) with ordinality as t(o, ord)
   where jsonb_typeof(t.o) = 'object' and t.o ->> 'id' = p_origin_id::text
   limit 1;
  if v_idx is null then
    return jsonb_build_object('success', false, 'error', 'Record not found');
  end if;

  v_origin := v_origins -> v_idx;
  v_agree := coalesce((v_origin -> 'votes' ->> 'agree')::int, 0);
  v_disagree := coalesce((v_origin -> 'votes' ->> 'disagree')::int, 0);

  select vote_type into v_prev from public.origin_votes
   where cultivar_name = p_cultivar_name and origin_id = p_origin_id and user_id = auth.uid();

  -- the same vote again takes it back; the other one moves it; a first vote adds it
  if v_prev = p_vote_type then
    delete from public.origin_votes
     where cultivar_name = p_cultivar_name and origin_id = p_origin_id and user_id = auth.uid();
    v_user_vote := null;
  elsif v_prev is not null then
    update public.origin_votes set vote_type = p_vote_type, created_at = now()
     where cultivar_name = p_cultivar_name and origin_id = p_origin_id and user_id = auth.uid();
    v_user_vote := p_vote_type;
  else
    insert into public.origin_votes (cultivar_name, origin_id, user_id, vote_type)
    values (p_cultivar_name, p_origin_id, auth.uid(), p_vote_type);
    v_user_vote := p_vote_type;
  end if;

  if v_prev = 'agree' then v_agree := greatest(0, v_agree - 1); end if;
  if v_prev = 'disagree' then v_disagree := greatest(0, v_disagree - 1); end if;
  if v_user_vote = 'agree' then v_agree := v_agree + 1; end if;
  if v_user_vote = 'disagree' then v_disagree := v_disagree + 1; end if;

  if v_origin -> 'base_trust' is null then
    v_base_trust := coalesce((v_origin ->> 'trust')::numeric, 50);
    v_origin := jsonb_set(v_origin, '{base_trust}', to_jsonb(v_base_trust));
  else
    v_base_trust := (v_origin ->> 'base_trust')::numeric;
  end if;
  v_origin := jsonb_set(v_origin, '{votes}', jsonb_build_object('agree', v_agree, 'disagree', v_disagree));
  v_total := v_agree + v_disagree;

  if v_verified is not null then
    -- verified: the trust stays where the admin left it
    v_new_trust := coalesce((v_origin ->> 'trust')::int, round(v_base_trust)::int);
    if v_disagree - v_agree >= 3 and v_total >= 5 then
      update public.cultivars set verification_note = '[要再確認] ' || regexp_replace(coalesce(verification_note, ''), '^\[要再確認\] ', '')
       where id = v_cid and coalesce(verification_note, '') not like '[要再確認]%';
    end if;
  else
    v_new_trust := greatest(5, least(98, round(v_base_trust + ((v_agree - v_disagree) / (v_total + 5.0)) * 25.0)));
  end if;
  v_origin := jsonb_set(v_origin, '{trust}', to_jsonb(v_new_trust));
  v_origins := jsonb_set(v_origins, array[v_idx::text], v_origin);

  update public.cultivars set origins = v_origins where id = v_cid;

  return jsonb_build_object(
    'success', true,
    'user_vote', v_user_vote,
    'new_agree', v_agree,
    'new_disagree', v_disagree,
    'new_trust', v_new_trust,
    'base_trust', v_base_trust
  );
end;
$function$;
revoke all on function public.cast_origin_vote_by_id(text, uuid, text) from public, anon;
grant execute on function public.cast_origin_vote_by_id(text, uuid, text) to authenticated;

-- ---------- 6. the write guard without the "waiting for AI" placeholder ----------
create or replace function public.cultivars_write_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  -- only requests from the site (anon / signed-in users) are checked; admins, the service role
  -- (deploy, edge functions) and the SQL editor pass unchanged
  if v_role not in ('anon', 'authenticated') or public.is_admin() then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    -- a new record always belongs to the person who sends it, and is never born verified
    NEW.user_id := auth.uid();
    NEW.verified_at := null;
    NEW.verified_by := null;
    NEW.verification_note := null;
    -- a new record's origins are the poster's own words: not AI, no source tier, no votes yet,
    -- trust no higher than the site's own forms give (50). The AI adds its own record later, from the server.
    if jsonb_typeof(NEW.origins) = 'array' then
      NEW.origins := (
        select coalesce(jsonb_agg(
          case
            when jsonb_typeof(o) <> 'object' or o ? '_type' then o
            else
              (o - 'verification' - 'tr' - 'provenance')
              || jsonb_build_object(
                   'source_type', 'manual',
                   'source_tier', null,
                   'verified', false,
                   'votes', jsonb_build_object('agree', 0, 'disagree', 0),
                   'author', (case when jsonb_typeof(o -> 'author') = 'object' then o -> 'author' else '{}'::jsonb end)
                             || jsonb_build_object('isAI', false),
                   'provenance', case when (o ->> 'body_generated') = 'true' then 'generated' else 'contributor' end)
              || case
                   when jsonb_typeof(o -> 'trust') = 'number' and (o ->> 'trust')::numeric between 0 and 50 then '{}'::jsonb
                   when jsonb_typeof(o -> 'trust') = 'number' and (o ->> 'trust')::numeric > 50 then jsonb_build_object('trust', 50, 'trustClass', 'trust--mid')
                   else jsonb_build_object('trust', 30, 'trustClass', 'trust--low')
                 end
          end
          order by ord), '[]'::jsonb)
        from jsonb_array_elements(NEW.origins) with ordinality as t(o, ord)
        -- the old "waiting for AI" placeholder (from a page still open with the old site) is not kept
        where not (jsonb_typeof(o) = 'object' and not (o ? '_type')
                   and (o ->> 'body') in ('AIによる由来情報の生成待ちです', 'Awaiting AI-generated origin information'))
      );
    elsif NEW.origins is not null then
      NEW.origins := '[]'::jsonb;
    end if;
  else
    -- owner (or the site's RPCs acting for a user) may edit a record, but not hand it to someone
    -- else or mark it verified; verification goes through set_verified (admin only)
    NEW.user_id := OLD.user_id;
    NEW.verified_at := OLD.verified_at;
    NEW.verified_by := OLD.verified_by;
    NEW.verification_note := OLD.verification_note;
    -- a translation is the owner's: each record keeps the approved one it had for the same words, and nothing else
    if NEW.origins is distinct from OLD.origins and jsonb_typeof(NEW.origins) = 'array' then
      NEW.origins := (
        select coalesce(jsonb_agg(
          case
            when jsonb_typeof(n) <> 'object' then n
            else (n - 'tr') || coalesce((
              select jsonb_build_object('tr', p -> 'tr')
                from jsonb_array_elements(coalesce(OLD.origins, '[]'::jsonb)) p
               where jsonb_typeof(p) = 'object' and p ? 'tr' and p ->> 'body' = n ->> 'body'
               limit 1), '{}'::jsonb)
          end
          order by ord), '[]'::jsonb)
        from jsonb_array_elements(NEW.origins) with ordinality as t(n, ord)
      );
    end if;
  end if;
  return NEW;
end;
$$;
revoke all on function public.cultivars_write_guard() from public, anon, authenticated;

-- ---------- 7. photos only where a record may be added ----------
-- restrictive: it is ANDed with every other insert/update policy, so a later permissive policy cannot open it again
drop policy if exists "Photos only where allowed" on public.cultivar_images;
create policy "Photos only where allowed" on public.cultivar_images
  as restrictive for insert to authenticated
  with check (public.can_add_to_entry(cultivar_name));
drop policy if exists "Photos move only where allowed" on public.cultivar_images;
create policy "Photos move only where allowed" on public.cultivar_images
  as restrictive for update to authenticated
  with check (public.can_add_to_entry(cultivar_name));

-- ---------- 8. existing records: ids, and the votes already cast ----------
-- quietly (no history line, no translation or post-check queue): only ids are added, no words change.
-- changed_at moves, so every visitor's copy of the list picks the ids up.
set local session_replication_role = replica;
update public.cultivars c
   set origins = public.ensure_origin_ids(c.origins, null),
       changed_at = now()
 where jsonb_typeof(c.origins) = 'array'
   and exists (select 1 from jsonb_array_elements(c.origins) o
                where jsonb_typeof(o) = 'object' and not (o ? '_type') and not (o ? 'id'));
set local session_replication_role = origin;

-- a vote stored by position moves to the record that was at that position
update public.origin_votes v
   set origin_id = (c.origins -> v.origin_idx ->> 'id')::uuid
  from public.cultivars c
 where v.origin_id is null
   and v.origin_idx is not null
   and c.cultivar_name = v.cultivar_name
   and jsonb_typeof(c.origins) = 'array'
   and v.origin_idx between 0 and jsonb_array_length(c.origins) - 1
   and (c.origins -> v.origin_idx ->> 'id') is not null
   and not exists (select 1 from public.origin_votes w
                    where w.cultivar_name = v.cultivar_name and w.user_id = v.user_id
                      and w.origin_id = (c.origins -> v.origin_idx ->> 'id')::uuid);

commit;

-- ---------- check (read only) ----------
-- select count(*) filter (where o ? 'id') as with_id, count(*) filter (where not (o ? 'id')) as without_id
--   from public.cultivars c, jsonb_array_elements(c.origins) o
--  where jsonb_typeof(c.origins) = 'array' and jsonb_typeof(o) = 'object' and not (o ? '_type');
