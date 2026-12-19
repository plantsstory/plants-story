-- Stubs for the 12-19 plants admin test, on top of plants-stub.sql: the 利用停止 parts and the admin log
-- (copied from 20261128170000_admin_requests.sql, trimmed to what the plants admin file uses).
create table public.account_suspensions (user_id uuid primary key, until timestamptz);
create table public.admin_actions (id bigserial primary key, admin_id uuid, action text, target_type text, target_id text, detail jsonb, at timestamptz default now());
create function public.is_suspended(p_uid uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_uid is not null and exists (select 1 from public.account_suspensions s where s.user_id = p_uid and (s.until is null or s.until > now())) $$;
create function public.admin_log(p_action text, p_target_type text, p_target_id text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin insert into public.admin_actions (admin_id, action, target_type, target_id, detail) values (auth.uid(), p_action, p_target_type, p_target_id, p_detail); end $$;
create function public.block_suspended_writer() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null and public.is_suspended(v_uid) and not public.is_admin() then
    raise exception using errcode = 'P0001', hint = 'account_suspended', message = 'このアカウントは利用を停止しているため、投稿や編集はできません。';
  end if;
  return new;
end $$;
-- the archive photos can be given to another person (写真の持ち主) as in the admin screen
grant update (user_id, as_official) on public.cultivar_images to authenticated;
create trigger a_block_suspended_trg before insert or update on public.cultivar_images for each row execute function public.block_suspended_writer();
