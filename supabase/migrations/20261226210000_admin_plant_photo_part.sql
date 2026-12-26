-- 2026-12-26 管理画面「部位なしの写真」: the admin writes the part of a photo that is on a plant page alone.
-- (A 図鑑 photo's part is written with the admin's own update right on cultivar_images; plant_photos can be changed
-- by its owner only.) Owner (Yuta) 12-26:「選択されてない写真が投稿されたときに、それが運営にアドミンで届いて、
-- 運営がいじれるようにしたらいいと思いませんか？」「では、これで進めてください」.
-- Only the part, only a photo of a public plant page, never one that is also in the 図鑑. The owner of the plant can
-- change it afterwards on their own page. Undo: drop function public.admin_set_plant_photo_part(bigint, text);
create or replace function public.admin_set_plant_photo_part(p_id bigint, p_part text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  update public.plant_photos ph set part = nullif(p_part, '')
   where ph.id = p_id and ph.image_id is null
     and exists (select 1 from public.plants pl where pl.id = ph.plant_id and pl.visibility = 'public');
  return found;
end $$;
revoke all on function public.admin_set_plant_photo_part(bigint, text) from public, anon;
grant execute on function public.admin_set_plant_photo_part(bigint, text) to authenticated;
