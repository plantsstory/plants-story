-- Stubs for the 運営として載せる写真 test: just enough of Supabase (roles, auth, is_admin) and cultivar_images.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.ctx(uid uuid, role text, admin boolean);
insert into auth.ctx values (null, 'service_role', false);
grant select, update on auth.ctx to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role', role) from auth.ctx $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(admin, false) from auth.ctx $$;
create table public.cultivar_images (
  id uuid primary key default gen_random_uuid(), cultivar_name text, storage_path text, user_id uuid, credit text,
  created_at timestamptz default now());
grant select, insert, update, delete on public.cultivar_images to authenticated;
