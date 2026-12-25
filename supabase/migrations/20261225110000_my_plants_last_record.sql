-- 2026-12-25 (Yuta さん「3進めて」): 「自分の株」の並べ替え「記録が古い順」のための読み出し。
-- 自分の株ごとに、最後の記録の日を 1 つ返す: { "<株の番号>": "2026-11-02", … }。
-- * 写真は撮影日（株の写真の日付、なければ図鑑の写真の日付、どちらもなければ載せた日）、出来事はその日付。いちばん新しいもの。
-- * 先の日付の写真は、今日より後には数えない。写真も出来事もない株は null。
-- * 本人の株だけ（auth.uid()）。ログインしていない人には何も返さず、呼ぶこともできない。書き込みはしない。
-- 戻すとき: drop function public.my_plants_last_record();
create or replace function public.my_plants_last_record()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
  select coalesce(jsonb_object_agg(pl.id::text, case when coalesce(ph.d, ev.d) is not null then
           to_char(least(greatest(ph.d, ev.d), (now() at time zone 'Asia/Tokyo')::date), 'YYYY-MM-DD') end), '{}'::jsonb)
    from public.plants pl
    left join lateral (select max(coalesce(p.taken_on, i.taken_on, (p.created_at at time zone 'Asia/Tokyo')::date)) as d
                         from public.plant_photos p left join public.cultivar_images i on i.id = p.image_id
                        where p.plant_id = pl.id) ph on true
    left join lateral (select max(e.on_date) as d from public.plant_events e where e.plant_id = pl.id) ev on true
   where auth.uid() is not null and pl.user_id = auth.uid()
$$;
revoke all on function public.my_plants_last_record() from public, anon;
grant execute on function public.my_plants_last_record() to authenticated;
