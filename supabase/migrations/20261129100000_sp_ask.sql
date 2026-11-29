-- 2026-11-29 (Yuta): 「教えてほしい株」 for sp. entries, and the rename fix.
--
-- 1. 名前なし (sp. 表記で買った株): a nameless sp. gets a site-wide serial, "Anthurium sp. #12". The page asks
--    claim_sp_number() for the next number at the moment of posting; numbers that were claimed but not used are
--    simply skipped.
-- 2. 教えてほしい株に載せる: only an sp. entry (type species, name with " sp."; not an individual) can carry a
--    question. ask_topics holds what the poster wants to know: name (流通名・学名) / origin (産地) /
--    source (入手元・流通の経緯) / other (+ ask_other, free text). Set through set_cultivar_ask() by the poster
--    or the admin, when posting and from 編集.
-- 3. ask_comments: one comment box on such an entry. Anyone can read; a signed-in person can write through
--    add_ask_comment() (limits: 3 a minute, 20 a day, 300 an hour site-wide); the writer can delete their own;
--    the admin can hide or delete one, and a 受付簿 entry can name one. 報告 on a comment goes into the existing 報告 (deletion_requests, target_type
--    'comment'). Comments are written to the post log, and a stopped account cannot write (the existing triggers).
-- 4. Rename fix: update_with_edit_key_hash changed only the cultivars row, so after a rename the photos
--    (cultivar_images.cultivar_name), the individuals ("<name> 'code'"), favourites and origin votes stayed on the
--    old name and fell off the page. Now they move with it, and the old name is kept as an alias so a search
--    for it still finds the page. When an sp. with a question is renamed to a non-sp. name, the question is
--    closed (ask_closed_at / ask_closed_from) and the comments stay on the page.
--
-- Not applied by this branch. Apply in the Supabase SQL editor before the page changes go live; the page reads
-- the new columns and table separately, so the site keeps working (without the new parts) until then.
begin;

-- ---------- 1. columns ----------
alter table public.cultivars
  add column if not exists ask_topics text[],
  add column if not exists ask_other text,
  add column if not exists ask_closed_at timestamptz,
  add column if not exists ask_closed_from text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cultivars_ask_topics_chk') then
    alter table public.cultivars add constraint cultivars_ask_topics_chk
      check (ask_topics is null or (cardinality(ask_topics) between 1 and 4
             and ask_topics <@ array['name', 'origin', 'source', 'other']::text[]));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cultivars_ask_other_chk') then
    alter table public.cultivars add constraint cultivars_ask_other_chk
      check (ask_other is null or char_length(ask_other) <= 200);
  end if;
end $$;
create index if not exists cultivars_ask_open_idx on public.cultivars (created_at desc)
  where ask_topics is not null and ask_closed_at is null;

comment on column public.cultivars.ask_topics is '教えてほしい株: what the poster of an sp. entry wants to know (name/origin/source/other)';
comment on column public.cultivars.ask_other is '教えてほしい株: the poster''s own question (その他)';
comment on column public.cultivars.ask_closed_at is 'set when an sp. entry with a question was renamed to a non-sp. name';
comment on column public.cultivars.ask_closed_from is 'the sp. name it had before that rename';

-- an sp. name: "Genus sp." with or without what follows (a locality, "#12")
create or replace function public.is_sp_name(p_name text)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select coalesce(p_name ~ '^[A-Z][A-Za-z-]* sp\.( |$)', false)
$$;

-- ---------- 2. the serial for 名前なし ----------
create sequence if not exists public.sp_serial_seq;
-- start after the highest "sp. #N" already in the archive
select setval('public.sp_serial_seq',
              greatest(coalesce((select max((substring(cultivar_name from ' sp\. #([0-9]{1,9})$'))::bigint)
                                   from public.cultivars where cultivar_name ~ ' sp\. #[0-9]{1,9}$'), 0), 1),
              coalesce((select true from public.cultivars where cultivar_name ~ ' sp\. #[0-9]{1,9}$' limit 1), false));
revoke all on sequence public.sp_serial_seq from public, anon, authenticated;

create or replace function public.claim_sp_number()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '5s'
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  if public.is_suspended(auth.uid()) and not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'このアカウントは利用を停止しているため、投稿や編集はできません。');
  end if;
  return jsonb_build_object('success', true, 'number', nextval('public.sp_serial_seq'));
end;
$$;
revoke all on function public.claim_sp_number() from public, anon;
grant execute on function public.claim_sp_number() to authenticated;

-- ---------- 3. the question ----------
create or replace function public.set_cultivar_ask(p_cultivar_id bigint, p_topics text[], p_other text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_row cultivars%rowtype;
  v_topics text[];
  v_other text := nullif(btrim(coalesce(p_other, '')), '');
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  select * into v_row from cultivars where id = p_cultivar_id;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;
  if not ((v_row.user_id is not null and v_row.user_id = auth.uid()) or public.is_admin()) then
    return jsonb_build_object('success', false, 'error', 'Permission denied');
  end if;

  select array_agg(distinct t order by t) into v_topics
    from unnest(coalesce(p_topics, '{}'::text[])) t
   where t in ('name', 'origin', 'source', 'other');
  if v_topics is not null and not ('other' = any(v_topics)) then v_other := null; end if;
  if v_topics is not null and v_topics = array['other'] and v_other is null then
    return jsonb_build_object('success', false, 'error', '「その他」の内容を書いてください');
  end if;

  -- a question goes only on an sp. entry (not on an individual); turning it off is always allowed
  if v_topics is not null and not (v_row.type = 'species' and public.is_sp_name(v_row.cultivar_name)
                                   and not ('individual' = any(coalesce(v_row.tags, '{}'::text[])))) then
    return jsonb_build_object('success', false, 'error', '質問は sp. の株にだけ載せられます');
  end if;

  update cultivars set
    ask_topics = v_topics,
    ask_other = left(v_other, 200),
    ask_closed_at = case when v_topics is null then ask_closed_at else null end,
    ask_closed_from = case when v_topics is null then ask_closed_from else null end
  where id = p_cultivar_id;
  return jsonb_build_object('success', true, 'id', p_cultivar_id);
end;
$$;
revoke all on function public.set_cultivar_ask(bigint, text[], text) from public, anon;
grant execute on function public.set_cultivar_ask(bigint, text[], text) to authenticated;

-- ---------- 4. comments ----------
create table if not exists public.ask_comments (
  id bigserial primary key,
  cultivar_id bigint not null references public.cultivars(id) on delete cascade,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  hidden boolean not null default false,
  hidden_at timestamptz,
  hidden_by uuid
);
create index if not exists ask_comments_cultivar_idx on public.ask_comments (cultivar_id, created_at);
create index if not exists ask_comments_user_idx on public.ask_comments (user_id, created_at desc);
create index if not exists ask_comments_created_idx on public.ask_comments (created_at desc);
alter table public.ask_comments enable row level security;
revoke all on public.ask_comments from public, anon, authenticated;
revoke all on sequence public.ask_comments_id_seq from public, anon, authenticated;
grant select on public.ask_comments to anon, authenticated;
grant delete on public.ask_comments to authenticated;

drop policy if exists "ask_comments read" on public.ask_comments;
create policy "ask_comments read" on public.ask_comments for select
  using (public.is_admin()
         or (not hidden and exists (select 1 from public.cultivars c where c.id = cultivar_id and c.is_private = false)));
drop policy if exists "ask_comments own delete" on public.ask_comments;
create policy "ask_comments own delete" on public.ask_comments for delete
  using (user_id = auth.uid() or public.is_admin());
-- no insert/update policy: comments are written through add_ask_comment, hidden through admin_hide_ask_comment

create or replace function public.add_ask_comment(p_cultivar_id bigint, p_body text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_n int;
  v_id bigint;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then
    return jsonb_build_object('success', false, 'error', 'コメントは 1〜1000 字で書いてください');
  end if;
  if not exists (select 1 from cultivars c where c.id = p_cultivar_id and c.is_private = false
                   and c.ask_topics is not null and c.ask_closed_at is null) then
    return jsonb_build_object('success', false, 'error', 'この株にはコメントできません');
  end if;
  select count(*) into v_n from ask_comments where user_id = v_uid and created_at > now() - interval '1 minute';
  if v_n >= 3 then
    return jsonb_build_object('success', false, 'error', '短時間に送信が多すぎます。少し時間をおいてお試しください');
  end if;
  select count(*) into v_n from ask_comments where user_id = v_uid and created_at > now() - interval '1 day';
  if v_n >= 20 and not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'コメントは 1 日 20 件までです');
  end if;
  select count(*) into v_n from ask_comments where created_at > now() - interval '1 hour';
  if v_n >= 300 then
    return jsonb_build_object('success', false, 'error', '短時間に送信が多すぎます。時間をおいてお試しください');
  end if;
  -- the suspension trigger on the table refuses a stopped account
  insert into ask_comments (cultivar_id, user_id, body) values (p_cultivar_id, v_uid, v_body) returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
revoke all on function public.add_ask_comment(bigint, text) from public, anon;
grant execute on function public.add_ask_comment(bigint, text) to authenticated;

create or replace function public.admin_hide_ask_comment(p_id bigint, p_hidden boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Permission denied');
  end if;
  update ask_comments set hidden = coalesce(p_hidden, true),
         hidden_at = case when coalesce(p_hidden, true) then now() end,
         hidden_by = case when coalesce(p_hidden, true) then auth.uid() end
   where id = p_id;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Comment not found');
  end if;
  perform public.admin_log(case when coalesce(p_hidden, true) then 'comment_hide' else 'comment_show' end, 'comment', p_id::text, null);
  return jsonb_build_object('success', true, 'id', p_id);
end;
$$;
revoke all on function public.admin_hide_ask_comment(bigint, boolean) from public, anon;
grant execute on function public.admin_hide_ask_comment(bigint, boolean) to authenticated;

drop trigger if exists a_block_suspended_trg on public.ask_comments;
create trigger a_block_suspended_trg before insert or update on public.ask_comments
  for each row execute function public.block_suspended_writer();

-- the post log: the same function, with comments added ('comment')
create or replace function public.post_log_write()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_row jsonb;
  v_old jsonb;
  v_type text;
  v_action text;
  v_changed text[];
  v_snap jsonb;
  v_headers json;
  v_ip text;
  v_ua text;
  v_email text;
  v_label text;
  v_owner text;
  k text;
begin
  -- no person (service role, cron, migrations): nothing to log
  if v_uid is null then
    return null;
  end if;

  v_type := case TG_TABLE_NAME when 'cultivars' then 'cultivar' when 'cultivar_images' then 'image'
                               when 'ask_comments' then 'comment' else 'profile' end;
  if TG_OP = 'DELETE' then
    v_row := to_jsonb(OLD); v_action := 'delete'; v_snap := v_row;
  elsif TG_OP = 'INSERT' then
    v_row := to_jsonb(NEW); v_action := 'create';
    if v_type = 'comment' then v_snap := v_row; end if;   -- a comment's words as posted
  else
    v_row := to_jsonb(NEW); v_old := to_jsonb(OLD); v_action := 'edit';
    select array_agg(key order by key) into v_changed
      from jsonb_each(v_row) n
     where n.key not in ('updated_at', 'changed_at')
       and n.value is distinct from (v_old -> n.key);
    if v_changed is null then
      return null;                    -- only a timestamp moved
    end if;
    -- the new values of the small fields (origins have their own full history in origin_history)
    v_snap := '{}'::jsonb;
    foreach k in array v_changed loop
      if k <> 'origins' and length(coalesce((v_row -> k)::text, '')) <= 2000 then
        v_snap := v_snap || jsonb_build_object(k, v_row -> k);
      end if;
    end loop;
  end if;

  begin
    v_headers := current_setting('request.headers', true)::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := nullif(trim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_ua := left(nullif(v_headers ->> 'user-agent', ''), 300);
  select u.email into v_email from auth.users u where u.id = v_uid;

  v_label := left(coalesce(
    case v_type
      when 'cultivar' then v_row ->> 'cultivar_name'
      when 'image' then coalesce(v_row ->> 'cultivar_name', '') || ' / ' || coalesce(v_row ->> 'storage_path', '')
      when 'comment' then coalesce((select c.cultivar_name from public.cultivars c where c.id = (v_row ->> 'cultivar_id')::bigint), '#' || (v_row ->> 'cultivar_id'))
                          || ' / ' || left(coalesce(v_row ->> 'body', ''), 120)
      else coalesce(nullif(v_row ->> 'display_name', ''), v_row ->> 'username')
    end, ''), 300);
  v_owner := case when v_type = 'profile' then v_row ->> 'id' else v_row ->> 'user_id' end;

  insert into public.post_log (item_type, item_id, item_label, action, actor_id, actor_email, owner_id, ip, user_agent, changed, snapshot)
  values (v_type, v_row ->> 'id', v_label, v_action, v_uid, v_email,
          case when v_owner ~ '^[0-9a-f-]{36}$' then v_owner::uuid end,
          left(v_ip, 64), v_ua, v_changed, v_snap);
  return null;
exception when others then
  -- the log must never stop someone from posting
  raise warning 'post_log_write: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.post_log_write() from public, anon, authenticated;

drop trigger if exists ask_comments_post_log_trg on public.ask_comments;
create trigger ask_comments_post_log_trg after insert or update or delete on public.ask_comments
  for each row execute function public.post_log_write();

-- ---------- 5. 報告 on a comment ----------
create or replace function public.submit_deletion_request(
  p_target_type text, p_target_id text, p_target_name text default null,
  p_reason text default null, p_reason_detail text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_id bigint;
  v_uid uuid := auth.uid();
  v_n int;
begin
  if p_target_type is null or p_target_type not in ('cultivar', 'image', 'profile', 'comment')
     or p_target_id is null or length(p_target_id) = 0 or length(p_target_id) > 100 then
    return jsonb_build_object('success', false, 'error', '送信内容が正しくありません');
  end if;
  -- the same item already has an open request from the last day: no second row
  select id into v_id from deletion_requests
   where target_type = p_target_type and target_id = p_target_id
     and resolved_at is null and created_at > now() - interval '1 day'
   order by id desc limit 1;
  if v_id is not null then
    return jsonb_build_object('success', true, 'id', v_id);
  end if;
  if v_uid is not null then
    select count(*) into v_n from deletion_requests where user_id = v_uid and created_at > now() - interval '1 hour';
    if v_n >= 10 then
      return jsonb_build_object('success', false, 'error', '短時間に送信が多すぎます。時間をおいてお試しください');
    end if;
  end if;
  select count(*) into v_n from deletion_requests where created_at > now() - interval '1 hour';
  if v_n >= 50 then
    return jsonb_build_object('success', false, 'error', '短時間に送信が多すぎます。時間をおいてお試しください');
  end if;

  insert into deletion_requests (target_type, target_id, target_name, reason, reason_detail, user_id)
  values (p_target_type, p_target_id, left(p_target_name, 300), left(p_reason, 50), left(p_reason_detail, 2000), v_uid)
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

-- ---------- 6. rename fix ----------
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
revoke all on function public.update_with_edit_key_hash(text, text, text, text, jsonb) from public, anon;
grant execute on function public.update_with_edit_key_hash(text, text, text, text, jsonb) to authenticated;

-- ---------- 5. the admin and comments (11-29, Yuta: 「4つ足して」) ----------
-- delete a comment outright (the post log keeps what it said, 180 days or while held)
create or replace function public.admin_delete_ask_comment(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v ask_comments%rowtype;
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Permission denied');
  end if;
  delete from ask_comments where id = p_id returning * into v;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Comment not found');
  end if;
  perform public.admin_log('delete', 'comment', p_id::text,
    jsonb_build_object('cultivar_id', v.cultivar_id, 'user_id', v.user_id, 'body', left(v.body, 200)));
  return jsonb_build_object('success', true, 'id', p_id);
end;
$$;
revoke all on function public.admin_delete_ask_comment(bigint) from public, anon;
grant execute on function public.admin_delete_ask_comment(bigint) to authenticated;

-- 受付簿 (admin_cases) can name a comment, and its writer is found from it
alter table public.admin_cases drop constraint if exists admin_cases_item;
alter table public.admin_cases add constraint admin_cases_item
  check (item_type is null or item_type in ('cultivar', 'image', 'profile', 'comment'));

create or replace function public.admin_item_poster(p_item_type text, p_item_id text)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v uuid;
begin
  if p_item_type = 'cultivar' then
    select c.user_id into v from public.cultivars c where c.id::text = p_item_id;
  elsif p_item_type = 'image' then
    select i.user_id into v from public.cultivar_images i where i.id::text = p_item_id;
  elsif p_item_type = 'profile' then
    select p.id into v from public.profiles p where p.id::text = p_item_id;
  elsif p_item_type = 'comment' then
    select a.user_id into v from public.ask_comments a where a.id::text = p_item_id;
  end if;
  if v is null and p_item_type is not null then
    select l.owner_id into v from public.post_log l
     where l.item_type = p_item_type and l.item_id = p_item_id and l.owner_id is not null
     order by l.at asc limit 1;
  end if;
  return v;
end;
$$;

commit;

-- ---------- check (read only) ----------
-- select column_name from information_schema.columns where table_name = 'cultivars' and column_name like 'ask_%';
-- select tgname from pg_trigger where tgrelid = 'public.ask_comments'::regclass;
-- select last_value, is_called from public.sp_serial_seq;
-- select proname from pg_proc where proname in ('claim_sp_number', 'set_cultivar_ask', 'add_ask_comment', 'admin_hide_ask_comment', 'admin_delete_ask_comment', 'is_sp_name');
