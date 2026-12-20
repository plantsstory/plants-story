-- 2026-12-20 オーナー承認（「antolakii の表示名を Anthurium sp. "antolakii" に変え、BVEP・Black Velvet Eastern Panama を
-- 異名として検索でも引けるように」→「はい」）。WCVP・IPNI・GBIF のどれにも無く、流通している出典（Aroideana 45(2): 87–94）は
-- その号の目次・Vannini & Croat の新種論文（p. 471〜）と合わない。ほかの未記載種（sp. "queremalense" など）と同じ書き方にする。
-- 由来の本文（origins）は変えない。前の名前は aliases に残し、静的ページは /anthurium/antolakii/ から新しい住所へ転送する
-- （scripts/generate-static-pages.js）。画像・お気に入り・票・個体・株・親の参照は 0 件（12-20 読み取りで確認）。
update public.cultivars
   set cultivar_name = 'Anthurium sp. "antolakii"',
       species_qualifier = 'sp',
       aliases = case when 'Anthurium antolakii' = any(coalesce(aliases, '{}'::text[])) then aliases
                      else array_append(coalesce(aliases, '{}'::text[]), 'Anthurium antolakii') end,
       updated_at = now()
 where id = 59 and cultivar_name = 'Anthurium antolakii';
