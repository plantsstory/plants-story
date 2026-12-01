-- Scenarios for record_visit(): each visitor counted once a day, views capped, admins and bad ids ignored.
-- not logged in: same id three times = 1 person, 3 views; another id = 2 people
select public.record_visit('aaaaaaaaaaaaaaaaaaaa');
select public.record_visit('aaaaaaaaaaaaaaaaaaaa');
select public.record_visit('aaaaaaaaaaaaaaaaaaaa');
select public.record_visit('bbbbbbbbbbbbbbbbbbbb');
-- bad or missing ids are ignored
select public.record_visit(null);
select public.record_visit('short');
select public.record_visit('bad id with spaces!!!!');
do $$ begin
  if (select visitors from visit_daily where logged_in = false) <> 2 then raise exception 'anon visitors %', (select visitors from visit_daily where logged_in = false); end if;
  if (select views from visit_daily where logged_in = false) <> 4 then raise exception 'anon views'; end if;
end $$;
-- logged in: the account counts once whatever id is sent
update auth.ctx set uid = '11111111-1111-1111-1111-111111111111';
select public.record_visit(null);
select public.record_visit('cccccccccccccccccccc');
update auth.ctx set uid = '22222222-2222-2222-2222-222222222222';
select public.record_visit(null);
do $$ begin
  if (select visitors from visit_daily where logged_in) <> 2 then raise exception 'logged visitors'; end if;
  if (select views from visit_daily where logged_in) <> 3 then raise exception 'logged views'; end if;
end $$;
-- admin: not counted
update auth.ctx set uid = '33333333-3333-3333-3333-333333333333', admin = true;
select public.record_visit(null);
do $$ begin if (select views from visit_daily where logged_in) <> 3 then raise exception 'admin counted'; end if; end $$;
-- one visitor counts at most 300 views a day
update auth.ctx set uid = null, admin = false;
select public.record_visit('dddddddddddddddddddd') from generate_series(1, 320);
do $$ begin
  if (select views from visit_seen where key_hash = md5('a:dddddddddddddddddddd:' || ((now() at time zone 'Asia/Tokyo')::date)::text)) <> 300 then raise exception 'cap'; end if;
  if (select views from visit_daily where logged_in = false) <> 304 then raise exception 'anon views after cap %', (select views from visit_daily where logged_in = false); end if;
end $$;
-- the day's cap on new not-logged-in visitors: known visitors still add views, new ones do not
update visit_daily set visitors = 20000 where logged_in = false;
select public.record_visit('eeeeeeeeeeeeeeeeeeee');
select public.record_visit('bbbbbbbbbbbbbbbbbbbb');
do $$ begin
  if (select visitors from visit_daily where logged_in = false) <> 20000 then raise exception 'new visitor over cap'; end if;
  if (select views from visit_daily where logged_in = false) <> 305 then raise exception 'known visitor view over cap'; end if;
end $$;
-- no raw ids or account ids are stored
do $$ begin if exists (select 1 from visit_seen where key_hash like '%aaaa%' or key_hash like '%1111%') then raise exception 'raw id stored'; end if; end $$;
-- old keys are deleted (after 2 days)
insert into visit_seen values ((now() at time zone 'Asia/Tokyo')::date - 5, 'old', false, 1);
update visit_daily set visitors = 0 where logged_in = false;
select public.record_visit(md5(i::text)) from generate_series(1, 400) i;
do $$ begin if exists (select 1 from visit_seen where key_hash = 'old') then raise exception 'old key kept'; end if; end $$;
-- table access: anon cannot read or write; authenticated reads only as admin (RLS)
set role anon;
do $$ begin
  begin perform 1 from visit_daily; raise exception 'anon read daily'; exception when insufficient_privilege then null; end;
  begin insert into visit_daily values (current_date, false, 1, 1); raise exception 'anon insert'; exception when insufficient_privilege then null; end;
  begin perform 1 from visit_seen; raise exception 'anon read seen'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin if (select count(*) from visit_daily) <> 0 then raise exception 'non-admin sees rows'; end if; end $$;
reset role;
update auth.ctx set admin = true;
set role authenticated;
do $$ begin if (select count(*) from visit_daily) <> 2 then raise exception 'admin sees % rows', (select count(*) from visit_daily); end if; end $$;
reset role;
select 'ok';
