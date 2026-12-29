-- 12-29 (owner 「1〜9を全部進める」, 2): the public plants, for the pages the deploy makes so that a shared /plant/<id>/ shows its name
-- and photo (scripts/build-share-plants.js). Only what the plant page already shows anyone: name, 個体名, owner's display
-- name and the cover (list_plants' rule). 自分だけ, hidden and deleted plants are not in it.
create or replace function public.share_plants()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
  select case when not public.plants_open() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'nick', t.nickname, 'owner', t.owner, 'cover', t.cover) order by t.id)
      from (select pl.id, coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name) as name,
                   pl.nickname, (select pr.display_name from public.profiles pr where pr.id = pl.user_id) as owner,
                   (select coalesce(ph.storage_path, i.storage_path)
                      from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                     where ph.plant_id = pl.id
                     order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc limit 1) as cover
              from public.plants pl
             where pl.visibility = 'public' and not coalesce(pl.hidden_by_admin, false)
             order by pl.id desc limit 3000) t), '[]'::jsonb) end
$$;
revoke all on function public.share_plants() from public;
grant execute on function public.share_plants() to anon, authenticated;
