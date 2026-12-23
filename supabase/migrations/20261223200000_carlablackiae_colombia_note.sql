-- 12-23 (owner: 「注記を付けて」): Anthurium carlablackiae (cultivar 1), the IPNI / POWO record only.
-- Colombia stays in the distribution (the protologue includes it), with a note that it rests on one cultivated plant:
-- Ortiz et al. 2020, Phytotaxa 467(1): "The Colombian collection is based on a single cultivated collection which was
-- obtained from a tourist who was given the seed by a local vendor" (paratype T.B. Croat 103526, vic. of Turbo,
-- Antioquia, "prepared from a collection in cultivation"). The type (T.B. Croat 101490) is from near Puerto Obaldía,
-- Panama. known_habitats is not changed (POWO's value); the note goes in structured.range_notes (archive.js
-- rangeNotesOf), and the one sentence on distribution in body / body_en is rewritten. No person's text is touched.
do $$
declare n int;
begin
  update public.cultivars c set origins = (
    select jsonb_agg(case when o.e->>'source_type' = 'ipni_powo'
      then o.e || jsonb_build_object(
        'body', replace(o.e->>'body', '分布はコロンビア、パナマ。',
          '分布はパナマ、コロンビア。コロンビアの記録は栽培株1点だけで、旅行者が地元の売り手からもらった種を育てた株（アンティオキア県トゥルボ近く。Ortiz et al. 2020）。'),
        'body_en', replace(o.e->>'body_en', 'Distribution: Colombia, Panama.',
          'Distribution: Panama, Colombia. The Colombian record is a single cultivated plant, grown from seed a tourist was given by a local vendor (near Turbo, Antioquia; Ortiz et al. 2020).'),
        'structured', (o.e->'structured') || jsonb_build_object('range_notes', jsonb_build_array(jsonb_build_object(
          'region', 'Colombia', 'basis', 'cultivated', 'count', 1,
          'detail', 'Vic. of Turbo, Antioquia, 500 m; a collection in cultivation from seed a tourist was given by a local vendor (T.B. Croat 103526, COL, MO)',
          'source', 'Ortiz et al. 2020, Phytotaxa 467(1)',
          'url', 'https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/NewAnthuriumSpeciesCentralAmerica-Ortizetal2020.pdf'))))
      else o.e end order by o.ord)
    from jsonb_array_elements(c.origins) with ordinality o(e, ord))
  where c.id = 1 and c.cultivar_name = 'Anthurium carlablackiae'
    and (select count(*) from jsonb_array_elements(c.origins) e where e->>'source_type' = 'ipni_powo') = 1
    and exists (select 1 from jsonb_array_elements(c.origins) e
      where e->>'source_type' = 'ipni_powo'
        and position('分布はコロンビア、パナマ。' in e->>'body') > 0
        and position('Distribution: Colombia, Panama.' in e->>'body_en') > 0
        and e->'structured'->>'known_habitats' = 'Colombia, Panama');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'cultivar 1 (carlablackiae): % rows', n; end if;
end $$;
