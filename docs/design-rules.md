# Aroid Origins 見た目の決まり（1 枚）

2026-12-25 に決めました。Yuta さんが見本を確かめ、「進めて」「このまま本番に入れて」で 2 回に分けて本番に入れました。CSS は `wireframe/css/ao-new.css` の末尾「ONE LOOK」と「ONE LOOK 2」です。

## この決まりが守るもの

このサイトの主役は、写真と名前です。ボタンや枠は、主役のじゃまをしない同じ形にそろえます。
ホーム、名前のページ、株のページはすでにこの形になっているので、変えません。古い形のまま残っていたページを、こちらに合わせます。

## 1. 角の丸みは 3 種類だけにします

| 使う場所 | 丸み | 例 |
|---|---|---|
| 文字を入れる欄と、小さな箱 | 小（10px） | 文章の入力欄、道具の小さな写真の枠 |
| カード（情報のまとまり） | 中（14px） | 道具の 1 行、読みものの記事、検索の候補、仕様の表 |
| 押すもの | 完全な丸（両端が半円） | ボタン、絞り込みのチップ、検索欄、並べ替え |

下から出る案内（ログインの案内など）と小さな窓だけは、角を 18px にします。ほかの内容の上に重なる大きな面のための例外です。
四角（0px や 2px）の角は、新しく作りません。

- 小さな窓（属の追加を依頼、削除依頼、記録を追加、下から出る投稿の案内）は、ログインの案内と同じ 18px にします。黒い線では囲みません。
- スマホで画面いっぱいに開く窓（株を追加、記録を追加）は、角を丸くしません。
- 2 行以上の文が入る選ぶ行（「どんな名前ですか」の行）は小（10px）、名前の書き方のタイルは中（14px）にします。両端が半円の形は、1 行のボタンだけに使います。
- 文字を入れる欄は、どのページでも小（10px）にします。3px の角は使いません。

## 2. ボタンは 3 つの役だけにします

- **いちばんしてほしい操作は、緑の丸いボタンにします。** 白い文字です。1 つの画面、または 1 つのまとまりに 1 つだけ置きます。（例:「株を追加」「Google でログイン」「楽天市場で見る」）
- **2 番目の操作は、白い丸いボタンにします。** うすい線で囲み、文字は黒です。（例:「やめる」「Yahoo!ショッピングで見る」「ログイン」）
- **消す操作は、赤にします。** 白地に赤い文字のボタンで、色は今のまま変えません。形だけ丸にそろえます。

黒く塗った四角いボタンは使いません。
文中のリンクは、下線つきの文字のままにします。名前の横の「共有」と、「その他」の中の行は、文字のリンクなので変えません。

- 名前のページの「株を追加」は緑の丸いボタン、「由来の記録を追加」と「その他」は白い丸いボタンにします。
- 株のページの「写真を追加」は緑の丸いボタン、「編集」は白い丸いボタンにします。
- 登録の画面の下の帯は、左に「やめる」（白）、右に「次へ」（緑）を置きます。新しい種の登録、実生の登録、株を追加の 3 つで同じ形にします。
- 入力が足りない間の主ボタンは、緑をうすくして見せます。色は変えません。
- 写真の下の「編集」は白い丸いボタンにして、位置を直している間だけ緑（完了）にします。

## 3. 選ぶもの（チップ・切り替え）

- 絞り込みのチップは、選んでいるものを緑、ほかを白にします。図鑑の一覧と道具の部門で同じ形です。
- 2 つか 3 つから選ぶ切り替え（名前／実生ノート、全部／日本語／英語）は、うすい灰色の台の上で、選んだほうが白く浮く形にします。

- 「Clone ／ 種から」と「公開 ／ 自分だけ」は、「名前のある株 ／ 自分の実生」と同じ丸い切り替えにします。選んだほうは白く浮かせて、太い字にします。
- 縦に並ぶ選ぶ行（ラジオボタンの行）は、1 行ずつうすい線で囲みます。選んだ行は緑の 2px の線で囲み、地をうすい緑にします。丸の印も残して、色だけで伝えないようにします。
- 文字サイズの 3 つのボタンは丸にして、選んでいる大きさを緑にします。

## 4. 面と線

- 地の色は 1 色、カードの白は 1 色です。新しい色は足しません。
- カードは、線で囲まずに、ごくうすい影で地から浮かせます。
- 区切りの線は、うすい線だけにします。黒い線は使いません（ページの題の上にも引きません）。
- 候補や案内のように、ほかの内容の上に重なるものは、少し濃い影にします。

- 登録の画面は、質問のまとまりごとに白いカードに入れます。
- 写真を入れる箱は、細い点線（1px）で囲み、角は中（14px）にします。
- 画面の下に出る知らせ（「コピーしました」など）は、濃い緑の地に白い文字で、角は中（14px）にします。失敗の知らせは赤のままにします。
- お問い合わせとプロフィール編集の箱、ページが見つかりませんの箱、名前の違いの一覧は、線のない白いカードにします。

## 5. 文字

- ページの題は明朝体（今のまま）、それ以外はゴシック体です。
- 文字の大きさは決まった 6 段階だけを使い、13px より小さくしません。
- 英字を大文字だけにしたり、字間を広げたりしません。等幅の文字は数字のためだけに使います。
- 文字を入れる欄は 16px にします。iPhone で画面が勝手に拡大されないためです。

- ページの途中の見出し（使い方、用語集、この図鑑について、料金、規約、プライバシー）は、ゴシック体の太字にします。線は引かず、上に 40px の余白を取って区切ります。
- 用語の見出し（用語集の語、使い方の小見出し）もゴシック体の太字にします。
- 「図版 148」のような番号つきの札は、本文と同じゴシック体にします。

## 6. 押しやすさと見やすさ

- 押すものは、高さ 44px 以上にします。
- 文字と地の明るさの差は、4.5 対 1 以上にします。
- キーボードで選んだときは、緑の 2px の枠を出します（暗い写真の上では白い枠にします）。

## 7. ことば

- 写真がないときは「写真なし」と書きます。「PLATE — 図版なし」のような英字まじりの札は使いません。
- 「PR」の注意書きと、お店へのリンクの文は変えません。

---

## 開発者むけの表

| 役 | トークン・値 | そろえたクラス |
|---|---|---|
| 角・小 | `--ao-r-sm`（10px） | `.shop-card__img`、フォームの欄 |
| 角・中 | `--ao-r-md`（14px） | `.shop-card` `.shop-item__img` `.reading-item` `.soon` `.suggest` `#page-tools .specimen` |
| 角・大（下からの面だけ） | `--ao-r-lg`（18px） | `.login-sheet` |
| 角・丸 | `--radius-full` | `.btn` `.shop-btn` `.shop-card__shops a` `.shop-dept` `.shop-sort` `.shop-search .search-bar__input` `.header__btn` `.photo-zoom__close` `.reading-tabs` |
| 主ボタン | 地 `--color-primary`、文字 `#fff`、hover `--color-primary-dark` | `.btn--primary` `.shop-btn--primary` `.header__contribute` |
| 2 番目のボタン | 地 `--ao-surface`、線 1px `--color-rule-strong`、hover `--color-lighter` | `.btn--secondary` `.btn--outline` `.shop-btn` `.shop-card__shops a` `.header__btn` |
| 消すボタン | 文字 `--color-danger`（色は components.css のまま、形だけ丸） | `.btn--danger` |
| チップ | 地 `--ao-surface` ＋ `inset 0 0 0 1px --color-rule`、選択中は `--color-primary` と `#fff` | `.shop-dept`（`.filter-chips .chip` と同じ） |
| カードの面 | `--ao-surface` ＋ `--ao-shadow-1`、線なし | 上の「角・中」の全部 |
| 重なる面 | `--ao-shadow-2` | `.suggest` `.login-sheet` |
| 区切り線 | `--ao-line`（カードの中）、`--color-rule`（地の上） | `.suggest li` `.specimen__cell` `.header` |
| 高さ | 主 `--tap`（48px）、小 `--ao-tap`（44px） | すべての押すもの |
| フォーカス | `outline: 2px solid var(--color-primary); outline-offset: 2px`、欄は `box-shadow: 0 0 0 2px var(--color-primary)` | すべての押すもの |
| 文字 | `var(--fs-*)` だけ。ボタンは `--fs-small`・600、字間 0 | — |
| 角・小 | `--ao-r-sm` | `.form-input` `.form-select` `.form-textarea` `.dialog-textarea` `.ig-find input` `.ig-grid__img` `.contact-link__icon` `#page-contribute .form-radio` |
| 角・中 | `--ao-r-md` | `#page-contribute .card` `.nb-tile` `.upload-area` `.cstep-review .specimen` `.contact-link` `#page-contact .card` `#page-profile-edit .card` `#page-notfound .sheet` `.names__index` `.toast-notification` `.preg-tag` |
| 角・大 | `--ao-r-lg` | `.dialog-clean`（スマホの `.sheet-dialog` は上の 2 つの角だけ、`.sheet-dialog--full` は 0） |
| 角・丸 | `--radius-full` | `.cstep-bar .btn` `.photo-sheet__tune` `#preg-tag-hem .photo-sheet__chip` `.seedf-vis .pv-switch` `#detail-actions > .btn` `.detail-more > summary` `.pl-acts .btn--primary` `.pl-owner__acts .btn` `#page-notfound .sheet__cta` `.header__lang` `.textsize__btn` `.cstep-suggest__btn` `.origin-words__ex button` |
| 丸い切り替え | 台 `--color-lighter`（うすい灰色の箱の中では `--ao-line`）、選択中は `#fff`・700・`--ao-shadow-1` | `#preg-tag-hem .pl-mark__chips` `.seedf-vis .pv-switch` |
| 選ぶ行 | `inset 0 0 0 1px --color-rule`、選択中は `inset 0 0 0 2px --color-primary` と `--ao-tint` | `#page-contribute .form-radio-group > .form-radio` `.nb-tile` |
| 知らせ | 地 `--color-primary-dark`、文字 `#fff`、`--ao-shadow-2`、失敗は `--color-danger` | `#toast-container .toast-notification` |
| 途中の見出し | `--font-heading`・700・`--ao-fs-title`、線なし、上の余白 `--s5` | `.legal-page h2` `h2.section-title` |

守ること:
- セレクタは `html.ao-new` から始めます。`html` と `body` そのものには書きません。
- `!important` は、古い `!important` に勝つ必要があるときだけ使い、どの規則に勝つためかをコメントに書きます。
- `.btn` を文字のリンクや行として使っている場所（`.detail-share .btn`、`.detail-more__items .btn`）は、`:where(:not(…))` で外してあります。同じ使い方を増やすときは、ここに足します。
- 新しい画面は、上の表のクラスをそのまま使い、角・色・影を直接書きません。
- 「ONE LOOK 2」の `!important` は 7 つです。5 か所は `#page-contribute .card` の古い `!important` に、2 か所は `html.pv-label .specimen__cell` の古い `!important` に勝つためのものです。
- 実生の登録（`.contribute--seedf`）はカードを使わない並べ方なので、登録のカードの規則から `:not(.contribute--seedf)` で外してあります。
