# 現地の気候の地図（エクアドルの見本、12-23。未公開）

Yuta さん「つくって」「最終的にサイトの一部として公開する可能性はあります」。サイトのどこからもつながっていない。見本: https://claude.ai/artifact/XWjiy4EQEjuKUURmqbeM2s （本人だけ）

作業はリポジトリの外のフォルダで行う（標本 1 件ごとの座標が入った rec.json・ev.json はコミットしない。画面に出すのは 0.1°＝約 11km の四方だけ）。`ne/` は `../species-maps/4-outlines.js`、`s_dem.json` は `../species-maps/3-sample.py` で作る。

順番: `gbif.py` 標本（約 8 分）・`clim.py` CHELSA の 12 か月・`dem.py` 地形・`range.py <wcvp.zip>` 公式の分布 → `3-sample.py` → `points.js <anthurium-species.json> <県の geojson>` 点検 → `raster.py <ne/>` 月ごとの色と陰影 → `lines.js <mapの作業フォルダ/ne>` → `cells.py <ne/>` → `wmo2.js`・`st.py` 公式の観測値 → `build.js <ne> <species.json>`

## 分かったこと
- 標本 27,141 枚 → 点検後 8,383 回・342 種・701 か所
- 公式の観測所（INAMHI、WMO World Weather、1981〜2010）と比べると、CHELSA は雨の時期と最低気温がよく合うが、**最高気温が 3〜5℃低い**（キト 16.7/21.4、クエンカ 16.9/20.9、グアヤキル 27.9/30.8）。年間の雨はキトで 1,719/1,098 mm。公開中の原種ページと国のページも同じ CHELSA を使っている
- 国際的に公開された 1991〜2020 の平年値（NCEI）はコロンビア・ペルー・ブラジルに多く、エクアドルは 1 か所だけ
