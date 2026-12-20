-- 12-21 株ページを全員に開く（Yuta さん承認「紐付けがわかるデータベースに変更したなら切り替える」＝ admin_plant_links の後）
-- docs/handoff/02 手順 2。戻し方（すぐ効く）: 同じ関数を select false に戻す
create or replace function public.plants_open()
returns boolean language sql stable set search_path to 'public' as $$ select true $$;
