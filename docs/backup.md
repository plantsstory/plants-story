# データの控えと戻し方

毎週日曜 03:23（日本時間）に、オーナーの非公開のリポジトリ `aroid-origins-backup` の自動処理が、データの写しを残す（12-29、返事待ちの案 1）。

- 読み取り: `scripts/backup/run.js` → データベースの `backup_read`（SQL 20261229250000）。何を入れるかは、その SQL の `v_yes` と `v_no`。**新しい表を作ったら、どちらかに足す**（足すまで、管理画面の「書き出し」に名前が出る）
- 鍵: 管理画面の「書き出し」→「控えの鍵を作る」。1 度だけ表示され、データベースには SHA-256 だけが残る。読み取りしかできない。置き場所は非公開リポジトリの Secret `BACKUP_KEY` だけ。漏れたと思ったら、もう一度作れば前の鍵は使えなくなる
- 確かめ: 残す前に毎回、空の Postgres に戻し、1 行ずつ照らし合わせる（`restore.js --test`）。違えば残さず、失敗として知らせる
- 写真: 毎月 2 日、新しい分だけ（`photos.js`、`photos` の枝）。「自分だけ」の株の写真は、この鍵では読めないので入らない
- 非公開リポジトリに置くファイルのもとは `scripts/backup/private-repo/`。直したら、向こうの `.github/workflows/` にも置く

## 戻し方

1. 非公開リポジトリの Actions →「控え（毎週）」→ 戻したい日の回 → `aroid-origins-data` をダウンロードして開く
2. `node scripts/backup/restore.js <フォルダ> plants plant_photos > back.sql`（表の名前を並べる。並べなければ全部）
3. `back.sql` を Supabase の SQL Editor で流す。**今ある行は変えず、消えた行だけを足す**
4. 写真は `photos` の枝の `files/` から、同じ名前で Storage に入れる

表が丸ごとない時は、先に `supabase/migrations/` と `shape.json`（列・鍵・決まり）で表を作る。会員のログイン（メールアドレス）は控えに入っていないので、プロジェクトごと失った時は、会員がログインし直したあと、`profiles` の番号を手でつなぎ直す。
