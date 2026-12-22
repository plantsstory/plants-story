-- 2026-12-23 原種の「生え方」: herbarium labels as a second source (owner: 「認める」)
--
-- Some species have no growth habit in any description that could be read (magnificum, veitchii). Their collectors
-- wrote it on the labels. source_kind 'specimen' stores that apart from a description: only for the habit, only with
-- the page of the specimen quoted, and with how many labels of wild plants say each habit (label_counts, e.g.
-- {"terrestrial": 4, "epiphytic": 1}), so a label that disagrees is shown too. The words are still checked by
-- species_trait_ok. No row is written here and the rows already stored are not touched.
begin;

alter table public.species_traits add column if not exists label_counts jsonb;

create or replace function public.species_label_counts_ok(p_vals text[], p_counts jsonb)
returns boolean
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  k text;
  n jsonb;
begin
  if p_counts is null or jsonb_typeof(p_counts) <> 'object' or p_counts = '{}'::jsonb then
    return false;
  end if;
  for k, n in select * from jsonb_each(p_counts) loop
    if k not in ('epiphytic', 'terrestrial', 'hemiepiphytic', 'lithophytic') or jsonb_typeof(n) <> 'number'
       or (n #>> '{}') !~ '^[1-9][0-9]{0,2}$' then
      return false;
    end if;
  end loop;
  return p_counts ?& p_vals;
end;
$$;
grant execute on function public.species_label_counts_ok(text[], jsonb) to anon, authenticated;

alter table public.species_traits drop constraint if exists species_traits_source_kind_check;
alter table public.species_traits add constraint species_traits_source_kind_check
  check (source_kind is null or source_kind in ('protologue', 'redescription', 'specimen'));
alter table public.species_traits drop constraint if exists species_traits_specimen;
alter table public.species_traits add constraint species_traits_specimen check (
  case when coalesce(source_kind, '') = 'specimen'
    then field = 'habit' and url is not null and public.species_label_counts_ok(vals, label_counts)
    else label_counts is null end);

-- one more parameter: the old function goes, so a call without it is not ambiguous (it has a default)
drop function if exists public.admin_set_species_trait(bigint, text, text[], text, text, text, text);
create or replace function public.admin_set_species_trait(
  p_cultivar_id bigint, p_field text, p_vals text[], p_quote text, p_source text,
  p_url text default null, p_source_kind text default null, p_label_counts jsonb default null)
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
  if p_source_kind = 'specimen' and (p_field <> 'habit' or coalesce(p_url, '') !~* '^https?://'
      or not public.species_label_counts_ok(p_vals, p_label_counts)) then
    return jsonb_build_object('success', false, 'error', 'a specimen needs its page and the counts');
  end if;
  insert into public.species_traits as t (cultivar_id, field, vals, quote, source, url, source_kind, label_counts, filled_by, model, updated_by, updated_at)
  values (p_cultivar_id, p_field, p_vals, v_quote, btrim(p_source), nullif(btrim(coalesce(p_url, '')), ''),
          nullif(p_source_kind, ''), case when p_source_kind = 'specimen' then p_label_counts end, 'admin', null, auth.uid(), now())
  on conflict (cultivar_id, field) do update
     set vals = excluded.vals, quote = excluded.quote, source = excluded.source, url = excluded.url,
         source_kind = excluded.source_kind, label_counts = excluded.label_counts, filled_by = 'admin', model = null, updated_by = excluded.updated_by,
         updated_at = now();
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_set_species_trait(bigint, text, text[], text, text, text, text, jsonb) from public, anon;
grant execute on function public.admin_set_species_trait(bigint, text, text[], text, text, text, text, jsonb) to authenticated;

do $$
begin
  if not public.species_label_counts_ok(array['terrestrial'], '{"terrestrial": 4, "epiphytic": 1}')
    or public.species_label_counts_ok(array['terrestrial'], '{"epiphytic": 1}')
    or public.species_label_counts_ok(array['terrestrial'], '{"terrestrial": 0}')
    or public.species_label_counts_ok(array['terrestrial'], '{"terrestrial": "4"}')
    or public.species_label_counts_ok(array['terrestrial'], '{"terrestrial": 4, "tree": 1}')
    or public.species_label_counts_ok(array['terrestrial'], null) then
    raise exception 'species_label_counts_ok does not work as meant';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
