-- Scenarios: who may put a story up as 運営, what the record holds, and taking it down.
\set QUIET on
-- a signed-in member cannot use the admin function
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', role = 'authenticated', admin = false;
set role authenticated;
select 'member append: ' || (public.append_official_origin('Monstera X', '聞いた話', 'Cさん') ->> 'error');
-- the owner of the page tries to make their own record 運営, and to add a forged 運営 record
update public.cultivars set origins = jsonb_set(origins, '{0,author}', (origins -> 0 -> 'author') || '{"official":true,"teller":"偽","teller_instagram":"fake"}')
 where cultivar_name = 'Monstera X';
select 'member forge own: ' || coalesce(origins -> 0 -> 'author' ->> 'official', 'none') || ' / ' || coalesce(origins -> 0 -> 'author' ->> 'teller', 'none') from public.cultivars where cultivar_name = 'Monstera X';
update public.cultivars set origins = origins || '[{"body":"forged","source_type":"manual","author":{"isAI":false,"official":true,"name":"運営","teller":"偽"}}]'
 where cultivar_name = 'Monstera X';
select 'member forge new: ' || coalesce(origins -> 1 -> 'author' ->> 'official', 'none') || ' / name ' || coalesce(origins -> 1 -> 'author' ->> 'name', 'none') from public.cultivars where cultivar_name = 'Monstera X';
-- a new page whose first record claims to be 運営
insert into public.cultivars (cultivar_name, type, user_id, origins) values ('New Z', 'clone', auth.uid(),
  '[{"body":"mine","author":{"isAI":false,"official":true,"teller":"偽"}}]');
select 'member forge insert: ' || coalesce(origins -> 0 -> 'author' ->> 'official', 'none') from public.cultivars where cultivar_name = 'New Z';
update public.cultivars set origins = origins - 1 where cultivar_name = 'Monstera X';
reset role;
-- the admin puts two stories up as 運営 on the same name (two owners told different stories)
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
select 'admin bad ig: ' || (public.append_official_origin('Monstera X', '話', 'Cさん', 'bad name!') ->> 'error');
select 'admin no teller: ' || (public.append_official_origin('Monstera X', '話', '  ') ->> 'error');
select 'admin seedling: ' || (public.append_official_origin('Seed Y [Seedling]', '話', 'Cさん') ->> 'error');
select 'admin first: ' || (public.append_official_origin('Monstera X', '  Cさんの温室で2015年に…  ', 'Cさん', 'c.grower', date '2026-12-05', 'Instagram DM', 'サイトに掲載', 'pv:x/permissions/1.jpg') ->> 'success');
select 'admin second: ' || (public.append_official_origin('Monstera X', 'Dさんによると別の話', 'Dさん') ->> 'success');
select 'record: ' || (o ->> 'body') || ' | trust ' || (o ->> 'trust') || ' | ' || (o ->> 'provenance')
       || ' | author ' || (o -> 'author' ->> 'name') || ' / ' || (o -> 'author' ->> 'teller') || ' / ' || coalesce(o -> 'author' ->> 'teller_instagram', '-')
       || ' / official ' || (o -> 'author' ->> 'official') || ' / user_id ' || coalesce(o -> 'author' ->> 'user_id', 'none')
       || ' / posted_by ' || (o -> 'author' ->> 'posted_by') || ' / has id ' || (o ? 'id')
  from public.cultivars, jsonb_array_elements(origins) o where cultivar_name = 'Monstera X' and o -> 'author' ->> 'official' = 'true';
select 'permission: ' || kind || ' / ' || photographer || ' / ' || coalesce(photographer_instagram, '-') || ' / ' || coalesce(granted_via, '-') || ' / ' || excerpt || ' / origin linked ' || (origin_id is not null)
  from public.photo_permissions order by id;
reset role;
-- a member votes on a 運営 record (the vote function updates origins as the member): its author stays 運営
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', role = 'authenticated', admin = false;
set role authenticated;
update public.cultivars set origins = (
  select jsonb_agg(case when o -> 'author' ->> 'teller' = 'Cさん'
                        then jsonb_set(o || '{"trust":31}', '{author}', (o -> 'author') - 'official' - 'teller') else o end order by ord)
    from jsonb_array_elements(origins) with ordinality t(o, ord))
 where cultivar_name = 'Monstera X';
select 'after member write: ' || (o ->> 'trust') || ' / ' || (o -> 'author' ->> 'official') || ' / ' || (o -> 'author' ->> 'teller')
  from public.cultivars, jsonb_array_elements(origins) o where cultivar_name = 'Monstera X' and o -> 'author' ->> 'teller' = 'Cさん';
select 'member revoke: ' || (public.revoke_official_origin((select min(id) from public.photo_permissions)) ->> 'error');
reset role;
-- a vote on the first story, then Cさん asks to take it down
insert into public.origin_votes (cultivar_name, origin_id, user_id, vote_type)
  select 'Monstera X', origin_id, '00000000-0000-0000-0000-00000000000b', 'agree' from public.photo_permissions where photographer = 'Cさん';
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
select 'admin revoke: ' || (public.revoke_official_origin((select id from public.photo_permissions where photographer = 'Cさん'), '12/6 DMで外してほしいと連絡'))::text;
select 'again: ' || (public.revoke_official_origin((select id from public.photo_permissions where photographer = 'Cさん')) ->> 'error');
select 'left: ' || string_agg(coalesce(o -> 'author' ->> 'teller', o -> 'author' ->> 'name'), ', ' order by ord)
  from public.cultivars, jsonb_array_elements(origins) with ordinality t(o, ord) where cultivar_name = 'Monstera X';
select 'votes left: ' || count(*) from public.origin_votes;
select 'kept: ' || photographer || ' / revoked ' || (revoked_on is not null) || ' / ' || revoked_note || ' / ' || excerpt from public.photo_permissions where photographer = 'Cさん';
-- a photo row's permission still defaults to kind photo
insert into public.photo_permissions (photographer) values ('写真の人');
select 'photo kind: ' || kind from public.photo_permissions where photographer = '写真の人';
reset role;
