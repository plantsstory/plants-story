-- 12-25 (owner: 「2もOK」): the 由来 of a 原種 comes from the taxonomic sources and the admin. The page's form was closed
-- to visitors on 12-24; this closes the way around the page. On a species entry, a signed-in person who is not an admin
-- can no longer add or remove a record, or change the words, fields or sources of one, whichever function they call
-- (append_origin, update_with_edit_key_hash). Votes and the check marks change none of these and
-- pass. The service role (the AI and the databases) and SQL pass. Nothing already written is touched.
create or replace function public.cultivars_species_origin_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if NEW.type is distinct from 'species' or NEW.origins is not distinct from OLD.origins then return NEW; end if;
  if coalesce(auth.jwt() ->> 'role', '') not in ('anon', 'authenticated') or public.is_admin() then return NEW; end if;
  -- counted, so that a copy of a record that is there is a new record too
  if exists (
    select 1
      from (select jsonb_build_array(n -> '_type', n -> 'body', n -> 'body_en', n -> 'structured', n -> 'formula', n -> 'sources') k, count(*) c
              from jsonb_array_elements(case when jsonb_typeof(NEW.origins) = 'array' then NEW.origins else '[]'::jsonb end) n group by 1) a
      full join (select jsonb_build_array(o -> '_type', o -> 'body', o -> 'body_en', o -> 'structured', o -> 'formula', o -> 'sources') k, count(*) c
              from jsonb_array_elements(case when jsonb_typeof(OLD.origins) = 'array' then OLD.origins else '[]'::jsonb end) o group by 1) b
        on b.k = a.k
     where a.c is distinct from b.c
  ) then
    raise exception '原種の由来は、分類の文献やデータベースから載せています。ここからは追加・変更・削除できません。' using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;
revoke all on function public.cultivars_species_origin_guard() from public, anon, authenticated;

drop trigger if exists cultivars_species_origin_guard_trg on public.cultivars;
create trigger cultivars_species_origin_guard_trg
  before update of origins on public.cultivars
  for each row execute function public.cultivars_species_origin_guard();
