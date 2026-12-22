-- 12-22 (owner: 「両方OK」): the three records a press of 「AI で調べ直す」 added today, each repeating the database record
-- already there. Found by record id; every other record stays as it is. origin_history keeps the removed ones.
update public.cultivars c set origins = (
  select jsonb_agg(o.e order by o.ord) from jsonb_array_elements(c.origins) with ordinality o(e, ord)
  where o.e->>'id' not in ('411eab59-909f-4b81-b9d2-242a5c73b9dc', 'a0ea0ea5-1d12-4b1f-af47-c19d9d2b4a08', '8b4ea549-9d17-43f8-9e48-d31a4ed95c56'))
where c.id in (77, 83, 148) and jsonb_array_length(c.origins) > 1
  and exists (select 1 from jsonb_array_elements(c.origins) e
    where e->>'id' in ('411eab59-909f-4b81-b9d2-242a5c73b9dc', 'a0ea0ea5-1d12-4b1f-af47-c19d9d2b4a08', '8b4ea549-9d17-43f8-9e48-d31a4ed95c56'));
