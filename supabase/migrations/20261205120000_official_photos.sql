-- 2026-12-05 運営として載せる写真 (Yuta: はれと運営を切り替えて、許可をもらった写真を運営として載せたい).
--
-- What this adds
--   1. cultivar_images.as_official: the photo was put up by the site's team (運営) for its photographer, with their
--      permission. The site then shows 「写真: <撮影者> @<Instagram>、YYYY.MM · 許可を得て掲載 [運営]」, links the
--      photographer's Instagram instead of the uploader's profile, and leaves the photo off the uploader's profile.
--      The row keeps user_id = the admin who put it up (はれ), so the post log and takedown tools work as before.
--   2. cultivar_images.credit_instagram: the photographer's Instagram name (no @), shown beside their name.
--   3. Only an admin can set either one (cultivar_images_official_guard). Anyone else's insert gets false / null,
--      and an update keeps what was there.
--   4. photo_permissions: the record of each permission (who, when, how, what they allowed, a picture of the DM),
--      and when it was taken back. Admins only; nothing in it is shown on the site. A row stays when its photo is
--      deleted (image_id becomes null; cultivar_name and storage_path are kept as they were).
--
-- Run once in the Supabase SQL editor. Running it again changes nothing.

alter table public.cultivar_images add column if not exists as_official boolean not null default false;
alter table public.cultivar_images add column if not exists credit_instagram text;
alter table public.cultivar_images drop constraint if exists cultivar_images_credit_instagram_shape;
alter table public.cultivar_images add constraint cultivar_images_credit_instagram_shape
  check (credit_instagram is null or credit_instagram ~ '^[A-Za-z0-9._]{1,30}$');

create or replace function public.cultivar_images_official_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  -- admins, the service role and the SQL editor pass unchanged
  if v_role not in ('anon', 'authenticated') or public.is_admin() then
    return NEW;
  end if;
  if TG_OP = 'INSERT' then
    NEW.as_official := false;
    NEW.credit_instagram := null;
  else
    NEW.as_official := OLD.as_official;
    NEW.credit_instagram := OLD.credit_instagram;
  end if;
  return NEW;
end;
$$;
revoke all on function public.cultivar_images_official_guard() from public;

drop trigger if exists cultivar_images_official_guard_trg on public.cultivar_images;
create trigger cultivar_images_official_guard_trg before insert or update on public.cultivar_images
  for each row execute function public.cultivar_images_official_guard();

create table if not exists public.photo_permissions (
  id bigint generated always as identity primary key,
  image_id uuid references public.cultivar_images(id) on delete set null,
  cultivar_name text,
  storage_path text,
  photographer text not null check (length(photographer) between 1 and 80),
  photographer_instagram text check (photographer_instagram is null or photographer_instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  granted_on date,
  granted_via text check (granted_via is null or length(granted_via) <= 40),
  scope text check (scope is null or length(scope) <= 500),
  evidence_path text,
  note text check (note is null or length(note) <= 1000),
  revoked_on date,
  revoked_note text check (revoked_note is null or length(revoked_note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists photo_permissions_image_idx on public.photo_permissions (image_id);

alter table public.photo_permissions enable row level security;
drop policy if exists "Admins only photo_permissions" on public.photo_permissions;
create policy "Admins only photo_permissions" on public.photo_permissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.photo_permissions from anon;
grant select, insert, update, delete on public.photo_permissions to authenticated;
