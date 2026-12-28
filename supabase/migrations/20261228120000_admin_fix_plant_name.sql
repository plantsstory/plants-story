-- 2026-12-28 運営が、ほかの人の株の書き方を手直しする（Yuta さん 12-27「''の忘れとかがあれば運営が手直ししていい？」、12-28「それも進めて」）。
-- 直せるのは 3 つだけ:
--   * 個体名（nickname）
--   * 名前の下に出る短い言葉（seed_mark: self・S2・NSE など）
--   * 図鑑の名前がない株（自分の実生）の名前（cultivar_name）。図鑑の名前の株は、今までどおり「名前を付け替える」で直す
-- 増え方（Clone / 実生）・公開の設定・ルーツ・写真・持ち主・日付には触れない。前と後の言葉を操作記録に残す。
-- 何度流しても同じ。戻し方: drop function public.admin_fix_plant_name(bigint, text, text, text);
create or replace function public.admin_fix_plant_name(p_plant_id bigint, p_nickname text default null, p_mark text default null, p_name text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v public.plants%rowtype;
  v_nick text; v_mark text; v_name text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select * into v from public.plants where id = p_plant_id for update;
  if not found then return jsonb_build_object('success', false, 'error', '株ページが見つかりません'); end if;
  -- the quote marks are drawn by the page around the 個体名: one pair at the ends is not kept
  v_nick := btrim(regexp_replace(translate(normalize(coalesce(p_nickname, ''), NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g'));
  if v_nick ~ '^[''"][^''"]*[''"]$' then v_nick := btrim(substr(v_nick, 2, length(v_nick) - 2)); end if;
  v_nick := nullif(v_nick, '');
  v_mark := nullif(btrim(regexp_replace(translate(normalize(coalesce(p_mark, ''), NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g')), '');
  if length(v_nick) > 40 or length(v_mark) > 40 then
    return jsonb_build_object('success', false, 'error', '40 文字までです');
  end if;
  if concat(v_nick, v_mark) ~ '[<>\[\]{}\\]' or concat(v_nick, v_mark) ~ '[[:cntrl:]]' then
    return jsonb_build_object('success', false, 'error', '使えない記号が入っています');
  end if;
  v_name := v.cultivar_name;
  if v.cultivar_id is null and nullif(btrim(coalesce(p_name, '')), '') is not null then
    v_name := btrim(regexp_replace(translate(normalize(p_name, NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g'));
    if v_name !~ '^[A-Z][a-z]+ \S' or length(v_name) > 200 or v_name ~ '[<>\[\]{}\\]' or v_name ~ '[[:cntrl:]]' then
      return jsonb_build_object('success', false, 'error', '名前は「Anthurium …」の形で書いてください');
    end if;
  end if;
  if v_nick is not distinct from v.nickname and v_mark is not distinct from v.seed_mark and v_name is not distinct from v.cultivar_name then
    return jsonb_build_object('success', true, 'same', true);
  end if;
  perform set_config('ao.plant_relink', 'on', true);   -- plants_keep_owner lets the admin's function change a name
  update public.plants set nickname = v_nick, seed_mark = v_mark, cultivar_name = v_name where id = v.id;
  perform set_config('ao.plant_relink', '', true);
  perform public.admin_log('plant_name_fix', 'plant', v.id::text,
    jsonb_build_object('owner', v.user_id, 'name', v_name,
      'from', jsonb_build_object('name', v.cultivar_name, 'nickname', v.nickname, 'mark', v.seed_mark),
      'to', jsonb_build_object('name', v_name, 'nickname', v_nick, 'mark', v_mark)));
  return jsonb_build_object('success', true, 'cultivar_name', v_name, 'nickname', v_nick, 'seed_mark', v_mark);
end $$;
revoke all on function public.admin_fix_plant_name(bigint, text, text, text) from public, anon;
grant execute on function public.admin_fix_plant_name(bigint, text, text, text) to authenticated;
