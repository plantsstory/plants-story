-- 2026-11-30 Security fix (HIGH): privilege escalation on cultivar_images
-- The UPDATE/DELETE policies checked raw_user_meta_data->>'is_admin', which any
-- authenticated user can set via auth.updateUser({data:{is_admin:'true'}}),
-- letting them edit/delete other users' images. Replace with public.is_admin()
-- (app_metadata.role based, not user-writable). Owner access is preserved.
begin;

drop policy if exists "Uploaders can update own images" on public.cultivar_images;
create policy "Uploaders can update own images" on public.cultivar_images
  for update using (
    auth.uid() is not null and (user_id = auth.uid() or public.is_admin())
  );

drop policy if exists "Uploaders can delete own images" on public.cultivar_images;
create policy "Uploaders can delete own images" on public.cultivar_images
  for delete using (
    auth.uid() is not null and (user_id = auth.uid() or public.is_admin())
  );

commit;
