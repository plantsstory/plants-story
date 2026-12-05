-- 2026-12-05 運営として載せる由来の説 (Yuta: 「由来も運営で載せたい」「運営が載せる時はadminから載せる仕組みに」).
--
-- What this adds
--   1. append_official_origin: the admin screen's 「運営として載せる → 由来の説」. An admin puts up, as 運営, a story
--      they heard from a plant's owner (or anyone who knows it), with that person's permission. The record is a
--      person's record like any other (trust 25, votes, sorted by trust, one record each; several 運営 records on one
--      name are fine), and its author says who told it:
--        author = {isAI:false, official:true, name:'運営', teller, teller_instagram, posted_by, date}
--      The site shows 「話してくれた人: <teller> @<Instagram> · 許可を得て掲載 [運営]」 in place of the writer's name.
--      author.user_id is not set, so the record is not counted as the admin's own (はれ) anywhere.
--   2. photo_permissions keeps the permission for these too: kind 'origin', origin_id, and the first words of the
--      record (excerpt), so the record still says what it was after the record is taken down.
--   3. revoke_official_origin: 「外してほしいと言われた」 for a story. The record and its votes go; the permission
--      row stays with the day and a note.
--   4. cultivars_official_origin_guard: only an admin can make a record 運営. A signed-in member's write keeps an
--      existing 運営 record's author as it was, and any other record loses the 運営 keys (official, teller,
--      teller_instagram, posted_by) and a writer's name 「運営」.
--
-- Run once in the Supabase SQL editor, after 20261205120000_official_photos.sql. Running it again changes nothing.

-- ---------- 1. the permission record for stories ----------
alter table public.photo_permissions add column if not exists kind text not null default 'photo';
alter table public.photo_permissions drop constraint if exists photo_permissions_kind_check;
alter table public.photo_permissions add constraint photo_permissions_kind_check check (kind in ('photo', 'origin'));
alter table public.photo_permissions add column if not exists origin_id uuid;
alter table public.photo_permissions add column if not exists excerpt text;
alter table public.photo_permissions drop constraint if exists photo_permissions_excerpt_len;
alter table public.photo_permissions add constraint photo_permissions_excerpt_len check (excerpt is null or length(excerpt) <= 200);
create index if not exists photo_permissions_origin_idx on public.photo_permissions (origin_id);

-- ---------- 2. only an admin makes a record 運営 ----------
create or replace function public.cultivars_official_origin_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
  v_old jsonb := '[]'::jsonb;
begin
  -- admins, the service role (deploy, edge functions) and the SQL editor pass unchanged
  if v_role not in ('anon', 'authenticated') or public.is_admin() then
    return NEW;
  end if;
  if jsonb_typeof(NEW.origins) <> 'array' then
    return NEW;
  end if;
  if TG_OP = 'UPDATE' and jsonb_typeof(OLD.origins) = 'array' then
    v_old := OLD.origins;
  end if;
  NEW.origins := (
    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(n) <> 'object' or jsonb_typeof(n -> 'author') <> 'object' then n
        -- a 運営 record that was there keeps its author as it was (votes and the rest still change as usual)
        when x.o is not null then jsonb_set(n, '{author}', x.o -> 'author')
        when (n -> 'author') ?| array['official', 'teller', 'teller_instagram', 'posted_by'] or (n -> 'author' ->> 'name') = '運営' then
          jsonb_set(n, '{author}', (n -> 'author') - 'official' - 'teller' - 'teller_instagram' - 'posted_by'
                                   - (case when (n -> 'author' ->> 'name') = '運営' then 'name' else '' end))
        else n
      end
      order by t.ord), '[]'::jsonb)
    from jsonb_array_elements(NEW.origins) with ordinality as t(n, ord)
    left join lateral (
      select o from jsonb_array_elements(v_old) o
       where jsonb_typeof(o) = 'object' and (o -> 'author' ->> 'official') = 'true'
         and jsonb_typeof(t.n) = 'object' and t.n ? 'id' and o ->> 'id' = t.n ->> 'id'
       limit 1
    ) x(o) on true
  );
  return NEW;
end;
$$;
revoke all on function public.cultivars_official_origin_guard() from public, anon, authenticated;

drop trigger if exists cultivars_official_origin_guard_trg on public.cultivars;
create trigger cultivars_official_origin_guard_trg
  before insert or update of origins on public.cultivars
  for each row execute function public.cultivars_official_origin_guard();

-- ---------- 3. put a story up as 運営 (admins only) ----------
create or replace function public.append_official_origin(
  p_cultivar_name text,
  p_body text,
  p_teller text,
  p_teller_instagram text default null,
  p_granted_on date default null,
  p_granted_via text default null,
  p_scope text default null,
  p_evidence_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id bigint;
  v_type text;
  v_name text;
  v_origins jsonb;
  v_body text := btrim(coalesce(p_body, ''));
  v_teller text := btrim(coalesce(p_teller, ''));
  v_ig text := nullif(btrim(coalesce(p_teller_instagram, '')), '');
  v_rec_id uuid := gen_random_uuid();
  v_perm_id bigint;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Admins only');
  end if;
  if length(v_body) = 0 or length(v_body) > 4000 then
    return jsonb_build_object('success', false, 'error', 'The story must be 1 to 4000 characters');
  end if;
  if length(v_teller) = 0 or length(v_teller) > 80 then
    return jsonb_build_object('success', false, 'error', 'The teller''s name must be 1 to 80 characters');
  end if;
  if v_ig is not null and v_ig !~ '^[A-Za-z0-9._]{1,30}$' then
    return jsonb_build_object('success', false, 'error', 'Invalid Instagram name');
  end if;

  select id, type, cultivar_name, coalesce(origins, '[]'::jsonb)
    into v_id, v_type, v_name, v_origins
    from public.cultivars
   where cultivar_name = p_cultivar_name
   limit 1
   for update;
  if v_id is null then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;
  -- a seedling's records are its grower's own notes
  if v_type = 'seedling' or v_name like '% [Seedling]' then
    return jsonb_build_object('success', false, 'error', 'Not for seedlings');
  end if;
  if jsonb_typeof(v_origins) <> 'array' then
    v_origins := '[]'::jsonb;
  end if;
  if jsonb_array_length(v_origins) >= 50 then
    return jsonb_build_object('success', false, 'error', 'Origin limit reached for this cultivar');
  end if;

  update public.cultivars
     set origins = v_origins || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
           'id', v_rec_id,
           'trust', 25,
           'trustClass', 'trust--low',
           'body', v_body,
           'source_type', 'manual',
           'author', jsonb_build_object(
             'isAI', false,
             'official', true,
             'name', '運営',
             'teller', v_teller,
             'teller_instagram', v_ig,
             'posted_by', auth.uid(),
             'date', to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD')
           ),
           'votes', jsonb_build_object('agree', 0, 'disagree', 0),
           'provenance', 'official'
         )))
   where id = v_id;

  insert into public.photo_permissions (kind, origin_id, cultivar_name, photographer, photographer_instagram,
                                        granted_on, granted_via, scope, evidence_path, excerpt)
  values ('origin', v_rec_id, v_name, v_teller, v_ig,
          p_granted_on, left(nullif(btrim(coalesce(p_granted_via, '')), ''), 40),
          left(nullif(btrim(coalesce(p_scope, '')), ''), 500),
          nullif(btrim(coalesce(p_evidence_path, '')), ''), left(v_body, 200))
  returning id into v_perm_id;

  return jsonb_build_object('success', true, 'id', v_id, 'origin_id', v_rec_id, 'permission_id', v_perm_id);
end;
$$;
revoke all on function public.append_official_origin(text, text, text, text, date, text, text, text) from public, anon;
grant execute on function public.append_official_origin(text, text, text, text, date, text, text, text) to authenticated;

-- ---------- 4. take a story down when its teller asks (admins only) ----------
create or replace function public.revoke_official_origin(p_permission_id bigint, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_perm public.photo_permissions%rowtype;
  v_removed int := 0;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Admins only');
  end if;
  select * into v_perm from public.photo_permissions where id = p_permission_id for update;
  if not found or v_perm.kind <> 'origin' then
    return jsonb_build_object('success', false, 'error', 'Not a story permission');
  end if;
  if v_perm.revoked_on is not null then
    return jsonb_build_object('success', false, 'error', 'Already taken down');
  end if;

  if v_perm.origin_id is not null then
    update public.cultivars c
       set origins = (
             select coalesce(jsonb_agg(o order by ord), '[]'::jsonb)
               from jsonb_array_elements(c.origins) with ordinality as t(o, ord)
              where not (jsonb_typeof(o) = 'object' and o ->> 'id' = v_perm.origin_id::text))
     where jsonb_typeof(c.origins) = 'array'
       and exists (select 1 from jsonb_array_elements(c.origins) o
                    where jsonb_typeof(o) = 'object' and o ->> 'id' = v_perm.origin_id::text);
    get diagnostics v_removed = row_count;
    delete from public.origin_votes where origin_id = v_perm.origin_id;
  end if;

  update public.photo_permissions
     set revoked_on = (now() at time zone 'Asia/Tokyo')::date,
         revoked_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where id = p_permission_id;

  return jsonb_build_object('success', true, 'removed', v_removed > 0);
end;
$$;
revoke all on function public.revoke_official_origin(bigint, text) from public, anon;
grant execute on function public.revoke_official_origin(bigint, text) to authenticated;
