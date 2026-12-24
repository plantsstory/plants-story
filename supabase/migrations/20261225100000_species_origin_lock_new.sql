-- 12-25 (owner: 「新しい原種を登録するときの穴も閉じて」): two ways that 20261225090000 left open.
-- 1. A new 原種 sent by a person who is not an admin starts without a 由来 record, whatever was sent with it: the site's
--    own form sends none, and post-check fills it from the databases.
-- 2. A Clone / Hybrid with records cannot be turned into a 原種 by its poster (the edit form never offers it).
-- Nothing already written is touched. The rest of the function is as it was.
create or replace function public.cultivars_species_origin_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if NEW.type is distinct from 'species' then return NEW; end if;
  if coalesce(auth.jwt() ->> 'role', '') not in ('anon', 'authenticated') or public.is_admin() then return NEW; end if;
  if TG_OP = 'INSERT' then
    NEW.origins := '[]'::jsonb;
    return NEW;
  end if;
  if OLD.type is distinct from 'species' and jsonb_typeof(NEW.origins) = 'array' and jsonb_array_length(NEW.origins) > 0 then
    raise exception '由来のある記録の種類を原種に変えることは、運営だけができます。' using errcode = 'P0001';
  end if;
  if NEW.origins is not distinct from OLD.origins then return NEW; end if;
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
  before insert or update of origins, type on public.cultivars
  for each row execute function public.cultivars_species_origin_guard();
