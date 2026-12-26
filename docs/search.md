# 検索と画像検索のしくみ（12-25）

オーナーの依頼:「Anthurium 〇〇 と種の検索のときに上位に入る…仕組みづくり」「画像検索も一緒」。
下の内容は公開のたびに自動で作られるので、新しい種を登録しても、人が何かをする必要はありません。

| 何が | どこで作るか |
|---|---|
| 題名・説明・正規の住所・日英の組 | `scripts/generate-static-pages.js`、`wireframe/js/entry-meta.js` |
| ページを代表する写真（文字入りの共有カードではなく実物の写真）と撮影者 | `scripts/lib/search-photos.js`（JSON-LD の `primaryImageOfPage`・`image`） |
| 写真の説明（学名・和名・投稿者のひとこと） | `EntryMeta.photoAlt`（アプリの写真も同じ言葉） |
| サイトマップの写真と更新日 | `search-photos.js` の `addToSitemap`、`entry-dates.js` |
| 生え方・葉柄を最初の HTML に入れる | `generate-static-pages.js` の `traitsHtml` |
| 大きな写真で検索に出してよい（`max-image-preview:large`） | `wireframe/index.html`、`app-core.js`、`archive.js` |
| 抜けの点検 | `scripts/check-search-pages.js`（公開の記録に出る）、`tests/search-pages.test.js`（抜けがあれば公開を止める） |

決まり:
- 共有カード（`images/og/`）は Instagram・X・LINE 用。検索の写真には使わない（Google は、文字の入った画像をページの代表にしないよう案内している）。
- 写真の権利（12-26、Search Console の知らせ）: `copyrightNotice`（撮影者の名前があれば「© 名前」、なければ「写真の著作権は撮影した人にあります」）と `license`（利用規約のページ、第5条）を出す。`acquireLicensePage`（写真を使う許可の取り方のページ）は、投稿した人の写真を運営が貸し出すように見えるので出さない。Search Console にこの 1 件だけ「重大ではない問題」が残るのは正しい状態。
- 撮影者の名前は、写真に名前が書かれているときだけ出す。写真に何が写っているかを推測して書かない。
- 日英以外の読者の行き先（`x-default`）は英語のページ。
- `/reading/` と `/nurseries/` は、オーナーの公開の判断まで検索に出さない。
- 原種の短い説明（「〇〇は、…に分布するアンスリウムの原種です。」）は `EntryMeta.lead` が記録の項目から作る（12-25、オーナー「B で」＝写真の下、名前の情報の上）。決まりは docs/ai-fill-rules.md。
- 種のページの最初の画面（HTML に入っている本文）は、完成後の画面と同じ並び・同じ言葉にする（12-25）。アプリは裏で描き終えてから 1 回だけ入れ替える（`app-core.js` の `settleStaticEntry`）。遅い回線や読み込みの失敗でも、最初の画面は消さない。名前の下の 1 行と別名は `EntryMeta.oneLine`・`shownAliases` を両方で使い、生え方と出典は `#ao-traits` に入れておく。
