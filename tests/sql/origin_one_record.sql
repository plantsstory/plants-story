-- Scenarios for 20261130120000_origin_one_record.sql. Each line printed is ok:<name>; a failure raises.
create or replace function pg_temp.ok(n text, c boolean) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL %', n; end if; raise notice 'ok:%', n; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  update auth.ctx set uid = u::uuid, role = 'authenticated', admin = false $$;

-- 1. backfill: every record has an id, the formula has none, the vote moved to the id of position 0
select pg_temp.ok('ids', (select count(*) = 2 from cultivars c, jsonb_array_elements(c.origins) o where o ? 'id' and not (o ? '_type')));
select pg_temp.ok('formula-no-id', (select count(*) = 0 from cultivars c, jsonb_array_elements(c.origins) o where o ? '_type' and o ? 'id'));
select pg_temp.ok('vote-moved', (select v.origin_id::text = c.origins->0->>'id' from origin_votes v join cultivars c using (cultivar_name)));
select pg_temp.ok('no-history-for-ids', (select count(*) = 0 from origin_history));

-- 2. append_origin
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select pg_temp.ok('append-public', (select (r->>'success')::boolean and (r->>'origin_id') is not null from (select append_origin('Monstera X', '{"body":"B thinks so","trust":99,"author":{"isAI":true}}') r) s));
select pg_temp.ok('append-kept-id', (select (origins->-1->>'id') is not null and (origins->-1->>'trust')::int = 25 and origins->-1->'author'->>'isAI' = 'false' from cultivars where cultivar_name = 'Monstera X'));
select pg_temp.ok('append-seedling-other', (select (append_origin('Seed Y [Seedling]', '{"body":"x"}')->>'success')::boolean = false));
select pg_temp.ok('append-private-other', (select (append_origin('Hidden Z', '{"body":"x"}')->>'success')::boolean = false));
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select pg_temp.ok('append-seedling-own', (select (append_origin('Seed Y [Seedling]', '{"body":"mine"}')->>'success')::boolean));
reset role;
update auth.ctx set uid = null, role = 'anon';
set role authenticated;
select pg_temp.ok('append-anon', (select (append_origin('Monstera X', '{"body":"x"}')->>'success')::boolean = false));
reset role;

-- 3. append_ai_origin: only the server
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin perform append_ai_origin(1, '{"body":"fake"}'); raise exception 'FAIL ai-from-user'; exception when insufficient_privilege then raise notice 'ok:ai-not-for-users'; end $$;
reset role;
update auth.ctx set uid = null, role = 'service_role';
select pg_temp.ok('ai-append', (select (append_ai_origin(1, '{"body":"AI found this","trust":60,"source_type":"ai_research","author":{"isAI":false,"name":"Someone"},"provenance":"contributor","verification":{"x":1}}')->>'success')::boolean));
select pg_temp.ok('ai-record', (select origins->-1->'author'->>'name' = 'AI' and (origins->-1->'author'->>'isAI')::boolean and origins->-1->>'provenance' = 'ai' and not (origins->-1 ? 'verification') and (origins->-1->>'id') is not null from cultivars where id = 1));

-- 4. votes by id: once per person, toggles
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select pg_temp.ok('vote-agree', (select r->>'user_vote' = 'agree' and (r->>'new_agree')::int = 1 from (select cast_origin_vote_by_id('Monstera X', (select (origins->-1->>'id')::uuid from cultivars where id = 1), 'agree') r) s));
select pg_temp.ok('vote-again-takes-back', (select r->'user_vote' = 'null'::jsonb and (r->>'new_agree')::int = 0 from (select cast_origin_vote_by_id('Monstera X', (select (origins->-1->>'id')::uuid from cultivars where id = 1), 'agree') r) s));
select pg_temp.ok('vote-disagree', (select (r->>'new_disagree')::int = 1 from (select cast_origin_vote_by_id('Monstera X', (select (origins->-1->>'id')::uuid from cultivars where id = 1), 'disagree') r) s));
select pg_temp.ok('vote-switch', (select (r->>'new_disagree')::int = 0 and (r->>'new_agree')::int = 1 from (select cast_origin_vote_by_id('Monstera X', (select (origins->-1->>'id')::uuid from cultivars where id = 1), 'agree') r) s));
select pg_temp.ok('vote-unknown-id', (select (cast_origin_vote_by_id('Monstera X', gen_random_uuid(), 'agree')->>'success')::boolean = false));
do $$ begin insert into origin_votes (cultivar_name, origin_id, user_id, vote_type) values ('Monstera X', gen_random_uuid(), auth.uid(), 'agree'); raise exception 'FAIL vote-by-hand'; exception when insufficient_privilege then raise notice 'ok:no-vote-by-hand'; end $$;
reset role;

-- 5. photos: not on someone else's seedling or private entry
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
insert into cultivar_images (cultivar_name, user_id) values ('Monstera X', auth.uid());
select pg_temp.ok('photo-public', true);
do $$ begin insert into cultivar_images (cultivar_name, user_id) values ('Seed Y', auth.uid()); raise exception 'FAIL photo-seedling'; exception when insufficient_privilege then raise notice 'ok:photo-not-on-others-seedling'; end $$;
do $$ begin insert into cultivar_images (cultivar_name, user_id) values ('Nowhere', auth.uid()); raise exception 'FAIL photo-nowhere'; exception when insufficient_privilege then raise notice 'ok:photo-not-without-entry'; end $$;
do $$ begin update cultivar_images set cultivar_name = 'Seed Y' where cultivar_name = 'Monstera X'; raise exception 'FAIL photo-move'; exception when insufficient_privilege then raise notice 'ok:photo-not-moved-to-seedling'; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into cultivar_images (cultivar_name, user_id) values ('Seed Y', auth.uid());
select pg_temp.ok('photo-own-seedling', true);

-- 6. a new entry from the site: the old placeholder is dropped, the record gets an id and is the poster's
insert into cultivars (cultivar_name, type, origins) values ('New W', 'clone',
  '[{"trust":0,"body":"AIによる由来情報の生成待ちです","author":{"isAI":true,"name":"AI (Pending)"}},{"trust":90,"body":"my words","provenance":"ai","author":{"isAI":true}}]');
reset role;
select pg_temp.ok('insert-guard', (select jsonb_array_length(origins) = 1 and origins->0->>'body' = 'my words' and (origins->0->>'trust')::int = 50
  and origins->0->>'provenance' = 'contributor' and origins->0->'author'->>'isAI' = 'false' and (origins->0->>'id') is not null
  from cultivars where cultivar_name = 'New W'));

-- 7. an owner's edit that drops the ids keeps them by the same words
create temp table before_ids as select o->>'body' as body, o->>'id' as id from cultivars c, jsonb_array_elements(c.origins) o where c.id = 1 and not (o ? '_type');
update cultivars set origins = (select jsonb_agg(o - 'id') from jsonb_array_elements(origins) o) where id = 1;
select pg_temp.ok('edit-keeps-ids', (select count(*) = 0 from cultivars c, jsonb_array_elements(c.origins) o where c.id = 1 and not (o ? '_type') and not (o ? 'id')));
select pg_temp.ok('edit-unique-ids', (select count(distinct o->>'id') = count(*) from cultivars c, jsonb_array_elements(c.origins) o where c.id = 1 and not (o ? '_type')));
select pg_temp.ok('edit-same-ids', (select count(*) = 0 from cultivars c, jsonb_array_elements(c.origins) o where c.id = 1 and not (o ? '_type') and not exists (select 1 from before_ids b where b.id = o->>'id')));
