-- Scenarios: an admin posts a new entry as 運営 for a provider; the entry's foot; a member's forgery; taking it down.
\set QUIET on
-- the admin posts 'Anthurium P' through the site's form: the row is the admin's, its record names the provider
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
insert into public.cultivars (cultivar_name, type, user_id, origins) values ('Anthurium P', 'hybrid', auth.uid(),
  '[{"id":"22222222-2222-2222-2222-222222222222","body":"Pさんの温室で2019年に交配","source_type":"manual","provenance":"contributor","author":{"isAI":false,"official":true,"role":"provider","name":"運営","teller":"Pさん","teller_instagram":"p.grower","posted_by":"00000000-0000-0000-0000-00000000000a"}}]');
select 'admin post: ' || (o -> 'author' ->> 'official') || ' / ' || (o -> 'author' ->> 'role') || ' / ' || (o -> 'author' ->> 'teller') || ' / has id ' || (o ? 'id')
  from public.cultivars, jsonb_array_elements(origins) o where cultivar_name = 'Anthurium P';
insert into public.photo_permissions (kind, cultivar_id, cultivar_name, photographer, photographer_instagram, granted_on, granted_via, excerpt)
  select 'post', id, cultivar_name, 'Pさん', 'p.grower', date '2026-12-05', 'Instagram DM', 'Pさんの温室で2019年に交配' from public.cultivars where cultivar_name = 'Anthurium P';
insert into public.cultivar_images (cultivar_name, storage_path, user_id, credit) values ('Anthurium P', 'Anthurium_P/1.jpg', auth.uid(), 'Pさん');
insert into public.photo_permissions (kind, image_id, cultivar_name, storage_path, photographer, post_id)
  select 'photo', i.id, i.cultivar_name, i.storage_path, 'Pさん', (select id from public.photo_permissions where kind = 'post')
    from public.cultivar_images i where i.storage_path = 'Anthurium_P/1.jpg';
select 'linked photo: ' || count(*) from public.photo_permissions where post_id is not null;
-- a member adds their own record to the same entry (anyone may)
reset role;
update public.cultivars set origins = origins || '[{"id":"33333333-3333-3333-3333-333333333333","body":"Bさんの話","source_type":"manual","provenance":"contributor","author":{"isAI":false,"name":"B","user_id":"00000000-0000-0000-0000-00000000000b"}}]'
 where cultivar_name = 'Anthurium P';
-- anyone reads the foot (the site reads cultivars as anon too)
grant select on public.cultivars to anon;
update auth.ctx set uid = null, role = 'anon', admin = false;
set role anon;
select 'foot (anon): ' || public.get_official_poster((select id from public.cultivars where cultivar_name = 'Anthurium P'))::text;
select 'foot of a plain entry: ' || coalesce(public.get_official_poster((select id from public.cultivars where cultivar_name = 'Monstera X'))::text, 'null');
select 'anon may read permissions: ' || has_table_privilege('anon', 'public.photo_permissions', 'select');
reset role;
-- a member cannot write the post permission, nor take the post down, nor forge a provider record on their entry
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000b', role = 'authenticated', admin = false;
set role authenticated;
select 'member revoke: ' || (public.revoke_official_post((select id from public.photo_permissions where kind = 'post')) ->> 'error');
insert into public.cultivars (cultivar_name, type, user_id, origins) values ('Fake Q', 'hybrid', auth.uid(),
  '[{"body":"mine","author":{"isAI":false,"official":true,"role":"provider","name":"運営","teller":"偽"}}]');
select 'member forge: ' || coalesce(o -> 'author' ->> 'official', 'none') || ' / teller ' || coalesce(o -> 'author' ->> 'teller', 'none') || ' / name ' || coalesce(o -> 'author' ->> 'name', 'none')
  from public.cultivars, jsonb_array_elements(origins) o where cultivar_name = 'Fake Q';
select 'foot of forged: ' || coalesce(public.get_official_poster((select id from public.cultivars where cultivar_name = 'Fake Q'))::text, 'null');
reset role;
-- a vote on the provider's record, then Pさん asks to take the post down
insert into public.origin_votes (cultivar_name, origin_id, user_id, vote_type)
  select 'Anthurium P', (o ->> 'id')::uuid, '00000000-0000-0000-0000-00000000000b', 'agree'
    from public.cultivars, jsonb_array_elements(origins) o where cultivar_name = 'Anthurium P';
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
select 'wrong kind: ' || (public.revoke_official_post((select id from public.photo_permissions where kind = 'photo')) ->> 'error');
select 'admin revoke: ' || public.revoke_official_post((select id from public.photo_permissions where kind = 'post'), '12/6 DMで外してほしいと連絡')::text;
select 'again: ' || (public.revoke_official_post((select id from public.photo_permissions where kind = 'post')) ->> 'error');
select 'left: ' || coalesce(string_agg(coalesce(o -> 'author' ->> 'teller', o -> 'author' ->> 'name'), ', ' order by ord), '(none)')
  from public.cultivars, jsonb_array_elements(origins) with ordinality t(o, ord) where cultivar_name = 'Anthurium P';
select 'votes left: ' || count(*) from public.origin_votes where cultivar_name = 'Anthurium P';
select 'foot after: ' || public.get_official_poster((select id from public.cultivars where cultivar_name = 'Anthurium P'))::text;
select 'kept: ' || photographer || ' / revoked ' || (revoked_on is not null) || ' / ' || revoked_note || ' / ' || excerpt from public.photo_permissions where kind = 'post';
reset role;
-- a post by someone else than the entry's owner: the contributor-text guard lets the take-down through
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
insert into public.cultivars (cultivar_name, type, user_id, origins) values ('Anthurium R', 'hybrid', auth.uid(),
  '[{"id":"44444444-4444-4444-4444-444444444444","body":"Rさんの話","source_type":"manual","provenance":"contributor","author":{"isAI":false,"official":true,"role":"provider","name":"運営","teller":"Rさん"}}]');
insert into public.photo_permissions (kind, cultivar_id, cultivar_name, photographer) select 'post', id, cultivar_name, 'Rさん' from public.cultivars where cultivar_name = 'Anthurium R';
reset role;
update public.cultivars set user_id = '00000000-0000-0000-0000-0000000000cc' where cultivar_name = 'Anthurium R';
set role authenticated;
select 'revoke on another''s row: ' || (public.revoke_official_post((select id from public.photo_permissions where photographer = 'Rさん')) ->> 'removed');
reset role;
-- a story taken down on an entry with parents: the parents (no id) and the other records stay
update auth.ctx set uid = '00000000-0000-0000-0000-00000000000a', role = 'authenticated', admin = true;
set role authenticated;
insert into public.cultivars (cultivar_name, type, user_id, origins) values ('Anthurium S', 'hybrid', auth.uid(),
  '[{"id":"55555555-5555-5555-5555-555555555555","body":"Sの話","source_type":"manual","author":{"isAI":false,"name":"はれ"}},{"_type":"formula","formula":{"mother":"A","father":"B"}}]');
select 'story: ' || (public.append_official_origin('Anthurium S', 'Tさんから聞いた話', 'Tさん') ->> 'success');
select 'story down: ' || (public.revoke_official_origin((select id from public.photo_permissions where photographer = 'Tさん')) ->> 'removed');
select 'kept on S: ' || string_agg(coalesce(o ->> '_type', o ->> 'body'), ', ' order by ord)
  from public.cultivars, jsonb_array_elements(origins) with ordinality t(o, ord) where cultivar_name = 'Anthurium S';
reset role;
