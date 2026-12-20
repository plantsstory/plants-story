-- 2026-12-21 (Yuta さん承認 12-20「2 件とも移す」「写真の公開: 進める」)
-- 1) 図鑑にあった実生の記録 2 件を「自分の実生」（図鑑の名前のない株）へ移す。
--    株ページ（plants 7 = Kurousagi_plants さん、42 = はれ）は持ち主のまま残し、種から (propagation seed) にする。
--    図鑑の記録は消さずに非公開にする（89 はもとから非公開）。戻すときは cultivars.is_private を false に。
--    写真は plant_photos → cultivar_images のつながりのまま株ページに残る。
update public.plants
   set cultivar_id = null, propagation = 'seed'
 where (id = 7 and cultivar_id = 55) or (id = 42 and cultivar_id = 89);

update public.cultivars
   set is_private = true, updated_at = now()
 where id = 55 and type = 'seedling';

-- 2) 公開の株の写真は、図鑑に使わない写真（private-images の pv:）も、株ページが開かれたら誰でも見られるように。
--    「自分だけ」の実生・運営が非表示にした株の写真は、これまでどおり本人と運営だけ。
--    plants_open() が false の間（全員に開く前）は何も変わらない。
create or replace function public.plant_photo_is_public(p_name text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.plants_open() and exists (
    select 1
      from public.plant_photos ph
      join public.plants p on p.id = ph.plant_id
     where ph.storage_path = 'pv:' || p_name
       and p.visibility = 'public'
       and not coalesce(p.hidden_by_admin, false)
  );
$$;

revoke all on function public.plant_photo_is_public(text) from public;
grant execute on function public.plant_photo_is_public(text) to anon, authenticated;

drop policy if exists "Private images read public plants" on storage.objects;
create policy "Private images read public plants" on storage.objects
  for select
  using (bucket_id = 'private-images' and public.plant_photo_is_public(name));
