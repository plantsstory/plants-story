-- 12-22 (owner: 「全部おすすめで進めて」): two AI records only, found by record id. No person's text is touched.
-- 8 'Queen of Hearts': the cross formula held a sentence ("Unknown; reportedly arose in …"), shown as 交配式. Emptied.
-- 26 Philodendron rubrijuvenile: year 2020 → 2022 (IPNI 77301584-1: Aroideana 45(1): 214, 31 Jan 2022), the note in
--    brackets taken off the author, and the type locality the AI filled in emptied (docs/ai-fill-rules.md 3-1).
do $$
declare n int;
begin
  update public.cultivars c set origins = (
    select jsonb_agg(case when o.e->>'id' = '4db67e37-98ba-40af-b388-ffa302ae8097'
      then jsonb_set(o.e, '{structured}', (o.e->'structured') - 'formula') else o.e end order by o.ord)
    from jsonb_array_elements(c.origins) with ordinality o(e, ord))
  where c.id = 8 and exists (select 1 from jsonb_array_elements(c.origins) e
    where e->>'id' = '4db67e37-98ba-40af-b388-ffa302ae8097' and e->>'source_type' = 'ai_research' and e->'structured' ? 'formula');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'cultivar 8: % rows', n; end if;

  update public.cultivars c set origins = (
    select jsonb_agg(case when o.e->>'id' = 'ef962177-199f-42f6-994b-b85fcf5f08a5'
      then o.e || jsonb_build_object('discovery_year', 2022, 'discoverer_or_breeder', 'T. B. Croat & R. Kaufmann',
        'structured', (o.e->'structured') || jsonb_build_object('publication_year', 2022,
          'author_name', 'T. B. Croat & R. Kaufmann', 'type_locality', null)) else o.e end order by o.ord)
    from jsonb_array_elements(c.origins) with ordinality o(e, ord))
  where c.id = 26 and exists (select 1 from jsonb_array_elements(c.origins) e
    where e->>'id' = 'ef962177-199f-42f6-994b-b85fcf5f08a5' and e->>'source_type' = 'ai_research');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'cultivar 26: % rows', n; end if;
end $$;
