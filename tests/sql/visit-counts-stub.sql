-- Stubs for the visit-count scenario test: Supabase roles, auth.uid() and is_admin() driven by auth.ctx.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.ctx(uid uuid, admin boolean);
insert into auth.ctx values (null, false);
create function auth.uid() returns uuid language sql as $$ select uid from auth.ctx $$;
create function public.is_admin() returns boolean language sql as $$ select coalesce(admin, false) from auth.ctx $$;
grant usage on schema auth to anon, authenticated;
grant select on auth.ctx to anon, authenticated;
