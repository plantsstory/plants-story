-- Stubs for 20261219950000_hide_unconfirmed_names.sql, on top of plants-stub.sql and plants-register-stub.sql: the
-- trial gate as 20261219100000_plants.sql makes it, the two functions as the repo last defined them (the "before"),
-- and names of every kind, among them two made from a plant page that still wait for their kind (needs_kind).
create or replace function public.plants_open()
returns boolean language sql stable set search_path to 'public' as $$ select false $$;

-- 20260907100000_individuals.sql, as it stands
CREATE OR REPLACE FUNCTION public.get_genus_counts()
RETURNS JSONB
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
SET statement_timeout TO '5s'
AS $$
  SELECT COALESCE(jsonb_object_agg(genus, cnt), '{}'::jsonb)
  FROM (
    SELECT genus, count(*)::int AS cnt
    FROM cultivars
    WHERE (is_private = false OR (auth.uid() IS NOT NULL AND user_id = auth.uid()))
      AND NOT ('individual' = ANY(COALESCE(tags, '{}'::text[])))
    GROUP BY genus
  ) sub
$$;

insert into public.cultivars (id, cultivar_name, type, is_private, user_id, genus, tags, aliases, created_at) values
 (20, 'Anthurium magnificum', 'species', false, null, 'Anthurium', null, array['マグニフィカム'], '2026-10-01'),
 (21, 'Anthurium crystallinum ''RA1''', 'clone', false, null, 'Anthurium', array['individual'], null, '2026-10-02'),
 (22, 'Anthurium newname', 'species', false, '00000000-0000-0000-0000-00000000000b', 'Anthurium', array['from_plant', 'quick_post', 'needs_kind'], null, '2026-12-18'),
 (23, 'Anthurium ''Night Sky''', 'clone', false, '00000000-0000-0000-0000-00000000000b', 'Anthurium', array['parentage:unknown', 'from_plant', 'quick_post', 'needs_kind'], array['ナイトスカイ'], '2026-12-18 01:00'),
 (24, 'Anthurium ''Quick''', 'clone', false, '00000000-0000-0000-0000-00000000000b', 'Anthurium', array['quick_post'], null, '2026-12-17'),
 (25, 'Monstera newmonstera', 'species', false, '00000000-0000-0000-0000-00000000000b', 'Monstera', array['from_plant', 'quick_post', 'needs_kind'], null, '2026-12-18'),
 (26, 'Monstera deliciosa', 'species', false, null, 'Monstera', null, null, '2026-10-01');
