-- Stubs for the 12-19 plant report test, on top of plants-stub.sql and plants-admin-stub.sql: the 報告 table as the
-- live database has it (20260315100001_deletion_requests.sql + 20260410_seedling_rls_and_deletion.sql +
-- 20261127120000_admin_reorganize.sql), the 20261129100000_sp_ask.sql submit_deletion_request it replaces, and the
-- 受付簿 parts the file changes (admin_cases' item check, ask_comments, post_log).
create table public.deletion_requests (
  id bigserial primary key, target_type text not null, target_id text not null, target_name text,
  reason text not null, reason_detail text, status text default 'pending', created_at timestamptz default now(),
  resolved_at timestamptz, user_id uuid default auth.uid());
alter table public.deletion_requests enable row level security;
create policy "Authenticated insert deletion_requests" on public.deletion_requests for insert with check (
  auth.uid() is not null and (select count(*) from deletion_requests where user_id = auth.uid() and created_at > now() - interval '1 hour') < 5);
create policy "Admin update deletion_requests" on public.deletion_requests for update using (public.is_admin());
create policy "Admin delete deletion_requests" on public.deletion_requests for delete using (public.is_admin());
create policy "Admin read deletion_requests" on public.deletion_requests for select using (public.is_admin());
grant select, insert, update, delete on public.deletion_requests to anon, authenticated;
grant usage on sequence public.deletion_requests_id_seq to anon, authenticated;
-- the version before this file (comment reports, 11-29)
create function public.submit_deletion_request(
  p_target_type text, p_target_id text, p_target_name text default null,
  p_reason text default null, p_reason_detail text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_id bigint;
begin
  if p_target_type is null or p_target_type not in ('cultivar', 'image', 'profile', 'comment') then
    return jsonb_build_object('success', false, 'error', '送信内容が正しくありません');
  end if;
  insert into deletion_requests (target_type, target_id, target_name, reason, reason_detail, user_id)
  values (p_target_type, p_target_id, p_target_name, p_reason, p_reason_detail, auth.uid()) returning id into v_id;
  return jsonb_build_object('success', true, 'id', v_id);
end $$;
grant execute on function public.submit_deletion_request(text, text, text, text, text) to anon, authenticated;
create table public.ask_comments (id bigserial primary key, cultivar_id bigint, user_id uuid, body text);
create table public.post_log (id bigserial primary key, item_type text, item_id text, owner_id uuid, at timestamptz default now());
create table public.admin_cases (id bigserial primary key, item_type text, item_id text,
  constraint admin_cases_item check (item_type is null or item_type in ('cultivar', 'image', 'profile', 'comment')));
