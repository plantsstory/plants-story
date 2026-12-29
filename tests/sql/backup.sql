-- 12-29: 1 the weekly copy: only the key opens it, no addresses or mail in it, and what was read can be put back
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;
create function pg_temp.no(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'
:asDb
alter table public.cultivars add column created_ip text, add column edit_key_hash text;
update public.cultivars set created_ip = '192.0.2.1', edit_key_hash = 'h' where id = 10;
create table public.contact_messages (id bigint primary key, email text);
create table public.brand_new (id bigint primary key);
:asAnon
select pg_temp.ok('no key made yet: nothing opens', pg_temp.no('select public.backup_read(null)') and pg_temp.no('select public.backup_read('''')'));
select pg_temp.ok('anon cannot make a key', pg_temp.no('select public.admin_new_backup_key()'));
:asB
select pg_temp.ok('a member cannot make a key or see the state', pg_temp.no('select public.admin_new_backup_key()') and pg_temp.no('select public.admin_backup_status()'));
select pg_temp.ok('the key table is closed', pg_temp.no('select * from public.backup_key'));
:asA
select public.admin_new_backup_key() as k1 \gset
select public.admin_new_backup_key() as k \gset
select pg_temp.ok('a key is long, and new each time', length(:'k') >= 60 and :'k' <> :'k1');
:asDb
select pg_temp.ok('the key itself is not kept', not exists (select 1 from public.backup_key b where b::text like '%' || :'k' || '%'));
:asAnon
select pg_temp.ok('the old key no longer opens', pg_temp.no(format('select public.backup_read(%L)', :'k1')));
select public.backup_read(:'k') as l \gset
select pg_temp.ok('the list: what is copied, and a new table nobody has decided about', :'l'::jsonb -> 'tables' ? 'cultivars' and :'l'::jsonb -> 'tables' ? 'ask_comments' and not (:'l'::jsonb -> 'tables' ? 'contact_messages') and :'l'::jsonb -> 'undecided' = '["brand_new"]');
select pg_temp.ok('the shape of each table is in it, without the columns left out', (:'l'::jsonb -> 'shape' -> 'cultivars' -> 'columns')::text like '%cultivar_name%' and (:'l'::jsonb -> 'shape' -> 'cultivars')::text not like '%created_ip%' and :'l'::jsonb -> 'shape' -> 'cultivars' -> 'key' = '["id"]');
select pg_temp.ok('a table not on the list is refused', pg_temp.no(format('select public.backup_read(%L, %L)', :'k', 'contact_messages')) and pg_temp.no(format('select public.backup_read(%L, %L)', :'k', 'backup_key')));
select public.backup_read(:'k', 'cultivars', 0, 3) as p1 \gset
select public.backup_read(:'k', 'cultivars', 3, 1000) as p2 \gset
:asDb
select pg_temp.ok('the rows come in pages, all of them once, private ones too', jsonb_array_length(:'p1') = 3 and (select count(distinct r ->> 'id') from jsonb_array_elements(:'p1'::jsonb || :'p2'::jsonb) r) = (select count(*) from public.cultivars));
select pg_temp.ok('no address, no key hash', (:'p1'::jsonb || :'p2'::jsonb)::text not like '%192.0.2.1%' and (:'p1'::jsonb || :'p2'::jsonb)::text not like '%edit_key%');
:asAnon
select public.backup_done(:'k', '{"rows": 7}');
select pg_temp.ok('done needs the key too', pg_temp.no('select public.backup_done(''x'', ''{}'')'));
:asA
select pg_temp.ok('the admin sees when the last copy was made', (public.admin_backup_status() ->> 'last_at') is not null and public.admin_backup_status() -> 'last' = '{"rows": 7}');
