-- 2026-12-19 個人の株ページ: 成長記録の「出来事」 (植え替え・新しい葉・開花・株分け・その他). NOT APPLIED.
-- Runs after 20261219100000_plants.sql, 20261219200000_plants_phase2.sql, 20261219300000_plants_phase3.sql,
-- 20261219400000_plants_admin.sql and 20261219500000_plants_reports.sql (same night, in that order). Safe to run twice.
--
-- Until now owners typed these days into the memo (「植え替えた日: 2025.9.1」). One row = one dated thing that happened
-- to one plant; the plant page puts them in the 成長記録 between the photos, by date.
--   kind     'repot' 植え替え / 'leaf' 新しい葉 / 'flower' 開花 / 'division' 株分け / 'other' その他 (the note says what)
--   on_date  the day (not in the future: up to tomorrow, Japan time, so a phone a few hours ahead is not refused)
--   note     optional one line (≤ 200); required for 'other'
-- No photo on an event: photos already carry their own date and note (役割の話し合い 12-19).
--
-- Who sees them: the same people who see the plant page — get_plant's rule (the trial gate, then a public page or
-- one's own) — and the admin, as for plant_photos. Unlike plant_photos (read only through get_plant), the page reads
-- this table directly, so the rule is a policy through plant_events_readable() (security definer: the plants table
-- itself is not readable to visitors).
-- Who writes them: only the plant's owner, only while open (or as the admin), never while 利用停止 (deleting stays
-- open, as for the other tables). The browser may write kind, on_date, note (and plant_id on insert) — nothing else.
-- The plant row going (owner's delete, admin_delete_plant, account deletion) takes its events with it.
-- Rollback: drop table public.plant_events; drop function public.plant_events_readable(bigint);
--           drop function public.plant_events_check();

-- ---------- table ----------
create table if not exists public.plant_events (
  id bigint generated always as identity primary key,
  plant_id bigint not null references public.plants(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  on_date date not null,
  note text,
  created_at timestamptz not null default now(),
  constraint plant_events_kind check (kind in ('repot', 'leaf', 'flower', 'division', 'other')),
  constraint plant_events_date_range check (on_date between date '1950-01-01' and date '2100-12-31'),
  constraint plant_events_note_len check (note is null or length(note) <= 200),
  constraint plant_events_other_says check (kind <> 'other' or (note is not null and length(btrim(note)) > 0))
);
create index if not exists plant_events_plant_idx on public.plant_events (plant_id, on_date, id);

-- ---------- the rules the policies cannot say ----------
-- the note is trimmed (blank = none); the day is not in the future; on update only kind, day and note move;
-- at most 500 events on one plant
create or replace function public.plant_events_check()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  new.note := nullif(btrim(new.note), '');
  if new.on_date > (now() at time zone 'Asia/Tokyo')::date + 1 then
    raise exception using errcode = '23514', hint = 'event_future', message = 'event date is in the future';
  end if;
  if tg_op = 'UPDATE' then
    if new.plant_id is distinct from old.plant_id or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception 'plant event owner and plant cannot change';
    end if;
  else
    if (select count(*) from public.plant_events e where e.plant_id = new.plant_id) >= 500 then
      raise exception using errcode = '23514', hint = 'event_limit', message = 'too many events on this plant';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.plant_events_check() from public, anon, authenticated;
drop trigger if exists plant_events_check on public.plant_events;
create trigger plant_events_check before insert or update on public.plant_events
  for each row execute function public.plant_events_check();

-- 利用停止: the same trigger as plant_photos (20261219400000_plants_admin.sql); its name sorts first, so it runs first
drop trigger if exists a_block_suspended_trg on public.plant_events;
create trigger a_block_suspended_trg before insert or update on public.plant_events
  for each row execute function public.block_suspended_writer();

-- ---------- who may read: whoever may see the plant page ----------
-- get_plant's rule: the trial gate (plants_open() or is_admin()), then a public page or one's own. A page 非表示 by
-- the admin is private (plants_admin_hidden), so it is covered. The admin reads every plant's events, as for
-- plant_photos.
create or replace function public.plant_events_readable(p_plant_id bigint)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select (public.plants_open() or public.is_admin())
     and exists (select 1 from public.plants p
                  where p.id = p_plant_id
                    and (p.visibility = 'public' or (auth.uid() is not null and p.user_id = auth.uid()) or public.is_admin()))
$$;
revoke all on function public.plant_events_readable(bigint) from public;
grant execute on function public.plant_events_readable(bigint) to anon, authenticated;

-- ---------- rights ----------
alter table public.plant_events enable row level security;
revoke all on public.plant_events from anon;
revoke all on public.plant_events from authenticated;
grant select on public.plant_events to anon, authenticated;
grant delete on public.plant_events to authenticated;
-- only these columns may be written by the browser (the id, owner and time are the database's own)
grant insert (plant_id, kind, on_date, note) on public.plant_events to authenticated;
grant update (kind, on_date, note) on public.plant_events to authenticated;

drop policy if exists "Plant events: seen with the plant" on public.plant_events;
create policy "Plant events: seen with the plant" on public.plant_events for select to anon, authenticated
  using (public.plant_events_readable(plant_id));

drop policy if exists "Plant events: owner adds" on public.plant_events;
create policy "Plant events: owner adds" on public.plant_events for insert to authenticated
  with check (
    user_id = auth.uid() and (public.plants_open() or public.is_admin())
    and exists (select 1 from public.plants p where p.id = plant_id and p.user_id = auth.uid())
  );

drop policy if exists "Plant events: owner changes" on public.plant_events;
create policy "Plant events: owner changes" on public.plant_events for update to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()))
  with check (user_id = auth.uid());

drop policy if exists "Plant events: owner removes" on public.plant_events;
create policy "Plant events: owner removes" on public.plant_events for delete to authenticated
  using (user_id = auth.uid() and (public.plants_open() or public.is_admin()));
