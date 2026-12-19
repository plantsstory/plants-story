-- 2026-12-19 個人の株ページ: the day the plant pages open to everyone (plants_open() = true), a name made from a plant
-- page and still waiting for its kind (tag needs_kind, written by register_plant in 20261219800000) stays out of the
-- two lists the database draws for the site:
--   get_genus_counts         the genus cards' counts on the top page (before the archive is in)
--   get_cultivars_paginated  the genus list's first pages and its search (before the archive is in)
-- The site's own lists (wireframe/js) and the deploy's pages (scripts/) follow the opening-day switch
-- RecordGate.HIDE_UNCONFIRMED_NAMES in wireframe/js/record-gate.js; these two follow plants_open(), so this file
-- changes nothing while plants_open() is false (every row is counted and listed as before). The name itself stays
-- readable (cultivars RLS is untouched): it opens by its address for the person who registered it and from the
-- plant pages that link to it.
--
-- Both bodies are the repo's last definitions (20260907100000_individuals.sql, 20261030130000_alias_search.sql) with
-- one more condition each, and the 5 s statement_timeout of 20260409_statement_timeouts.sql kept. The live database
-- has differed from the repo before: before running this file, read the live definitions
--   select pg_get_functiondef('public.get_genus_counts()'::regprocedure);
--   select pg_get_functiondef('public.get_cultivars_paginated(text, text, text, text, integer, integer, text)'::regprocedure);
-- and compare. Runs again safely. Needs public.plants_open() (20261219100000_plants.sql).
-- Unapplied until the owner opens the plant pages (/mnt/project-files/plants-page/全員に公開する日の手順.md).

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
      AND NOT (public.plants_open() AND 'needs_kind' = ANY(COALESCE(tags, '{}'::text[])))
    GROUP BY genus
  ) sub
$$;

CREATE OR REPLACE FUNCTION public.get_cultivars_paginated(p_genus text, p_type_filter text DEFAULT 'all'::text, p_sort text DEFAULT 'name'::text, p_search text DEFAULT NULL::text, p_limit integer DEFAULT 10, p_offset integer DEFAULT 0, p_cursor text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_result JSONB;
  v_total INT;
  v_is_seedling BOOLEAN;
  v_uid UUID := auth.uid();
BEGIN
  v_is_seedling := (p_type_filter = 'seedling');

  SELECT count(*) INTO v_total
  FROM cultivars c
  WHERE c.genus = p_genus
    AND (c.is_private = false OR (v_uid IS NOT NULL AND c.user_id = v_uid))
    AND (CASE WHEN v_is_seedling THEN c.type = 'seedling' ELSE c.type != 'seedling' END)
    AND NOT ('individual' = ANY(COALESCE(c.tags, '{}'::text[])))
    AND NOT (public.plants_open() AND 'needs_kind' = ANY(COALESCE(c.tags, '{}'::text[])))
    AND (p_type_filter IN ('all','seedling') OR (p_type_filter = 'cultivar' AND c.type IN ('clone','hybrid')) OR c.type = p_type_filter)
    AND (p_search IS NULL OR p_search = '' OR c.cultivar_name ILIKE '%' || p_search || '%' OR EXISTS (SELECT 1 FROM unnest(COALESCE(c.aliases, '{}'::text[])) AS al(name) WHERE al.name ILIKE '%' || p_search || '%'));

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', sub.id,
      'cultivar_name', sub.cultivar_name,
      'genus', sub.genus,
      'type', sub.type,
      'origins', sub.origins,
      'user_id', sub.user_id,
      'created_at', sub.created_at,
      'ai_status', sub.ai_status,
      'is_private', sub.is_private
    )
  ) INTO v_result
  FROM (
    SELECT c.id, c.cultivar_name, c.genus, c.type,
           COALESCE(c.origins, '[]'::jsonb) AS origins,
           c.user_id, c.created_at, c.ai_status, c.is_private
    FROM cultivars c
    WHERE c.genus = p_genus
      AND (c.is_private = false OR (v_uid IS NOT NULL AND c.user_id = v_uid))
      AND (CASE WHEN v_is_seedling THEN c.type = 'seedling' ELSE c.type != 'seedling' END)
      AND NOT ('individual' = ANY(COALESCE(c.tags, '{}'::text[])))
      AND NOT (public.plants_open() AND 'needs_kind' = ANY(COALESCE(c.tags, '{}'::text[])))
      AND (p_type_filter IN ('all','seedling') OR (p_type_filter = 'cultivar' AND c.type IN ('clone','hybrid')) OR c.type = p_type_filter)
      AND (p_search IS NULL OR p_search = '' OR c.cultivar_name ILIKE '%' || p_search || '%' OR EXISTS (SELECT 1 FROM unnest(COALESCE(c.aliases, '{}'::text[])) AS al(name) WHERE al.name ILIKE '%' || p_search || '%'))
      AND (
        p_cursor IS NULL
        OR p_sort != 'name'
        OR lower(c.cultivar_name) > lower(p_cursor)
      )
    ORDER BY
      CASE WHEN p_sort = 'name' THEN lower(c.cultivar_name) END ASC,
      CASE WHEN p_sort = 'trust' THEN COALESCE((c.origins->0->>'trust')::int, 0) END DESC,
      CASE WHEN p_sort = 'newest' THEN c.created_at END DESC NULLS LAST
    LIMIT p_limit
    OFFSET CASE WHEN p_cursor IS NOT NULL AND p_sort = 'name' THEN 0 ELSE p_offset END
  ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'total', v_total,
    'items', COALESCE(v_result, '[]'::jsonb)
  );
END;
$function$
;
