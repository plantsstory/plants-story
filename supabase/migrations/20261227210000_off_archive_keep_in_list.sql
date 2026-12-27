-- 2026-12-27 「図鑑から外す」 leaves 「みんなの株」 alone (Yuta さん 12-27「みんなの株には残す形に変えて公開して」).
-- 「みんなの株」 is each person's own record, not the site saying what the species looks like. So a plant that is out of
-- the 図鑑 stays in the name's list and in its count, with its own cover photo. The 図鑑's photos do not change:
-- cultivar_images keeps leaving them out. To take a plant out of the list too, the admin uses 「非表示にする」.
-- Takes back, in place, what 20261227200000_off_archive.sql put into these two functions. Safe to run twice.
do $$
declare
  e record; d text; n int;
begin
  for e in select * from (values
    ('list_plants(bigint,uuid,integer)', ' and (p_cultivar_id is null or p_user_id is not null or pl.off_archive_at is null)'),
    ('list_plants(bigint,uuid,integer)', ' and (p_cultivar_id is null or p_user_id is not null or i.off_archive_at is null)'),
    ('list_plants(bigint,uuid,integer)', '(coalesce(ph.storage_path, i.storage_path) is not null) desc, '),
    ('cultivar_plant_stats(bigint)', ' and pl.off_archive_at is null')
  ) as t(fn, added) loop
    d := pg_get_functiondef(('public.' || e.fn)::regprocedure);
    n := (length(d) - length(replace(d, e.added, ''))) / length(e.added);
    if n = 0 then continue; end if;   -- run before
    if n <> 1 then raise exception '% has the line % times, nothing was changed: %', e.fn, n, e.added; end if;
    execute replace(d, e.added, '');
  end loop;
  if pg_get_functiondef('public.list_plants(bigint,uuid,integer)'::regprocedure) like '%off_archive%'
     or pg_get_functiondef('public.cultivar_plant_stats(bigint)'::regprocedure) like '%off_archive%' then
    raise exception 'something of the old form is left, nothing was changed';
  end if;
end $$;
