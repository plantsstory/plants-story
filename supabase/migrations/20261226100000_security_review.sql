-- 2026-12-26 security review (owner asked for a check): what a signed-in person could do by calling the database
-- directly, past the site's own screens. The site's screens send nothing that is refused here.
begin;

-- ---------- 0. the four functions replaced below are the ones this file was written from; else stop, nothing applied ----------
do $$
declare v text;
begin
  select string_agg(e.n || ':' || coalesce(p.oid::regprocedure::text, 'missing'), ', ') into v
    from (values
    ('update_with_edit_key_hash', '7bae7f640accd67058e2f0393c3b263c', '6e04d776a20331c3d245fac6ec32ccd1'),
    ('delete_with_edit_key_hash', '5f035d12bd3bd414ca933979127bc69e', 'cfb35a7658ed2350f1f3c7e605cfa718'),
    ('my_export', '6f38d598229f9972faf2a0f305da3c91', '439e4e815d1d025b4fbd41909ad0b994'),
    ('log_client_error', '7a1adaacabcd6a05bb1f4d4b98ffa2e5', '140d5a69a8f0ddd3f1f2e7886d292071')) e(n, was, becomes)
    left join pg_proc p on p.proname = e.n and p.pronamespace = 'public'::regnamespace
   where p.oid is null or md5(regexp_replace(p.prosrc, '[ \t\r\n]+', '', 'g')) not in (e.was, e.becomes);
  if v is not null then raise exception 'not the expected definition, nothing was changed: %', v; end if;
end $$;

-- ---------- 1. votes: the old function counted every call, with no limit per person ----------
-- the site votes through cast_origin_vote_by_id (one vote each, 11-30)
revoke execute on function public.cast_origin_vote(text, integer, text) from public, anon, authenticated;

-- ---------- 2. the plant names' table is written through the site's functions only ----------
-- restrictive: ANDed with every other policy, whatever its name. The functions run as the table's owner and pass.
drop policy if exists "Direct insert: admin only" on public.cultivars;
create policy "Direct insert: admin only" on public.cultivars as restrictive for insert to anon, authenticated with check (public.is_admin());
drop policy if exists "Direct update: admin only" on public.cultivars;
create policy "Direct update: admin only" on public.cultivars as restrictive for update to anon, authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Direct delete: admin only" on public.cultivars;
create policy "Direct delete: admin only" on public.cultivars as restrictive for delete to anon, authenticated using (public.is_admin());

-- ---------- 3. a new entry: limits, and nothing written in another person's name ----------
-- runs after cultivars_write_guard_trg (alphabetical order) and before the record ids are given (cultivars_zz_…)
create or replace function public.cultivars_new_entry_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if coalesce(auth.jwt() ->> 'role', '') not in ('anon', 'authenticated') or public.is_admin() then return NEW; end if;
  if (select count(*) from public.cultivars c where c.user_id = v_uid and c.created_at > now() - interval '1 day') >= 60 then
    raise exception '1日に登録できる数の上限です。明日またお試しください。' using errcode = 'P0001';
  end if;
  if length(coalesce(NEW.cultivar_name, '')) > 200 or length(coalesce(NEW.genus, '')) > 60
     or pg_column_size(NEW.origins) > 60000 or octet_length(coalesce(NEW.origins, '[]'::jsonb)::text) > 60000
     or cardinality(coalesce(NEW.aliases, '{}'::text[])) > 30 or cardinality(coalesce(NEW.tags, '{}'::text[])) > 30
     or length(array_to_string(NEW.aliases, '')) > 4000 or length(array_to_string(NEW.tags, '')) > 2000
     or length(coalesce(NEW.parent_a_text, '')) > 300 or length(coalesce(NEW.parent_b_text, '')) > 300
     or length(coalesce(NEW.locality, '')) > 500 then
    raise exception '文字数が多すぎます。短くしてお試しください。' using errcode = 'P0001';
  end if;
  NEW.created_at := now();
  -- the site decides which name is a synonym of which
  NEW.tags := (select array_agg(t order by o) from unnest(NEW.tags) with ordinality u(t, o) where t !~* '^synonym');
  -- a parent that is someone else's private record is not linked (its name must not come back through this entry)
  if exists (select 1 from public.cultivars p where p.id = NEW.parent_a_id and coalesce(p.is_private, false) and p.user_id is distinct from v_uid) then NEW.parent_a_id := null; end if;
  if exists (select 1 from public.cultivars p where p.id = NEW.parent_b_id and coalesce(p.is_private, false) and p.user_id is distinct from v_uid) then NEW.parent_b_id := null; end if;
  -- the writer of the records is the person who sends them: the name is theirs or the site's plain 'User'
  if jsonb_typeof(NEW.origins) = 'array' then
    -- an item with _type is the cross formula and nothing else (a record under another _type would pass every check)
    NEW.origins := (select coalesce(jsonb_agg(case when o ? '_type' then jsonb_build_object('_type', 'formula', 'formula', o -> 'formula')
        else o || jsonb_build_object('author', public.own_author(o -> 'author', v_uid)) end order by ord), '[]'::jsonb)
      from jsonb_array_elements(NEW.origins) with ordinality e(o, ord)
     where jsonb_typeof(o) = 'object' and (not (o ? '_type') or o ->> '_type' = 'formula'));
  end if;
  return NEW;
end;
$$;

create or replace function public.own_author(p_author jsonb, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'isAI', false,
    'name', case when coalesce(p_author ->> 'name', 'User') = 'User' then 'User'
                 else coalesce(nullif(left((select p.display_name from public.profiles p where p.id = p_uid), 100), ''), 'User') end,
    'user_id', case when p_author ->> 'user_id' = p_uid::text then p_uid end,
    'date', left(p_author ->> 'date', 10)))
$$;
revoke all on function public.own_author(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.cultivars_new_entry_guard() from public, anon, authenticated;
drop trigger if exists cultivars_zb_new_entry_guard_trg on public.cultivars;
create trigger cultivars_zb_new_entry_guard_trg before insert on public.cultivars
  for each row execute function public.cultivars_new_entry_guard();

-- ---------- 4. editing one's own entry: the fields and one's own words, not who wrote it or how sure it is ----------
create or replace function public.origin_of_others(o jsonb, p_uid uuid)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select coalesce(o -> 'author' ->> 'official', '') = 'true' or coalesce(o ->> 'provenance', '') = 'official'
      or coalesce((o -> 'author' ->> 'user_id') <> p_uid::text, false)
$$;
revoke all on function public.origin_of_others(jsonb, uuid) from public, anon, authenticated;

-- p_old: the records as they are; p_new: what the edit form sends
create or replace function public.owner_edit_origins(p_old jsonb, p_new jsonb, p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  k constant text[] := array['id', 'trust', 'trustClass', 'base_trust', 'votes', 'source_type', 'source_tier', 'verified',
                             'verification', 'provenance', 'author', 'tr', 'body_generated', 'needs_recheck'];
  v_old jsonb := case when jsonb_typeof(p_old) = 'array' then p_old else '[]'::jsonb end;
  v_out jsonb := '[]'::jsonb;
  v_used int[] := '{}';
  n jsonb; o jsonb; i int; v_kept jsonb;
begin
  if p_new is null then return null; end if;
  if jsonb_typeof(p_new) <> 'array' then return v_old; end if;
  for n in select e from jsonb_array_elements(p_new) with ordinality t(e, ord) order by ord loop
    if jsonb_typeof(n) <> 'object' then continue; end if;
    if n ? '_type' then   -- the cross formula and nothing else
      if n ->> '_type' = 'formula' then v_out := v_out || jsonb_build_array(jsonb_build_object('_type', 'formula', 'formula', n -> 'formula')); end if;
      continue;
    end if;
    o := null; i := null;
    -- the record it was: by its id, else (a page still open from before the ids) by its words
    select e, ord::int into o, i from jsonb_array_elements(v_old) with ordinality t(e, ord)
     where not (e ? '_type') and not (ord::int = any(v_used))
       and ((n ? 'id' and e ->> 'id' = n ->> 'id') or (not (n ? 'id') and e ->> 'body' is not distinct from n ->> 'body'))
     order by ord limit 1;
    if i is null then
      -- a new record, as when an entry is made
      v_out := v_out || jsonb_build_array((n - 'id' - 'verification' - 'tr' - 'provenance' - 'base_trust' - 'needs_recheck') || jsonb_build_object(
        'source_type', 'manual', 'source_tier', null, 'verified', false,
        'votes', jsonb_build_object('agree', 0, 'disagree', 0),
        'author', public.own_author(n -> 'author', p_uid),
        'provenance', case when (n ->> 'body_generated') = 'true' then 'generated' else 'contributor' end)
        || case when jsonb_typeof(n -> 'trust') = 'number' and (n ->> 'trust')::numeric between 0 and 50 then '{}'::jsonb
                else jsonb_build_object('trust', 30, 'trustClass', 'trust--low') end);
      continue;
    end if;
    v_used := v_used || i;
    -- a record of 運営 or of another person stays whole: words, fields and sources
    if public.origin_of_others(o, p_uid) then v_out := v_out || jsonb_build_array(o); continue; end if;
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_kept from jsonb_each(o) where key = any(k);
    n := (n - k) || v_kept;
    -- words that the AI or a database wrote stay as they are (an empty or generated line follows the fields)
    if coalesce(o ->> 'body', '') <> '' and coalesce(o ->> 'body_generated', '') <> 'true' and coalesce(o -> 'author' ->> 'isAI', '') = 'true' then
      n := n || jsonb_build_object('body', o -> 'body');
      if o ? 'body_en' then n := n || jsonb_build_object('body_en', o -> 'body_en'); else n := n - 'body_en'; end if;
    end if;
    v_out := v_out || jsonb_build_array(n);
  end loop;
  -- another person's record cannot be left out
  select v_out || coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into v_out
    from jsonb_array_elements(v_old) with ordinality t(e, ord)
   where not (e ? '_type') and not (ord::int = any(v_used))
     and public.origin_of_others(e, p_uid);
  return v_out;
end;
$$;
revoke all on function public.owner_edit_origins(jsonb, jsonb, uuid) from public, anon, authenticated;

-- the function of 11-29 with that step and the lengths added; nothing else is changed
create or replace function public.update_with_edit_key_hash(
  p_cultivar_name text,
  p_new_cultivar_name text default null,
  p_new_genus text default null,
  p_new_type text default null,
  p_origins jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_row cultivars%rowtype;
  v_caller uuid := auth.uid();
  v_new text := nullif(btrim(coalesce(p_new_cultivar_name, '')), '');
  v_renamed boolean;
  v_old_g text;
  v_new_g text;
  ch record;
  v_child_new text;
begin
  if v_caller is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;

  select * into v_row from cultivars where cultivar_name = p_cultivar_name limit 1;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;

  -- Allow update if: owner or admin
  if not ((v_row.user_id is not null and v_caller = v_row.user_id) or public.is_admin()) then
    return jsonb_build_object('success', false, 'error', 'Permission denied');
  end if;

  -- 12-26: a person's own edit keeps who wrote each record, its source, its votes and its trust
  if not public.is_admin() then
    if length(coalesce(v_new, '')) > 200 or length(coalesce(p_new_genus, '')) > 60 or octet_length(coalesce(p_origins::text, '')) > 60000 then
      return jsonb_build_object('success', false, 'error', '文字数が多すぎます。短くしてお試しください。');
    end if;
    if p_origins is not null then p_origins := public.owner_edit_origins(v_row.origins, p_origins, v_caller); end if;
  end if;

  v_renamed := v_new is not null and v_new <> v_row.cultivar_name;
  if v_renamed and exists (select 1 from cultivars where cultivar_name = v_new and id <> v_row.id) then
    return jsonb_build_object('success', false, 'error', 'この名前はもう収録されています');
  end if;

  update cultivars set
    cultivar_name = coalesce(v_new, cultivar_name),
    genus = coalesce(p_new_genus, genus),
    type = coalesce(p_new_type, type),
    origins = coalesce(p_origins, origins),
    -- the old name stays findable
    aliases = case when v_renamed and not (v_row.cultivar_name = any(coalesce(aliases, '{}'::text[])))
                   then array_append(coalesce(aliases, '{}'::text[]), v_row.cultivar_name) else aliases end,
    -- an sp. with a question that now has a real name: the question is answered, the comments stay
    ask_closed_at = case when v_renamed and ask_topics is not null and ask_closed_at is null
                              and public.is_sp_name(v_row.cultivar_name) and not public.is_sp_name(v_new)
                         then now() else ask_closed_at end,
    ask_closed_from = case when v_renamed and ask_topics is not null and ask_closed_at is null
                                and public.is_sp_name(v_row.cultivar_name) and not public.is_sp_name(v_new)
                           then v_row.cultivar_name else ask_closed_from end,
    updated_at = now()
  where id = v_row.id;

  if v_renamed then
    -- photos are stored under the name without " [Seedling]"
    v_old_g := replace(v_row.cultivar_name, ' [Seedling]', '');
    v_new_g := replace(v_new, ' [Seedling]', '');
    update cultivar_images set cultivar_name = v_new_g, cultivar_id = coalesce(cultivar_id, v_row.id)
     where cultivar_name = v_old_g and (cultivar_id is null or cultivar_id = v_row.id);
    update cultivar_images set cultivar_name = v_new_g where cultivar_id = v_row.id and cultivar_name <> v_new_g;
    update favorites f set cultivar_name = v_new
     where f.cultivar_name = v_row.cultivar_name
       and not exists (select 1 from favorites g where g.user_id = f.user_id and g.cultivar_name = v_new);
    update origin_votes v set cultivar_name = v_new
     where v.cultivar_name = v_row.cultivar_name
       and not exists (select 1 from origin_votes w where w.cultivar_name = v_new and w.origin_idx = v.origin_idx and w.user_id = v.user_id);

    -- individuals: "<old name> 'code'" -> "<new name> 'code'", with their photos
    for ch in select id, cultivar_name from cultivars
               where selected_from_id = v_row.id and left(cultivar_name, length(v_row.cultivar_name) + 1) = v_row.cultivar_name || ' '
    loop
      v_child_new := v_new || substr(ch.cultivar_name, length(v_row.cultivar_name) + 1);
      continue when exists (select 1 from cultivars where cultivar_name = v_child_new and id <> ch.id);
      update cultivars set cultivar_name = v_child_new, genus = coalesce(p_new_genus, genus),
             aliases = case when ch.cultivar_name = any(coalesce(aliases, '{}'::text[])) then aliases
                            else array_append(coalesce(aliases, '{}'::text[]), ch.cultivar_name) end,
             updated_at = now()
       where id = ch.id;
      update cultivar_images set cultivar_name = v_child_new, cultivar_id = coalesce(cultivar_id, ch.id)
       where cultivar_name = ch.cultivar_name and (cultivar_id is null or cultivar_id = ch.id);
      update favorites f set cultivar_name = v_child_new
       where f.cultivar_name = ch.cultivar_name
         and not exists (select 1 from favorites g where g.user_id = f.user_id and g.cultivar_name = v_child_new);
    end loop;
  end if;

  return jsonb_build_object('success', true, 'id', v_row.id, 'renamed', v_renamed);
end;
$$;

-- ---------- 5. deleting one's own entry: not when others have added to it ----------
create or replace function public.delete_with_edit_key_hash(p_cultivar_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  c public.cultivars%rowtype;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'error', 'Authentication required'); end if;
  select * into c from public.cultivars where id = p_cultivar_id for update;
  if not found then return jsonb_build_object('success', false, 'error', 'Cultivar not found'); end if;
  if not public.is_admin() then
    if c.user_id is null or c.user_id <> v_uid then return jsonb_build_object('success', false, 'error', 'Permission denied'); end if;
    if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.origins) = 'array' then c.origins else '[]'::jsonb end) o
                where not (o ? '_type') and public.origin_of_others(o, v_uid))
       or exists (select 1 from public.cultivar_images i where (i.user_id is distinct from v_uid or coalesce(i.as_official, false))
                   and (i.cultivar_id = c.id or i.cultivar_name in (c.cultivar_name, replace(c.cultivar_name, ' [Seedling]', ''))))
       or exists (select 1 from public.plants p where p.cultivar_id = c.id and p.user_id is distinct from v_uid)
       or exists (select 1 from public.ask_comments a where a.cultivar_id = c.id and a.user_id is distinct from v_uid)
       or exists (select 1 from public.grow_wishes w where w.cultivar_id = c.id and w.user_id is distinct from v_uid)
       or exists (select 1 from public.species_traits s where s.cultivar_id = c.id)
       or exists (select 1 from public.name_meanings m where m.cultivar_id = c.id)
       or exists (select 1 from public.cultivars x where x.user_id is distinct from v_uid
                   and (x.parent_a_id = c.id or x.parent_b_id = c.id or x.selected_from_id = c.id)) then
      return jsonb_build_object('success', false, 'error', 'ほかの人の記録・写真・株があるため、ここからは削除できません。お問い合わせからご連絡ください。');
    end if;
  end if;
  delete from public.cultivars where id = c.id;
  return jsonb_build_object('success', true, 'id', c.id);
end;
$$;
revoke all on function public.delete_with_edit_key_hash(bigint) from public, anon;
grant execute on function public.delete_with_edit_key_hash(bigint) to authenticated;

-- ---------- 6. the CSV of one's own things: a parent that is someone else's private record is not named ----------
create or replace function public.my_export()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  return jsonb_build_object(
    'success', true,
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
        'name', c.cultivar_name, 'type', c.type, 'private', coalesce(c.is_private, false),
        'parent_a', coalesce(c.parent_a_text, (select p.cultivar_name from cultivars p where p.id = c.parent_a_id
                                                          and (not coalesce(p.is_private, false) or p.user_id = v_uid))),
        'parent_b', coalesce(c.parent_b_text, (select p.cultivar_name from cultivars p where p.id = c.parent_b_id
                                                          and (not coalesce(p.is_private, false) or p.user_id = v_uid))),
        'sowing_date', (select o->'structured'->>'sowing_date' from jsonb_array_elements(coalesce(c.origins, '[]'::jsonb)) o
                         where o->'structured'->>'sowing_date' is not null limit 1),
        'breeder', (select coalesce(o->'structured'->>'breeder', o->>'discoverer_or_breeder') from jsonb_array_elements(coalesce(c.origins, '[]'::jsonb)) o
                     where coalesce(o->'structured'->>'breeder', o->>'discoverer_or_breeder') is not null limit 1),
        'body', (select string_agg(o->>'body', ' / ') from jsonb_array_elements(coalesce(c.origins, '[]'::jsonb)) o
                  where coalesce(o->>'_type', '') <> 'formula' and o->>'body' is not null),
        'created_at', c.created_at) order by c.created_at)
      from cultivars c where c.user_id = v_uid), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object(
        'name', i.cultivar_name, 'taken_on', i.taken_on, 'caption', i.caption, 'credit', i.credit,
        'link', i.link_url, 'path', i.storage_path, 'created_at', i.created_at) order by i.cultivar_name, i.taken_on nulls last, i.created_at)
      from cultivar_images i where i.user_id = v_uid), '[]'::jsonb)
  );
end;
$$;

-- ---------- 7. photo rows: the date, the votes and the file are the site's to say ----------
create or replace function public.own_photo_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from storage.objects o
    where o.bucket_id = case when p_path like 'pv:%' then 'private-images' else 'gallery-images' end
      and o.name = case when p_path like 'pv:%' then substr(p_path, 4) else p_path end
      and o.owner_id = auth.uid()::text)
$$;
revoke all on function public.own_photo_file(text) from public, anon;
grant execute on function public.own_photo_file(text) to authenticated;

-- if the files cannot be read here, every photo post would be refused: stop, and nothing of this file is applied
do $$
begin
  if exists (select 1 from public.cultivar_images) and not exists (select 1 from storage.objects where bucket_id = 'gallery-images' and owner_id is not null) then
    raise exception 'storage.objects cannot be read here: nothing was changed';
  end if;
end $$;

-- security invoker on purpose: current_user is the visitor's role only for a direct write, not inside the site's functions
create or replace function public.cultivar_images_direct_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_admin() then return NEW; end if;
  if TG_OP = 'INSERT' then
    NEW.created_at := now();
    NEW.real_votes := 0;
    NEW.fake_votes := 0;
    if not public.own_photo_file(NEW.storage_path) then
      raise exception '写真のファイルを確かめられませんでした。もう一度お試しください。' using errcode = 'P0001';
    end if;
  else
    NEW.created_at := OLD.created_at;
    NEW.real_votes := OLD.real_votes;
    NEW.fake_votes := OLD.fake_votes;
    NEW.storage_path := OLD.storage_path;
  end if;
  if length(coalesce(NEW.caption, '')) > 2000 or length(coalesce(NEW.credit, '')) > 200 or length(coalesce(NEW.cultivar_name, '')) > 200 then
    raise exception '文字数が多すぎます。短くしてお試しください。' using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;
drop trigger if exists cultivar_images_direct_guard_trg on public.cultivar_images;
create trigger cultivar_images_direct_guard_trg before insert or update on public.cultivar_images
  for each row execute function public.cultivar_images_direct_guard();

-- ---------- 8. the error log cannot fill the database (500 MB): shorter lines, 100 an hour, 500 a day ----------
create or replace function public.log_client_error(
  p_message text, p_source text default null, p_lineno integer default null, p_colno integer default null,
  p_stack text default null, p_url text default null, p_user_agent text default null)
returns void
language plpgsql
security definer
set statement_timeout to '10s'
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_message is null then return; end if;
  if v_uid is not null and (select count(*) from error_logs where user_id = v_uid and created_at > now() - interval '1 hour') >= 30 then return; end if;
  if (select count(*) from error_logs where created_at > now() - interval '1 hour') >= 100 then return; end if;
  if (select count(*) from error_logs where created_at > now() - interval '1 day') >= 500 then return; end if;
  insert into error_logs (message, source, lineno, colno, stack, url, user_agent, user_id)
  values (left(p_message, 1000), left(p_source, 300), p_lineno, p_colno, left(p_stack, 3000), left(p_url, 500), left(p_user_agent, 300), v_uid);
end;
$$;

-- ---------- 9. tables nobody writes directly: the permission itself is taken away (the row rules refused already) ----------
revoke insert, update, delete, truncate on public.error_logs, public.deletion_requests, public.favorites, public.subscriptions,
  public.articles, public.genera, public.tool_genres, public.affiliates, public.nurseries, public.research_requests, public.ai_usage_log from anon;
revoke insert, update, truncate on public.error_logs from authenticated;
revoke insert, delete, truncate on public.deletion_requests from authenticated;   -- reports go through submit_deletion_request
revoke insert, update, delete, truncate on public.subscriptions, public.ai_usage_log from authenticated;
revoke insert, update, truncate on public.favorites from authenticated;            -- the site keeps favorites in the browser
alter table public.favorites drop constraint if exists favorites_name_length;
alter table public.favorites add constraint favorites_name_length check (length(cultivar_name) <= 250) not valid;

-- ---------- 10. three small functions without a fixed search path (the advisor's note) ----------
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('cultivars_touch_changed_at', 'origin_is_person', 'origin_needs_translation') loop
    execute format('alter function %s set search_path to ''public''', r.f);
  end loop;
end $$;

-- ---------- 11. try it as a signed-in person, then take the trial back; if any step fails, nothing of this file stays ----------
do $$
declare
  v_uid uuid; v_file text; v_id bigint; v_img record; r jsonb; o jsonb;
  k constant text := 'Anthurium zz trial 20261226';
  v_step text := 'start';
begin
  select ob.owner_id::uuid, ob.name into v_uid, v_file
    from storage.objects ob join auth.users u on u.id::text = ob.owner_id
   where ob.bucket_id = 'gallery-images' order by ob.created_at desc limit 1;
  if v_uid is null then raise notice 'no photo file yet: the trial is skipped'; return; end if;
  begin
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_uid::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    execute 'set local role authenticated';
    v_step := 'insert';
    r := public.insert_with_edit_key_hash('Anthurium', k, 'clone',
      '[{"body":"trial","trust":30,"source_type":"manual","sources":[],"structured":{},"author":{"isAI":false,"name":"User"},"votes":{"agree":0,"disagree":0}}]'::jsonb,
      null, null, false, '{"tags":["quick_post"]}'::jsonb);
    if (r ->> 'success') is distinct from 'true' then raise exception '%', r; end if;
    v_id := (r ->> 'id')::bigint;
    v_step := 'edit';
    select c.origins into o from public.cultivars c where c.id = v_id;
    r := public.update_with_edit_key_hash(k, null, null, 'clone', jsonb_set(jsonb_set(o, '{0,trust}', '98'), '{0,body}', '"trial 2"'));
    if (r ->> 'success') is distinct from 'true' then raise exception '%', r; end if;
    select c.origins into o from public.cultivars c where c.id = v_id;
    if o -> 0 ->> 'body' <> 'trial 2' or o -> 0 ->> 'trust' <> '30' then raise exception 'record: %', o; end if;
    v_step := 'direct edit is refused';
    update public.cultivars set locality = 'x' where id = v_id;
    if found then raise exception 'it was not refused'; end if;
    v_step := 'photo';
    insert into public.cultivar_images (cultivar_name, storage_path, user_id, real_votes) values (k, v_file, v_uid, 99) returning * into v_img;
    if v_img.real_votes <> 0 then raise exception 'votes'; end if;
    update public.cultivar_images set caption = 'trial', display_order = 2 where id = v_img.id;
    if not found then raise exception 'photo edit'; end if;
    delete from public.cultivar_images where id = v_img.id;
    if not found then raise exception 'photo delete'; end if;
    v_step := 'export';
    if public.my_export() is null then raise exception 'empty'; end if;
    v_step := 'error log';
    perform public.log_client_error('trial');
    v_step := 'delete';
    r := public.delete_with_edit_key_hash(v_id);
    if (r ->> 'success') is distinct from 'true' then raise exception '%', r; end if;
    raise exception 'trial finished' using errcode = 'AO001';
  exception
    when sqlstate 'AO001' then null;   -- all steps passed; everything the trial wrote is gone again
    when others then raise exception 'trial failed at "%": % (nothing was changed)', v_step, sqlerrm;
  end;
end $$;

commit;
