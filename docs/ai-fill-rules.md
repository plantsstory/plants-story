# 図鑑の項目と AI の埋め方（基準）

**AI の入力（調査・自動記入・投稿の点検・翻訳）や図鑑の項目に触る作業の前に、必ずこのファイルを読むこと。**
**AI への指示文（プロンプト）・AI が書く項目・項目の表示名を変えるときは、このファイルも同じコミットで直すこと。**
（2026-12-22 に master bca7609 のコードと指示文を読んでまとめた。コードの挙動はこの文書を書いたときに何も変えていない。）

---

## 0. 運営の方針（Yuta さんの言葉）

この基準はすべて下の方針に従う。AI の指示文がこれとずれていたら、指示文の方を直す（直すかどうかは Yuta さんが決める）。

- 「憶測の情報入れないように」。出典に書いていないことは書かない。わからない項目は空欄でよい。
- 「正確では無いなら記載しません」: Anthurium の節（section）は書かない（多くの種は節が決まっておらず、DNA でも支持されていない）。
- 「由来はひとつ。証明できないから説が複数並ぶ」: 由来の説は何件並んでもよい。どれか 1 件を「正解」として書き換えない。
- 「不明は必ず clone の中にある」: 不明の名前はいつも Clone として登録する。
- 「組織培養も茎からの増殖でないと clone にならない。TC の多くは実生（種から）」。
- 場所の名前は DB の項目では英語（例: "Colombia (no precise locality)"）。
- 命名者・年は空欄でよい。
- 数字（大きさ）は書かない。好みのランキングは作らない。

---

## 1. 区分の持ち方（DB）

図鑑の行は `cultivars` 表。区分は `type` 列とタグで決まる（`wireframe/js/entry-meta.js` の `parentage()` / `kind()`）。

| 画面の区分 | `type` | タグ | メモ |
|---|---|---|---|
| 原種（記載種） | `species` | なし | sp. / aff. / cf. は `species_qualifier` 列、または名前の中 |
| 原種（未記載・暫定名 sp. / aff. / cf.） | `species` | なし | DB（GBIF）で見つからない原種もここ |
| 異名 | `species` | `synonym`, `synonym_of:<id>` | |
| 原種・Clone（個体名・番号） | `clone` | `individual`（区分は原種として扱う） | 例 papillilaminum 'Fort Sherman' |
| Hybrid | `hybrid` | （`parentage:hybrid`） | 交配でできた株の名前（グループ） |
| Hybrid・Clone | `clone` | `parentage:hybrid` | 例 'King of Spades' |
| 不明・Clone | `clone` | `parentage:unknown`（タグなしの Clone も不明） | 不明は必ず Clone。推測で Hybrid にしない |
| 実生 | `seedling` | | 個人の記録。AI は調べない |
| 区分待ち（株ページから来た新しい名前） | 仮の `type` | `needs_kind`, `from_plant` | 区分は管理者が決める。AI に自動で調べさせない |

由来の説は `cultivars.origins`（jsonb の配列）の 1 件ずつ。項目はその中の `structured`（下の表の `structured.*`）と、上の段の `body`・`body_en`・`sources`・`trust` など。
交配式は `cultivars.parent_a_text` / `parent_b_text` / `formula_status`（人と管理者が入れる）と、説の中の `structured.formula`（AI も入れる）の 2 か所にある。

**図鑑のラベル（名前ページの表）は、`trust` がいちばん高い説 1 件の項目だけで作る**（`archive.js` の `topOrigin()` → `describe()`）。

---

### 標本が採れた場所・標高・気候（12-22）

原種ページと産地ページの「標本が採れた場所」は、**データベースだけで作る（AI も人も書かない）**。元は GBIF の標本・CHELSA の気候（12-23 から公式の観測所の平年値に合わせて直した値）・Terrain Tiles の標高。
載せる条件と作り方は `scripts/species-maps/README.md`。DB の項目ではなく `wireframe/data/species-maps.json`（原種の id ごと）。
12-23 から月ごとの雨と気温の平均も出す（原種のページと、国のページの地域ごと）。
位置のある標本がない原種は、原記載の文章に場所が書かれているときだけ、人が確かめて `scripts/species-maps/described.json` に書く（いまは besseae だけ）。印ではなく点線の輪で示し、気候は出さない（12-23 オーナー）。

**原種のページの「短い説明」（12-25、名前の情報のいちばん上の 2〜3 文）も AI も人も書かない。** 図鑑の名札の項目（分布・記載者・発表年・生え方）だけから機械的に作る（`entry-meta.js` の `lead`、アプリと検索用のページで同じ文、英語も）。項目が空ならその文を出さない。`range_notes` で栽培株だけとした国は「分布する」と書かない。標本のラベルが出典の生え方は「標本の記録では」と付ける。出すのは学名のある原種だけで、sp. / aff. / cf.・異名・個体・Hybrid・Clone・名前に争いのあるものには出さない。形・大きさ・育て方は書かない。

**株のページの「ふるさと」（12-24）も AI も人も書かない。** 図鑑の名札の項目（記載者・年・分布・作出者・命名者・交配式）と `species-maps.json` から機械的に出す（`archive.js` の `aoPlantHome`）。Hybrid・Clone に親や元の原種の気候を借りない。未記載種は国名だけ。Hybrid・Clone の「名前の記録」には、誰の記録か（AI／投稿した人）と、確かめたか（`verified_at`）を必ず 1 文で添え、AI の下書き（`isDraft`）は出さない（12-24 Yuta さん決定）。

図鑑に増えた原種には、毎月 6 日の自動処理（`.github/workflows/species-maps.yml`）が、場所を確かめられた標本が 1 回でもあれば地図を付ける（12-23 オーナー「1点でも場所があれば表示して欲しい」。1〜2 回だけのときは、ページにそう書く。前は 3 回から）。`known_habitats`（分布の国）が空だと標本を確かめられず、地図は付かない。結果は管理画面の「データ点検」。
標高と気候は「標本が採られた場所の値」で、育てるときの適温ではない。AI の指示文にこの数字を渡さない・由来の本文に写さない。

---

## 2. AI が動くとき・使うモデル

| 仕事 | 場所 | いつ動くか | モデル | Web 検索 |
|---|---|---|---|---|
| 原種のデータベース照会 | `supabase/functions/_shared/species-db.ts`（research-origin のルート A） | 新しい原種名ができたとき自動で 1 回（post-check から）、管理者の調べ直し | **AI なし**（GBIF → IPNI → WCVP。旧 POWO 検索は最後の手） | なし |
| 由来の調査（Clone・Hybrid） | `supabase/functions/research-origin/index.ts` ルート B（`buildKeywordResearchPrompt`） | 新しい Clone・Hybrid（個体・「写真と名前だけ」も）ができたとき自動で 1 回、管理者の調べ直し | Secret `AI_MODEL`（`openai`=gpt-5-mini、または claude-opus-5-6 / sonnet-5-6 / opus-5-5 / sonnet-5-5 / haiku-5-5）。12-22 Yuta さん決定で claude-opus-5-6。管理者は 1 回ごとに選べる | あり（最大 4 回、`RESEARCH_MAX_SEARCHES` で上限） |
| DB にない原種の調査 | research-origin ルート B（`buildUndescribedSpeciesPrompt`） | sp.・aff. など種小名の決まっていない新しい原種ができたとき自動で 1 回、管理者の調べ直し | 同上 | あり（同上） |
| 投稿の点検（区分と綴り） | `supabase/functions/post-check` ＋ `_shared/post-check.mjs` | 新しい行ができたとき 1 回だけ（Secret `POSTCHECK_AI` が on のときだけ AI） | `POSTCHECK_MODEL`（既定 claude-sonnet-5-6） | なし |
| 原種の生え方・葉柄の断面 | `supabase/functions/species-traits` ＋ `_shared/species-traits.mjs` | データベースにある新しい原種名ができたとき自動で 1 回、管理者が原種の記録ページで「AI で生え方・葉柄の断面を調べる」を押したとき（空いている項目だけ） | `SPECIES_TRAITS_MODEL`（既定 claude-opus-5-6） | あり（検索 4 回・読む 4 回まで） |
| 原種の名前の意味（下書き） | `supabase/functions/name-meaning` ＋ `_shared/name-meaning.mjs` | データベースにある新しい原種名ができたとき自動で 1 回（生え方・葉柄と並べて）、管理者が原種の記録ページで「AI で名前の意味を調べる」を押したとき（まだ無い種だけ） | `NAME_MEANING_MODEL`（既定 claude-opus-5-6） | あり（検索 4 回・読む 4 回まで） |
| 翻訳の下書き | `supabase/functions/translate-origin` | 30 分ごと（`TRANSLATE_ENABLED` が on のとき） | `TRANSLATE_MODEL`（既定 claude-sonnet-5-6） | なし |

- 実生は AI 調査の対象外（サーバーで断る）。
- **1 図鑑に 1 回**（12-22 Yuta さん決定「図鑑作成時に自動で調査。ユーザーはAI調査できないように。やり直す場合はadminで管理者がやります」）。
  名前ができると post-check が 1 回だけ始める（`_shared/post-check.mjs` の `autoResearch`）。印は `ai_research_data.auto_at` / `researched_at` で、あれば二度と自動では動かない。本人が由来を書いていても調べ、AI の説を別に 1 件足すだけ。
- 利用者が AI を動かす入口はない（「AI自動記入」「再調査を依頼」は廃止。サーバーも管理者と自動の 1 回のほかは断る）。
- 自動で調べないもの: 実生、「自分だけ」の名前、**種小名まであるのにデータベースに無い原種名**（綴りの間違いのことが多く、まちがった名前で 1 回を使わないため。管理者が名前を確かめてから調べる）。
- 予算・上限で動けなかった名前は `ai_status = failed`、`auto_stopped` に理由。管理画面の「未収録・点検」に「調査失敗」で出る。
- 毎月の上限 `AI_MONTHLY_BUDGET_YEN`（全部の AI で共通）。ほかに 1 時間・1 日・同じ名前の回数の上限がある（自動の分は 1 人 1 日 10 件、サイト全体で 1 日 `RESEARCH_DAILY_CAP` 既定 30 件）。

### 根拠の取り方（調査 AI に共通）

- **人の記録には触らない**。AI は自分の説を 1 件だけ最後に足す（RPC `append_ai_origin`）。人の言葉を AI に送らない（11-30 由来モデル）。
- **原種の再調査で、同じ内容のデータベースの記録がもうあれば足さない**（12-22、`species-db.ts` の `nothingNew`）。記載者・年・文献・タイプ産地・採集者・分布の国のどれかが新しいときだけ足す。人の記録とは比べない。
- 指示文: 「読んだページ（またはこちらが渡した YouTube・論文・Wikidata の項目）が書いていることだけ。記憶・学習知識で埋めない。出典に無いことは null（日本語は「不明」）」。
- 出典の URL は、**その回の Web 検索が引用したか返したページ**で、AI が使ったと名指ししたものだけ残す。検索が返していない URL（記憶・推測）は消す。
- 出典の格（tier）はサーバーがドメインから決める（S: IPNI/POWO、A: 論文・分類学、B: 学会・専門家、C: ナーセリー・SNS・Wikipedia など、D: なし）。AI の自己申告は格を**下げる**ことしかできない。何も読んでいなければ D。
- `trust`（%）= 格の幅 × AI の確からしさ。trust 40 未満で出典 URL なしの AI の説は「下書き」として折りたたみ、収録の数に入れない（`record-gate.js` `isDraft`）。
- 販売店（NSE Tropicals、Ecuagenera など）を作出者にしない。マーケット（ヤフオク・メルカリ・eBay・Etsy）は根拠にしない。
- 日本語の文中でも学名・人名・地名はアルファベット（カタカナにしない）。

---

## 3. 種類ごとの項目

表の見方: 「誰が」= AI（調査 AI）/ DB（データベース照会、AI なし）/ 人（投稿した人）/ 管理者。「空欄」= 空欄のままでよい。

### 3-1. 原種（記載種）

DB 照会（GBIF の accepted で、聞いた名前と同じ名前だけ）で見つかったとき、**AI は使わない**。説 1 件（`source_type: ipni_powo`、tier S、trust 95、`verified: true`）を足す。
見つからないときは 3-2 の調べ方になる。

| 画面の表示名 | DB の項目 | 誰が | 根拠 | 空欄 |
|---|---|---|---|---|
| 記載者 | `structured.author_name` | DB / 人 | GBIF の authorship | 不可（未収録になる） |
| 発表年 | `structured.publication_year`（と説の `discovery_year`） | DB / 人 | IPNI の発表年（無ければ GBIF） | 不可 |
| 採集者 | `structured.collector` | DB / 人 | **IPNI のタイプ標本の記録だけ**（GBIF の標本からは取らない） | 可 |
| 採集年 | `structured.collection_year` | DB / 人 | 同上 | 可 |
| タイプ産地 | `structured.type_locality` | DB / 人 | IPNI のタイプ標本の Locality だけ（"sine loc." は入れない） | 可（無ければ分布で代える） |
| 分布 | `structured.known_habitats`（と説の `native_region`） | DB / 人 | WCVP（POWO のもと）の自生分布だけ、英語の国名。GBIF の標本の国は使わない | 可 |
| 分布の注記 | `structured.range_notes`（`[{region, basis:'cultivated', count, detail, source, url}]`） | 人（SQL）のみ。AI・DB 照会は入れない | 記載論文などが「その国の記録は栽培株だけ」と書いているとき（12-23、carlablackiae のコロンビア）。国は分布に残し、画面では最後に「（栽培株N点の記録のみ）」と出典へのリンク | 可（ふつうは無い） |
| 記載文献 | 説の `first_description` | DB | IPNI の掲載誌・ページ | 不可 |
| 出典 | `sources` / `structured.citation_links` | DB | IPNI・POWO・GBIF のページ | 不可 |
| 本文 | `body`（日本語）/ `body_en` | DB（定型文） | 上の項目から組み立てる。日本語の本文だけ国名がカタカナ | |

- （12-22 に廃止）投稿フォームの「AI自動記入」はこの結果を記載者・発表年・採集者・採集年・タイプ産地・分布の欄に入れる。本文（メモ）は入れない。人が確かめて保存する（AI が入れた欄は `_aiAutofillValues` で印がつく）。
- 異名（シノニム）や DOUBTFUL、綴りの近い別の種は、この道を通さない（別の種の事実が入るため）。
- 節（section）はどこにも書かない。
- （12-26、オーナー「両方直して」）**人が原記載を読んで足してよいもの**: 上の表の「IPNI だけ」は自動の照会の決まり。原記載か後の文献に書いてあれば、採集者・採集年・タイプ産地を人（管理者・SQL）が入れてよい。文献のページを `citation_links` に足す。原記載が国を書いていないときは「Upper Juruá River (IPNI: Brazil)」のように、国がどこから来たかを添える。タイプの指定がない場所はタイプ産地に入れず、本文に書く。
- （12-26）**発表年・記載文献が IPNI と WCVP で違うとき**は WCVP に合わせ、本文に「IPNI は〇〇としている」と添える。
- （12-26）分布は WCVP の自生分布。論文がさらに狭い範囲を書いているときだけ「Mexico (Chiapas)」のように州を添えてよい（日本語名は archive.js の `REGION_JA` に足す）。

### 3-1a. 原種（記載種）の生え方・葉柄の断面（12-22〜）

表 `species_traits`（`cultivars` の説とは別、1 種 × 項目で 1 行）。記載文（原記載、または後の分類学の論文・フローラの再記載）に書いてあるときだけ。図鑑のラベルでは「検証」の前、値の下の「記載文 ▾」で原文の一節と出典。行のない種は何も出さない（「記録なし」も出さない）。sp. / aff. / cf. には出さない。

| 画面の表示名 | DB の項目 | 誰が | 根拠 | 空欄 |
|---|---|---|---|---|
| 生え方 | `species_traits` field `habit`、`vals`（epiphytic 着生 / terrestrial 地生 / hemiepiphytic 半着生 / lithophytic 岩上生） | 管理者 / AI | 記載文の一節（`quote`）にその言葉（Epiphytic・Epífita・Terrestrial・terrestris・lithophytic など）がある | 可 |
| 葉柄の断面 | field `petiole`、`vals`（terete 円い / subterete ほぼ円い / d_shaped D字形 / sulcate 上面に溝 / flattened 上面が平ら / angular 角ばる / ribbed 縦に稜 / winged 翼） | 管理者 / AI | 同上（terete・teretibus・subteres・subteretibus・sulcate・canaliculatus・ribbed・winged・wings など。12-23 に語を追加） | 可 |
| （出典） | `source`（著者 年, 雑誌 巻: ページ）、`url`、`source_kind`（protologue 原記載 / redescription 再記載） | 管理者 / AI | 必須 | 不可（出典なしは保存できない） |

- 憶測で書けない仕組み: 値ごとに一節に要る言葉を決めてあり、言葉が無い値・出典の無い行は **DB の check 制約**（`species_trait_ok`）で保存できない。同じ言葉の表が `wireframe/js/traits.js` と `_shared/species-traits.mjs` にもある（`tests/species-traits.test.js` が一致を確かめる）。
- AI（`species-traits`）: 一節は、その回に web fetch で読んだページの文字（引用の cited_text か取得したテキスト）にそのまま無ければ捨てる。URL もその回に読んだページだけ。節・近縁種・写真・育て方からの推測は禁止（指示文）。管理者が書いた項目は上書きしない。
- 一節は値を言う最短の部分にし、大きさ（cm・mm）は入れない（0 章「数字（大きさ）は書かない」）。
- 葉柄の一節には **petiole（petioles / petiolis …）の語を必ず入れる**（12-23、オーナー了承。「terete」だけでは花茎の説明かもしれないため、AI の答えは捨てる）。間に大きさがあるときは「petioles … terete」のように「…」1 つで省く。AI の「…」は、同じ文章の中でこの順に 200 字以内にあり、間に別の部位（花茎・膝・葉身・仏炎苞など）が出てこないときだけ通す。
- **標本の記録**（12-23、オーナー「認める」。`source_kind` = `specimen`）: 生え方だけ、記載文に言葉が見つからないときに、野生の標本のラベルの言葉を出典にできる。人（管理者）だけが入れ、AI は書かない。1 点の言葉と標本のページ（GBIF など）に加え、**生え方が書かれた野生の標本の数を、違うものも含めて** `label_counts`（例 地生 4・着生 1）に入れる。同じ採集番号は 1 点、栽培品は数えない。多い方を値にし、割れて決められないときは空のまま。ページでは「記載文」ではなく「標本の記録」と出る。後で記載文が見つかったら記載文に置き換える。葉柄の断面には使えない（DB の check）。
- 12-23 に、公開中の原種 23 種の 38 項目を API を使わず記載文を読んで入れた（`filled_by` は admin）。記載文に言葉が無い項目は空のまま。

### 3-1b. 原種（記載種）の名前の意味（12-24〜）

原種の名札のいちばん上の行。`wireframe/data/name-meanings.json` にあるものだけを出す。このファイルは、デプロイのときに `name_meanings` 表の**公開済み（`approved`）だけ**から作る（`scripts/build-name-meanings.js`）。**AI は下書き（`draft`）しか書けず、運営が原文を確かめて「公開する」を押すまでサイトに出ない。**Hybrid・Clone・未記載種・実生には出さない。

- 書いてよいのは、読んだ資料が書いていることだけ。**言葉の意味**（辞書）と**名付けた理由**（名付けた人の文、または後の文献）を分ける。
- 理由を書いた文が見つからないときは、理由のように書かない。「名付けた理由は確かめられていません」（資料を最後まで読めた場合は「名付けた人は理由を書いていません」）と添える。
- 名前が人の姓と同じでも、献名だと書いた文が無ければ「献名です」と書かない（例 wendlingeri・hookeri）。地名と同じ言葉のときも、標本の場所などの事実だけを書く（例 angamarcanum）。
- 1 種ごとに原文の一節（短く）・文献・リンクを必ず付ける。自動の読み取りを断っているサイトとその写しは使わない（一覧は docs/handoff/history.md の 12-24）。
- 何も確かめられない種は、行そのものを出さない。
- （12-25）原種の由来の記録は、管理者・データベース・AI の関数だけが書く。利用者は、画面からも、画面を通さなくても、追加・変更・削除ができない（登録した本人も名前と写真だけ。新しい原種の登録に由来を付けて送っても空で始まり、由来のある Clone・Hybrid を原種に変えるのも運営だけ。SQL 20261225090000・20261225100000 の `cultivars_species_origin_guard`、画面は `speciesRecordClosed`・`speciesRecordLocked`）。
- AI の下書きはサーバーが点検する（`_shared/name-meaning.mjs`）: 一節がその回に読んだそのページにある・理由は「献名」「epithet は…を指す」のように理由だと言う原文があるときだけ・推測の言葉と大きさは捨てる・理由が無いときの一文はサーバーが付ける・断っているサイトは検索も読み取りもしない（`BLOCKED`。増やすときはここと handoff も直す）。原文の読み違いは機械では防げないので、人の確認を外さない。

- （12-26）写真の「写っている部位」（`cultivar_images.part`・`plant_photos.part`）は、載せた人か管理者だけが選ぶ。AI は書かない。前からある写真に推測で付けない。

### 3-1c. 原種（記載種）の名前のもとになった標本（12-25〜）

原種の名札の「分布」の下（生え方の前）の行。`wireframe/data/type-specimens.json` にあるものだけを出す。**人が確かめて手で書く。AI は書かない（下書きもしない）。**Hybrid・Clone・未記載種・暫定名・実生には出さない。

- 載せるのは **保管先・標本の種類・標本のページへのリンク・出典** だけ。標本の写真はサイトに置かない（リンク先で見る）。
- 標本の種類は出典の言葉どおりに分ける: `holotype`（ホロタイプ）／`type`（目録が TYPE とだけ書く）／`plant`（名前のもとになった株から作った標本、と目録が書く）／`figure`（標本ではなく図が基準、と文献が書く）。アイソタイプしかページが無いときは `l` で「アイソタイプを開く」と書く。
- **GBIF の「Holotype」の印だけを根拠にしない。**別の採集がホロタイプになっている例があった（crystallinum・warocqueanum・debile・dolichostachyum）。IPNI の typeLocations、原記載か後の文献、標本館の目録のどれかと、採集者と番号が一致したものだけを載せる。
- 食い違いがある種・確かめられない種は、行そのものを出さない。12-25 に見送った 10 種と理由は docs/handoff/history.md。
- 新しい原種を足しても、この行は自動では出ない。確かめてから JSON に 1 件足す（鍵は図鑑の id、`n` は名前。名前が違えば出さない）。

### 3-1d. 原種（記載種）の古い名前（異名）（12-27〜）

原種の名札の「発表年」の下の行（件数だけ見せ、押すと開く）。Kew の WCVP が、その名前の異名としているものだけを出す。**AI も人も書かない**（`data/anthurium-species.json` から、デプロイのたびに `scripts/build-old-names.js` が `data/old-names.json` を作る）。

- 名前・記載者・年は WCVP の書き方のまま。WCVP が Anon. としているものは「記載者の記録なし」。
- 異名の記録がない種では、行そのものを出さない。「古い名前はない」とは書かない。
- 「別名・旧綴り」（aliases、名前の下）とは別のもの。aliases は人が足す綴りやカタカナで、この行とは混ぜない。
- Anthurium の記載種だけ。sp.・aff.・cf.・Clone・Hybrid・ほかの属には出さない。

### 3-2. 原種（未記載・暫定名・DB に無い名前）

sp. / aff. / cf. の名前、または DB で見つからない原種。調査 AI（`buildUndescribedSpeciesPrompt`）。

| 画面の表示名 | DB の項目 | 誰が | 根拠・指示 | 空欄 |
|---|---|---|---|---|
| 名前の状態 | `structured.species_status`（undescribed / provisional_name / unresolved / described） | AI / 人 | まず IPNI・POWO・Tropicos・Aroideana で正式な発表を確かめる | 可 |
| 報告されている産地 | `structured.origin_region`（と `known_habitats`、説の `native_region`） | AI / 人 | 出典が言う範囲だけ。AI は英語だけで書く（例 "Colombia (Chocó)"） | 可（ただし未収録になる） |
| 近縁とされる種 | `structured.closest_species` | AI / 人 | 出典がそう言うときだけ「aff. X」 | 可 |
| 導入者 | `structured.introduced_by` | AI / 人 | 持ち込んだ採集者・ナーセリー（ナーセリーは「証人」で発見者ではない） | 可 |
| 流通名 | `structured.trade_names`（配列） | AI / 人 | | 可 |
| 名前の由来 | `structured.working_name_origin` | AI / 人 | 誰がいつ何にちなんで付けた暫定名か | 可 |
| （表示なし） | `structured.first_seen_year` | AI | | 可 |
| 記載者・発表年 | `author_name` / `publication_year` | AI（`described` と答え、論文かデータベース（tier A / S）を読んだときだけ） | タイプ産地（`type_locality`）は AI から入れない（IPNI だけ） | 可 |
| 本文 | `body` / `body_en` | AI | 冒頭で名前の状態を一言、次に産地・導入・名前の由来・流通名・近縁種。大きさは書かない | |

- 禁止: 未記載種に記載者・原記載・採集番号・タイプ産地を作ること。
- 出典が食い違うときは本文でそう書き、確からしさを下げる。

### 3-3. 原種・Clone（個体名・番号、タグ `individual`）

| 画面の表示名 | DB の項目 | 誰が | 根拠 | 空欄 |
|---|---|---|---|---|
| 種 | `cultivars.selected_from_id` | 人 / 管理者 | | 不可（未収録になる） |
| 番号・名前をつけた人 | `structured.namer` | 人 / AI | | 可 |
| つけた年 | `structured.naming_year` | 人 / AI | | 可 |
| 導入者 | `structured.introduced_by` | 人 | | 可 |
| 株の由来 | `structured.acquisition` | 人 | | 可 |
| 入手先 | `structured.acquired_from` | 人 | | 可 |
| 採集地・産地 | `structured.origin_region` など | 人 | 英語の地名 | 可 |

- 名前ができたとき自動で 1 回調べる（12-22〜）。そのときと管理者が調べ直したときは 3-4 の Clone の調べ方になり、`parentage:species` があれば「Hybrid の親を作らない。種の記載は背景にだけ使い、その株を誰がいつどこで選んだか・名付けたかを書く」が指示に足される。

### 3-4. Clone（Hybrid・Clone / 不明・Clone）

調査 AI（`buildKeywordResearchPrompt`、CLONE 用）。管理者のキーワード・YouTube のチャンネルをヒントにでき、Wikidata・CrossRef（論文）・YouTube（題名と説明だけ。見ていない）も渡す。

| 画面の表示名 | DB の項目 | 誰が | 根拠・指示 | 空欄 |
|---|---|---|---|---|
| 命名者（または作出者） | `structured.namer`（と説の `discoverer_or_breeder`） | AI / 人 | 見つけた人・選んだ人・最初に増やした人。販売店は不可 | 可（「不明」は空として扱う） |
| 命名年 | `structured.naming_year`（と `discovery_year`） | AI / 人 | | 可 |
| 交配式 | `structured.formula`（parentA / parentB）、人は `parent_a_text` / `parent_b_text` | AI / 人 | 出典があるときだけ | 可 |
| 元の株 | `cultivars.selected_from_id` | 人 / 管理者 | | 可 |
| 本文 | `body` / `body_en` | AI | **由来だけ**: 誰が作出・選抜・発見・命名したか、親、場所、年。文ごとに「〈出典〉によると…」。見た目・大きさ・育て方は書かない。何も無ければ「由来は不明。」だけ | |
| 出典 | `sources` / `citation_links` / `source_url` | AI（サーバーが確かめた分だけ） | 2 章 | |

- CLONE 用の指示: 枝変わり（sport）・組織培養の変異・選抜のどれか、植物特許（USPP）があれば番号と発明者。
- 収録済みの条件: 命名者・年・親（争いのないもの）・80 字以上の人の文・出典のうち 2 つ以上。

### 3-5. Hybrid

調査 AI（`buildKeywordResearchPrompt`、HYBRID 用）。Clone と同じ出典の決まり。

| 画面の表示名 | DB の項目 | 誰が | 根拠・指示 | 空欄 |
|---|---|---|---|---|
| 作出者 | `structured.breeder`（と `discoverer_or_breeder`）、人は `formula.creatorName` も | AI / 人 | 交配した人。販売店は不可。管理者が `breeder_unconfirmed` タグを付けると「とされる（出典未確認）」と出る | 可 |
| 命名年 | `structured.naming_year` | AI / 人 | 交配・登録・命名の年 | 可 |
| 交配式 | `parent_a_text` / `parent_b_text`（人）、`structured.formula`（AI） | 人 / AI | 出典が書く親だけ。「親が不明」「複雑」は `formula_status` | 可（「親が不明」を選ぶ） |
| 本文 | `body` / `body_en` | AI | 由来だけ、出典ごとに書く | |

- 収録済みの条件: 両親（未確認でない）か「親が不明・複雑」、作出者か年、出典か 80 字以上の人の文。

### 3-6. 不明

不明は必ず Clone（`type: clone` ＋ `parentage:unknown`）。AI の調べ方・項目は 3-4 と同じ。ただし指示に「出典の無い名前。Hybrid とも原種とも書かず、親を推測しない。読んだページがこの株の両親を書いているときだけ、そのページの説として書く」が足される。
画面の説明: 「不明＝野生の種か交配か、確かめられる出典がない名前。推測で Hybrid にはしません。」

### 3-7. 実生

AI は動かない（サーバーが断る）。項目（作出者 `structured.breeder`、播種日 `structured.sowing_date`、交配式）はすべて人が入れる。
株ページ（`plants` 表）の実生は図鑑に載らない。

### 3-8. どの区分でも

- 区分は AI が決めない。投稿の点検（post-check）は「区分の疑い」「綴りの疑い」「同じ名前かも」の印をつけるだけで、行は何も変えない。決めるのは管理者。
- 翻訳は下書きだけ。管理者が承認するまで画面は変わらない。名前はアルファベットのまま。
- 大きさ（cm など）が本文にあると未収録になる。

---

## 4. 追加予定（別の作業で進行中、2026-12-22）

- 分布地図: 試作中。
入ったら、この章を 3-1・3-2 の表へ移すこと。

---

## 5. 食い違いの記録（2026-12-22 に 11 件のうち 10 件を直した。Yuta さん「直して」）

1. **交配式の分け方**: 直した。`_shared/parentage.mjs` の `splitParentage` が、× か、前後に空白のある x だけで切る。親がちょうど 2 つでなければ交配式を入れない（tests/parentage.test.js）。
2. **AI の Clone の説で名付けた人が「作出者」と出る**: 直した。Clone で `structured.namer` があり `structured.breeder` が無いとき、`discoverer_or_breeder` を作出者として使わない（`archive.js` describe、`entry-meta.js` のページの題、`generate-static-pages.js`）。人の記録も同じ（例 'King of Spades' は「命名者 Haji Ulih」）。
3. **DB に無い原種で AI が「記載済み」と答えたとき**: 直した。記載者・発表年は、記載済みと答え、かつ論文かデータベース（tier A / S）を読んだときだけ。タイプ産地は AI から入れない。
4. **場所の項目が日本語で入る**: 直した。未記載種の `origin_region` / `native_region` は英語だけと指示。
5. **旧 POWO 検索が別の種を拾う**: 直した。同じ名前が無ければ何も返さない。
6. **ラベルは trust の最も高い説 1 件**: ラベルの作り方は同じまま、説が 2 件以上あるときに「この表は、信頼度がいちばん高い説からまとめています」と表の下に出す（`spec_from_top`）。
7. **不明・Clone に「親を作らない」の一言がない**: 直した。読んだページがその株の両親を書いているときだけ、出典つきで。
8. **post-check の Clone の定義**: 直した。茎からの組織培養だけ、種からの組織培養は実生。不明は必ず Clone。
9. **使っていない古い指示文**（学習データの知識を許し、見た目を書かせる）: 削除した。
10. **プレビューの記録者名**: 直した。実際に答えたモデルの名前が出る。
11. **DB の説も `author.isAI: true`**: **変えない**。画面はすでに「IPNI / Kew」と出している。false にすると「人の記録」として扱われ、翻訳待ちで本文が消えるなどの害がある。

---

## 6. 変えるときのルール

- AI の指示文（research-origin・post-check・translate）、AI が書く項目、項目の表示名（`wireframe/i18n/translations.json` の `spec_*`）、収録の判定（`record-gate.js`）を変えたら、**このファイルを同じコミットで直す**。
- 新しい項目を足すときは、3 章の該当する表に「画面の表示名・DB の項目・誰が・根拠・空欄」を足す。
- 0 章の方針とずれる変更は作らずに Yuta さんに提案する。
