-- 12-29 (owner 「1〜9を全部進める」, 3): what waits for me reaches me. A request to show someone's plant as a child of
-- mine (認める／載せない) and a comment on my 「教えてほしい株」 were only on those pages themselves; now my_updates has both,
-- so 「自分の株」 gets its dot and its lines.
--   parent_asks  [{plant_id, parent, name, role, at}] — whatever p_since says, until it is answered. The same ones the
--                plant page lists (get_plant's pending_children), without people blocked either way.
--   comments     [{name, n, at}] — others' comments on my names since p_since, one line a name; the text is not sent.
-- Everything else is as it was (20261008190000_my_updates.sql).
create or replace function public.my_updates(p_since timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'error', 'Authentication required');
  end if;
  select jsonb_build_object(
    'success', true,
    -- photos others added to my entries
    'photos', coalesce((select jsonb_agg(jsonb_build_object('name', i.cultivar_name, 'at', i.created_at) order by i.created_at desc)
        from cultivar_images i join cultivars c on c.cultivar_name in (i.cultivar_name, i.cultivar_name || ' [Seedling]')
       where c.user_id = v_uid and i.created_at > p_since and i.user_id is distinct from v_uid), '[]'::jsonb),
    -- records others added to my entries
    'records', coalesce((select jsonb_agg(jsonb_build_object('name', c.cultivar_name, 'at', h.changed_at) order by h.changed_at desc)
        from origin_history h join cultivars c on c.id = h.cultivar_id
       where c.user_id = v_uid and h.changed_at > p_since and h.changed_by is distinct from v_uid
         and jsonb_array_length(coalesce(h.new_origins, '[]'::jsonb)) > jsonb_array_length(coalesce(h.old_origins, '[]'::jsonb))), '[]'::jsonb),
    -- my entries that became verified, or were used as a parent
    'verified', coalesce((select jsonb_agg(jsonb_build_object('name', c.cultivar_name, 'at', c.verified_at))
        from cultivars c where c.user_id = v_uid and c.verified_at > p_since), '[]'::jsonb),
    'as_parent', coalesce((select jsonb_agg(jsonb_build_object('name', k.cultivar_name, 'parent', c.cultivar_name, 'at', k.created_at))
        from cultivars c join cultivars k on (k.parent_a_id = c.id or k.parent_b_id = c.id)
       where c.user_id = v_uid and k.created_at > p_since and k.user_id is distinct from v_uid and coalesce(k.is_private, false) = false), '[]'::jsonb),
    -- requests to stand as a child of my plant, waiting for 認める／載せない
    'parent_asks', coalesce((select jsonb_agg(jsonb_build_object('plant_id', q.plant_id, 'parent', q.parent, 'name', q.name, 'role', q.role, 'at', q.created_at) order by q.created_at desc)
        from (select me.id as plant_id, replace(coalesce(pc.cultivar_name, me.cultivar_name), ' [Seedling]', '') as parent,
                     replace(coalesce(cc.cultivar_name, ch.cultivar_name), ' [Seedling]', '') as name, l.role, l.created_at
                from plants me join plant_links l on l.parent_id = me.id join plants ch on ch.id = l.child_id
                left join cultivars pc on pc.id = me.cultivar_id left join cultivars cc on cc.id = ch.cultivar_id
               where me.user_id = v_uid and l.parent_state = 'pending'
                 and ch.user_id <> v_uid and ch.visibility = 'public' and not ch.lineage_hidden
                 and not exists (select 1 from user_blocks b where (b.blocker_id = v_uid and b.blocked_id = ch.user_id) or (b.blocker_id = ch.user_id and b.blocked_id = v_uid))
               order by l.created_at desc limit 20) q), '[]'::jsonb),
    -- others' comments on my names (教えてほしい株)
    'comments', coalesce((select jsonb_agg(jsonb_build_object('name', q.name, 'n', q.n, 'at', q.at) order by q.at desc)
        from (select c.cultivar_name as name, count(*) as n, max(a.created_at) as at
                from cultivars c join ask_comments a on a.cultivar_id = c.id
               where c.user_id = v_uid and a.created_at > p_since and a.user_id is distinct from v_uid and not a.hidden
                 and not exists (select 1 from user_blocks b where (b.blocker_id = v_uid and b.blocked_id = a.user_id) or (b.blocker_id = a.user_id and b.blocked_id = v_uid))
               group by c.id, c.cultivar_name) q), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.my_updates(timestamptz) from public, anon;
grant execute on function public.my_updates(timestamptz) to authenticated;
