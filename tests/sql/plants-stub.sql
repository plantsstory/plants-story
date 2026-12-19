-- Stubs for the 12-19 plants test: roles, auth, is_admin, and the archive tables it references.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users(id uuid primary key);
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create table auth.ctx(uid uuid, admin boolean);
insert into auth.ctx values (null, false);
grant select on auth.ctx to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(admin, false) from auth.ctx $$;
grant usage on schema public to anon, authenticated;
create table public.cultivars (id bigserial primary key, cultivar_name text unique, type text, is_private boolean default false, user_id uuid);
grant select on public.cultivars to anon, authenticated;
create table public.cultivar_images (id uuid primary key default gen_random_uuid(), cultivar_name text, storage_path text, user_id uuid, caption text, taken_on date, as_official boolean not null default false);
grant select on public.cultivar_images to anon, authenticated;
create table public.profiles (id uuid primary key, display_name text, username text, avatar_url text);
grant select on public.profiles to anon, authenticated;
-- A = admin (はれ), B = member
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a', 'はれ', 'hare', null), ('00000000-0000-0000-0000-00000000000b', 'B', 'b', null);
insert into public.cultivars (id, cultivar_name, type, is_private, user_id) values
 (1, 'Anthurium carlablackiae', 'species', false, null),
 (2, 'Anthurium S [Seedling]', 'seedling', true, '00000000-0000-0000-0000-00000000000b');
insert into public.cultivar_images (id, cultivar_name, storage_path, user_id, as_official) values
 ('10000000-0000-0000-0000-000000000001', 'Anthurium carlablackiae', 'a/1.jpg', '00000000-0000-0000-0000-00000000000a', false),
 ('10000000-0000-0000-0000-000000000002', 'Anthurium carlablackiae', 'a/2.jpg', '00000000-0000-0000-0000-00000000000a', true),
 ('10000000-0000-0000-0000-000000000003', 'Anthurium carlablackiae', 'b/3.jpg', '00000000-0000-0000-0000-00000000000b', false);
