-- 2026-12-19 個人の株ページ: only 実生 (propagation 'seed') may be 自分だけ. NOT APPLIED. Runs after
-- 20261219100000 … 20261219600000 (same night, in that order). Safe to run twice.
--
-- Yuta 12-19: 「現状は実生だけを非表示にできる形で他は全て表示にしましょう」.
--   * a plant whose 増え方 is 実生 may be 公開 or 自分だけ (its owner's choice, as before);
--   * every other plant (Clone, or 増え方 not given) is always 公開: a 'private' sent by the browser, or left from
--     before, becomes 'public'. Changing 増え方 away from 実生 later makes the page public too.
--   * the two older rules still win over this one, because their triggers fire after it (Postgres runs a row's
--     triggers in name order: a_block_suspended_trg, plants_a_seed_only_private, plants_admin_hidden, …,
--     plants_set_name):
--       - plants_admin_hidden: a page 非表示 by the admin is 自分だけ whatever its 増え方;
--       - plants_set_name: a plant on a private (非公開) seedling entry is 自分だけ whatever its 増え方
--         (e.g. a division of one's own private seedling).
--   * one exception, so a deleted entry does not open a page: the update that only clears cultivar_id
--     (on delete set null when the entry is deleted) keeps the visibility it had. The owner's next save goes by
--     the rule again.
--   * admin_hide_plant(…, false) on a non-seed plant: the page is public again at once (before, it stayed 自分だけ
--     until the owner made it public; now the owner has no switch for it, so it would stay hidden forever).
--
-- Read side: nothing is redefined. get_plant, list_plants, cultivar_plant_stats, plant_events_readable and
-- submit_deletion_request already show another person's plant only when it is public (tests/sql/
-- plants-seedling-private.sql checks it): a private seedling is not in, nor counted in, its parent's
-- 「この株から増えた株」 (children, pending_children) for anyone but its owner, and a public child of a private parent
-- gives visitors no parent card at all (no name, owner, nickname, photo or link); only the child's own owner gets
-- the {hidden:true} slot for another person's parent made private later.
-- Rollback: drop trigger plants_a_seed_only_private on public.plants;
--           drop function public.plants_seed_only_private();

create or replace function public.plants_seed_only_private()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  -- the entry was deleted (on delete set null): keep what it was
  if tg_op = 'UPDATE' and old.cultivar_id is not null and new.cultivar_id is null then return new; end if;
  if new.visibility = 'private' and new.propagation is distinct from 'seed' then
    new.visibility := 'public';
  end if;
  return new;
end $$;
revoke all on function public.plants_seed_only_private() from public, anon, authenticated;
drop trigger if exists plants_a_seed_only_private on public.plants;
create trigger plants_a_seed_only_private before insert or update on public.plants
  for each row execute function public.plants_seed_only_private();

-- plants already written as 自分だけ that are not 実生 become public (the later triggers keep admin-hidden ones and
-- ones on a private seedling entry private). Nothing is applied yet on the site, so this is normally no rows.
update public.plants pl set visibility = 'public'
 where pl.visibility = 'private' and pl.propagation is distinct from 'seed'
   and not pl.hidden_by_admin and pl.cultivar_id is not null
   and not exists (select 1 from public.cultivars c where c.id = pl.cultivar_id and coalesce(c.is_private, false));
