-- Stubs for the origin model scenario test: just enough of Supabase (roles, auth, is_admin) and the tables it touches.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users(id uuid primary key);
create table auth.ctx(uid uuid, role text, admin boolean);
insert into auth.ctx values (null, 'service_role', false);
grant select on auth.ctx to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role', role) from auth.ctx $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(admin, false) from auth.ctx $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
create table public.profiles(id uuid primary key, display_name text);
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a', 'Aさん'), ('00000000-0000-0000-0000-00000000000b', 'Bさん');
create table public.origin_append_log(id bigserial primary key, user_id uuid, cultivar_id bigint, created_at timestamptz default now());
create table public.cultivars (
  id bigserial primary key, cultivar_name text unique, genus text, type text, is_private boolean not null default false,
  user_id uuid, origins jsonb, verified_at timestamptz, verified_by uuid, verification_note text,
  origin_added_ip text, changed_at timestamptz not null default now(), updated_at timestamptz);
grant select, insert, update on public.cultivars to authenticated;

create table public.origin_history(id bigserial primary key, cultivar_id bigint, changed_by uuid, old_origins jsonb, new_origins jsonb, changed_at timestamptz default now());
-- the provenance guard, as in 20261008140000
create or replace function public.cultivars_origins_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare b text;
begin
  if NEW.origins is not distinct from OLD.origins then return NEW; end if;
  insert into public.origin_history (cultivar_id, changed_by, old_origins, new_origins) values (OLD.id, auth.uid(), OLD.origins, NEW.origins);
  if coalesce(current_setting('app.allow_contributor_edit', true), '') = 'on' then return NEW; end if;
  if auth.uid() is not null and auth.uid() = OLD.user_id then return NEW; end if;
  for b in select o->>'body' from jsonb_array_elements(coalesce(OLD.origins, '[]'::jsonb)) o
     where o->>'_type' is null and (o->>'provenance' = 'contributor' or (not (o ? 'provenance') and (o->>'source_type' = 'manual' or (o->'author'->>'isAI') = 'false') and coalesce((o->>'body_generated')::boolean, false) = false)) and coalesce(o->>'body', '') <> ''
  loop
    if not exists (select 1 from jsonb_array_elements(coalesce(NEW.origins, '[]'::jsonb)) n where n->>'body' = b) then
      raise exception 'A contributor''s text is protected (cultivar %)', OLD.id using errcode = 'P0001';
    end if;
  end loop;
  return NEW;
end $$;
create trigger cultivars_origins_guard_trg before update of origins on public.cultivars for each row execute function public.cultivars_origins_guard();
create table public.origin_votes (
  id uuid default gen_random_uuid() primary key, cultivar_name text not null, origin_idx int not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  vote_type text not null check (vote_type in ('agree', 'disagree')), created_at timestamptz default now(),
  unique(cultivar_name, origin_idx, user_id));
alter table public.origin_votes enable row level security;
create policy "Anyone can read votes" on public.origin_votes for select using (true);
create policy "Authenticated users can vote" on public.origin_votes for insert with check (auth.uid() = user_id);
create policy "Users can update own vote" on public.origin_votes for update using (auth.uid() = user_id);
create policy "Users can delete own vote" on public.origin_votes for delete using (auth.uid() = user_id);
grant select, insert, update, delete on public.origin_votes to authenticated;
create table public.cultivar_images(id bigserial primary key, cultivar_name text, storage_path text, user_id uuid, created_at timestamptz default now());
alter table public.cultivar_images enable row level security;
create policy "Read" on public.cultivar_images for select using (true);
create policy "Authenticated insert images" on public.cultivar_images for insert to authenticated with check (auth.uid() is not null and user_id = auth.uid());
create policy "Owner or admin update images" on public.cultivar_images for update to authenticated using (public.is_admin() or user_id = auth.uid()) with check (public.is_admin() or user_id = auth.uid());
grant select, insert, update on public.cultivar_images to authenticated;
grant usage on all sequences in schema public to authenticated;

-- data as it is before the migration: records without ids, a vote by position
insert into public.cultivars (cultivar_name, type, user_id, origins) values
 ('Monstera X', 'clone', '00000000-0000-0000-0000-00000000000a',
  '[{"trust":30,"body":"A wrote this","source_type":"manual","author":{"isAI":false,"name":"A"},"votes":{"agree":2,"disagree":0}},
    {"trust":25,"body":"A wrote this","source_type":"ai_verified","author":{"isAI":false,"name":"User"},"votes":{"agree":0,"disagree":0}},
    {"_type":"formula","formula":{"parentA":"p","parentB":"q"}}]'),
 ('Seed Y [Seedling]', 'seedling', '00000000-0000-0000-0000-00000000000a', '[]'),
 ('Hidden Z', 'clone', '00000000-0000-0000-0000-00000000000a', '[]');
update public.cultivars set is_private = true where cultivar_name = 'Hidden Z';
insert into public.origin_votes (cultivar_name, origin_idx, user_id, vote_type) values
 ('Monstera X', 0, '00000000-0000-0000-0000-00000000000c', 'agree');
-- the write guard's trigger exists in production; the migration replaces its function
create function public.cultivars_write_guard() returns trigger language plpgsql as $$ begin return NEW; end $$;
create trigger cultivars_write_guard_trg before insert or update on public.cultivars for each row execute function public.cultivars_write_guard();
