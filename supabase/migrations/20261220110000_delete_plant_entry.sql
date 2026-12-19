-- 12-20 (owner): deleting a plant also deletes the 図鑑 entry that adding it made, when nothing else is on it.
-- Before this, plants.js deleted the plant row and the new name it had made stayed in the 図鑑 with no plant.
--
-- 1. delete_plant_entry_kept(entry, plant, owner): why the entry must stay (null = it may go with the plant).
--    Internal: only delete_plant calls it (no grants). The conditions, all agreed with the owner 12-20:
--      not_from_plant   the entry was not made by adding a plant (register_plant tags it from_plant)
--      other_owner      it was made by someone else than the plant's owner
--      confirmed        the admin has looked at it: needs_kind is gone, or verified_at / verified_by is set
--      other_plants     another plant (anyone's, any status) carries the name
--      others_photos    a 図鑑 photo by another person (or a 運営 photo, as_official) is on it
--      photo_on_other_plant  one of its 図鑑 photos is used on another plant page
--      human_origins    an origin record that is not AI / database made (provenance ai|database and author.isAI)
--      linked           another entry points at it by id: parent_a_id, parent_b_id, selected_from_id, synonym_of:<id>
--      comments / wishes / favorites / votes   another person's question, 育ててみたい, favourite or vote on it
--      photo_permissions  the admin's photo-permission record names it
--    Housekeeping rows go with the entry by their own ON DELETE CASCADE (post_checks, ai_suggestions,
--    research_requests, origin_translations, the owner's own ask_comments and grow_wishes); the owner's own
--    favorites and origin_votes (by name, no foreign key) are deleted here. Logs without a foreign key
--    (origin_history, origin_append_log, research_origin_requests, post_log, admin_actions) stay, as
--    admin_merge_cultivar leaves them.
-- 2. delete_plant(p_id, p_dry_run): deletes one plant as the client's plants delete did (owner, plants_open() or
--    admin; plant_photos / plant_events / plant_links / plant_register_requests by cascade, grow_wishes.plant_id set
--    null), and the entry too when delete_plant_entry_kept says nothing keeps it. The entry row is locked first
--    (FOR UPDATE), so a plant or photo being added to it at the same moment waits for this and is then refused by its
--    foreign key, or is seen here and keeps the entry.
--    Answers {ok, dry_run, plant_id, entry_id, entry_deleted, entry_name, entry_kept_reason, archive_paths} or
--    {ok:false, error}. archive_paths: the storage paths of the owner's own 図鑑 photos of the entry that went with
--    it (pv:<path> = private-images, else gallery-images); the client removes the files (storage RLS lets the
--    uploader or the admin delete them). p_dry_run: the same answer, nothing deleted (for the confirm text).

create or replace function public.delete_plant_entry_kept(p_cultivar_id bigint, p_plant_id bigint, p_owner uuid)
returns text
language sql
stable
set search_path = public
as $$
  -- KEPT-BEGIN (tests read the lines between the markers)
  select case
    when c.id is null then 'no_entry'
    when not ('from_plant' = any(coalesce(c.tags, '{}'::text[]))) then 'not_from_plant'
    when c.user_id is distinct from p_owner then 'other_owner'
    when not ('needs_kind' = any(coalesce(c.tags, '{}'::text[]))) or c.verified_at is not null or c.verified_by is not null then 'confirmed'
    when exists (select 1 from public.plants p where p.cultivar_id = c.id and p.id <> p_plant_id) then 'other_plants'
    when exists (select 1 from public.cultivar_images i
                  where (i.cultivar_id = c.id or i.cultivar_name = c.cultivar_name)
                    and (i.user_id is distinct from p_owner or coalesce(i.as_official, false))) then 'others_photos'
    when exists (select 1 from public.cultivar_images i join public.plant_photos pp on pp.image_id = i.id
                  where (i.cultivar_id = c.id or i.cultivar_name = c.cultivar_name) and pp.plant_id <> p_plant_id) then 'photo_on_other_plant'
    when c.origins is not null and jsonb_typeof(c.origins) <> 'array' then 'human_origins'
    when exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.origins) = 'array' then c.origins else '[]'::jsonb end) o
                  where not (jsonb_typeof(o) = 'object'
                             and coalesce(o ->> 'provenance', '') in ('ai', 'database')
                             and coalesce(o -> 'author' ->> 'isAI', '') = 'true')) then 'human_origins'
    when exists (select 1 from public.cultivars x
                  where x.id <> c.id
                    and (x.parent_a_id = c.id or x.parent_b_id = c.id or x.selected_from_id = c.id
                         or ('synonym_of:' || c.id) = any(coalesce(x.tags, '{}'::text[])))) then 'linked'
    when exists (select 1 from public.ask_comments a where a.cultivar_id = c.id and a.user_id is distinct from p_owner) then 'comments'
    when exists (select 1 from public.grow_wishes w where w.cultivar_id = c.id and w.user_id is distinct from p_owner) then 'wishes'
    when exists (select 1 from public.favorites f where f.cultivar_name = c.cultivar_name and f.user_id is distinct from p_owner) then 'favorites'
    when exists (select 1 from public.origin_votes v where v.cultivar_name = c.cultivar_name and v.user_id is distinct from p_owner) then 'votes'
    when exists (select 1 from public.photo_permissions pm where pm.cultivar_id = c.id or pm.cultivar_name = c.cultivar_name) then 'photo_permissions'
    else null
  end
  from (select 1) one
  left join public.cultivars c on c.id = p_cultivar_id
  -- KEPT-END
$$;
revoke all on function public.delete_plant_entry_kept(bigint, bigint, uuid) from public, anon, authenticated;

create or replace function public.delete_plant(p_id bigint, p_dry_run boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v public.plants%rowtype;
  c public.cultivars%rowtype;
  v_reason text;
  v_paths jsonb := '[]'::jsonb;
  v_go boolean := false;
  v_name text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  if not (public.plants_open() or v_admin) then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if p_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into v from public.plants where id = p_id for update;
  -- someone else's plant answers as if it were not there (the admin may delete any)
  if not found or (v.user_id is distinct from v_uid and not v_admin) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v.cultivar_id is not null then
    if not coalesce(p_dry_run, false) then
      -- register_plant's lock for this spelling first (it takes it before touching the entry, so no deadlock):
      -- someone adding the same name now waits, then finds no entry and makes a fresh one
      select c0.cultivar_name into v_name from public.cultivars c0 where c0.id = v.cultivar_id;
      if v_name is not null then
        perform pg_advisory_xact_lock(hashtext('ao_plant_name:' || public.plant_name_key(v_name)));
      end if;
    end if;
    -- the entry row: a plant or photo being added to it by id now waits for this transaction
    select * into c from public.cultivars where id = v.cultivar_id for update;
  end if;
  v_reason := public.delete_plant_entry_kept(v.cultivar_id, v.id, v.user_id);
  v_go := v_reason is null and c.id is not null;
  if v_go then
    select coalesce(jsonb_agg(i.storage_path order by i.storage_path), '[]'::jsonb) into v_paths
      from public.cultivar_images i
     where (i.cultivar_id = c.id or i.cultivar_name = c.cultivar_name) and coalesce(i.storage_path, '') <> '';
  end if;

  if not coalesce(p_dry_run, false) then
    delete from public.plants where id = v.id;
    if v_go then
      delete from public.cultivar_images i where i.cultivar_id = c.id or i.cultivar_name = c.cultivar_name;
      delete from public.favorites f where f.cultivar_name = c.cultivar_name and f.user_id = v.user_id;
      delete from public.origin_votes ov where ov.cultivar_name = c.cultivar_name and ov.user_id = v.user_id;
      delete from public.cultivars where id = c.id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'dry_run', coalesce(p_dry_run, false),
    'plant_id', v.id,
    'entry_id', v.cultivar_id,
    'entry_deleted', v_go,
    'entry_name', case when c.id is not null then replace(c.cultivar_name, ' [Seedling]', '') end,
    'entry_kept_reason', v_reason,
    'archive_paths', v_paths);
end $$;
revoke all on function public.delete_plant(bigint, boolean) from public, anon;
grant execute on function public.delete_plant(bigint, boolean) to authenticated;
