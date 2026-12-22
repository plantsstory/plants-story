-- 2026-12-22 原種の「生え方」「葉柄の断面」: the first quotes without sizes.
-- The archive does not write sizes (docs/ai-fill-rules.md §0 「数字（大きさ）は書かない」), so each quote is cut to the
-- shortest part of the same words that still says every value (still the description's own words, unchanged).
-- papillilaminum's Latin petiole clause has its length between 「subteres」 and 「leviter sulcatus」, so it keeps
-- 「petiolus subteres」 and the value ほぼ円い only. Only rows nobody has changed since 20261222200000 are touched.
begin;
update public.species_traits t
   set quote = s.quote, vals = s.vals, updated_at = now()
  from (values
    ('Anthurium carlablackiae', 'habit', array['terrestrial'], 'Terrestrial;'),
    ('Anthurium carlablackiae', 'petiole', array['sulcate', 'ribbed'], 'sharply sulcate adaxially, markedly 3-ribbed abaxially'),
    ('Anthurium kunayalense', 'habit', array['terrestrial'], 'Terrestrial; stem short'),
    ('Anthurium kunayalense', 'petiole', array['ribbed', 'sulcate'], 'prominently 7-9 ribbed, broadly and sharply flattened-sulcate adaxially, the margins moderately acute'),
    ('Anthurium dressleri', 'habit', array['terrestrial', 'lithophytic'], 'Terrestrial or lithophytic;'),
    ('Anthurium dressleri', 'petiole', array['ribbed', 'sulcate'], 'narrowly to broadly sulcate adaxially (sometimes bluntly medially ribbed)'),
    ('Anthurium luxurians', 'petiole', array['terete', 'ribbed'], 'terete and 7-9 ribbed circumferentially, the ribs moderately wavy'),
    ('Anthurium papillilaminum', 'petiole', array['subterete'], 'petiolus subteres')
  ) as s(name, field, vals, quote)
  join public.cultivars c on c.cultivar_name = s.name and c.type = 'species'
 where t.cultivar_id = c.id and t.field = s.field and t.filled_by = 'ai' and t.model = 'claude-opus-5-5'
   and t.created_at = t.updated_at;
commit;
