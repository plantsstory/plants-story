-- 12-22 species traits: values only with words from the description and a source
create function pg_temp.ok(name text, cond boolean) returns void language plpgsql as $$
begin raise notice '%', case when cond then 'ok   ' else 'FAIL ' end || name; end $$;
set client_min_messages = notice;
select pg_temp.ok('seeded 10 rows for 5 species', (select count(*) = 10 from public.species_traits));
select pg_temp.ok('quotes without sizes', (select bool_and(quote !~ '[0-9.]+ *(cm|mm)') from public.species_traits));
select pg_temp.ok('papillilaminum petiole kept to what its words say', (select vals = array['subterete'] and quote = 'petiolus subteres' from public.species_traits where cultivar_id = 5 and field = 'petiole'));
select pg_temp.ok('every seeded row passes the check', (select bool_and(public.species_trait_ok(field, vals, quote)) from public.species_traits));
select pg_temp.ok('dressleri habit', (select vals = array['terrestrial','lithophytic'] from public.species_traits where cultivar_id = 2 and field = 'habit'));
select pg_temp.ok('word check: terrestrial', public.species_trait_ok('habit', array['terrestrial'], 'Terrestrial; stem short'));
select pg_temp.ok('word check: Latin terrestris', public.species_trait_ok('habit', array['terrestrial'], 'Planta terrestris; caudex brevis'));
select pg_temp.ok('word check: epiphytic not from hemiepiphytic', not public.species_trait_ok('habit', array['epiphytic'], 'Hemiepiphytic; stem'));
select pg_temp.ok('word check: epiphytic not from hemi-epiphytic', not public.species_trait_ok('habit', array['epiphytic'], 'Hemi-epiphytic'));
select pg_temp.ok('word check: hemiepiphytic', public.species_trait_ok('habit', array['hemiepiphytic'], 'Hemiepiphytic; stem'));
select pg_temp.ok('word check: epiphytic', public.species_trait_ok('habit', array['epiphytic'], 'Epiphytic or terrestrial;'));
select pg_temp.ok('word check: both', public.species_trait_ok('habit', array['epiphytic','terrestrial'], 'Epiphytic or terrestrial;'));
select pg_temp.ok('word check: missing word', not public.species_trait_ok('habit', array['epiphytic'], 'Terrestrial; stem short'));
select pg_temp.ok('word check: terete not from subterete', not public.species_trait_ok('petiole', array['terete'], 'petioles subterete, sulcate'));
select pg_temp.ok('word check: subterete', public.species_trait_ok('petiole', array['subterete'], 'petiolus subteres, leviter sulcatus'));
select pg_temp.ok('word check: terete', public.species_trait_ok('petiole', array['terete'], 'petioles terete, 3 mm diam.'));
select pg_temp.ok('word check: D-shaped', public.species_trait_ok('petiole', array['d_shaped'], 'petioles D-shaped, 4 mm'));
select pg_temp.ok('word check: unknown word', not public.species_trait_ok('petiole', array['round'], 'petioles terete'));
select pg_temp.ok('word check: twice', not public.species_trait_ok('petiole', array['terete','terete'], 'petioles terete'));
select pg_temp.ok('word check: no values', not public.species_trait_ok('petiole', array[]::text[], 'petioles terete'));
-- the table itself refuses an unsupported value, whoever writes
do $$ begin
  insert into public.species_traits (cultivar_id, field, vals, quote, source) values (7, 'habit', array['epiphytic'], 'Terrestrial', 'x 2020');
  raise notice 'FAIL table took a value the quote does not say';
exception when check_violation then raise notice 'ok    table refuses a value the quote does not say'; end $$;
do $$ begin
  insert into public.species_traits (cultivar_id, field, vals, quote, source) values (7, 'habit', array['terrestrial'], 'Terrestrial', '  ');
  raise notice 'FAIL table took a row without a source';
exception when check_violation then raise notice 'ok    table refuses a row without a source'; end $$;
-- RPC: members refused, admin allowed, species only
set role authenticated;
select pg_temp.ok('member cannot set', (select (public.admin_set_species_trait(7, 'habit', array['epiphytic'], 'Epiphytic', 'Linden 1873')) ->> 'error' = 'admin only'));
do $$ begin insert into public.species_traits (cultivar_id, field, vals, quote, source) values (7, 'habit', array['epiphytic'], 'Epiphytic', 'x 2020');
  raise notice 'FAIL member wrote the table'; exception when insufficient_privilege then raise notice 'ok    member cannot write the table'; end $$;
select pg_temp.ok('member reads', (select count(*) = 10 from public.species_traits));
reset role;
update auth.ctx set admin = true, uid = '00000000-0000-0000-0000-00000000000a';
set role authenticated;
select pg_temp.ok('admin sets', (select (public.admin_set_species_trait(7, 'habit', array['epiphytic'], ' Epiphytic;  stem  short ', 'Croat 1983, Ann. Missouri Bot. Gard. 70: 300', 'https://example.org/a', 'redescription')) ->> 'success' = 'true'));
select pg_temp.ok('admin quote spaces tidied', (select quote = 'Epiphytic; stem short' from public.species_traits where cultivar_id = 7 and field = 'habit'));
select pg_temp.ok('admin refused when quote does not say it', (select (public.admin_set_species_trait(7, 'petiole', array['terete'], 'petioles sulcate', 'Croat 1983')) ->> 'error' = 'quote does not say it'));
select pg_temp.ok('admin refused without source', (select (public.admin_set_species_trait(7, 'petiole', array['sulcate'], 'petioles sulcate', '')) ->> 'error' = 'no source'));
select pg_temp.ok('admin refused on a hybrid', (select (public.admin_set_species_trait(6, 'habit', array['terrestrial'], 'Terrestrial', 'x 2020')) ->> 'error' = 'species only'));
select pg_temp.ok('admin overwrites an AI row', (select (public.admin_set_species_trait(2, 'habit', array['terrestrial'], 'Terrestrial or lithophytic', 'Croat & Vannini 2010, Aroideana 33: 164')) ->> 'success' = 'true'));
select pg_temp.ok('the row is the admin''s now', (select filled_by = 'admin' and vals = array['terrestrial'] from public.species_traits where cultivar_id = 2 and field = 'habit'));
select pg_temp.ok('admin clears', (select (public.admin_clear_species_trait(7, 'habit')) ->> 'success' = 'true'));
select pg_temp.ok('cleared', not exists (select 1 from public.species_traits where cultivar_id = 7));
set role anon;
select pg_temp.ok('anon reads', (select count(*) = 10 from public.species_traits));
reset role;
