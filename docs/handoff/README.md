# 引き継ぎ: 個人の株ページ（2026-12-19 時点）

**AI の入力や図鑑の項目に触る作業の前に、必ず `docs/ai-fill-rules.md`（種類ごとに AI が埋める項目と基準）を読むこと。AI への指示文や項目を変えるときは、そのファイルも同じコミットで直す。**

PC の Claude Code で続きを進めるためのメモです。クラウド側（Claude Duet）のチャンネルの記録は PC からは見えないので、必要なことはここに全部書きます。
秘密の値（鍵・トークン）は書いていません。行番号は目安なので、名前で grep してください。

- 本番の版: **20261227g**（sw v475）（下の各節を参照）。以前の記録: **20261220t**（sw.js `aroid-origins-v353`、コミット f8f9550）。次に出す版は 20261220u 以降。
- 検索と画像検索のしくみは docs/search.md（12-25、20261225r〜）。

### 12-27 株ページの写真を横に送る（20261227c・sw v471、PC。Yuta さん「複数枚あるときスライドに戻して欲しい」「下に1枚1枚下げていくのはださい」）

- 株ページ（/plant/）は、写真が 2 枚以上なら図鑑のページと同じ形にした。大きい写真を指で左右に送り、下の小さい写真（撮影日つき）を押すとその写真へ行く。右上に「2 / 6」、マウスでは ‹ ›。`plants.js` の `slideOrder` / `slidesHtml` / `wireSlides`。
- 並びは、表紙、新しい日から古い日、日付のない写真の順。写真の下に「部位 · 撮影日 · 入手から◯か月 · 一言」（`photoCap`）を書く。
- **「成長記録」には写真を並べない**（12-19 からは日付ごとに 1 段ずつ下へ並べていた）。植え替えや開花などの出来事だけを日付の順に出し、出来事がない株では、持ち主のほかには出さない。写真が図鑑にも使われているかの印は、編集の画面だけにある。
- 拡大した画面（`zoomPhoto`）でも、横に払うと次の写真へ行く。閉じると、最後に見た写真の場所に戻る。
- 写真の列に触れた指の向きを見分ける部分（斜めの指はページを動かす）は、`archive.js` から `app-core.js` の `aoRowSwipe` に移し、図鑑と株ページの両方で使う。
- **大きい写真の大きさは、図鑑と株ページで同じ**（20261227d・sw v472、Yuta さん「自分の株のほうに合わせて欲しい」）: 3:4 の枠いっぱいに出し（`object-fit: cover`）、幅は `min(100%, 62svh * 3 / 4)`。3:4 でない写真は端が切れるが、押すと全体が見える。PC の写真の列はどちらも 460px。変えるときは ao-new.css の 3 か所（`.pl-cover img`・`.gallery__img`・読み込み中の `.static-entry__plate`）を一緒に直す。
- **フォロー中 ／ フォロワー**（20261227g・sw v475、Yuta さん「フォロー中、フォロワーに変えて、フォロワーの人も見れるようにして欲しい」）: 「自分の株」と自分のプロフィールから、2 つの一覧を切り替えて見られる（`plants.js` の `readPeople` / `drawPeople` / `openPeopleSheet`）。どちらも本人だけに見える。フォロワーは `list_followers`（20261227220000）で読む。
  - それまで「相手に知らせは届きません」と案内していたので、`v_from`（2026-12-27 05:42 UTC）より前のフォローは人数だけ（`unnamed`）で、名前は出さない。フォローの前の案内も「相手のフォロワーの一覧に、あなたの名前が出ます」に変えた。
- **説明の文を今の仕様に合わせた**（同じ版）: 「実生ノート」をやめて「自分の株と実生の記録」に。使い方は「＋投稿＝株を追加」「由来の記録は原種以外」に書き直し、株のページとフォローの説明を足した。この図鑑について・料金・利用規約・プライバシーも同じ。英語も同じ。
- **ホームの頭**（20261227f・sw v474、Yuta さん「これいる？」「公開して」）: ログインしていない人に出ていた札（「みんなで作る図鑑です。…」＋「＋ 株を追加」）をなくした。投稿の入口は下のバーと右上の「＋投稿」にあり、「知っている由来を足せます」は原種の由来を閉じてから仕様と合わなくなっていた。題名の下は「アンスリウムの由来と株を、みんなで残します。」（375px で 1 行に収まる長さにする。2 行になると題名が写真の上の端に当たる）。ログインした人の「自分の株」の札はそのまま。検索結果に出る題名と説明は変えていない。
- **「図鑑から外す」**（20261227e・sw v473、Yuta さん「決めつけることはできないが…自分の株はそのままだが、図鑑には外す」「わかりやすいように」）: 種が違うかもしれない、本物か確かめられない、という写真や株を、消さずに図鑑からだけ外す。管理画面の 株（「株ごと図鑑から外す」と、「写真を見る」の写真ごと）・写真の一覧・図鑑の記録・写真の報告に「図鑑から外す／図鑑に戻す」が出る（`admin-off-archive.js`）。
  - 持ち主の株のページは写真も文字もそのまま。本人にだけ「運営が図鑑には出していません」と出る（違う・偽物とは書かない）。持ち主は自分では戻せない。株ごと外した株に、あとから足した写真も図鑑に出ない。
  - **「みんなの株」には残す**（Yuta さん 12-27、20261227210000_off_archive_keep_in_list.sql）: 図鑑の写真はサイトが見せるもの、「みんなの株」は持ち主それぞれの記録なので、外した株も一覧と数に入り、表紙の写真も出る。一覧からも消すときは「非表示にする」を使う。
  - しくみ: `cultivar_images.off_archive_at` と `plants.off_archive_at`（20261227200000_off_archive.sql）。来た人には行そのものが読めないので、検索用のページ・共有画像・一覧も次の作り直しから消える。持ち主と運営は読めるので、**図鑑の写真を読むところを増やすときは `.is('off_archive_at', null)` を付ける**（tests/off-archive.test.js が見る）。
  - どの株のページにも載っていない写真には出ない（外すとどこにも残らないため）。操作は操作記録に「図鑑から外した・図鑑に戻した」と理由つきで残る。
- 直した不具合: ページが続けて 2 回描かれると、出来事が出ないことがあった（`syncEvents`）。テストは tests/plant-photos.test.js。

### 12-27 学名をしらべる・ログインを確かめている間の表示（20261227a・sw v469、PC。Yuta さん「A」）

- **`/species-names/`**（「調べる」→「読む」の 2 番目）: 学名を入れると、今も使われている名前・古い名前（異名）・名前のついた交配種・新しく発表された名前・今の名前が決まっていない名前のどれかを答える。綴りが違えば近い名前を出す。住所は `?q=名前` で、名前ごとに共有でき、戻るで前の答えに戻る。
- 答えは `species-dict.js` の `ask()` / `olds()` / `current()`、描くのは `species-names.js` と `species-names.css`。ページを開いたときだけ読み込む（`archive.js` の `renderSpeciesNamesPage`）。一覧は「株を追加」と同じもので、`aoSpeciesDictLoad()` が 1 回だけ読む。
- 一覧の名前は**図鑑には載せない**。図鑑へのボタンは、同じ綴りの原種があるときだけ出す（`aoSpeciesEntry`、部分一致では結ばない）。打った文字はどこにも送らない（計測は答えの種類だけ）。
- **検索の画面**（`find.js` の `sciName`）: 3 文字以上で一覧を読み、一覧にある学名なら「学名の一覧から」の 1 文を足す。一覧にない言葉では、図鑑に合うものが何もないときだけ知らせる。
- 日本語と英語の両方。題名と導入文は `i18n/ui-en.json`、ほかの言葉は `species-names.js` の中にある。
- **ログインの表示**: ログインは 1 時間ごとに自動で更新される。更新の返事を待つ間や電波が悪い間も「ログイン」と出ていて、ログアウトされたように見えた。残っているログインがある間は「確認中」と出す（`keptLogin`）。押せばログインし直せる。ログアウトのときは、通信できなくても端末に残っているログインを消す。
- **ログアウトは、押した端末だけ**（20261227b・sw v470、Yuta さん「押した端末だけにします」）: `signOut({ scope: 'local' })`。前はライブラリの既定で、どれか 1 台でログアウトすると全部の端末のログインが切れていた。管理画面のログアウトも同じ。なくした端末のログインを別の端末から切るボタンは、まだない。

### 12-26 ログイン後の表示を速くする・英語の画面の残り（20261226l・sw v468、PC。Yuta さん「すすめて」）

- **原因**: 1 分ほど誰も読んでいないと、データベースは接続を閉じている。そこへ画面が 28 件の問い合わせを一度に送ると、全部がまとめて待たされる（2.6〜7.7 秒）。動いている間は 28 件でも 0.25 秒。
- **`wireframe/js/db-pace.js`**（supabase-js の `global.fetch` に渡している）: 静かな時間のあとは 3 件だけ先に送り、返事が早ければ全部、遅ければ 3 件ずつ送る（遅い間、`LATER` は同時に 1 件まで）。画面に要るものを先に、なくても困らないもの（`LATER`）を後に回す。**保存・写真・ログインは待たせない**。6 秒待った問い合わせは順番に関係なく送る。読むだけの関数を新しく作ったら `READ_RPC` の名前の形（get_ / list_ / my_ など）に合わせる。
- **二重の問い合わせをなくした**: `ao:auth` は、同じ人のログインでは 1 回しか知らせない（前はタブに戻るたびに全部読み直していた）。会員の確認は、会員が休止の間は送らない。ホームだけで使う 2 件は、ホームを開くまで送らない。
- **自分の株**: 前に見た一覧をこの端末に残し（`ao-mine-plants:<id>`）、開いた瞬間に出してから新しいものに入れ替える。ログアウトで消える（`AO_PERSONAL_PREFIX`）。
- 英語の「株を追加」に残っていた日本語は `i18n/ui-en.json` に足した。
- 測った結果（スマホ幅・遅めの端末のつもり・静かな時間のあと）: 「自分の株」が出るまで 6.8・6.8・5.5 秒 → 3.9・4.1 秒。2 回目からは前の一覧がすぐ出る。問い合わせは 49〜53 件 → 20 件。
- 確かめていないこと: 本物のログインでの速さ、本物の iPhone。

### 12-26 投稿と編集の部位のボタンを小さい写真のすぐ下へ（20261226k・sw v467、PC。Yuta さん「投稿画面のボタン移動と由来の6件を進めて」）

- 「株を追加」と「株を編集」では、部位のボタンは写真ごとではなく、小さい写真の列のすぐ下に 1 組だけある（`photo-parts.js` の `picker()` / `bindPicker()`）。開いている写真の部位を表す。値は今までどおり写真ごとの `[data-ph-part]` に入るので、保存のしくみは変わらない。
- 部位を押すと、0.4 秒後に、まだ部位のない次の写真へ進む。付いている写真は飛ばす。全部付いたら止まる。外したとき、前に付けた部位を変えたとき、日付や一言を書いているとき、写真の位置を合わせているときは進まない。
- 小さい写真の列とボタンは、写真の終わりまでシートの上に残る（`.ph-pin`）。写真が 1 枚のとき、日付や一言を書いているとき、位置を合わせているとき、背の低い画面（600px 以下）では残さない。
- 英語はボタンが 3 個ずつ 2 段。「写真を追加」のシート（株ページから 1〜3 枚）は、前と同じく写真の下に部位がある。
- 編集の画面で「表紙にする」の文字が折れていたのも直した。
- 確かめていないこと: 本物の iPhone、ログインしての保存。

### 12-26 Hybrid・Clone の由来 6 件（SQL `20261226220000_hybrid_clone_review.sql`、本番済み。版は上げていない）

- 出典のページを読み直して直した。人が書いた文は 1 字も変えていない。
- Queen of Hearts: 「実生」と「組織培養の突然変異」の説を並べた。消えていた Nordic Plant Diary のリンクと、それだけが根拠の文を外した。作出者の欄は空にした（見つけて残し、名付けた人とは書いてあるが、作った人とは書いていない）。
- Ace of Spades: 種をつけた株の採集地は、Denis と William で話が違うことを足した。Dark Mama: Karel Havlicek の話と、インドネシアの同じ名前の別の交配種を足した。BVIT: リンク先を用語の項目に直した。
- King of Spades と Red Crystallinum: 人の記録の横に、出典つきの記録を 1 件ずつ足した。**人の記録より信頼度を低くしてあるので、ページの表は変わらない**（表は信頼度が最も高い 1 件から作るため。上げると表の中身が変わる）。
- King of Spades の「名前は客が付けた」は、愛好家のサイト 1 つだけの記述。もとの話は確かめられていない。

### 12-26 部位の見せ方が決まった: 「A 文字だけ」（20261226j・sw v466、PC）

- 品種ページの大きい写真の下に、部位を明朝体で少し大きく書く（`.gallery__part`）。小さい写真には何も付けない。見ている小さい写真は、すき間のある細い線で囲む（前の緑の線は写真の下に隠れて見えていなかった）。
- **見送ったもの**: 緑のスタンプ、葉の絵のアイコン、色ちがい・黒・写真の下のバッジ（「なんかパッとしない」）、切手・一文字のはんこ・名札（「どれもださくみえます」）。写真に飾りを足す案はもう出さない。選ばれた見本は `docs/board/screens-2026-12-26/part-A.png`。
- 株ページ・拡大画面・投稿と編集の画面の部位の文字は、前のまま。
- 返事待ち: 「前の植え替えから◯か月」を出すかどうか。（投稿画面のボタンは 20261226k で移した）

### 12-26 部位を写真の外に出す・部位なしの写真の一覧（20261226i・sw v465、クラウド側）

- Yuta さん「写真の中に埋め込む方法はやめてほしい」「写真の下とかに、書く方が良くて、あとは絞り込みも必要ないです」。**写真の中に部位や日付の文字を重ねない**。「1/3」と種類の札（株・実生）は前のまま。
- 部位が出る場所: 品種ページは大きい写真のすぐ下、載せた人の行の前（`.gallery__part`）。株ページは写真の下の行。投稿と編集は小さい写真の下。
- **拡大した画面**: 株ページは「葉 · 撮影 2026.12.20 · 一言」、品種ページは部位だけ（撮影日は品種ページに出していないため）を下に出す。左右に送ると、その写真のものに変わる。部位のない写真には出ない。写真と文字が重なるときだけ、写真を文字の上に収める（`app-core.js` の `aoCapRoom` → `--cap-h`）。普通のスマホで 1 行なら、写真の大きさも位置も前と同じ。さらに拡大している間は文字を隠す。
- **管理画面「株」→「部位なしの写真」**: 部位の付いていない写真を新しい順に全部並べ、6 つのボタンを押すとすぐ保存（もう一度押すと外れる）。`wireframe/js/admin-photo-parts.js`。図鑑の写真と、公開の株の株ページだけの写真が出る。非公開の株・実生の写真は出さない。「写真」のページの部位も、選択式から同じボタンに変えた。「やること」には、前に一覧を開いたあとに増えた分が 1 行で出る（1 枚ごとの知らせはない）。
- SQL `20261226210000_admin_plant_photo_part.sql`: `admin_set_plant_photo_part(p_id, p_part)`（管理者だけ。公開の株の、株ページだけの写真）。図鑑の写真は前からの管理者の権限で直す。
- 部位を付けても図鑑の写真の順番は変わらない。株の表紙を持ち主が選んでいないときは、葉・株全体・印なしの写真が先に表紙になるので、先頭の写真に「葉柄」などを付けると表紙が変わることがある。
- 「やること」は、ページのスクリプトがそろってから読む（`admin-main.js`。記録が先に届くと、部位の行が出ないことがあったため）。
- Yuta さんに聞いていて、まだ作っていないこと: 部位のボタンを小さい写真のすぐ下へ移す案。
- テストは `tests/photo-parts.test.js`、SQL は `tests/sql/photo-parts-run.sh`

### 12-26 写真の部位（20261226h・sw v464、クラウド側。Yuta さん「葉だけじゃちょっと情報量としては低い…いろんな部位を見たいので追加してほしい」）

- **項目**: 写真 1 枚ごとの「写っている部位（任意）」。葉・葉柄・新葉・葉の裏・花・株全体の 6 つ。`wireframe/js/photo-parts.js`（`window.aoPhotoParts`）に名前・英語・選ぶ欄・並び順・案内の決まりをまとめた。
- **データ**: SQL `20261226200000_photo_parts.sql`。`cultivar_images.part` と `plant_photos.part`（どちらも空でよい）。図鑑にも載る写真の部位は `cultivar_images` だけに持ち、株ページだけの写真は `plant_photos` に持つ。`get_plant` は `part` を返す。確かめ方は `tests/sql/photo-parts-run.sh`（手元の Postgres）。
- **最初は何も選ばれていない**。通話では「葉」を最初から選んでおく話だったが、選び忘れた花の写真まで「葉」になるため。前からある写真も部位は空のまま（推測で付けない）。持ち主は株の「編集」で、管理者は管理画面の写真で付けられる。AI は付けない。
- **投稿したあとの案内**: 株のページで、まだ部位の印がない 葉柄・葉の裏・新葉・花 だけを「＋葉柄」のようなボタンで出す。持ち主だけ・公開の株だけ・送ったその回だけ。× でその株には出さない。3 回 × を押した端末では出さない。ボタンから 1 枚だけ選んだときは、その部位が先に選ばれている（変えられる）。
- **見る側**: 部位は写真の下に文字で出す（20261226i から）。最初に付けた絞り込みのチップと、写真に重ねた札は、Yuta さんの言葉で外した（下の節）。
- **並び順**: 葉柄・葉の裏・新葉・花の写真は図鑑の写真の最後に並び、一覧の顔や株の表紙に自動ではならない（表紙に選べばなる）。葉・株全体・印なしは今までどおり先頭。
- 確かめていないこと: 本番でログインしての投稿（試しの写真が公開されるため）、本物の iPhone。英語画面の「株を追加」に日本語のまま残る文（一言の欄、日付のない写真の案内）は前からのもので、直していない。
- テストは `tests/photo-parts.test.js`

### 12-26 改善提案の 4 件（20261226g・sw v463、クラウド側。Yuta さん「改善のやつも全部進めて」）

- **採集者の紹介**: `people-authority.json` に「Wallis」→ Gustav Wallis の別名と、A. Ramírez・Braam・Ule・T. MacDougall・Wendlinger を足した。新しい行には `src`（根拠の資料。画面には出さない）。Ramírez と Braam は原典に名前しかないので、生没年とフルネームは書いていない。MacDougall の生年は資料で 1895 と 1896 に分かれるので「1895/96」。Forget はどんな人か確かめられる資料が見つからず、足していない。`/people/wallis/` のような別の書き方の住所でも、その人のページが開く（`archive.js` の `renderPeoplePageInner`）
- **保存できなかったときの文**: `dialogs.js` の `aoFailText(err, 最初の一文)`。通信・ログイン切れ・権限・見つからない・送りすぎ・同じ名前・その他に分けて、次にすることを日英で出す。システムの言葉（「Failed to fetch」など）は画面に出さず console へ。データベースが日本語で返す理由はそのまま出し、英語は `ui-en.json`。自分で書いた理由を投げるときは `err.aoSay = true`。使う側: 編集・登録・プロフィール・アイコン・名前つき個体・公開の切り替え・コメント・報告。管理画面は変えていない
- **確認の窓**: `dialogs.js` の `aoConfirm({title, text, ok, cancel, danger})` → true / false の Promise。`window.confirm` は公開の画面では使わない（テストで確かめている。管理画面と休止中の会員は前のまま）。最初に選ばれているのは「やめる」。Esc・外のタップ・戻るは「やめる」と同じで、下の幕は閉じない（`app-core.js` の popstate の最初で `aoConfirmPop`）
- **ホーム画面アイコンの長押し**: 「株を追加」（`/?do=plant`）と「自分の株」の 2 つ。「実生を記録」は外した（Yuta さん「今の必要なものに変えた方がいい」）
- テストは `tests/proposals-1226.test.js`

### 12-26 原種の記録を原典と照らして直した（PC。20261226f・sw v462。Yuta さん「両方直して」）

- 説明のある原種 29 種を、原記載・後の文献・WCVP と照らした。4 人の読み手と、答えを見ない 2 人の読み直しがすべて一致。直したのは 26 種（一覧と理由は `docs/board/2026-12-26-species-review.html`）。SQL `20261226120000_species_facts_review.sql`。データベースの記録（`ipni_powo`）と「名前の意味」2 件だけで、人が書いた文章には触っていない。
- 明らかなまちがい: clarinervium の採集者は A. Ramírez、moronense は B. Sparre、veitchii の記載は 772 ページ、metallicum の「Hab.?」は原記載にない、nutibarense は 2005 年の発表が無効だった。
- IPNI と WCVP が違う 6 種（splendidum・radicans・angamarcanum・dolichostachyum・marmoratum・magnificum）は WCVP に合わせ、本文に IPNI の値を添えた。決まりは `docs/ai-fill-rules.md` の 3-1。
- 確かめられなかったこと: dressleri・debile・luxurians・kunayalense・wendlingeri の原記載と、Bull・Linden のカタログは読めていない。yetlense の年（1961 か 1962）は IPNI・WCVP どおり 1962 のまま。
- 検索用のページの分布は、アプリと同じ地域名で出す（「ブラジル北部」「メキシコ（チアパス州）」）。

### 12-26 古いコードの片付け（PC。Yuta さん「古いコードを消していきたい」「進めて」）

- 1 回目（20261226c・sw v459）: 前の画面に戻す切り替え `?preview=off` / `home-off` / `label-off` と、それでだけ出ていた画面（前の写真の送り方、写真を足すときの 2 つの質問、前の「自分の株」、ホームの索引・年表・この図鑑について・葉脈の図・1 行の数）を消した。見た目は変わらない。
- `<html>` の `app-ui` `pv-home` `pv-label` は、CSS がこのクラスの下に書いてあるので、いつも付ける（textsize.js）。消さない。
- 2 回目（20261226d・sw v460）: 12-21 より前の見た目に戻す `?preview=new-off` と、その見た目だけの分かれ道（約 130 か所。plants.js の `isNew()`、archive.js の `aoNew()`、`window.aoNewUi()`）、動く帯、＋投稿シートの前の行、使われていない CSS 49 か所。「運営として投稿」で株の部分が出ない決まりは `on()` に残した。
- 3 回目（20261226e・sw v461）: いつも上書きされていて画面に出ない CSS（丸ごと 239 か所と、選択子の一部 17 か所）。`html` の `app-ui`・`pv-home`・`pv-label`・`ao-new` は、textsize.js ではなく index.html の `<html>` に直接書いた。CSS はこのクラスの下に書いてあるので消さない。
- 残すもの: `?preview=reading` / `nurseries`（まだ公開していないページ）と「運営として投稿」。

### 12-25 原種のページの「名前のもとになった標本」（20261225o・sw v449、クラウド側）

- Yuta さん「1を進めて」（12-25 の新機能案 1 を、保管先と標本ページへのリンクだけに小さくしたもの）。採集者・番号・年・場所は前からある欄のまま
- 29 種のうち 19 種に出す。基準は `docs/ai-fill-rules.md` の 3-1c。データは `wireframe/data/type-specimens.json`（手で書く。表も AI も無い）、表示は `archive.js` の `fillTypeSpecimen`、静的ページは `generate-static-pages.js` の `typeSpecimenHtml`、言葉は translations.json の `typesp_*`、テストは `tests/type-specimens.test.js`
- リンク先: キューの 4 種は標本館のページ、crystallinum と hookeri は基準の図（archive.org）、ほかの 13 種は GBIF の記録ページ（ミズーリ植物園の Tropicos は自動の読み取りを断っていて確かめられないため）。GBIF のページは API の値で確かめただけで、画面では開けていない（人かどうかの確認が出る）
- 見送った 10 種: magnificum（キューの TYPE は 1875 年の採集日で、1865 年の発表より後）、pallidiflorum（キューの Holotype は Spruce、Engler 1898 が挙げるのは Sodiro）、radicans（2025 年の Willdenowia 55 で選定。本文を読めない）、splendidum・sagittatum・metallicum・vittariifolium・marmoratum・angamarcanum・dolichostachyum（タイプと確かめられる記録が見つからない）
- 気づいたこと（12-26 に直した）: clarinervium の採集者は図鑑では E. Matuda、原記載では Ing. A. Ramírez

### 12-25 改善提案の 4 件（20261225m〜n・sw v448、クラウド側。Yuta さん「全部進めて」）

- **「出来事を追加」**: 一言か日付を変えていると、閉じる前に「書いた内容を保存せずに閉じますか？」と聞く（直すときは「変えた内容を…」）。やめる・×・外のタップ・Esc は `plants.js` の `hold()`、下に引くのは `moves.js`、戻るは `app-core.js` の `aoCloseSheetOnBack` が、幕の `_aoHold()` を呼ぶ。ほかの幕でも `_aoHold` を付ければ同じ動きになる
- **検索の「もしかして」**: 1 件も合わないときだけ、近い名前・人物・産地を 5 件まで（`archive.js` の `findNear`・`slips`）。4 文字から 1 文字ちがい、8 文字から 2 文字ちがいまで。5 文字からは打ちかけの名前も。検索結果のページの `nameNearly` と同じ考え方
- **「名前の意味」の出典**: archive.org の 31 か所（22 種）を `/page/nN/mode/1up` で該当ページへ。全ページを開いて引用文を確かめた。SQL 20261225130000（引用文が変わっている行には触らない）と `data/name-meanings.json` の両方。N はスキャンの順番で、本のページ番号とはちがう。PDF・Calflora などのリンクはそのまま（もともと 1 つの記事やページが開く）
- **お問い合わせの「アカウントの削除（退会）」**: 値は `account_deletion`、`/contact/?c=account_deletion` で選んだ状態で開き、書く内容の下書きが入る（言葉の一覧 translations.json が届いてから入れる。取扱店の下書きも同じ直し）。SQL 20261225120000 が受け取る区分に足した。`contact-notify` の日本語名は**関数の出し直し待ち**（それまで通知メールの区分は `account_deletion` と出る。管理画面は日本語）
- 自分で消せる削除ボタンは作っていない（Yuta さんの判断待ち）。プライバシーポリシーの文も変えていない

### 12-25 「自分の株」の検索と並べ替え（20261225k〜l・sw v446、クラウド側）

- Yuta さん「3進めて」（12-25 の新機能案 3）。「自分の株」のページだけ。`plants.js` の `findTools`・`plantFound`・`lastFirst`・`readLast` と `fillSection`、CSS は `.pl-find`・`.pl-shelf--3`
- 検索と並べ替えは 8 株から出す（下の「載せた名前」の一覧と同じ数）。名前・呼び名・印・図鑑の別名（カタカナ）で探す。選んでいる棚に無くてほかの棚にあれば、その棚が自動で開く。消すと元の棚に戻る
- 「記録が古い順」は、写真の撮影日（なければ載せた日）と出来事の日の新しいほう。関数 `my_plants_last_record()`（SQL 20261225110000、本人の株だけ）。カードに「最後の記録 日付」を出す
- 手放した株が 1 つでもあれば、「株」「実生」の横に「手放した」の棚を出す。プロフィールと、ログインしていない人の見本は変えていない
- `list_plants` は新しい 200 株まで。200 株を超える人が出たら、読み方を変える
- テストは `tests/mine-find.test.js` と `tests/sql/my-plants-last-record-run.sh`

### 12-24 原種のページの「名前の意味」（20261224e・sw v434、PC）

- 原種のページの名札のいちばん上に「名前の意味」の行。「出典」を開くと原文の一節と文献へのリンク。27 種（dressleri と kunayalense は、理由の文が自動の読み取りを断っているサイトにしか無いので、行を出さない）。Yuta さん「進めて」
- データは `wireframe/data/name-meanings.json`（鍵は図鑑の id、`n` が名前。名前が違えば出さない）。表示は `archive.js` の `fillMeaning`、静的ページは `generate-static-pages.js` の `meaningHtml`。テストは `tests/name-meanings.test.js`。デプロイのときに表 `name_meanings` の公開済みから作り直す（`scripts/build-name-meanings.js`。読めないときはリポジトリのファイルのまま）
- 出典に使わないサイト（自動の読み取りを断っている）: aroid.org・aroidsociety.org・POWO・BHL・cate-araceae・aroidpedia・exoticaesoterica・forums.botanicalgarden.ubc.ca・**mobot.org のラテン語辞書**・**Logeion**、これらの web.archive.org の写し。ラテン語は archive.org の Lewis & Short 1879 / Jackson 1900 と、calflora.net の Charters を使う
- 原種のページの見出しを「名前の情報（出典つき）」に（「だれでも追加できます」は Hybrid・Clone だけ）
- 新しい原種ができると AI（関数 `name-meaning`、post-check から生え方・葉柄と並べて 1 回）が下書きを作る。管理画面の「やること」と原種の記録ページ（`admin-meaning.js`）に出て、「公開する」を押すと次のデプロイ（30 分以内）でサイトに出る。表は `name_meanings`（SQL 20261224200000）。生え方の関数に足さず別の関数にしたのは、葉柄の調べ方と時間の上限に影響させないため

### 12-24 株のページの「ふるさと」（20261224b・sw v431、PC）

- 写真 1 枚の株でも来歴のついたページになるように、図鑑から自動で出るカードを足した（設計 Fable、実装 Opus）。原種は今月の雨と気温・標高・標本・記載者・分布・現地の気候へのリンク、Hybrid と Clone は「名前の記録」（作出者・命名者・命名年・交配式）、未記載種は国名だけ。無ければ欄ごと出ない
- `archive.js` の `aoPlantHome(name, id, cb)` が作り、`plants.js` の `fillHome` が `#pl-home-slot` に差し込む（名前と id の両方が合うときだけ）。DB の新しい読み取りはない。テストは `tests/plant-home.test.js`
- 「名前の記録」には、AI が調べたか投稿した人が書いたか、運営が確かめたかを 1 文で添える（`homeSay`、20261224c）。Yuta さん「正確かは分からない場合は？」
- その横に「この名前の説を足す」（20261224d、`addRecordTo`）。図鑑のその名前のページで、もとからある由来の記録の入力を開く。元の記録は消えず並ぶ。Yuta さん「説を足すボタンがあればいい」
- 原種のページで、開いてすぐの数秒だけ「記録を追加」が見えて押せたのを直した（`is-species`、`speciesRecordClosed`。運営だけは使える）。12-25 に編集画面とデータベースも閉じた（`speciesRecordLocked`、SQL 20261225090000。新しい原種の登録も 20261225100000 で閉じた。Yuta さん「2もOK」「穴も閉じて」）
- 長い表示名のとき「画像で共有」「共有」が 2 行に割れていたのも直した

### 12-24 Opus と Fable の案、見つかった不具合の直し（20261224a・sw v430、PC）

- Yuta さん「opusとfableの2つにそれぞれ3～5案」。2 人とも最初に選んだのは、株のページに図鑑から発表年・標本・今月の気候を出す「ふるさと」。ほかの候補: 名前の意味、学名をしらべる（辞書で検索に答える）、名前のもとになった標本（GBIF のタイプ標本）、この名前の歩み、ふるさと地図
- 直し: 実生の一覧が空のときは「公開されている実生の記録は、まだありません。」（`seedlings_none`、「絞り込みを外す」は出さない）。/names/spades/ の Queen of Hearts を今の記録に合わせた。株のページの「日付なし」は、日付のある写真もあるときだけ出す。記載者の「10 つの名前」を「10 の名前」に

### 12-23 carlablackiae の分布にコロンビアの注記（20261223l・sw v429、クラウド側）

- Yuta さん「注記を付けて」。原記載（Ortiz et al. 2020, Phytotaxa 467(1)）の分布は「パナマ南東部と隣のコロンビア」だが、コロンビアの根拠は栽培株 1 点（Croat 103526、トゥルボ近く、旅行者が地元の売り手からもらった種）だけ。コロンビアは外さず注記を付ける。
- 新しい項目 `structured.range_notes`（`[{region, basis:'cultivated', count, detail, source, url}]`、英語）。図鑑の分布欄は注記のある国を最後にして「パナマ、コロンビア（栽培株1点の記録のみ）」、注記は出典へのリンク（archive.js `rangeNotesOf`・`distributionHtml`、静的ページは generate-static-pages.js `notedRange`）。産地索引の国のページは「分布にこの国を含む」の下に一行（`rangeNotesLine`）。訳語は translations.json `range_note_cultivated(_one)`・`locality_range_note_lead`。
- データは SQL 20261223200000（push で自動適用）: carlablackiae の IPNI/POWO の説に range_notes を足し、本文の分布の一文を日英とも書き直した。known_habitats（POWO の値）は変えていない。地図・現地の気候はもともとパナマだけ。
- ほかの種に足すときは同じ形の SQL で。管理画面にはまだ入力欄がない。

### 12-23 besseae の地図（文章の場所）と、1 年のグラフの目盛り（20261223k・sw v428、PC）

- Yuta さん「besseaeも文章の場所をもとに地図に出して」。位置のある標本がなく、原記載（Croat, Novon 15: 84）も「Villa Tunari の近く、240 m」だけなので、印ではなく町のまわり半径 15 km の点線の輪で示す（町は約 320 m、240 m の土地は約 10 km 先からあるので 15 km）。気候は出さない。元は `scripts/species-maps/described.json`、表では `d`（`n` は 0）。国や全体の地図・回数には入れない。位置の確かな標本が見つかれば、毎月の自動処理で本物の印に替わる
- Yuta さん「1年の温度と湿度の左側の値が粗すぎてわからない」。/climate/ の 1 年のグラフを、気温は 5℃ごと、湿度は 10% ごとの線と数字に

### 12-23 原種のページから現地の気候へ（20261223j・sw v427、PC）

- Yuta さん「原種のページに現地の気候へのリンクも付けて」。月ごとの平均の下に「現地の気候で見る」と国の名前（場所の多い順）。押すと `/climate/<国>/?sp=<種小名>` でその原種を選んだ状態で開く。国の一覧は `species-maps.json` の `cl`（`7-json.js` が `/climate/` の表から作る。気候を出せる場所のある国だけ）
- `/climate/` の表を作り直したら `7-json.js` も流し直す（`cl` がずれるため）

### 12-23 地図は標本 1 回から、同じ採取の二重数えを直す（20261223i・sw v426、PC）

- Yuta さん「1点でも場所があれば表示して欲しい。その上で公式な記録では1点の結果でした。的なのがあればいい気がする」。carlablackiae・papillilaminum・nutibarense・metallicum・yetlense に地図。1〜2 回だけの原種は「公式の標本の記録で、場所を確かめられたのはこの 1 回だけです」と出し、印を輪で囲む（`archive.js` の `mapFew`、`6-render.js` の `j.few`）
- 地図がないのは luxurians（公式の記録が「正確な産地不明」と栽培株だけ）と besseae（記録に位置がなく「ボリビア・コチャバンバ県、ビジャ・トゥナリへの旧道、標高 240 m」の言葉だけ）。angamarcanum は dolichostachyum の異名なので出さない
- 同じ採取を、採集者名の書き方が違うだけで 2 回と数えていたのを直した（`scripts/species-maps/plan.js` の `collectors`・`numberOf`）。/climate/ の回数も同じ直し。コロンビアの地図はサンアンドレス島の 1 回が入って範囲が広がった
- 標本どうしが離れていても、それだけでは気候を消さない。消すのは標高の幅が 2,000m を超えるとき（理由は scripts/species-maps/README.md）

### 12-23 現地の気候を C 案の画面に、原種と産地のページの気候も補正（20261223h・sw v425、PC）

- Yuta さん「C案で公開して、原種と産地のページも補正して」。A 案（最初の画面）・B 案（Fable の設計）・C 案（B に A のよい所を足したもの）を、作り手を伏せて Opus と Fable が比べ、どちらも C・B・A の順。`data/climate/all.json` の `n` は平均に使った場所の数
- 原種ページと産地のページの「標本の気候」を /climate/ と同じ補正に（`scripts/species-maps/3c-correct.py`・`corr.npz`、毎月 6 日の自動処理にも入る）。470 か所の平均で最高気温 +2.5℃・最低気温 −0.6℃・平均 +0.5℃・雨 月 −39 mm。標本の場所から 50km 以内の観測所で 1 か所ずつ外した答え合わせ: 最も暑い月の最高のずれ 2.6 → 1.2℃、年間の雨のずれ 633 → 523 mm（かたより +306 → −123 mm）

### 12-23 現地の気候 /climate/ を公開（20261223g・sw v424、PC）

- Yuta さん「サイトに国ごとのまとめた中南米の気象情報を追加する。全て出来上がってから新しい項目として追加して」「平均湿度とか」「風とかも」。入口は 調べる の「たどる」・メニュー・産地のページ。18 か国＋カリブ海の島々、6,592 か所・1,080 種（図鑑にない原種も含む）
- 作り方・点検の結果・使わなかったデータは `scripts/climate-map/README.md`。気温と雨は CHELSA を公式の観測所（1991〜2020）に合わせて補正した値で、最高気温のずれは 2.4℃ → 1.0℃
- 国のページから品種へ行って戻ると一覧が出ていた不具合は公開前に直した（履歴に国の名前を残す。名前の違い のページも同じ）

### 12-22 原種の採取地・環境の地図（試作、本番には未公開、クラウド側。途中で PC へ引き継ぎ）

- Yuta さん 12-22「原種の採取場所と気候が載っている論文をかき集めたら地図上でこの辺はこんな環境みたいな物が作れたりしませんか？」→「数種で試作して」。追加で「原種の図鑑作成時に分布もしくは採取場所の大まかな図鑑（＝地図）を設置したい。今ある図鑑は取り入れたい。精度を確かめてからの方が良いと思う」。**サイトへの組み込みと既存の全原種への展開は、Yuta さんが試作の精度を見てから。**
- ここまで（5種: crystallinum・warocqueanum・veitchii・forgetii・carlablackiae）: GBIF の座標つき記録 322 件 → 除外後 127 地点（同じ採取の重複はまとめた）。0.5°マス（約55km四方）で、標本は濃い緑・観察記録だけは薄い緑。正確な地点は出さない（盗掘対策）。標高は標本ラベルから幅で。
- 精度の確かめ: carlablackiae は原記載（Ortiz et al. 2020, Phytotaxa 467）の 08°39′N 77°23′W・約300m と GBIF の模式標本が一致。veitchii の標本は Kew POWO の分布（Chocó・Antioquia）内。食い違い 2 件: crystallinum に Kew の分布にないエクアドルの野生採取の標本が 2 回分（地図から外した）／warocqueanum の標高が低地（700m 以下 20 回）と山地（1,700m 以上 15 回、最高 3,269m）に分かれる（山地側の同定を標本写真で確かめる価値あり）。GBIF の「Holotype」の印は記載年と合わないものがあり、そのまま信じない。
- **気候データは CHELSA V2.1（CC0）**。指示は WorldClim だったが、WorldClim は「非商用のみ・再配布は許可が必要」で、決済のあるこのサイトに合わないため変えた。
- 成果物: **枝 `proto/species-env` の `docs/species-env-proto/`**（raw・scripts・out/map_5species.png・out/map_prototype.html・out/精度メモ.md、README あり）。クラウドの /mnt/project-files/species-env-map-2026-12-22/ にも同じものがあるが PC からは見えない。
- 気温・雨量の取り込み（**Yuta さん承認済みの方法: master とは別の試作用の枝＋その枝だけで動く GitHub の自動処理、本番に触れない、終わったら枝を消す**）: 枝 `proto/species-env` に `tools/species_env_proto.py` と `.github/workflows/species-env-proto.yml`（その枝への push でだけ動く。master の workflow は master でしか動かない）を置いた。GBIF API から 5 種を直接取り直し、各記録で CHELSA bio1・5・6・12・14・15（/vsicurl/ で点だけ読む）と Open-Meteo の標高（Copernicus DEM）を引き、`data/species-env-proto/out.json` を同じ枝に commit する。**12-22 21:23 JST に 1 回目（run 51056482044）を開始し、止めた時点では実行中**。結果の確認・CHELSA の温度の単位（scale/offset を meta に記録）の確認・build.py への組み込みはまだ。枝を消すかは PC 側で判断。
- **12-22 夜 PC で追加**: 1 回目の取り込みは計算後の push がぶつかって失敗していた。workflow に pull --rebase を足して 2 回目が成功（枝の `data/species-env-proto/out.json`）。種ごとの気温・雨量は `scripts/climate.py` → `out/climate.json`、結果と注意は `out/精度メモ.md`。わかったこと: 標本ラベルの標高と座標の地形が 300m 以上ずれる採取がある（veitchii 6/13、warocqueanum 10/43、crystallinum 2/12）ので、その分は気候に使わない。年降水量 6,553.5mm は 16bit の上限で「6,550 以上」。forgetii・carlablackiae は使える採取が 1 回ずつで幅を出せない。地図の画像・HTML にはまだ気候を足していない。
- **12-22 夜 Yuta さん「地図の精度が低すぎる。地図自体を正確にするところから」→ 地図を描き直した**: 枝 `proto/species-env` の `docs/species-env-proto/map2/`（README あり）。0.5° マスの旧版は使わない。Yuta さん「全部おすすめで」= この正確さで進める・緑の標本だけ出す。原種ページに置いた見本（map2/mock-*.png）を見せて、見た目の了承待ち。そのあと公開 → ほかの原種へ → 気候。
- 置き場所（**産地のページに決定・公開済み**）: Yuta さん「南米の環境というページか何かを作り地図を載せる部分を作ります。もしくは情報をまとめているページに追加するか」。既存の **産地索引（/locality/、archive.js の locality pages、国ごとのページと POWO の国別の種数あり）** が近い。案: 国のページに「標本の見つかったマス」の地図を足し、原種ページには自分のマス目の小さな地図と標高・気温・雨量の幅、そこから産地索引の国ページへつなぐ。まだ Yuta さんに出していない。
- **12-22 夜（20261222zj、公開済み）**: 管理画面の記録の文。自分（運営）の文はタップでその場で書ける。ほかの人の文はタップか「文を直す」→確認のあとに開く（描き直しで許可が消えて開かなかったのを直した）。
- **12-22 夜（20261222zi、1 図鑑に 1 回の調査。Yuta さん決定・公開済み、関数 3 つもデプロイ済み。AI_MODEL は claude-opus-5-6。自動の調査は最初の新しい名前で動きを確かめる）**: 名前ができると post-check が自動で 1 回だけ AI の調査を始める（原種は生え方・断面、Clone・Hybrid・sp. は由来）。利用者の「AI自動記入」「再調査を依頼」と、管理画面の「再調査の依頼」（0 件だった）は廃止。やり直しは管理画面だけ。SQL の変更はなし。**関数 research-origin・post-check・species-traits のデプロイと画面の公開は同時に行う**（片方だけだと、新しい Clone が調べられないか、二重の説明になる）。決まりは docs/ai-fill-rules.md の 2。
- **12-22 夜（20261222zg、Yuta さん「両方OK」）**: 管理画面の「AI で調べ直す」を「由来を AI で調べ直す」に変え、「生え方・葉柄の断面へ」を横に置いた。原種の再調査は、同じ内容のデータベースの記録があれば足さない（`nothingNew`、関数も本番済み）。重なった 3 件は削除済み。**12-22 夜、続き（20261222zh、Yuta さん「OKです」）**: AI を Claude 5.6 に。由来（Clone・Hybrid）と生え方・断面は Opus 5.6、翻訳と点検は Sonnet 5.6（いつも考えてから答えるので max_tokens を増やした）。由来だけは Secret `AI_MODEL` を claude-opus-5-6 に変えるまで 5.5 のまま（Yuta さんの作業）。regale の誌名は IPNI のとおりに直した。**未対応**: magnificum も同じ誌名の件がある（IPNI は Ann. Hort. Belge Étrangère 15: 98、今は Belgique Hort. 15: 98）。
- **12-22 夜 公開（20261222zf）**: Yuta さん「すべて進めてください」。原種 21 種のページに地図と標高・気温・雨、産地（/locality/）に全体の地図、9 か国のページに国の地図と地域ごとの環境。作り方と載せる基準は `scripts/species-maps/README.md`。標本 3 回未満の種（carlablackiae・papillilaminum・nutibarense・luxurians・besseae・metallicum・yetlense）は地図なし。warocqueanum・vittariifolium は標高の幅が広すぎるので標高と気候なし。論文の採集地は carlablackiae だけ照合済みで、ほかはまだ。

### 12-22 夜 AI の埋め方の 11 件の修正（PC で master に入れた。20261222zd・sw v412）

**PC で済ませたこと**: 枝 `handoff/ai-fill-fixes` を master に載せ、ページの題（entry-meta.js）も #2 に揃え、tests/parentage.test.js を足し、docs/ai-fill-rules.md 3・5 章を直した。species-traits.test.js が Windows で動かなかったのも直した。**関数 research-origin（v112）・post-check（v6）・species-traits（v1）は 12-22 に Yuta さんの了承のあとデプロイ済み**（CLI は本人の了承後に `--yes`）。
既存データの直し 2 件（id 8・26）も SQL 20261222220000 で済み。**残り**: Claude Doc の更新だけ。

以下はクラウド側が止めた時点の記録。


Yuta さん 12-22「直して」（docs/ai-fill-rules.md 5 章の 11 件）→ 同日「止めて引き継ぎを書いて」。**本番には何も出していない。** コードは枝 `handoff/ai-fill-fixes`（コミット a8e02b5、master adaec9e の上）。テストは post-check だけ通した（`npm test` 全体は未実行）。

| # | 内容 | 状態 | 場所 |
|---|---|---|---|
| 1 | 交配式を名前の中の x でも切る | コード済み（枝） | 新しい `supabase/functions/_shared/parentage.mjs` の `splitParentage`（× か前後に空白のある x だけ、2 つでなければ null）。research-origin の Clone・Hybrid で使う |
| 2 | AI の Clone で名付けた人が「作出者」 | 済み（枝） | `wireframe/js/archive.js` describe の `d.breeder`（Clone で namer があり breeder が無ければ discoverer_or_breeder を使わない）、`scripts/generate-static-pages.js` のラベル |
| 3 | DB に無い原種で AI の記載者・年・タイプ産地 | コード済み（枝） | research-origin の未記載種ルート: 記載者・年は described かつ tier A/S のときだけ、タイプ産地は AI から入れない |
| 4 | 未記載種の場所が日本語 | 指示文済み（枝） | `buildUndescribedSpeciesPrompt`: origin_region / native_region は英語だけ |
| 5 | 旧 POWO が別の種を拾う | 済み（枝） | `_shared/species-db.ts` searchPOWO の「どの種でも」を削除 |
| 6 | ラベルは trust 最上位の説 1 件 | 済み（枝） | archive.js `d.recordCount` と表の下の 1 行（`spec_from_top`、translations.json、archive.css `.specimen__from`）。説が 2 件以上のときだけ。画面で未確認 |
| 7 | 不明・Clone に「親を作らない」 | 済み（枝） | research-origin の parentageContext（`unknownKind`） |
| 8 | post-check の Clone の定義 | 済み（枝） | `_shared/post-check.mjs` SYSTEM（茎からの組織培養だけ、不明は Clone） |
| 9 | 使っていない古い指示文 | 済み（枝） | `buildCultivarResearchPrompt` を削除、未記載種ルートは species だけ |
| 10 | プレビューの記録者名 | 済み（枝） | research-origin `aiAuthorName()` |
| 11 | DB の説も isAI: true | **変えない判断** | 表示（pages.js `isDb`）はすでに「IPNI / Kew」と出す。isAI を false にすると archive.js・research-origin が「人の記録」と扱い、翻訳待ちで本文が消えるなどの害がある |

既存のデータ（12-22 にブラウザで公開の行だけ確認。非公開の行は未確認）:
- #1: AI の説を持つ Clone・Hybrid は 9 行（id 5, 7, 8, 16, 21, 24, 131, 140, 144）。保存された `structured.formula` が割れているかは**まだ見ていない**。直すなら、各 AI の説の `parentage`（元の文字列が残っている）から `splitParentage` と同じ規則で formula を作り直す SQL を `supabase/migrations/` に足す（push で本番に流れる）。
- #3: id 26 Philodendron rubrijuvenile の AI の説に、AI が入れたタイプ産地 "Colombia"、発表年 2020（同じ説の first_description と IPNI では 2022）、記載者に括弧書き「(Ron Kaufmann involved in cultivated material)」。直すなら type_locality を null、publication_year と discovery_year を 2022、author_name を "T. B. Croat & R. Kaufmann" に。未着手。
- #4: 未記載種の AI の説（id 59, 127, 138）の場所はすでに英語。直すデータなし。

残りの手順:
1. 枝を master に rebase し、`npm test`。
2. 公開の版上げ（下の 6 章の手順）: archive.js・archive.css・translations.json が変わるので必要。会員・未ログインで名前ページの表と下の 1 行を 375/1280 で確認。
3. 関数のデプロイ（PC で夜）: `supabase functions deploy research-origin post-check`（species-db.ts と parentage.mjs はこの 2 つに含まれる）。
4. 上の #1・#3 のデータの SQL（件数と中身を Yuta さんに報告）。
5. `docs/ai-fill-rules.md` の 3 章・5 章を直した内容に合わせる（5 章の各項目を「直した」に、#11 は理由つきで残す）。Claude Doc「図鑑の項目と AI の埋め方（基準）」https://claude.ai/artifact/5bbitXTKGemtByCDpNwsL6 も同じ内容に（PC から直せなければクラウド側に頼む）。どちらも**未更新**。

### 12-22 夜 原種に「生え方」「葉柄の断面」の残り

- 12-22 にデプロイ済み。管理画面のボタンから実際に 1 種調べる確認は、Yuta さん（ログインが要る）がまだ。

### 12-22 原種の「生え方」「葉柄の断面」（20261222zc・sw v411、クラウド側。Yuta さん「どのように生えているかと葉柄の断面の2つの項目がほしい。記載があれば書く、憶測では書かないような仕組みにして欲しい」）

- 表 `species_traits`（SQL 20261222200000、push で自動適用）: 原種 1 種 × 項目（habit / petiole）で 1 行。値（vals）・**記載文の一節（quote）**・**出典（source）**・読んだページ（url）・原記載/再記載・AI か管理者か。
- 憶測で書けない仕組み: 値ごとに「記載文に必要な言葉」を決めてあり（Terrestrial/terrestris → 地生、sulcate/canaliculatus → 上面に溝 など）、**一節にその言葉が無い値は DB の check 制約で保存できない**（管理者・AI・SQL Editor でも）。出典なしも不可。言葉の表は 3 か所に同じものがある: DB `species_trait_ok`、`wireframe/js/traits.js`、`supabase/functions/_shared/species-traits.mjs`（tests/species-traits.test.js が一致を確かめる）。値の種類を足すときは 3 か所とも。
- 図鑑（archive.js `fillTraits`）: 原種のラベルで「検証」の前に 生え方・葉柄の断面。値の下の「記載文 ▾」で原文の一節と出典。行のない種は何も出さない（「記録なし」も出さない）。sp./aff. の原種には出さない。
- 管理画面（admin-traits.js）: 原種の記録ページに「生え方・葉柄の断面」。値を選び一節と出典を貼ると、その場で「書かれていない値」を知らせ、DB も同じ確かめをする（admin_set_species_trait / admin_clear_species_trait）。
- AI（edge function `species-traits`、12-22 本番済み）: 管理画面の「AI で生え方・葉柄の断面を調べる」（原種のページの青い枠と、下の同じ項目の所。空いているときだけ）から 1 種ずつ。Opus 5.6（`SPECIES_TRAITS_MODEL` で切替）が web search と web fetch で記載文を読み、**そのとき読んだページの文字（引用の cited_text か取得したテキスト）に一節がそのままある**、URL がそのとき取得したページ、値の言葉が一節にある、葉柄の一節には petiole の語がある（「petioles … terete」、12-23）、の全部が揃った項目だけ保存。空いている項目だけ（管理者の行は上書きしない）。月の AI 予算で止まる。
- 標本が採れた場所の地図は毎月 6 日に自動で点検し、場所を確かめられた標本が 1 回でも見つかった原種に地図を付ける（12-23、`.github/workflows/species-maps.yml`・`scripts/species-maps/README.md`）。月ごとの雨と気温の平均も公開済み。
- 標本の記録（12-23、SQL 20261223120000）: 生え方だけ、記載文に無いとき、標本ラベルを出典にできる（`source_kind` = specimen、`label_counts` に標本の数）。ページは「標本の記録 ▾」。管理画面では「記載の種類」で選ぶと標本の数の欄が出る。
- 最初の 5 種（2026-12-22 にスレッドが記載文で確認）: carlablackiae・kunayalense・luxurians・papillilaminum（原記載）、dressleri（Croat & Vannini 2010 の再記載）。clarinervium は出典の書かれていないページの文しか見つからず空欄。
- 一節は値を言う最短の部分で、大きさ（cm・mm）は入れない（docs/ai-fill-rules.md 0 章。SQL 20261222210000 で最初の 5 種を短くした。papillilaminum の葉柄は「petiolus subteres」だけ＝ほぼ円い）。基準は docs/ai-fill-rules.md 3-1a。
- 手元の検査: `tests/sql/species-traits-run.sh`（35 件）。

### 12-22 ページ自体は拡大しない・押した写真だけ拡大（20261222zb・sw v410、クラウド側。Yuta さん「画像を押した後に拡大できるようにして欲しいが、ページ自体は拡大しないようにして欲しい。全てのページです」）

- ページの拡大を止める: viewport に maximum-scale=1.0, user-scalable=no（index・admin・offline・login-check。静的ページは index から作るので同じ）、html に touch-action: pan-x pan-y（reset.css・admin.css。ダブルタップ拡大も止まる）、iPhone の Safari は両方を無視するので js/no-page-zoom.js が gesturestart/change/end を止める（offline.html は同じ 1 行を中に）。入力欄を押したときの自動拡大も maximum-scale=1 で起きない。
- 写真の拡大は 3 か所: 図鑑の写真（archive.js、前の節）、株ページの写真（plants.js zoomPhoto）、実生の親株の丸い写真（dialogs.js、index.html の .dialog-photo）。後の 2 つは app-core.js の `window.aoPinch(frame, getImg)`（ピンチ・ダブルタップ・拡大中のドラッグ・ctrl+wheel、最大 5 倍）。zoomMath は app-core.js に移した（archive.js は window.aoZoomMath）。
- 株ページの写真と親株の写真も、写真のタップでは閉じない（ダブルタップと重なるため）。閉じるボタン・Esc・戻る、親株は写真の外を押しても閉じる。
- アクセシビリティ: ページの拡大ができないので、文字を大きくしたい人は下の「文字サイズ（標準・大・特大）」を使う。

### 12-22 英語ページに残っていた日本語 3 か所（20261222za・sw v409、クラウド側。Yuta さん「それも直して」）

- 写真の撮影者の行の日付の前: 英語は「, 」（forms.js `creditSep`）。
- 記載者の紹介: people-authority.json に `note_en` を足した（note のある 39 人全員）。英語ページは note_en、無ければ出さない（archive.js `personNote`、名前のページと人物のページ）。生没年は半角の ( )、「Linked to N names on this site」。新しい人を足すときは note_en も書く（テストが落ちる）。
- 検証の一文（管理者が書く verification_note）: 決まった言い方だけ英語にし（archive.js `verifyNoteEn`）、それ以外の日本語は英語ページでは出さない。

### 12-22 図鑑の写真まわりの改善 3 件（20261222y〜z・sw v408、クラウド側。Yuta さん「全部進めて」）

- 小さな写真（.gallery-thumbs）は `galleryImg(path, 240)` ＋ loading="lazy"（前は大きな枠と同じ 1200 の写真を全部すぐ読んでいた）。
- 拡大表示（archive.js の zoomMath 以下、dialog.photo-zoom--gal）: 写真を横 1 列に並べた scroll-snap で、拡大したまま左右に送れる。2 本指のピンチ・ダブルタップで拡大（最大 5 倍）、拡大中は 1 本指で動かす。PC はダブルクリック・ドラッグ・トラックパッドのピンチ（ctrl+wheel）、‹ › はマウスのときだけ、← → キー。**タップでは閉じない**（閉じるボタン・Esc・戻る）。開くときに履歴を 1 つ足すので、Instagram などから直に来た人も「戻る」で閉じてサイトに残る（app-core.js の popstate が最初に `window.aoZoomPop` に聞く）。閉じると図鑑の写真の列は最後に見た写真になる。大きい写真（1600）は表示中とその両隣だけ読む。
- 英語表示: 「N photos (the small photos scroll sideways)」、小さな写真の読み上げ「Photo N」、#gallery-carousel の「Image gallery」。言語の切り替え（ao:lang）で描き直す。
- 株ページ（/plant/）の拡大表示（plants.js zoomPhoto）は変えていない。テスト tests/gallery-zoom.test.js。

### 12-22 図鑑の写真を左右スライドで切り替え（20261222x・sw v406、クラウド側。v は写真が縦に並ぶ誤りがあった）

- Yuta さん 12-22「図鑑に複数枚の写真がある時に左右のスライドで写真を入れ替えられるように」。最初の版（t/u）は JS で指を追う作りだったが、iPhone で「スワイプの感度が低いので上手くスライドできない。次の画像に移れたら何でもいい。最善の方法にして」。
- いまの作り（v）: 写真が 2 枚以上なら、全部の写真を横 1 列に並べ、ブラウザ自身の横スクロール＋ scroll-snap（x mandatory・scroll-snap-stop: always）で 1 枚ずつ止める（iPhone の普通のスワイプの感触）。‹ › はマウスのある端末だけ（Yuta さん 12-22 x「スライドが上手く行きましたのでボタンは無しで良い」。マウスでは横 1 列をスワイプできないので PC には残した）。← → キー、小さな写真を押すとそこへ、右上に「2 / 7」。端で折り返さない。縦はページのスクロール、タップで拡大は今まで通り（どの写真でも）。
- 場所: archive.js の「photos on a plant page（案B）」IIFE（`slideAt`・`alignTo`・`go`・`placeNav`、scroll で表示中の写真を決める）。CSS は archive.css の `.gallery--snap`（id 2 つで 1 枚だけ見せる !important の規則に勝たせている）と `.gallery-nav`（#gallery-carousel に置き、写真の枠の高さに合わせる）。forms.js の古いカルーセルは pv-label のとき何もしない。テスト tests/gallery-swipe.test.js。
- 株ページ（/plant/）の写真と拡大表示の中は変えていない。

### 12-21〜22 株のフォームはひとつ（最新）

- Yuta さん 12-21「株を追加と編集は同じフォーム」。仕様は Fable の SPEC（scratchpad fields/SPEC.md）、5 段に分けて出す。
- 項目は ＋投稿のフォーム（#photo-sheet、plants.js `ensureRoots`）と 編集（#plant-sheet `sheetEl`）で同じ部品 `plantFieldsHtml` / `readPlantFields`: **入手日（任意）**（実生は **播種日**、年＋月＝plants.acquired_ym）・**あなたの株のルーツ（任意）**（plants.memo）・関連リンク。
- なくしたもの: 入手元の欄と「入手元は自分だけに表示する」（列は残す。編集は source / source_hidden を送らない＝前の値はそのまま、株ページに 🔒 で出る）、折りたたみ「入手の記録（任意）」、増え方のタイル（→「その株そのもの？ 種から？」のチップ＋self/S2/F2）、株ページの「入手の記録を書く」の問い。
- 株ページ: 「この株について」「入手日／播種日」「ルーツ」、実生は「播種から N か月」。
- **〈名前〉の由来（任意）**（20261221n）: Clone・Hybrid と新しい交配種の名前（確認待ちでも）にだけ、見せる相手の下に緑の枠「図鑑に載ります」。書いたときだけ、株を作った（保存した）**あと**に forms-post.js `window.aoSaveOrigin`（図鑑の由来フォームと同じ形・append_origin）で 1 件の説として載る。先に aoNameGate と rateLimit(add_origin 15 秒)。失敗しても株は残り「もう一度」。原種・自分の実生・非公開の実生には出さない。
- **図鑑の「株を追加」はフォームから**（20261221o）: 図鑑のタイル・名前ページの「株を追加」ボタン（もとの写真ボタン）は、ログインしていてもいなくても ＋投稿のフォームを **その名前を選んだ状態**で開く（plant-register.js `open({ name })`）。写真を先に選んでいたシートで「株を追加」を選ぶと、その写真と名前のままフォームへ移る（plants.js `handOver`）。運営として投稿と旧画面は今まで通り。
- **管理画面**（20261221p）: 株ページの一覧に 入手日（実生は播種日）・ルーツ（60 字＋「全文」）・関連リンク（ホスト名）・入手元（前の項目）。admin_list_plants はこれらを返さないので、admin-plants.js `loadDetails` が plants 表から 200 件ずつ読む（link_url 列がなければ無しで読む）。検索はルーツも探す（`rootsHits`、最大 20 件を足す）。新しい投稿の株ページにも 入手日・ルーツの冒頭（admin-inbox.js）。SQL なし。
- **株を追加にも 親株・元の株（任意）**（20261221q）: 名前のある株で Clone／種から を選ぶと、編集と同じ場所（③ の項目の下、見せる相手の上）に 元の株（Clone、同じ名前の株だけ）／母・父（種から）。選び方は編集と同じ `openLinkPicker`（ctx に cultivarId）、株を作ったあとに `set_plant_links`（`linkSeedParents` が p_from も送る）。「つないだ株は自分だけに表示する」は作ったあとの更新で lineage_hidden。まだない新しい名前は Clone の元の株は出さない（同じ名前の株がない）。自分の実生は今まで通り自分の母・父の行。
- **シートはひとつ**（SPEC の 5 段目、12-21 夜）: #plant-sheet はなくなり、株ページの「編集」は ＋投稿と同じ #photo-sheet（compose）を **編集の形**で開く（plants.js `openEdit` → plant-register.js `open({ edit: plant })` → plants.js `prepareEdit`）。名札は固定（変えるなし・株／実生の切り替えなし）、個体名と「その株そのもの？ 種から？」は名札の中（追加と同じ場所）。② はいまの写真（撮影日・一言・押すと表紙／外す／消す）の下に ＋ 写真を追加（新しい写真は保存のあと `sendToPlant`、「図鑑の写真にも使う」は追加と同じ）。③ 入手日・ルーツ・関連リンク・元の株／親株（`drawLinSlots`、確認待ち・見られない株・合わないつながりの注意はそのまま）・見せる相手（追加と同じ部品、実生だけ自分だけ、自分だけ→公開の 1 行）・〈名前〉の由来・いまの株／鉢の数・この株のページを消す。ボタンは「保存する」（保存しています…）。保存の中身は前と同じ（plants の更新 → 写真の行 → set_plant_links → 由来）。やめるは何か変えたときだけ「変えた内容を保存せずに閉じますか？」。戻る（スマホ）は「編集を閉じました／続ける」で、書いた内容と位置のまま開き直す。部品は `#pl-edit-*`（forms.js は `aoPhotoSheet.editing()` / `finish()`、`sendEdit`）。旧画面（?preview=new-off）の「株を追加」は 2 枚目のシートがなくなったので、すぐに株を作る（quickCreate）。

- 株ページは全員に公開済み（d154150）。**画像で共有は A 名札**（Yuta さん 12-21 選択、20261221g）。ルーツ・メモの薄い表示は「入手元：／入手元より前にあるルーツ：」の 2 行（20261221h）: plants.js の drawCard。写真は端から端まで・切らない（ストーリーズで 3:4 より縦長だけ中央 1440px）、紙の名札（緑の帯・影）に 株／実生・持ち主・名前・愛称・入手時期か由来・アドレス `aroidorigins.com/plant/<id>`。改行の決まり（× は後ろの語と離さない、A. と種小名、' ' の名前はひとまとまり）は tests/share-card.test.js。
- `PLANTS_PUBLIC = true`: 公開の株ページの「共有」（アドレス）は誰にでも出る。

### 12-20 に決まったこと・出したこと（下の 12-19 の記述より優先）

- **株を追加は 2 つの入口**（Yuta さん決定。図: `docs/board/screens-2026-12-20/plant-add-flow-c.png`）。線引きは「名前の形」ではなく **誰が播いたか**。
  - 「名前のある株」= 手に入れた株（Clone も、買った 'X' self も）。① この株を何と呼んでいますか？ → 図鑑の候補／図鑑にない名前は 原種・交配種（名前あり）をできあがる名前で選ぶ。× F2 S2 self sib を打つと自分の実生へ移す。
  - 「自分の実生」= 自分で播いた株。母（種子親）・父（花粉親）を自分の株から選ぶ（任意）→ 名前を自動で入れる: 同じ株＝self、同じ名前の別株＝F1（「母 × 父」に切替）、違う名前＝母 × 父。cultivar_id なし・propagation seed で保存、図鑑には載らない、保存後に set_plant_links で親とつなぐ。
  - 「その株そのもの？ 種から？」は Clone の考えがある名前だけ（原種＋個体名・Hybrid Clone・不明・原種Clone）。Hybrid（'Galaxy'）・原種名だけ・新しい交配種の名前では聞かず propagation は空。
  - ' ' は「交配種を選んだ」「個体名の欄」「図鑑の名前」のときだけ付く。' ' の中の最初の文字は大文字。TC はどこにも出さない（Yuta さん）。
  - 自分の株は「株」「実生」の棚（list_plants が propagation を返さないので推定。直すには SQL が要る＝未承認）。
  - 設計は Fable 5.2（scratchpad の live/addsheet/SPEC.md）、実装 Opus 5.5。管理者の新しい見た目だけ。
- **plants.seed_mark**（SQL 20261220120000、Yuta さん承認・適用済み）: 名前のない実生（cultivar_id null・seed）を本人だけ作れる。get_plant・list_plants・plant_card が seed_mark を返す。
- **antolakii → Anthurium sp. "antolakii"**（SQL 20261220140000、Yuta さん承認・適用済み）。前の名前は異名。静的ページは異名に残った前の学名の住所からも転送する（generate-static-pages.js）。
- **原種名の辞書**（Yuta さん了承: 図鑑には載せず名前の判定だけ）: WCVP v16（Kew）＋ IPNI、月 1 回の自動更新、「このサイト」に出典 1 行（了承済み）。組み込み中。
- 12-20 朝に本番 DB が 30 分止まった（Free の Disk IO Budget）。直し方はメモリ reference_db_outage_io_budget。
- 株ページまわりは **はれ（管理者）にだけ見える試験中**。全員に開くのは Yuta さんの一言があってから。
- 株ページ用の SQL は **11本とも適用済み（12-19 夜）**（`01_今夜のSQL手順.md`）。plants_open() は false のまま、はれ 以外には何も見えない。流すまで株ページの部品は何も表示されません。

## 1. 目的

今の aroidorigins は「みんなで作る図鑑」で、投稿した人に残るものが少ない。もう少し SNS っぽくして、投稿する理由をつくる。

- 利用者は **自分の株** を記録するだけに集中できる。1株1ページ（カード）、プロフィールに自分のカードが並ぶ。
- **図鑑（全体）** には名前だけが入る。同じ名前があれば紐付け、なければ名前だけの行を新しく作る。図鑑は AI と管理者が時間をかけて完成させる。
- 利用者は Hybrid・Clone の名前に由来の説を足せる。原種の由来は分類のデータベース（IPNI・POWO など）から取る。
- 品質重視: 「利用者が増えるようなクオリティが高く、バグがないように」。

## 2. Yuta さんが決めたこと（本人の言葉の決定）

- **非公開にできるのは実生だけ。** ほかの株はすべて公開。非公開の実生は親株の「この株から増えた株」に出さず、数にも入れない（SQL 700000 で DB でも強制）。
- **写真ごとに「図鑑の写真にも使う」**（最初はオン）。
- **登録は自分の株だけ。** 図鑑には名前だけが載る。新しい名前のときに聞くのは「原種 / それ以外」の2択だけ。細かい区分（Hybrid・不明・Clone・ネームド個体）は管理者・AI が決める。
- **名前の紐付けは確実に。** 表記ゆれ（大文字小文字、引用符 ' ‘ ’、全角半角、空白、「A.」と「Anthurium」、シノニム）を吸収し、近い名前は「これですか？」で確かめてから新規にする。
- **入口は1つ。** 新しい見た目では「＋投稿」を押すとすぐ「自分の株を記録」のシートが開く。図鑑への名前登録（由来つき）と原種Clone は、そのシートの中の折りたたみ「運営」（はれだけ）に入れた。
- 実生の母・父: 自分の株から選ぶ → 株ページがつながる。手で名前と写真を入れる → つながらない。
- 「写真のない株が N 件」の行の崩れは全員分を直した（Yuta さんの了承済み）。
- AI 下書きの文言は「AI がまとめた下書き（出典が確かめられていないため、記録には入れていません）」（全員、了承済み）。

## 3. 役で決めたこと（指示から変えた所を含む）

- 新しい名前は「株のページを作る」を押したときに株と一緒に作る（register_plant RPC）。途中でやめても株のない名前が残らない。
- 新しい名前を AI に自動で調べさせない（API の費用がかかるため。管理者が確かめる）。新しい名前には `from_plant` `quick_post` `needs_kind` のタグ。
- 原種のページには「由来の説を書く」を出さない。
- 由来の1行（名前の下）は出典つきの記録だけから作る。AI 下書きからは作らない。種の見つかった国は入れない（その人の株の出どころと混同するため）。
- 公開の「いいね」の数やランキングは作らない（Yuta さんは同調圧力や好みのランキングを嫌う）。代わりに、数を出さない静かなフォローと、自分だけの「育ててみたい」リスト。
- 「画像で共有」は自分の株だけ。写真は切らない（Instagram 制作ガイドの方針）。

## 4. 仕組み（どこに何があるか）

- 画面: `wireframe/js/plants.js`（株ページ本体）、`wireframe/js/plant-register.js`（自分の株を登録シート）、`wireframe/css/ao-new.css`（新しい見た目と株の部品）。
- この3つは **管理者のときだけ** `wireframe/js/plants-lazy.js` が読み込む（一般の人のトップが約285KB軽くなった）。一度管理者だったブラウザは `textsize.js` が ao-new.css を先に入れる。
- 画面のゲート: plants.js の `isAdmin()` / `on()` / `window.aoPlantsOn()`。見た目は `html.ao-new`（12-26 から全員にいつも付く。`window.aoNewUi()` と `?preview=new-off` はもうない）。「運営として投稿」の間は `on()` が false で、株の部分だけ出ない。
- DB のゲート: `public.plants_open()` が false の間は管理者だけが株の表を読み書きできる。全員に開く = 両方を変える（`02_全員に公開する日の手順.md`）。
- 表がまだ無いときは静かに何も出さない（42P01 / PGRST202 / PGRST205 / 42703 を noteMissing で扱う）。
- 管理画面: `wireframe/admin.html` の「株ページ」（`js/admin-plants.js`）、「写真と名前だけの投稿」タブに図鑑にまだない名前（`js/admin-verify.js`）。admin.html の CSP は script-src 'self'（onclick など書かない）。
- 確かめる前の新しい名前を一覧から外すスイッチ: `wireframe/js/record-gate.js` の `api.HIDE_UNCONFIRMED_NAMES = false`（全員に開くときに true）。
- 主な機能（すべて はれ だけ）: 株ページ、写真の振り分け、成長記録と出来事（植え替え・新しい葉・開花・株分け）、系統（母・父・元の株）、いまの株（育てている/手放した）と鉢の数、みんなの株、プロフィールの株カード、株ページの報告、管理画面の非表示・削除・名前の付け替え・名前のまとめ、自分の株を登録シート、フォローと「フォロー中の人の株」、画像で共有、育ててみたい。

## 5. SQL（12-19 夜に PC の Claude Code が11本とも本番に適用済み（Supabase CLI、1本ずつ begin/commit で包んで順に。エラーなし））

適用前に Fable 5.2 が本番と突き合わせて確認（本番 PostgreSQL 17.6）。止める理由なし。そのときの注意:
- 「2回流しても壊れない」は **そのファイル以降を順に流し直すとき** だけ。100000 だけ・200000 だけを流し直すと、後のファイルが足した列の権限や get_plant などが前の段階に戻る。
- 950000 は本番の get_genus_counts / get_cultivars_paginated と中身が同じだった（足したのは needs_kind の条件だけ）。get_cultivars_paginated には本番になかった statement_timeout 5s が付いた。
- 800000: 新しい名前が cultivars に入ると、今ある投稿チェック（post-check、AI・予算の枠あり）が動く。全員に開く日は 1人1日20件まで新しい名前が来うる。
- 800000 の名前のまとめ（admin_merge_cultivar）は、消える側の名前の ask_comments・post_checks・origin_translations・ai_suggestions・research_requests・grow_wishes を移さずに消す。
- 適用後の確認: 7つの表は RLS あり、未ログインは plants などを読めない（plant_events は空で返る設計）、トップ・一覧・名前のページは 375/1280 でエラーなし。


`supabase/migrations/20261219100000_plants.sql` 〜 `20261219960000_grow_wishes.sql` の11本。順番と手順は `01_今夜のSQL手順.md`。
Yuta さんの PC の Chrome で Supabase の SQL Editor に1本ずつ貼る。どれも2回流しても壊れない作り。
950000 は流す前に本番の関数定義と見比べる（`02_全員に公開する日の手順.md` の手順1）。

**12-19 夜に本番へ適用済み**（Yuta さんの OK）: `20261219970000_plant_link.sql`（株ごとの関連リンク plants.link_url、写真ごとではない。時刻は持たない＝オーナー決定）、get_plant に link_url。

**12-19 夜 図鑑の写真を株のページへ割り振り**（Yuta さん決定: 1人×1名前で1枚だけの組は自動、2枚以上の組は Yuta さんが決める。持ち主に確かめず公開のまま＝図鑑で公開済みのため）: CLI で株 36 件（id 2〜37）を作り、各 1 枚の図鑑の写真を plant_photos に入れた（taken_on・caption は空＝図鑑の値を見せる。図鑑側は1行も変えていない）。2枚以上の14組（`docs/handoff/photo-assign-groups.html` の G1〜G14）も Yuta さんの答えどおり作成: G3（Nana・carlablackiae）3株、G4（Pri2m・clarinervium）2株は1枚ずつ別の株、ほかは組ごとに1株。G10 は株 No.1 を消して（Yuta さんの指示）crystallinum 2枚で1株（id 40）。株は 38〜54 の 17 件。これで図鑑の投稿写真 67 枚がすべて株に入った（株は全部で 53 件、非公開は実生 HR1×HR2 の id 42 だけ＝名前が非公開のため自動）。

手元の検査（Postgres 16）: `tests/sql/*-run.sh`。例 `PGHOST=/tmp/pgsock PGPORT=5544 PGUSER=postgres bash tests/sql/plants-register-run.sh`。
件数の目安: plants 26 / phase2 104 / phase3 70 / admin 55 / reports 39 / plant-events 64 / seedling-private 67 / register 76 / follows 55 / hide-unconfirmed 13 / grow-wishes 51。
注意: 古い runner（admin・reports・events）は 700000 を下に入れると落ちる（試験データに実生でない非公開の株があるため）。700000 以降の runner は全部を順に入れて検査している。

## 6. 本番に出す手順（GitHub Pages、master に push で自動デプロイ）

1. `git fetch` して origin/master と同じか確かめる（ほかの作業が先に出していたら rebase）。
2. `wireframe/index.html` と `wireframe/js/forms.js` の `?v=旧版` を新しい版に置き換える。
3. `wireframe/sw.js` の `CACHE_VERSION`（aroid-origins-vNNN を1つ上げる）と `ASSET_VERSION`。
4. `wireframe/js/ui-en.js` の `VERSION`。
5. 旧版の文字列が残っていないか grep。
6. `npm test`（いま 177 件すべて通る）。
7. コミット・push。`gh api repos/plantsstory/plants-story/actions/runs?per_page=1` でデプロイの成功を待つ。
8. 本番の `sw.js` の版を確かめ、未ログイン・会員・はれの見え方を確かめる。
- admin.html のスクリプトの `?v=` は別に上げる（admin-plants.js・admin-verify.js など）。
- 会員・未ログインの見た目が変わらないことは、変更前後のスクリーンショットの画素比較で確かめてきた。

## 7. まだ決まっていない・確かめていないこと

- ほかの人の公開の株にも「画像で共有」を付けた（12-22、Yuta さん「すべて進めて」。画像には持ち主の名前が入る）。
- iPhone の共有画面に画像が直接渡せるか（実機で未確認）。
- 全員に開く前に: 株ページだけの写真（private-images）をほかの人にどう見せるか、新しい見た目も全員にするか。
- 図鑑の別名に略称（例 KOS → 'King of Spades'）が入っているか、管理画面で確認してほしい。
- 実機（スマホ）での確認全般。
- 12-19 夜（20261219zv）: シートを開いている間は裏のページを止めた（640px 以下は html:has(dialog:modal) で overflow:hidden）。iPhone 実機で裏が動かないか未確認。
- 「自分だけ」にすると「図鑑の写真にも使う」のチェックが自動で外れる（12-22、plants.js `privateTicks`。手で付け直せる。公開に戻すと、自動で外した分だけ戻る）。

## 8. 次にやる候補

- 直リンク（LINE・Instagram）で株のページを開き、シートを開いて「戻る」を押すとサイトから出てしまう。シートを開くときに履歴を 1 つ足す作りに変える（全員の動きなので別便。Fable の点検 nav #7）。
- 今夜: SQL 11本を流し、はれで「株を1つ登録 → 写真 → 出来事 → 品種ページのみんなの株」を確かめる。
- 「フォロー中の人の株」をトップ（新しい見た目）にも出すか検討。
- 第3段階の残り: 株の引き継ぎ（売買・譲渡でページごと渡す）。
- 全員に開く日の準備は `02_全員に公開する日の手順.md`。

## 9. 運営のルール（Yuta さんの言葉）

- Yuta さんへの報告は日本語。
- 「私の指示だけではなく、この話を聞いた上でこうした方が良さそうなど各エージェントで詰めてから動いて欲しい」。指示と違う形にしたときは「指示はこうだったが、こういう理由でこうした」と報告する。
- 「私もエージェントの一部としての意見であり、継続的に運営として改善をするのはあなたたちです。止まらないでください。」
- 全員の画面が変わる変更・全員への公開・取り返しのつかない操作・お金がかかることは、作らずに提案にとどめ、Yuta さんの答えを待つ。
- 無料で使えるものを優先する。
- 試験データでも、図鑑の事実と合わない名前と写真の組み合わせは使わない（12-19、'Red Crystallinum' の写真を原種 crystallinum として扱った誤りから）。
- 用語の定義: 不明は必ず Clone の中にある。組織培養も茎からの増殖でないと Clone にならない（多くの組織培養は種から）。

## このフォルダのほかのファイル

- `01_今夜のSQL手順.md` — SQL 11本の順番と、流したあとの確かめ方
- `02_全員に公開する日の手順.md` — 全員に開く日の手順と戻し方（行番号は目安）
- `03_図鑑の項目と株の項目.md` — 画面ごとの項目が図鑑側か株側かの表と、名前の照らし合わせの仕組み
- `04_最初の仕様メモ.md` — 12-19 朝の最初の仕様（古い所あり）
- `../ai-fill-rules.md` — 種類ごとに AI が埋める項目と基準（AI や図鑑の項目に触る前に必ず読む）
