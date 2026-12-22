-- 2026-12-23 原種の「生え方」と「葉柄の断面」: more of the words descriptions use (owner: 「増やして」)
--
-- species_trait_ok refused words that say the value: Spanish "Epífita" (Sodiro), the Latin plural "teretibus" and
-- "subteretibus" (Engler), and "wings" (only "winged" was known). Only these forms are added; every word accepted
-- before is still accepted, so the rows already stored stay valid. No row is written here.
-- The same words: wireframe/js/traits.js and supabase/functions/_shared/species-traits.mjs.
begin;

create or replace function public.species_trait_ok(p_field text, p_vals text[], p_quote text)
returns boolean
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  v text;
  q text := lower(coalesce(p_quote, ''));
  re text;
begin
  if p_vals is null or cardinality(p_vals) = 0 or cardinality(p_vals) > 4 then
    return false;
  end if;
  if length(q) < 4 then
    return false;
  end if;
  foreach v in array p_vals loop
    re := case p_field
      when 'habit' then case v
        when 'epiphytic' then '(^|[^a-z-])(epiphyt|ep[ií]fit)'
        when 'terrestrial' then 'terrestr'
        when 'hemiepiphytic' then 'hemi-?epiphyt'
        when 'lithophytic' then 'lithophyt|epilith|epipetr|rupicol|saxicol'
        end
      when 'petiole' then case v
        when 'terete' then '(^|[^a-z])tere(te|s|tibus)([^a-z]|$)'
        when 'subterete' then 'subtere(te|s|tibus)'
        when 'd_shaped' then 'd-shaped'
        when 'sulcate' then 'sulcat|canalicul|canicul|grooved'
        when 'flattened' then 'flattened|complanat'
        when 'angular' then 'angul|angled|tetragon'
        when 'ribbed' then 'ribbed|costat|costa([^a-z]|$)|(^|[^a-z])ribs?([^a-z]|$)'
        when 'winged' then 'winged|(^|[^a-z])wings?([^a-z]|$)|(^|[^a-z])alat'
        end
      end;
    if re is null or not (q ~ re) then
      return false;
    end if;
  end loop;
  -- each value once
  return (select count(distinct x) = cardinality(p_vals) from unnest(p_vals) x);
end;
$$;

do $$
begin
  if not (public.species_trait_ok('habit', array['epiphytic','terrestrial'], 'Epífita y terrestre')
      and public.species_trait_ok('petiole', array['terete'], 'petiolis … teretibus nec canaliculatis')
      and public.species_trait_ok('petiole', array['subterete','sulcate'], 'petiolis subteretibus, antice profunde sulcatis')
      and public.species_trait_ok('petiole', array['winged'], 'bearing 10–14 membranous wings'))
    or public.species_trait_ok('petiole', array['terete'], 'petiolis subteretibus')
    or public.species_trait_ok('petiole', array['terete'], 'petiolis semiteretibus')
    or public.species_trait_ok('habit', array['epiphytic'], 'Hemiepífita') then
    raise exception 'species_trait_ok: the added words do not work as meant';
  end if;
  if exists (select 1 from public.species_traits where not public.species_trait_ok(field, vals, quote)) then
    raise exception 'a stored row would no longer pass';
  end if;
end $$;

commit;
