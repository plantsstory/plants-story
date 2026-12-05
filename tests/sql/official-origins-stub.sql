-- Stubs for the 運営として載せる由来の説 test: just enough of Supabase (roles, auth, is_admin), cultivars with its
-- contributor-text guard, origin_votes and cultivar_images (the photo migration runs first).
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.ctx(uid uuid, role text, admin boolean);
insert into auth.ctx values (null, 'service_role', false);
grant select on auth.ctx to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role', role) from auth.ctx $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(admin, false) from auth.ctx $$;
create table public.cultivar_images (
  id uuid primary key default gen_random_uuid(), cultivar_name text, storage_path text, user_id uuid, credit text,
  created_at timestamptz default now());
grant select, insert, update, delete on public.cultivar_images to authenticated;
create table public.cultivars (
  id bigserial primary key, cultivar_name text unique, type text, user_id uuid, origins jsonb);
grant select, insert, update on public.cultivars to authenticated;
grant usage on all sequences in schema public to authenticated;
alter table public.cultivars enable row level security;
create policy "Read" on public.cultivars for select using (true);
create policy "Insert" on public.cultivars for insert to authenticated with check (user_id = auth.uid());
create policy "Owner or admin update" on public.cultivars for update to authenticated using (public.is_admin() or user_id = auth.uid());
-- the contributor-text guard, as in 20261008140000 (admins are not exempt)
create table public.origin_history(id bigserial primary key, cultivar_id bigint, changed_by uuid, old_origins jsonb, new_origins jsonb);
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
create table public.origin_votes (id uuid default gen_random_uuid() primary key, cultivar_name text, origin_id uuid, user_id uuid, vote_type text);
grant select, insert, update, delete on public.origin_votes to authenticated;
insert into public.cultivars (cultivar_name, type, user_id, origins) values
 ('Monstera X', 'clone', '00000000-0000-0000-0000-00000000000b',
  '[{"id":"11111111-1111-1111-1111-111111111111","trust":30,"body":"B wrote this","source_type":"manual","provenance":"contributor","author":{"isAI":false,"name":"B","user_id":"00000000-0000-0000-0000-00000000000b"},"votes":{"agree":0,"disagree":0}}]'),
 ('Seed Y [Seedling]', 'seedling', '00000000-0000-0000-0000-00000000000b', '[]');
