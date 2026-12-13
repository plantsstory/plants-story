-- Stubs for the 12-13 votes / parent photo test: roles, auth, is_admin, storage, and the tables it touches.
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
create table public.cultivars (id bigserial primary key, cultivar_name text unique, type text, is_private boolean default false, user_id uuid, origins jsonb);
grant select on public.cultivars to anon, authenticated;
create table public.origin_votes (id uuid default gen_random_uuid() primary key, cultivar_name text, origin_id uuid, origin_idx int, user_id uuid, vote_type text);
alter table public.origin_votes enable row level security;
create policy "Anyone can read votes" on public.origin_votes for select using (true);
grant select on public.origin_votes to anon, authenticated;
create table public.image_votes (id uuid default gen_random_uuid() primary key, image_id uuid, user_id uuid, vote_type text);
alter table public.image_votes enable row level security;
create policy "Anyone can read image votes" on public.image_votes for select using (true);
grant select, insert, update, delete on public.image_votes to authenticated;
grant select on public.image_votes to anon;
create schema storage;
create table storage.objects (bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
insert into public.cultivars (cultivar_name, type, is_private, user_id, origins) values
 ('Anthurium S [Seedling]', 'seedling', true, '00000000-0000-0000-0000-00000000000a',
  '[{"body":"my words","author":{"isAI":false}},{"_type":"formula","formula":{"parentA":"A","parentB":"B","motherPhoto":"seedling-parents/S/mother_1.jpg","fatherPhoto":"seedling-parents/S/father_1.jpg"}}]'),
 ('Anthurium C', 'clone', false, '00000000-0000-0000-0000-00000000000a', '[]');
insert into public.origin_votes (cultivar_name, origin_id, user_id, vote_type) values
 ('Anthurium C', gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'agree'),
 ('Anthurium C', gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', 'disagree');
insert into public.image_votes (image_id, user_id, vote_type) values
 (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'real'),
 (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', 'fake');
