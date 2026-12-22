-- 2026-12-22 原種の「生え方」と「葉柄の断面」(owner: 「どのように生えているかと葉柄の断面の2つの項目がほしい。
-- 記載があれば書く、憶測では書かないような仕組みにして欲しい」)
--
-- What this adds
--   1. species_trait_ok(field, values, quote): true only when every value is a known word for that field AND the quoted
--      description text itself contains a word that says it (Terrestrial → 地生, sulcate → 上面に溝 …). The same words
--      are in wireframe/js/traits.js and supabase/functions/_shared/species-traits.mjs (tests/species-traits.test.js
--      keeps the three alike).
--   2. species_traits: one row per species and field, with the quote, the citation and (when there is one) the page it
--      was read on. A check constraint uses species_trait_ok and requires a citation, so a value without words from a
--      description, or without a source, cannot be stored by anyone (admin, AI, SQL editor alike).
--   3. Everyone reads it; only the admin RPCs and the server (service role: the species-traits function) write.
--   4. The first five species, read by the thread on 2026-12-22 from the descriptions themselves (Aroideana, Phytotaxa,
--      IAS's copy of the protologue). A species not found here is left empty: nothing is guessed.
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
        when 'epiphytic' then '(^|[^a-z-])epiphyt'
        when 'terrestrial' then 'terrestr'
        when 'hemiepiphytic' then 'hemi-?epiphyt'
        when 'lithophytic' then 'lithophyt|epilith|epipetr|rupicol|saxicol'
        end
      when 'petiole' then case v
        when 'terete' then '(^|[^a-z])tere(te|s)([^a-z]|$)'
        when 'subterete' then 'subtere(te|s)'
        when 'd_shaped' then 'd-shaped'
        when 'sulcate' then 'sulcat|canalicul|canicul|grooved'
        when 'flattened' then 'flattened|complanat'
        when 'angular' then 'angul|angled|tetragon'
        when 'ribbed' then 'ribbed|costat|costa([^a-z]|$)|(^|[^a-z])ribs?([^a-z]|$)'
        when 'winged' then 'winged|(^|[^a-z])alat'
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
grant execute on function public.species_trait_ok(text, text[], text) to anon, authenticated;

create table if not exists public.species_traits (
  cultivar_id bigint not null references public.cultivars(id) on delete cascade,
  field text not null check (field in ('habit', 'petiole')),
  vals text[] not null,
  quote text not null check (length(quote) between 4 and 600),
  source text not null check (length(btrim(source)) between 3 and 300),
  url text check (url is null or url ~* '^https?://[^\s]+$'),
  source_kind text check (source_kind is null or source_kind in ('protologue', 'redescription')),
  filled_by text not null default 'admin' check (filled_by in ('admin', 'ai')),
  model text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (cultivar_id, field),
  constraint species_traits_supported check (public.species_trait_ok(field, vals, quote))
);

alter table public.species_traits enable row level security;
revoke all on public.species_traits from anon, authenticated;
grant select on public.species_traits to anon, authenticated;
drop policy if exists "Everyone reads species traits" on public.species_traits;
create policy "Everyone reads species traits" on public.species_traits for select to anon, authenticated using (true);

-- the admin writes one field of one species (or the server, through the service role, writes directly)
create or replace function public.admin_set_species_trait(
  p_cultivar_id bigint, p_field text, p_vals text[], p_quote text, p_source text,
  p_url text default null, p_source_kind text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_type text;
  v_quote text := btrim(regexp_replace(coalesce(p_quote, ''), '\s+', ' ', 'g'));
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'admin only');
  end if;
  select type into v_type from public.cultivars where id = p_cultivar_id;
  if v_type is null then
    return jsonb_build_object('success', false, 'error', 'not found');
  end if;
  if v_type <> 'species' then
    return jsonb_build_object('success', false, 'error', 'species only');
  end if;
  if p_field not in ('habit', 'petiole') then
    return jsonb_build_object('success', false, 'error', 'unknown field');
  end if;
  if length(btrim(coalesce(p_source, ''))) < 3 then
    return jsonb_build_object('success', false, 'error', 'no source');
  end if;
  if not public.species_trait_ok(p_field, p_vals, v_quote) then
    return jsonb_build_object('success', false, 'error', 'quote does not say it');
  end if;
  insert into public.species_traits as t (cultivar_id, field, vals, quote, source, url, source_kind, filled_by, model, updated_by, updated_at)
  values (p_cultivar_id, p_field, p_vals, v_quote, btrim(p_source), nullif(btrim(coalesce(p_url, '')), ''),
          nullif(p_source_kind, ''), 'admin', null, auth.uid(), now())
  on conflict (cultivar_id, field) do update
     set vals = excluded.vals, quote = excluded.quote, source = excluded.source, url = excluded.url,
         source_kind = excluded.source_kind, filled_by = 'admin', model = null, updated_by = excluded.updated_by,
         updated_at = now();
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_set_species_trait(bigint, text, text[], text, text, text, text) from public, anon;
grant execute on function public.admin_set_species_trait(bigint, text, text[], text, text, text, text) to authenticated;

create or replace function public.admin_clear_species_trait(p_cultivar_id bigint, p_field text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'admin only');
  end if;
  delete from public.species_traits where cultivar_id = p_cultivar_id and field = p_field;
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_clear_species_trait(bigint, text) from public, anon;
grant execute on function public.admin_clear_species_trait(bigint, text) to authenticated;

-- ---------- the first species (read from the descriptions on 2026-12-22) ----------
-- by name, so a species that is not in the archive (or is named otherwise) simply gets nothing
insert into public.species_traits (cultivar_id, field, vals, quote, source, url, source_kind, filled_by, model)
select c.id, s.field, s.vals, s.quote, s.source, s.url, s.kind, 'ai', 'claude-opus-5-5'
  from (values
    ('Anthurium carlablackiae', 'habit', array['terrestrial'], 'Terrestrial; internodes short, to 3 cm diam.;',
     'Ortiz, Croat, Hormell & Cedeño-Fonseca 2020, Phytotaxa 467(1): 10',
     'https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/NewAnthuriumSpeciesCentralAmerica-Ortizetal2020.pdf', 'protologue'),
    ('Anthurium carlablackiae', 'petiole', array['sulcate', 'ribbed'],
     'petioles erect-spreading, 12.6–25.5 cm long, 3–6 mm diam., sharply sulcate adaxially, markedly 3-ribbed abaxially, tinged purplish violet, sheathed 3.3–5.0 cm;',
     'Ortiz, Croat, Hormell & Cedeño-Fonseca 2020, Phytotaxa 467(1): 10',
     'https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/NewAnthuriumSpeciesCentralAmerica-Ortizetal2020.pdf', 'protologue'),
    ('Anthurium kunayalense', 'habit', array['terrestrial'], 'Terrestrial; stem short, less than 20 cm long; internodes short, 2.5 cm diam.;',
     'Croat & Vannini 2010, Aroideana 33: 162', 'https://www.aroid.org/gallery/croat/0330004.pdf', 'protologue'),
    ('Anthurium kunayalense', 'petiole', array['ribbed', 'sulcate'],
     'petioles 9.7-30.5 cm long, 6-9 mm diam., uniformly medium green, prominently 7-9 ribbed, broadly and sharply flattened-sulcate adaxially, the margins moderately acute',
     'Croat & Vannini 2010, Aroideana 33: 162', 'https://www.aroid.org/gallery/croat/0330004.pdf', 'protologue'),
    ('Anthurium dressleri', 'habit', array['terrestrial', 'lithophytic'],
     'Terrestrial or lithophytic; decumbent to short erect stem to ca. 70 cm long, 1-3.5 cm diam.;',
     'Croat & Vannini 2010, Aroideana 33: 164', 'https://www.aroid.org/gallery/croat/0330004.pdf', 'redescription'),
    ('Anthurium dressleri', 'petiole', array['ribbed', 'sulcate'],
     'petioles 4-5-ribbed, 9.8-33 cm long, 5-7 mm wide, narrowly to broadly sulcate adaxially (sometimes bluntly medially ribbed)',
     'Croat & Vannini 2010, Aroideana 33: 164', 'https://www.aroid.org/gallery/croat/0330004.pdf', 'redescription'),
    ('Anthurium luxurians', 'habit', array['terrestrial'], 'Terrestrial; stems short and stout;',
     'Croat & Cirino 2005, Aroideana 28: 56', 'https://www.aroidsociety.org/gallery/croat/0280007.pdf', 'protologue'),
    ('Anthurium luxurians', 'petiole', array['terete', 'ribbed'],
     'petioles erect-spreading, 25-89 cm long, 0.75-1.5 cm diam., terete and 7-9 ribbed circumferentially, the ribs moderately wavy',
     'Croat & Cirino 2005, Aroideana 28: 56', 'https://www.aroidsociety.org/gallery/croat/0280007.pdf', 'protologue'),
    ('Anthurium papillilaminum', 'habit', array['terrestrial'], 'Terrestrial',
     'Croat 1986, Monogr. Syst. Bot. Missouri Bot. Gard. 14: 152 (text as given by the International Aroid Society)',
     'https://www.aroid.org/genera/anthurium/cardiolonchium/papillilaminum.php', 'protologue'),
    ('Anthurium papillilaminum', 'petiole', array['subterete', 'sulcate'], 'petiolus subteres, 16.5-34 cm longus, leviter sulcatus;',
     'Croat 1986, Monogr. Syst. Bot. Missouri Bot. Gard. 14: 152 (text as given by the International Aroid Society)',
     'https://www.aroid.org/genera/anthurium/cardiolonchium/papillilaminum.php', 'protologue')
  ) as s(name, field, vals, quote, source, url, kind)
  join public.cultivars c on c.cultivar_name = s.name and c.type = 'species'
on conflict (cultivar_id, field) do nothing;

commit;
