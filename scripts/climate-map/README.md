# 現地の気候（/climate/ と /climate/<国>/、12-23）

Yuta さん「サイトに国ごとのまとめた中南米の気象情報を追加する。全て出来上がってから新しい項目として追加して」「平均湿度とかあればもっと参考になりそう」「平均でなくても良い。調べられる範囲で最善を尽くして」「風とかも」。

画面は `wireframe/js/climate.js`・`css/climate.css`（このページを開いたときだけ読む。入口と国の一覧は `js/archive.js` の `CLIMATE`）、数字は `wireframe/data/climate/<国>.json`、絵は `wireframe/images/climate/<国>/`。AI も人の手入力も使わない。自動更新はしない（標本が増えたら下の順で作り直す）。

**標本 1 件ごとの座標はコミットしない**（出すのは 0.1°＝約 11km の四方だけ）。作業はリポジトリの外のフォルダで行う。`ne` は Natural Earth 10m（`../species-maps/4-outlines.js` のものに `ne_10m_populated_places` を足す）。

## 順番
1. `gbif.py` 標本 → `rec/`・`countries.json`、`dem_pt.py` 標本の場所の標高、`range.py <wcvp.zip>` 公式の分布（Kew）
2. `points.js <repo>/wireframe/data/anthurium-species.json <ne> [国…]` 点検 → `ev/`。地図の県名がラベルと食い違う県（WRONG PART NAMES）も出る。Natural Earth はエクアドルの 2 県とガイアナの 8 州の名前が入れ替わっているので `fix-names.js` で直す
   - `flat.py` ラベルに標高のない標本は、まわり 5km の高低差が 300m 以内の場所だけ気候を出す
   - 1 回の採取の数え方は `../species-maps/plan.js` と同じ（同じ番号・同じ人は名前の書き方が違っても 1 回。12-23 直し、合計 44,579 回が 41,040 回・6,592 か所が 6,522 か所に）
3. `che.py`・`che2.py` CHELSA v2.1 の月別（気温・雨・風）、`pw.py` NASA POWER の露点、`st/wmo.py` と NCEI の CSV 5 枚（WMO Climate Normals 1991–2020）、`tokyo.py` 気象庁の東京
4. `corr.py` 観測所に合わせる補正（1 か所ずつ外した答え合わせつき）→ `corr.npz`。`small.py <repo>/scripts/species-maps/corr.npz` 原種と産地のページ用の小さい写し（442 KB）
5. `make.py <国の記号|ALL>` 絵と数字（`field.py` が 1 地点の気候を計算する）→ `lines.js <ne> [国…]` 国境と海岸線 → `copy.sh <repo>/wireframe`
   - 数字だけ作り直すときは `DATA=1 python make.py <国>`。北緯 24 度より北（メキシコ北部の 2 件）は CHELSA の写しの外なので入れない
6. 国を増やしたら `regions.js` と `js/archive.js` の `CLIMATE` をそろえる（`tests/climate.test.js` が見ている）

## 計算の点検（12-23）
計算の間違いではなく、元データ CHELSA の最高気温が、どの標高でも公式の観測所より低い（平均 −2.3℃）。1 か所ずつ外した答え合わせ（12 か月の平均）:

| | 観測所 | そのままの CHELSA のずれ（かたより） | 補正した後 |
|---|---|---|---|
| 最高気温 | 547 | 2.4℃（−2.3） | 1.0℃（0.0） |
| 最低気温 | 573 | 1.2℃（+0.5） | 1.0℃（+0.1） |
| 平均気温 | 333 | 0.8℃（−0.4） | 0.6℃（0.0） |
| 雨（月） | 634 | 33 mm（+16） | 26 mm（−3）、平均 127 mm の 2 割 |

- 湿度: CHELSA の湿度は約 12 ポイント低く使えない。NASA の露点を標高で直し（水蒸気圧は 3,500m で 1/e）、その場所の気温で割る。空港の 24 時間の観測と比べて 4〜5 ポイント。昼＝最高気温のとき、明け方＝最低気温のとき
- 風: CHELSA の地上 10m。空港と比べて 0.9 m/s。林の中の風ではない
- 使わなかったもの: CHIRTS（最高気温のずれ 1.7℃で、観測所の補正に負ける）、TerraClimate の平年値（配布ファイルが 1 月しか入っていない）、WorldClim（非営利）。空港の記録（NOAA GSOD）は答え合わせだけに使い、数字は出していない
- 原種ページと産地のページの標本の気候も同じ補正をかけている（`../species-maps/3c-correct.py`、12-23）
