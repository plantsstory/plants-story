-- 2026-12-19 個人の株ページ: 報告 (通報) on a plant page. NOT APPLIED. Runs after 20261219100000_plants.sql,
-- 20261219200000_plants_phase2.sql, 20261219300000_plants_phase3.sql and 20261219400000_plants_admin.sql
-- (same night, in that order). Safe to run twice.
--
-- No new table: a plant report is one more kind in the existing 報告 (deletion_requests), target_type 'plant',
-- target_id = the plant's id. It goes through the same submit_deletion_request (security definer) with the same
-- rules as the other kinds: one open request per item and day, 10 an hour per account, 50 an hour for the site,
-- readable only by the admin (the "Admin read deletion_requests" policy is unchanged).
--
-- What is new for 'plant':
--   * the sender must be able to see the page, by the same rule as get_plant / list_plants: the trial gate
--     (plants_open() or is_admin()) and a public page. A private page (自分だけ, or 非表示 by the admin, which makes
--     it private) answers 「株ページが見つかりません」, the same as a page that does not exist, so a report cannot
--     tell anyone that a private page is there.
--   * one's own plant cannot be reported (the button never shows there either).
--   * the name stored with the report is the database's own (entry name + 呼び名), not what the browser sent.
-- And for the admin:
--   * 受付簿 (admin_cases) can name a plant page, and its owner is found from it (admin_item_poster).
-- Rollback: run the 20261129100000_sp_ask.sql versions of submit_deletion_request, the admin_cases_item constraint
-- and admin_item_poster again (plant reports already sent stay in deletion_requests).

begin;

-- ---------- 報告: a plant page can be reported ----------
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
  v_name text := p_target_name;
  v_pl public.plants%rowtype;
begin
  if p_target_type is null or p_target_type not in ('cultivar', 'image', 'profile', 'comment', 'plant')
     or p_target_id is null or length(p_target_id) = 0 or length(p_target_id) > 100 then
    return jsonb_build_object('success', false, 'error', '送信内容が正しくありません');
  end if;
  -- a plant page: only one the sender can see (get_plant's rule), never their own
  if p_target_type = 'plant' then
    if p_target_id !~ '^[0-9]{1,18}$' then
      return jsonb_build_object('success', false, 'error', '送信内容が正しくありません');
    end if;
    select * into v_pl from public.plants where id = p_target_id::bigint;
    if not found or not (public.plants_open() or public.is_admin())
       or (v_pl.visibility <> 'public' and (v_uid is null or v_pl.user_id <> v_uid)) then
      return jsonb_build_object('success', false, 'error', '株ページが見つかりません');
    end if;
    if v_uid is not null and v_pl.user_id = v_uid then
      return jsonb_build_object('success', false, 'error', '自分の株は報告できません');
    end if;
    v_name := coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = v_pl.cultivar_id),
                       replace(v_pl.cultivar_name, ' [Seedling]', ''))
              || case when coalesce(v_pl.nickname, '') <> '' then '（' || v_pl.nickname || '）' else '' end;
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
  values (p_target_type, p_target_id, left(v_name, 300), left(p_reason, 50), left(p_reason_detail, 2000), v_uid)
  returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;
-- the rights as before (anyone may send a report; the function checks what it may)
revoke all on function public.submit_deletion_request(text, text, text, text, text) from public;
grant execute on function public.submit_deletion_request(text, text, text, text, text) to anon, authenticated;

-- ---------- 受付簿 can name a plant page, and its owner is found from it ----------
alter table public.admin_cases drop constraint if exists admin_cases_item;
alter table public.admin_cases add constraint admin_cases_item
  check (item_type is null or item_type in ('cultivar', 'image', 'profile', 'comment', 'plant'));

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
  elsif p_item_type = 'plant' then
    select pl.user_id into v from public.plants pl where pl.id::text = p_item_id;
  end if;
  if v is null and p_item_type is not null then
    select l.owner_id into v from public.post_log l
     where l.item_type = p_item_type and l.item_id = p_item_id and l.owner_id is not null
     order by l.at asc limit 1;
  end if;
  return v;
end;
$$;
revoke all on function public.admin_item_poster(text, text) from public, anon, authenticated;

commit;

-- ---------- check (read only) ----------
-- select pg_get_functiondef('public.submit_deletion_request(text,text,text,text,text)'::regprocedure) like '%''plant''%';
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'admin_cases_item';
-- select id, target_name, reason, status from public.deletion_requests where target_type = 'plant' order by id desc limit 20;
