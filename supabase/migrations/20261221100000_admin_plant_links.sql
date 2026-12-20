-- 12-21 管理画面「書き出し → 株ページを書き出す」用（Yuta さん 12-21 承認「足す」）
-- plant_links は API の役割から閉じている（authenticated に select 権限なし・ポリシーなし）ため、管理者でも直接読めない。
-- これを入れると、書き出しのつながり（plant_links）が「自分だけ」の株とのつながりも含めて全部入る。
-- 入れなくても書き出しは動く（公開の株の get_plant から読めるつながりだけを入れ、ファイルにその旨を書く）。
-- 戻し方: drop function public.admin_plant_links();
create or replace function public.admin_plant_links()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(l)::jsonb order by l.id)
      from public.plant_links l
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_plant_links() from public, anon;
grant execute on function public.admin_plant_links() to authenticated;
