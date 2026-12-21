-- 2026-12-22 (Yuta 12-22 「実行して」): Anthurium yetlense (cultivars 148), 記録 1.
-- The record mixed two things: the name's facts that the old form's AI 自動入力 filled in (記載者 Matuda, 1962, 分布,
-- and the IPNI / POWO / GBIF pages as its sources), and Pri2m's own words about how they got their plant
-- 「Paul Marcelliniからのclone個体として入手。」. Those words belong to their plant (plants 36, ルーツ), word for word.
--   * plants 36 (Pri2m's yetlense): ルーツ (memo) gets the sentence, only while it is still empty.
--   * cultivars 148: the sentence is taken out of 記録 1; the name's facts and their sources stay.
-- The text is moved as written, not changed. The earlier state stays in origin_history (the origins trigger).
-- Safe to run twice: both updates look for the sentence where it was.

update public.plants
   set memo = 'Paul Marcelliniからのclone個体として入手。'
 where id = 36
   and cultivar_id = 148
   and user_id = '345961ff-a44d-495c-bafd-cf2a37ad6796'
   and (memo is null or btrim(memo) = '');

-- the contributor-text guard (cultivars_origins_guard) lets this one move through, owner-approved; then it is closed again
select set_config('app.allow_contributor_edit', 'on', false);

update public.cultivars c
   set origins = (
     select jsonb_agg(case when o->>'body' = 'Paul Marcelliniからのclone個体として入手。'
                           then jsonb_set(o, '{body}', '""'::jsonb) else o end order by ord)
       from jsonb_array_elements(c.origins) with ordinality as x(o, ord))
 where c.id = 148
   and exists (select 1 from jsonb_array_elements(c.origins) o where o->>'body' = 'Paul Marcelliniからのclone個体として入手。')
   and exists (select 1 from public.plants p where p.id = 36 and p.memo = 'Paul Marcelliniからのclone個体として入手。');

select set_config('app.allow_contributor_edit', '', false);
