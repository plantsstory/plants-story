-- Daily visits, split by logged in / not logged in, for the admin screen (owner 2026-12-01).
-- Privacy: no IP, no account id and no page address is stored. One visitor is one key, hashed together with the
-- day: a logged-in visitor is the account, a visitor who is not logged in is a random id the browser makes anew
-- each Japan-time day (so the same browser cannot be followed from one day to the next). The keys are kept for
-- 3 days only, to count each visitor once a day; then they are deleted. Only the daily totals stay.
-- Abuse: nobody can write to the tables; the only way in is record_visit(), which counts one key at most 300
-- times a day, takes at most 20,000 new not-logged-in visitors and 200,000 views a day, and ignores admins.
-- Days are Japan time.

create table if not exists public.visit_daily (
  day date not null,
  logged_in boolean not null,
  visitors integer not null default 0,
  views integer not null default 0,
  primary key (day, logged_in)
);

create table if not exists public.visit_seen (
  day date not null,
  key_hash text not null,
  logged_in boolean not null,
  views integer not null default 1,
  primary key (day, key_hash)
);

alter table public.visit_daily enable row level security;
alter table public.visit_seen enable row level security;
revoke all on public.visit_daily from public, anon, authenticated;
revoke all on public.visit_seen from public, anon, authenticated;
grant select on public.visit_daily to authenticated;
drop policy if exists visit_daily_admin_read on public.visit_daily;
create policy visit_daily_admin_read on public.visit_daily for select to authenticated using (public.is_admin());
-- visit_seen has no policy: only record_visit() below touches it

create or replace function public.record_visit(p_visitor text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '5s'
as $$
declare
  v_uid uuid := auth.uid();
  v_in boolean := auth.uid() is not null;
  v_day date := (now() at time zone 'Asia/Tokyo')::date;
  v_key text;
  v_new boolean := false;
  v_visitors int;
  v_views int;
begin
  if public.is_admin() then return; end if;   -- the owner's own browsing is not counted
  if v_in then
    v_key := md5('u:' || v_uid::text || ':' || v_day::text);
  else
    if p_visitor is null or p_visitor !~ '^[A-Za-z0-9_-]{16,64}$' then return; end if;
    v_key := md5('a:' || p_visitor || ':' || v_day::text);
  end if;

  select visitors, views into v_visitors, v_views from visit_daily where day = v_day and logged_in = v_in;
  if coalesce(v_views, 0) >= 200000 then return; end if;

  if not v_in and coalesce(v_visitors, 0) >= 20000 then
    -- the day's cap on new visitors is reached: only visitors already counted today add views
    update visit_seen set views = views + 1 where day = v_day and key_hash = v_key and views < 300;
    if not found then return; end if;
  else
    insert into visit_seen (day, key_hash, logged_in) values (v_day, v_key, v_in)
      on conflict (day, key_hash) do update set views = visit_seen.views + 1 where visit_seen.views < 300
      returning (xmax = 0) into v_new;
    if not found then return; end if;   -- 300 views from this visitor today already
  end if;

  insert into visit_daily (day, logged_in, visitors, views)
    values (v_day, v_in, case when v_new then 1 else 0 end, 1)
    on conflict (day, logged_in) do update
      set visitors = visit_daily.visitors + excluded.visitors, views = visit_daily.views + 1;

  if v_new and random() < 0.02 then
    delete from visit_seen where day < v_day - 2;
  end if;
end;
$$;

revoke execute on function public.record_visit(text) from public;
grant execute on function public.record_visit(text) to anon, authenticated;
