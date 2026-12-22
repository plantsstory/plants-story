# 標本が採れた場所の地図の作り方

原種ページと産地ページの「標本が採れた場所」の素材を作る。出来上がりは `wireframe/images/maps/*.webp` と `wireframe/data/species-maps.json`。AI は使わない。

**作業はリポジトリの外のフォルダで行う**（標本 1 件ごとの座標が入った rec.json・points2.json はコミットしない。サイトに出す位置は約 11km 単位まで）。

1. `1-species.js rows.json` 図鑑の記載種と GBIF の番号
2. `2-gbif.py` GBIF から標本（写真だけの観察は取らない）
3. `3-sample.py dem|bio1|bio5|bio6|bio12|bio14` 標高（Terrain Tiles z11）と気候（CHELSA v2.1 1981–2010、CC0）。rasterio が要る。6 つを同時に流して約 1 分
4. `4-outlines.js` 海岸・国境・川（Natural Earth 1:10m v5.1.2）
5. `5-points.js` 位置の点検（下）→ points2.json
6. `6-render.js [名前]` 地図（puppeteer-core と Chrome）→ out/ と sizes.json
7. `7-json.js` → species-maps.json

## 載せる標本
- 使用条件が CC0 か CC BY のものだけ（NC は外す。サイトに広告リンクがあるため）
- 外すもの: 栽培株・植物園の標本、位置の誤差 5km 超、緯度経度がどちらも小数 1 桁以下、図鑑に記録した分布の国の外、ラベルの県と地図の県が違う、ラベルの標高と地形が 300m 超ずれる、確かめる手がかりが無い
- 同じ人・同じ番号の標本は 1 回と数える。3 回未満の種には地図を出さない
## 標高と気候
- ラベルの標高が地形と合った標本だけで計算（種は 3 回以上）。10 回以上なら両端の 1 割ずつを除く
- 標高の幅が 2,000m を超えたら標高も気候も出さない（warocqueanum・vittariifolium。同定の誤りが混ざると幅が広がるため）
- 雨量の 6,553.5mm は元データの上限なので「6,500 mm 以上」と出す
