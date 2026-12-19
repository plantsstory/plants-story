-- 12-19 個人の株ページ: 報告 (通報) on a plant page (20261219500000_plants_reports.sql) — the existing 報告
-- (deletion_requests via submit_deletion_request) takes target 'plant', with get_plant's visibility rule.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin execute stmt; raise exception 'FAIL % (it went through)', label;
exception when others then
  if sqlerrm like 'FAIL %' then raise; end if;
  if expect is not null and sqlerrm not like '%' || expect || '%' then raise exception 'FAIL % (wrong error: %)', label, sqlerrm; end if;
  raise notice 'ok %', label; end $$;
create function pg_temp.pid(n text) returns bigint language sql security definer as $$ select id from public.plants where nickname = n $$;
create function pg_temp.reports(p_id bigint) returns int language sql security definer as $$
  select count(*)::int from public.deletion_requests where target_type = 'plant' and target_id = p_id::text $$;
create function pg_temp.report_row(p_id bigint) returns public.deletion_requests language sql security definer as $$
  select * from public.deletion_requests where target_type = 'plant' and target_id = p_id::text order by id desc limit 1 $$;
-- send one report and answer its error text ('' when it went through)
create function pg_temp.send(p_type text, p_id text, p_reason text default 'spam') returns text language plpgsql as $$
declare r jsonb;
begin
  r := public.submit_deletion_request(p_type, p_id, 'from the browser', p_reason, null);
  return case when (r ->> 'success')::boolean then '' else coalesce(r ->> 'error', '?') end;
end $$;
create function pg_temp.open_gate(p_on boolean) returns void language plpgsql security definer as $$
begin
  execute format('create or replace function public.plants_open() returns boolean language sql stable set search_path to ''public'' as $f$ select %L::boolean $f$', p_on);
end $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asC 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000c'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- ---------- 0 the file's shape ----------
select pg_temp.ok('rpc-rights', has_function_privilege('anon', 'public.submit_deletion_request(text, text, text, text, text)', 'execute')
                                and has_function_privilege('authenticated', 'public.submit_deletion_request(text, text, text, text, text)', 'execute')
                                and not has_function_privilege('authenticated', 'public.admin_item_poster(text, text)', 'execute'));
select pg_temp.ok('case-check-plant', (select pg_get_constraintdef(oid) like '%plant%' and pg_get_constraintdef(oid) like '%comment%'
                                         from pg_constraint where conname = 'admin_cases_item'));

-- ---------- 1 setup (as the database) ----------
insert into auth.users values ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', null), ('00000000-0000-0000-0000-00000000000d', 'D', 'd', null);
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility) values
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BPUB', 'public'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BPRIV', 'private'),
 ('00000000-0000-0000-0000-00000000000b', 1, 'x', 'BHID', 'public'),
 ('00000000-0000-0000-0000-00000000000a', 1, 'x', 'APUB', 'public'),
 ('00000000-0000-0000-0000-00000000000d', 1, 'x', 'D1', 'public'),
 ('00000000-0000-0000-0000-00000000000d', 1, 'x', 'D2', 'public'),
 ('00000000-0000-0000-0000-00000000000d', 1, 'x', 'D3', 'public');
:asA
select pg_temp.ok('setup-hide', (public.admin_hide_plant(pg_temp.pid('BHID'), true) ->> 'success')::boolean);

-- ---------- 2 the trial: the gate is closed ----------
:asC
select pg_temp.ok('closed-member', pg_temp.send('plant', pg_temp.pid('BPUB')::text) = '株ページが見つかりません');
:asAnon
select pg_temp.ok('closed-anon', pg_temp.send('plant', pg_temp.pid('BPUB')::text) = '株ページが見つかりません');
select pg_temp.ok('closed-nothing-stored', pg_temp.reports(pg_temp.pid('BPUB')) = 0);
-- the admin sees public plants during the trial, so may report someone else's
:asA
select pg_temp.ok('closed-admin', pg_temp.send('plant', pg_temp.pid('BPUB')::text) = '');
select pg_temp.ok('admin-not-private', pg_temp.send('plant', pg_temp.pid('BPRIV')::text) = '株ページが見つかりません');
select pg_temp.ok('admin-not-own', pg_temp.send('plant', pg_temp.pid('APUB')::text) = '自分の株は報告できません');
:asDb
delete from public.deletion_requests;

-- ---------- 3 open to everyone ----------
select pg_temp.open_gate(true);
:asC
select pg_temp.ok('member-public', pg_temp.send('plant', pg_temp.pid('BPUB')::text) = '');
select pg_temp.ok('member-stored', (select r.user_id = '00000000-0000-0000-0000-00000000000c' and r.status = 'pending' and r.reason = 'spam'
                                      from (select (pg_temp.report_row(pg_temp.pid('BPUB'))).*) r));
-- the name is the database's own, not what the browser sent
select pg_temp.ok('name-from-db', (pg_temp.report_row(pg_temp.pid('BPUB'))).target_name = 'Anthurium carlablackiae（BPUB）');
-- the reporter cannot read the reports back (admin only)
select pg_temp.ok('member-cannot-read', (select count(*) from public.deletion_requests) = 0);
select pg_temp.ok('member-private', pg_temp.send('plant', pg_temp.pid('BPRIV')::text) = '株ページが見つかりません');
select pg_temp.ok('member-hidden', pg_temp.send('plant', pg_temp.pid('BHID')::text) = '株ページが見つかりません');
select pg_temp.ok('member-missing', pg_temp.send('plant', '999999') = '株ページが見つかりません');
select pg_temp.ok('member-bad-id', pg_temp.send('plant', '1 or 1=1') = '送信内容が正しくありません'
                                   and pg_temp.send('plant', '') = '送信内容が正しくありません'
                                   and pg_temp.send('plant', '12345678901234567890') = '送信内容が正しくありません');
select pg_temp.ok('nothing-stored-for-private', pg_temp.reports(pg_temp.pid('BPRIV')) = 0 and pg_temp.reports(pg_temp.pid('BHID')) = 0);
:asB
select pg_temp.ok('owner-own', pg_temp.send('plant', pg_temp.pid('BPUB')::text) = '自分の株は報告できません');
select pg_temp.ok('owner-own-private', pg_temp.send('plant', pg_temp.pid('BPRIV')::text) = '自分の株は報告できません');
-- same item again within the day: no second row, the first id answers
select pg_temp.ok('dup-one-row', pg_temp.send('plant', pg_temp.pid('APUB')::text) = '' and pg_temp.send('plant', pg_temp.pid('APUB')::text) = ''
                                 and pg_temp.reports(pg_temp.pid('APUB')) = 1);
-- a closed report lets a new one in
:asA
update public.deletion_requests set status = 'rejected', resolved_at = now() where target_type = 'plant' and target_id = pg_temp.pid('APUB')::text;
:asC
select pg_temp.ok('dup-after-closed', pg_temp.send('plant', pg_temp.pid('APUB')::text) = '' and pg_temp.reports(pg_temp.pid('APUB')) = 2);
-- anyone who can see a public page may report it, as for the other kinds
:asAnon
select pg_temp.ok('anon-public', pg_temp.send('plant', pg_temp.pid('D1')::text) = ''
                                 and (pg_temp.report_row(pg_temp.pid('D1'))).user_id is null);
select pg_temp.ok('anon-private', pg_temp.send('plant', pg_temp.pid('BPRIV')::text) = '株ページが見つかりません');
-- the other kinds still work
:asC
select pg_temp.ok('other-kinds', pg_temp.send('profile', '00000000-0000-0000-0000-00000000000b', 'impersonation') = ''
                                 and pg_temp.send('cultivar', '1', 'wrong_info') = '' and pg_temp.send('comment', '7') = '');
select pg_temp.ok('unknown-kind', pg_temp.send('plants', '1') = '送信内容が正しくありません');

-- ---------- 4 rate limits (as for the other kinds) ----------
-- C has sent 5 so far (BPUB, APUB, profile, cultivar, comment): 5 more go, the 11th in the hour does not
:asDb
insert into public.plants (user_id, cultivar_id, cultivar_name, nickname, visibility)
  select '00000000-0000-0000-0000-00000000000d', 1, 'x', 'R' || g, 'public' from generate_series(1, 6) g;
:asC
select pg_temp.ok('rate-under', pg_temp.send('plant', pg_temp.pid('R1')::text) = '' and pg_temp.send('plant', pg_temp.pid('R2')::text) = ''
                                and pg_temp.send('plant', pg_temp.pid('R3')::text) = '' and pg_temp.send('plant', pg_temp.pid('R4')::text) = ''
                                and pg_temp.send('plant', pg_temp.pid('R5')::text) = '');
select pg_temp.ok('rate-per-account', pg_temp.send('plant', pg_temp.pid('R6')::text) like '短時間に送信が多すぎます%'
                                      and pg_temp.reports(pg_temp.pid('R6')) = 0);
-- a duplicate still answers success (no new row), even at the limit
select pg_temp.ok('rate-dup-ok', pg_temp.send('plant', pg_temp.pid('R1')::text) = '');
-- the site-wide 50 an hour
:asDb
insert into public.deletion_requests (target_type, target_id, reason, user_id)
  select 'image', 'x' || g, 'spam', null from generate_series(1, 50) g;
:asAnon
select pg_temp.ok('rate-site', pg_temp.send('plant', pg_temp.pid('D2')::text) like '短時間に送信が多すぎます%');
:asDb
delete from public.deletion_requests where target_type = 'image';

-- ---------- 5 the admin reads and closes them ----------
:asA
select pg_temp.ok('admin-reads', (select count(*) from public.deletion_requests where target_type = 'plant') = 9);
with u as (update public.deletion_requests set status = 'fixed', resolved_at = now()
             where target_type = 'plant' and target_id = pg_temp.pid('R2')::text returning 1)
select pg_temp.ok('admin-closes', (select count(*) from u) = 1);
:asB
with u as (update public.deletion_requests set status = 'rejected' where target_type = 'plant' returning 1)
select pg_temp.ok('member-cannot-close', (select count(*) from u) = 0);

-- ---------- 6 受付簿: a plant page can be named, and its owner found ----------
:asDb
insert into public.admin_cases (item_type, item_id) values ('plant', pg_temp.pid('BPUB')::text);
select pg_temp.ok('case-plant', (select count(*) from public.admin_cases where item_type = 'plant') = 1);
insert into public.admin_cases (item_type, item_id) values ('comment', '1');
select pg_temp.ok('case-comment-still', (select count(*) from public.admin_cases where item_type = 'comment') = 1);
select pg_temp.fails('case-other-refused', $q$insert into public.admin_cases (item_type, item_id) values ('plants', '1')$q$, 'admin_cases_item');
select pg_temp.ok('poster-plant', public.admin_item_poster('plant', pg_temp.pid('BPUB')::text) = '00000000-0000-0000-0000-00000000000b');
select pg_temp.ok('poster-profile-still', public.admin_item_poster('profile', '00000000-0000-0000-0000-00000000000c') = '00000000-0000-0000-0000-00000000000c');

-- ---------- 7 closed again: back to admin only ----------
select pg_temp.open_gate(false);
:asC
select pg_temp.ok('reclosed-member', pg_temp.send('plant', pg_temp.pid('D3')::text) = '株ページが見つかりません');
