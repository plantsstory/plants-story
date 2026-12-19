-- Stubs for the 12-19 「自分の株を登録」 test (20261219800000_plants_register.sql), on top of plants-stub.sql,
-- plants-admin-stub.sql, plants-reports-stub.sql and plant-events-stub.sql: the cultivars columns the file writes
-- (the live table has them), cultivar_images.cultivar_id, and a few names to find.
alter table public.cultivars add column if not exists genus text default 'Anthurium';
alter table public.cultivars add column if not exists origins jsonb default '[]'::jsonb;
alter table public.cultivars add column if not exists votes json default '{}'::json;
alter table public.cultivars add column if not exists ai_status text;
alter table public.cultivars add column if not exists tags text[];
alter table public.cultivars add column if not exists aliases text[];
alter table public.cultivars add column if not exists created_at timestamptz default now();
alter table public.cultivar_images add column if not exists cultivar_id bigint references public.cultivars(id) on delete set null;
update public.cultivars set genus = 'Anthurium';
insert into public.cultivars (id, cultivar_name, type, is_private, user_id, genus, tags, aliases) values
 (10, 'Anthurium crystallinum', 'species', false, null, 'Anthurium', null, array['クリスタリナム']),
 (11, 'Anthurium ''Dark Mama''', 'hybrid', false, null, 'Anthurium', array['parentage:hybrid'], array['DarkMama Red']),
 (12, 'Anthurium oldname', 'species', false, null, 'Anthurium', array['synonym', 'synonym_of:10'], null),
 (13, 'Anthurium Secret [Seedling]', 'seedling', true, '00000000-0000-0000-0000-00000000000c', 'Anthurium', null, null),
 (14, 'Anthurium Secret', 'seedling', true, '00000000-0000-0000-0000-00000000000c', 'Anthurium', null, null);
select setval('public.cultivars_id_seq', 100);
