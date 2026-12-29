-- Stubs for the 12-29 test (my updates, posting limits, the merge guard), on top of the plants stubs: the live tables' other columns
alter table public.cultivars add column if not exists verified_at timestamptz, add column if not exists parent_a_id bigint, add column if not exists parent_b_id bigint, add column if not exists selected_from_id bigint;
alter table public.cultivar_images add column if not exists created_at timestamptz default now();
alter table public.ask_comments add column if not exists created_at timestamptz not null default now(), add column if not exists hidden boolean not null default false;
alter table public.ask_comments add constraint ask_comments_cv foreign key (cultivar_id) references public.cultivars(id) on delete cascade;
create table public.origin_history (id bigserial primary key, cultivar_id bigint, changed_by uuid, old_origins jsonb, new_origins jsonb, changed_at timestamptz default now());
create table public.favorites (id uuid default gen_random_uuid() primary key, user_id uuid not null, cultivar_name text not null, unique (user_id, cultivar_name));
create table public.origin_votes (id uuid default gen_random_uuid() primary key, cultivar_name text, user_id uuid, vote_type text);
create schema storage;
create table storage.buckets (id text primary key, file_size_limit bigint, allowed_mime_types text[]);
insert into storage.buckets values ('gallery-images', 10485760, null), ('private-images', 10485760, null), ('avatars', 1000, null);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, created_at timestamptz default now());
