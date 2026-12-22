-- 12-22 (owner: 「OKです」): Anthurium regale's database record names the journal by its earlier title. IPNI 85270-1:
-- Ann. Hort. Belge Étrangère 16: 200 (1866); that title ran for vols. 15–24, preceded by Belgique Hort. Only this
-- record's three citation strings change (body, body_en, first_description), found by record id.
update public.cultivars c set origins = (
  select jsonb_agg(case when o.e->>'id' = '0e0325d2-f4be-4e1c-9028-b52535dd439e' then o.e || jsonb_build_object(
      'body', replace(o.e->>'body', 'Belgique Hort. 16: 200', 'Ann. Hort. Belge Étrangère 16: 200'),
      'body_en', replace(o.e->>'body_en', 'Belgique Hort. xvi. 200', 'Ann. Hort. Belge Étrangère 16: 200'),
      'first_description', replace(o.e->>'first_description', 'Belgique Hort. xvi. 200', 'Ann. Hort. Belge Étrangère 16: 200'))
    else o.e end order by o.ord)
  from jsonb_array_elements(c.origins) with ordinality o(e, ord))
where c.id = 83 and exists (select 1 from jsonb_array_elements(c.origins) e
  where e->>'id' = '0e0325d2-f4be-4e1c-9028-b52535dd439e' and e->>'source_type' = 'ipni_powo');
