-- 12-19 20261219950000_hide_unconfirmed_names.sql: while plants_open() is false the two functions answer exactly
-- as before (every caller, every sort and search); once it is true a name waiting for its kind (needs_kind) is in
-- neither the genus counts nor the genus list and its search, and still reads by its own row.
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAIL %', label; end if; raise notice 'ok %', label; end $$;

\set asA 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000a'', admin = true; set role authenticated;'
\set asB 'reset role; update auth.ctx set uid = ''00000000-0000-0000-0000-00000000000b'', admin = false; set role authenticated;'
\set asAnon 'reset role; update auth.ctx set uid = null, admin = false; set role anon;'
\set asDb 'reset role; update auth.ctx set uid = null, admin = false;'

-- every answer the two functions give, for each caller: the test's own record of "before" and "after"
:asDb
create table public.answers (phase text, who text, call text, j jsonb);
grant all on public.answers to anon, authenticated;
create function public.record_answers(p_phase text, p_who text) returns void language plpgsql as $$
declare g text; tf text; so text; se text;
begin
  insert into public.answers values (p_phase, p_who, 'counts', public.get_genus_counts());
  foreach g in array array['Anthurium', 'Monstera'] loop
    foreach tf in array array['all', 'species', 'clone', 'cultivar', 'seedling'] loop
      foreach so in array array['name', 'newest', 'trust'] loop
        foreach se in array array['', 'night', 'ナイト', 'new', 'magn'] loop
          insert into public.answers values (p_phase, p_who, g || '/' || tf || '/' || so || '/' || se,
            public.get_cultivars_paginated(g, tf, so, nullif(se, ''), 50, 0, null));
        end loop;
      end loop;
    end loop;
  end loop;
end $$;
grant execute on function public.record_answers(text, text) to anon, authenticated;
create function pg_temp.same(a text, b text) returns boolean language sql as $$
  select not exists (select 1 from public.answers x full join public.answers y
                       on y.phase = b and x.who = y.who and x.call = y.call
                     where (x.phase = a or x.phase is null) and (y.phase = b or y.phase is null)
                       and (x.j is distinct from y.j)) $$;
create function pg_temp.names(p_phase text, p_who text, p_call text) returns text[] language sql as $$
  select coalesce(array_agg(i ->> 'cultivar_name' order by i ->> 'cultivar_name'), '{}')
  from public.answers a, jsonb_array_elements(a.j -> 'items') i where a.phase = p_phase and a.who = p_who and a.call = p_call $$;
create function pg_temp.answer(p_phase text, p_who text, p_call text) returns jsonb language sql as $$
  select j from public.answers where phase = p_phase and who = p_who and call = p_call $$;

:asAnon
select public.record_answers('before', 'anon');
:asB
select public.record_answers('before', 'B');
:asA
select public.record_answers('before', 'A');
:asDb
select pg_temp.ok('before-shows-new-names', 'Anthurium newname' = any(pg_temp.names('before', 'anon', 'Anthurium/all/name/'))
                                          and (pg_temp.answer('before', 'anon', 'counts') ->> 'Monstera')::int = 2);

-- ---------- the file, twice ----------
\i supabase/migrations/20261219950000_hide_unconfirmed_names.sql
\i supabase/migrations/20261219950000_hide_unconfirmed_names.sql
select pg_temp.ok('timeout-kept', (select proconfig @> array['statement_timeout=5s'] from pg_proc where proname = 'get_cultivars_paginated')
                                and (select proconfig @> array['statement_timeout=5s'] from pg_proc where proname = 'get_genus_counts'));
select pg_temp.ok('anon-may-call', has_function_privilege('anon', 'public.get_genus_counts()', 'execute')
                                and has_function_privilege('anon', 'public.get_cultivars_paginated(text, text, text, text, integer, integer, text)', 'execute'));

-- ---------- 1 closed (plants_open() false): every answer as before ----------
:asAnon
select public.record_answers('closed', 'anon');
:asB
select public.record_answers('closed', 'B');
:asA
select public.record_answers('closed', 'A');
:asDb
select pg_temp.ok('closed-same-as-before', pg_temp.same('before', 'closed') and pg_temp.same('closed', 'before'));
select pg_temp.ok('closed-answers-counted', (select count(*) from public.answers where phase = 'closed') = (select count(*) from public.answers where phase = 'before'));

-- ---------- 2 open (plants_open() true): the new names leave the lists, nothing else does ----------
create or replace function public.plants_open()
returns boolean language sql stable set search_path to 'public' as $$ select true $$;
:asAnon
select public.record_answers('open', 'anon');
:asB
select public.record_answers('open', 'B');
:asA
select public.record_answers('open', 'A');
:asDb
select pg_temp.ok('open-counts', (pg_temp.answer('open', 'anon', 'counts') ->> 'Anthurium')::int = (pg_temp.answer('before', 'anon', 'counts') ->> 'Anthurium')::int - 2
                              and (pg_temp.answer('open', 'anon', 'counts') ->> 'Monstera')::int = 1);
select pg_temp.ok('open-counts-owner-too', (pg_temp.answer('open', 'B', 'counts') ->> 'Anthurium')::int = (pg_temp.answer('before', 'B', 'counts') ->> 'Anthurium')::int - 2);
select pg_temp.ok('open-list', not ('Anthurium newname' = any(pg_temp.names('open', 'anon', 'Anthurium/all/name/')))
                            and not ('Anthurium ''Night Sky''' = any(pg_temp.names('open', 'anon', 'Anthurium/all/newest/')))
                            and 'Anthurium ''Quick''' = any(pg_temp.names('open', 'anon', 'Anthurium/all/newest/'))
                            and 'Anthurium magnificum' = any(pg_temp.names('open', 'anon', 'Anthurium/all/name/')));
select pg_temp.ok('open-list-owner-admin', not ('Anthurium newname' = any(pg_temp.names('open', 'B', 'Anthurium/all/name/')))
                                        and not ('Anthurium newname' = any(pg_temp.names('open', 'A', 'Anthurium/all/name/'))));
select pg_temp.ok('open-search', pg_temp.names('open', 'anon', 'Anthurium/all/name/night') = '{}'
                              and pg_temp.names('open', 'anon', 'Anthurium/all/name/ナイト') = '{}'
                              and pg_temp.names('before', 'anon', 'Anthurium/all/name/ナイト') = array['Anthurium ''Night Sky''']
                              and pg_temp.names('open', 'anon', 'Anthurium/all/name/magn') = array['Anthurium magnificum']);
select pg_temp.ok('open-total', (pg_temp.answer('open', 'anon', 'Anthurium/all/name/') ->> 'total')::int = (pg_temp.answer('before', 'anon', 'Anthurium/all/name/') ->> 'total')::int - 2);
-- the other names answer exactly as before: take the new names out of "before" and it is "open"
select pg_temp.ok('open-nothing-else', not exists (
  select 1 from public.answers b join public.answers o on o.phase = 'open' and o.who = b.who and o.call = b.call
  where b.phase = 'before' and b.call <> 'counts'
    and (select coalesce(jsonb_agg(i), '[]') from jsonb_array_elements(b.j -> 'items') i where i ->> 'cultivar_name' not in ('Anthurium newname', 'Anthurium ''Night Sky''', 'Monstera newmonstera'))
        is distinct from (o.j -> 'items')));
-- the row itself is still there for its page (cultivars RLS untouched)
:asAnon
select pg_temp.ok('open-row-readable', exists (select 1 from public.cultivars where cultivar_name = 'Anthurium newname'));
