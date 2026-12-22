-- Stubs for the 12-22 species traits test: roles, auth, is_admin, cultivars.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.ctx(uid uuid, admin boolean);
insert into auth.ctx values (null, false);
grant select on auth.ctx to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(admin, false) from auth.ctx $$;
grant usage on schema public to anon, authenticated;
create table public.cultivars (id bigserial primary key, cultivar_name text unique, type text);
grant select on public.cultivars to anon, authenticated;
insert into public.cultivars (id, cultivar_name, type) values
 (1, 'Anthurium carlablackiae', 'species'), (2, 'Anthurium dressleri', 'species'), (3, 'Anthurium luxurians', 'species'),
 (4, 'Anthurium kunayalense', 'species'), (5, 'Anthurium papillilaminum', 'species'), (6, 'Anthurium ''Ace of Spades''', 'hybrid'),
 (7, 'Anthurium crystallinum', 'species');
