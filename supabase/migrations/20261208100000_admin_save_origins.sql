-- 2026-12-08 管理画面から、人が書いた由来の本文を直せるようにする
-- Owner: 'Red Crystallinum' の本文の Tezula を SKG に直そうとして、管理画面の「保存する」が
--   「A contributor's text is protected (cultivar 52)」で止まった → 案 1「管理者は直せるようにする」を選んだ (12-08)。
--
-- What this adds
--   admin_save_origins(cultivar_id, origins): the admin screen's record editor (wireframe/js/admin-record-edit.js)
--   saves an entry's records through this. It checks that the caller is an admin, then lets this one update past
--   cultivars_origins_guard the same way revert_origin_change does (set local app.allow_contributor_edit = 'on',
--   which ends with the request).
-- What it does not change
--   cultivars_origins_guard itself (20261008140000): a plain update of a person's words is still refused for everyone,
--   so AI runs, board fixes and bulk SQL stay blocked. Every change still goes into origin_history (the guard writes
--   it before it checks), so it can be undone from 変更の履歴. The other triggers (record ids, translations, the
--   運営 guard, the post log) run as before.
--
-- Run once in the Supabase SQL editor. Running it again changes nothing.

create or replace function public.admin_save_origins(p_cultivar_id bigint, p_origins jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'error', 'Admins only');
  end if;
  if p_origins is null or jsonb_typeof(p_origins) <> 'array' then
    return jsonb_build_object('success', false, 'error', 'origins must be a list');
  end if;

  perform set_config('app.allow_contributor_edit', 'on', true);
  update public.cultivars
     set origins = p_origins,
         updated_at = now()
   where id = p_cultivar_id;
  if not found then
    return jsonb_build_object('success', false, 'error', 'Cultivar not found');
  end if;
  return jsonb_build_object('success', true, 'id', p_cultivar_id);
end;
$$;
revoke all on function public.admin_save_origins(bigint, jsonb) from public, anon;
grant execute on function public.admin_save_origins(bigint, jsonb) to authenticated;
