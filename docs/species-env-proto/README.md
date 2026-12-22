# 原種の採取地マップ 試作（2026-12-22、クラウド側スレッド）

本番には使っていない試作。中身:
- raw/*.psv: GBIF の座標つき記録（5種・322件）。クラウド側の制限で、GBIF API を要約型の読み取り道具経由で書き写したもの。正確な値は tools/species_env_proto.py が API から直接取り直す。
- scripts/clean.py: 除外の規則（栽培と記載・植物園の生株・誤差10km超・国の中心点・Kewの分布国の外・場所の記載なし・都市の住所・同じ採取の写しの1つが栽培・手で確かめた矛盾）。scripts/build.py: 0.5°マス・標高の幅・地図PNG・Leaflet試作HTML。
- out/map_5species.png、out/map_prototype.html、out/精度メモ.md、out/summary.json。
- 実行: python3 scripts/clean.py && python3 scripts/build.py（geopandas==0.14.4、matplotlib、global-land-mask、日本語フォント WenQuanYi Zen Hei）。
