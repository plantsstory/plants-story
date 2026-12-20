/* ============================================================
   自分の株を登録 (12-19, Yuta: 「入力の形も簡単尚且つしっかり全体の図鑑に既存の同じ種があれば紐づける形で、なければ新規として
   作成。時間をかけて全体図鑑を構築。ユーザーは自分の株の投稿だけに集中できる形。」 / 「原種orそれ以外で良くなったのでは？」)
   One sheet, new look + admin only during the trial (window.aoNewUi). photo-pick.js hands over to it; for everyone
   else nothing here draws, and 写真を追加 stays as it was.

   1. どの植物ですか: one search box. From the first letter: your own plants, then the 図鑑's names (exact → starts
      with → contains → a letter or two off). The typed name is made plain first (「A.」「Anth.」「Anthurium」, quote
      marks, × / x, width, case, spaces, kana); other names (aliases) and synonyms count, a synonym leads to its
      current name.
   2. これですか？: a new name that is close to one here (or to a spelling, or the current name, in Kew's list of species names: js/species-dict.js; GBIF only when that list
      could not be read) is asked about once.
   3. a new name only: how the 図鑑 will show it, and one question: 原種 or それ以外. Nothing else is asked; the kind
      and the origin are for the team (needs_kind, the admin screen), and no record text is written.
      12-20 (owner): a third, 実生 (an unnamed cross, a friend's seeds): one free field after 「Anthurium」, kept as
      written, no 図鑑 name (plants.cultivar_id null). それ以外 no longer takes a cross (A × B goes to 実生), and self is
      never part of a name ('X' self → the 図鑑 name X with 「この株は」 self in plants.js, or a 実生). All of this waits
      for the SQL 20261220120000 (plants.seed_mark, checked by plants.js seedCol); before it, the old two ways stay.
   4. all of it in ONE form (12-19 夜, Yuta: 「投稿のUIの中で種名などを書いてそこにこれですか？…写真も追加後にちゃんと登録の
      ページに戻る…写真を選択後に取り消す方法もない」): this part sits inside the photo sheet (forms.js openPhotoSheet
      register mode + plants.js). A chosen name becomes a chip (「変える」 keeps the photos); ＋ 写真を追加 and × are in the
      same form; nickname, 公開/自分だけ for a 実生 only. Nothing is sent and no name is made before 株のページを作る /
      追加する (register_plant for a new name), and that button waits for a name and a photo.
   The 実生 way at the top opens the 実生 entrance (12-20); before the SQL it opens the 実生 form (parents from your plants).
   ============================================================ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sci(s) { return typeof italicizeSciNames === 'function' ? italicizeSciNames(esc(s)) : esc(s); }
  function shown(n) { return String(n || '').replace(' [Seedling]', ''); }
  function me() { return window._currentUser || null; }
  function genusShown(name) { var g = String(name || '').split(' ')[0], gs = window._generaData || []; return gs.length ? gs.some(function (x) { return x.name === g; }) : g === 'Anthurium'; }
  function sb() { return window._supabaseClient || null; }
  var GENUS = 'Anthurium';

  // ---------- the typed name, made plain (pure: tests/plant-register.test.js) ----------
  function nfkc(s) { s = String(s == null ? '' : s); try { s = s.normalize('NFKC'); } catch (e) { /* old browser */ } return s; }
  // 「A. crystallinum」「Anth. crystallinum」「Anthurium crystallinum」「アンスリウム クリスタリナム」 → the name after the genus
  function stripGenus(q) {
    return nfkc(q).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
      .replace(/^(?:anthurium|anth\.|anth|a\.)(?:\s+|(?=['"]))/i, '').replace(/^(?:アンスリウム|アンスリューム|あんすりうむ)\s*/, '').trim();
  }
  // foldName (app-core.js) when it is there; the same steps otherwise (the tests run without it)
  function fold(s) {
    if (typeof window.foldName === 'function') return window.foldName(s);
    s = nfkc(s).toLowerCase().replace(/×/g, ' ').replace(/(^|\s)x(?=\s|$)/g, ' ').replace(/(^|\s)(?:var|subsp|ssp|f)\.(?=\s)/g, ' ');
    s = s.replace(/anthurium/g, '');
    return s.replace(/[\s・･\-‐–—'"‘’“”`.,、。()（）]/g, '');
  }
  // 「A. crystallinum × A. magnificum」: the genus after the cross sign goes too
  function stripGenusX(q) { return stripGenus(q).replace(/(\s*[×✕✖]\s*|\s+[xX]\s+)(?:anthurium|anth\.|a\.)\s+/gi, '$1'); }
  function foldQ(q) { return fold(stripGenusX(q)); }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 99;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // 0 the same, 1 starts with it, 2 contains it, 3 a letter off (two in a long name), 9 no
  function rankKey(k, fq) {
    if (!k || !fq) return 9;
    if (k === fq) return 0;
    if (k.indexOf(fq) === 0) return 1;
    if (k.indexOf(fq) !== -1) return 2;
    var allow = fq.length >= 8 ? 2 : fq.length >= 4 ? 1 : 0;
    return allow && lev(fq, k) <= allow ? 3 : 9;
  }
  // 「A × B」 in either way of writing (crossParts in archive.js when it is there)
  function crossOf(s) {
    s = stripGenusX(s);
    if (typeof window.aoCrossParts === 'function') { try { var p = window.aoCrossParts(s); if (p) return p.map(stripGenus); } catch (e) { /* fall through */ } }
    var parts = s.split(/\s*[×✕✖]\s*|\s+[xX]\s+/);
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) return null;
    return parts.map(function (x) {
      x = stripGenus(x.trim()).replace(/^[A-Z]\.\s+(?=[a-z])/, '');
      if (/['"]/.test(x) || /^[a-z][a-z-]*$/.test(x) || /^(sp|aff|cf)\./.test(x)) return x;
      return "'" + x.replace(/^'+|'+$/g, '') + "'";
    });
  }

  // every 図鑑 name the reader may see, with the keys it answers to
  function buildIndex(data, uid) {
    var seen = [], out = [], byId = {};
    Object.keys(data || {}).forEach(function (k) { var e = data[k]; if (e && e._id) byId[e._id] = shown(k); });
    Object.keys(data || {}).forEach(function (k) {
      var e = data[k];
      if (!e || seen.indexOf(e) !== -1) return;
      if (e._isPrivate && e._userId !== uid) return;   // another person's private seedling has no page for this reader
      if (!genusShown(k)) return;   // a genus the site does not show yet (owner 12-20)
      seen.push(e);
      var name = shown(k), tags = e._tags || [];
      var keys = [{ k: fold(name) }];
      (e._aliases || []).forEach(function (a) { var f = fold(stripGenus(a)); if (f) keys.push({ k: f, alias: a }); });
      var acc = null;
      if (tags.indexOf('synonym') !== -1) {
        var t = tags.filter(function (x) { return /^synonym_of:\d+$/.test(x); })[0];
        if (t) acc = byId[+t.slice(11)] || null;
      }
      out.push({ name: name, key: k, e: e, keys: keys, accepted: acc });
    });
    return out;
  }
  // the 図鑑's names for what was typed, best first
  function searchIndex(idx, q, limit) {
    var fq = foldQ(q);
    if (!fq) return [];
    var rev = null, cp = crossOf(q);
    if (cp) rev = fold(cp[1] + cp[0]);   // the same cross written the other way round: asked about, never taken as it
    var hits = [];
    idx.forEach(function (x) {
      var best = 9, via = null;
      x.keys.forEach(function (kk) {
        var r = rankKey(kk.k, fq);
        if (r < best || (r === best && via && !kk.alias)) { best = r; via = kk.alias ? kk : null; }
      });
      if (best === 9 && rev && x.keys.some(function (kk) { return kk.k === rev; })) best = 3;
      if (best < 9) hits.push({ name: x.name, key: x.key, e: x.e, rank: best, alias: via ? via.alias : '', accepted: x.accepted });
    });
    // at the same closeness: a confirmed name before a synonym, a name still waiting for its kind (needs_kind) and a
    // seedling record
    var late = function (x) { var t = x.e._tags || []; return (x.accepted ? 1 : 0) + (t.indexOf('needs_kind') !== -1 ? 1 : 0) + (x.e._type === 'seedling' ? 2 : 0); };
    hits.sort(function (a, b) {
      return a.rank - b.rank || late(a) - late(b) || a.name.length - b.name.length || a.name.localeCompare(b.name);
    });
    return hits.slice(0, limit || 20);
  }

  // How the 図鑑 will show a new name. kind 'species' (原種) or 'other' (それ以外).
  // { name, body, fix: { name, label } | null, error: '' | 'empty' | 'latin' | 'chars' | 'species_marks' }
  // Full-width letters and curly quotes are put right without asking; capitals are only suggested (board 17 T218).
  // isSpecies (optional): the 図鑑's own epithet for a word that is a 原種 there, so 「Crystallinum × Magnificum」 shows
  // as crystallinum × magnificum, not as two cultivar names
  // crossOk: a cross (A × B) is taken as a それ以外 name, as it was before the 実生 entrance (owner 12-20 「それ以外←交配種
  // (名前がついたもの)」「実生←交配式で管理しているもの」); without it a cross is { error: 'cross' } and goes to 実生
  var SMALL = /^(?:of|the|and|de|del|la|le|von|van|du|da)$/;
  function displayFor(raw, kind, isSpecies, crossOk) {
    var s = stripGenusX(raw);
    if (!s || s.replace(/['"\s]/g, '').length < 2) return { error: 'empty' };
    if (!/[A-Za-z]/.test(s)) return { error: 'latin' };
    if (/[<>\[\]{}\\]/.test(s) || /\[Seedling\]/i.test(s)) return { error: 'chars' };
    // owner 12-20 「self 表記をする時は？」: self (its own pollen) is how a plant was made, not a name. It is added under
    // the parent's name as a 実生 (この株は 「○○ の実生」), or from 実生 with 父 = self; 'A' × 'A' is the same
    var cps = crossOf(s);
    if (/(^|[^a-z])self(?:ing|ed)?([^a-z]|$)/i.test(s) || (cps && fold(cps[0]) === fold(cps[1]))) return { error: 'self' };
    var body, fix = null;
    if (kind === 'species') {
      var q = /(^|\s)(?:sp|aff|cf)\./i.test(s);   // sp. / aff. / cf. (an undescribed one may carry "Peru")
      body = q ? s : s.replace(/^['"]+|['"]+$/g, '').trim();
      if (/×/.test(body) || crossOf(body) || (!q && /['"]/.test(body))) return { error: 'species_marks' };
      // one epithet, with var. / subsp. / f. and its name at most
      if (!q && !/^[A-Za-z][A-Za-z-]+(?:\s+(?:var|subsp|ssp|f)\.\s+[A-Za-z][A-Za-z-]+)?$/.test(body)) return { error: 'species_form' };
      // capitals inside quotes (sp. "Peru") are a place's name and stay
      var low = body.replace(/("[^"]*"|'[^']*')|[^"']+/g, function (m, qd) { return qd || m.toLowerCase(); });
      if (low !== body) fix = { body: low, label: L('小文字にする', 'Make it lower case') };
    } else {
      var cp = crossOf(s);
      if (cp && !crossOk) return { error: 'cross' };
      if (cp && isSpecies) cp = cp.map(function (x) { var ep = /^'[^']+'$/.test(x) && isSpecies(x.slice(1, -1)); return ep || x; });
      if (cp) body = cp[0] + ' × ' + cp[1];
      // as written: crystallinum 'X', sp. "Peru"; a whole name in "…" is a cultivar name, so it takes '…'
      else if (/'[^']+'/.test(s) || (/"[^"]+"/.test(s) && !/^"[^"]+"$/.test(s)) || /^(?:[a-z][a-z-]*\s+)?(?:sp|aff|cf)\.(?:\s|$)/.test(s)) body = s;
      else body = "'" + s.replace(/^['"]+|['"]+$/g, '') + "'";
      // owner 12-20: the first letter inside ' ' is always a capital ('red Ice' → 'Red Ice'); the other words stay
      // as written, with 「頭文字を大文字にする」 still offered for them
      body = body.replace(/'([^']+)'/g, function (m, w) { return "'" + w.charAt(0).toUpperCase() + w.slice(1) + "'"; });
      var inner = body.replace(/^'|'$/g, '');
      if (!cp && /^'[^']+'$/.test(body) && /(^|[\s-])[a-z]/.test(inner)) {
        // each word, but not of / the / and … inside the name ('Lord of the Rings')
        var cap = inner.replace(/(^|[\s-])([a-z]+)/g, function (m, a, w, at) { return a + (at > 0 && SMALL.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)); });
        if (cap !== inner) fix = { body: "'" + cap + "'", label: L('頭文字を大文字にする', 'Capitalize the words') };
      }
    }
    if (fix) fix.name = GENUS + ' ' + fix.body;
    return { name: GENUS + ' ' + body, body: body, fix: fix, error: '' };
  }
  // the 実生 entrance's one free field after 「Anthurium」 (owner 12-20 「実生は書き方が自由なので Anthurium の後ろに項目が1つ
  // あれば自由にかける」): kept as written. Only the width (NFKC), quote marks and spaces are put right, and a genus typed
  // in front is not written twice. No 図鑑 name is made from it.
  var SEED_MAX = 120;
  function seedName(raw) {
    var body = stripGenus(raw);
    if (!body || /^(?:anthurium|anth\.?|a\.)$/i.test(body)) return { error: 'empty' };   // the genus alone is not a name
    if (body.length > SEED_MAX) return { error: 'long' };
    if (/[<>\[\]{}\\]|[\u0000-\u001f\u007f]/.test(body) || /\[Seedling\]/i.test(body)) return { error: 'chars' };
    // owner 12-20 「交配種 ' ' の中の最初の文字を大文字」: forgetii × 'titanium' → 'Titanium' (the rest as written)
    body = body.replace(/'([^']+)'/g, function (m, w) { return "'" + w.charAt(0).toUpperCase() + w.slice(1) + "'"; });
    return { name: GENUS + ' ' + body, body: body, error: '' };
  }
  // owner 12-20 「名前の付いた株の実生は、その名前を選んで『実生』にします」: a 図鑑 name with a ' ' part, then a short
  // mark — 「'Angels dream' self」, 「papillilaminum 'Ralph Lynam' S2」 (papillilaminum a 図鑑 原種, 'Ralph Lynam' its
  // 個体名). Exact names only; anything else stays free text. exact(text) → the 図鑑 name or ''; isSp(word) → the
  // 原種's epithet or ''. → { name, nick, mark } or null
  function seedRedirect(raw, exact, isSp) {
    var m = /^(.*'[^']+')\s+([^'"‘’“”]+)$/.exec(stripGenus(raw || ''));
    if (!m) return null;
    var base = m[1].trim(), mark = m[2].trim();
    if (!mark || mark.length > 20 || /[<>\[\]{}\\×]/.test(mark)) return null;
    if (/^(?:s1|self)$/i.test(mark)) mark = 'self';
    var n = exact(base);
    if (n && /'/.test(n)) return { name: n, nick: '', mark: mark };
    var p = /^([a-z][a-z-]+)\s+'([^']+)'$/.exec(base), ep = p ? isSp(p[1]) : '';
    return ep ? { name: GENUS + ' ' + ep, nick: p[2].trim(), mark: mark } : null;
  }
  // a name and a seedling mark without the quotes: 「Angels dream self」
  var MARK_WORD = /^(.*?[A-Z].*?)\s+((?:self|s\d+|sib|f\d+)(?:\s*#?\d+)?)$/i;
  function seedRedirectAny(raw, exact, isSp) {
    var r = seedRedirect(raw, exact, isSp);
    if (r) return r;
    var b = stripGenus(raw || '').trim(), m = /['‘’"“”×]/.test(b) ? null : MARK_WORD.exec(b);
    if (!m || !/(^|\s)[A-Z]/.test(m[1])) return null;
    return seedRedirect("'" + m[1].trim() + "' " + m[2], exact, isSp);
  }
  // UX review 12-20: a name in ' ' (or a capitalised name) then a mark — 「'Ralph Lynam' self」「Ralph Lynam self」 — is
  // a named plant's seedling that is not in the 図鑑 as written: not kept as free text silently. A cross (× or x
  // between two names) and anything else stays free text
  function namedSeedText(raw) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").trim();
    if (!b || /×/.test(b) || /\S\s+x\s+\S/i.test(b)) return false;
    if (/'[^']+'\s+[^'"“”]+$/.test(b)) return true;
    var m = MARK_WORD.exec(b);
    return !!(m && !/'/.test(b) && /(^|\s)[A-Z]/.test(m[1]));
  }
  // plan B (owner 12-20 「自分の実生は分けたい」): what is typed under 名前のある株 is a cross or a seedling — × or an x
  // between words, or F1 / F2 …, S1 / S2 …, self, sib — and not a 図鑑 name as it is: it goes to 自分の実生 with the
  // text (a 図鑑 name + its mark, 'Galaxy' self, goes to that name first: seedRedirect). exact(text) → the 図鑑 name or ''
  function crossText(raw, exact) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").trim();
    if (!b || (exact && exact(b))) return false;
    return /[×✕✖]/.test(b) || /\S\s+[xX]\s+\S/.test(b) || /(^|[\s'"(])(?:f\d{1,2}|s\d{1,2}|self(?:ing|ed)?|sibs?|sibling)(?=$|[\s#'".,)])/i.test(b);
  }
  // why 名前のある株 sent the name to 自分の実生 (SPEC 3-9): '×' for a cross, else the seedling word typed (F2, S2, self …)
  function autoWhyOf(raw) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'");
    if (/[×✕✖]|\S\s+[xX]\s+\S/.test(b)) return '×';
    var m = /(^|[\s'"(])(f\d{1,2}|s\d{1,2}|self(?:ing|ed)?|sibs?|sibling)(?=$|[\s#'".,)])/i.exec(b);
    return m ? m[2] : '';
  }
  // 「'Ralph Lynam' self」 / 「Ralph Lynam self」 → { nick: 'Ralph Lynam', mark: 'self' }; null for any other shape
  function namedSeedParts(raw) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").trim(), q = /^'([^']+)'\s+([^'"“”]+)$/.exec(b), m = q || /'/.test(b) ? null : MARK_WORD.exec(b);
    if (m && !/(^|\s)[A-Z]/.test(m[1])) m = null;   // 「crystallinum self」 is a 原種's, not a named plant's
    var nick = q ? q[1].trim() : m ? m[1].trim() : '', mark = (q ? q[2] : m ? m[2] : '').trim();
    if (!nick || !mark || mark.length > 20 || /[<>\[\]{}\\×]/.test(mark)) return null;
    return { nick: nick, mark: /^(?:s1|self)$/i.test(mark) ? 'self' : mark };
  }
  // owner 12-20 (fix A): 「その株そのもの？ 種から？」 only for a name that has a clone: 'always' for a 図鑑 Clone
  // (Hybrid・Clone, 不明, 原種Clone), 'nick' for a 原種 once its 個体名 is typed (a new 原種 too), 'never' for a Hybrid
  // ('Galaxy' has no one plant), a 実生, or a new 交配種 name (the team decides its kind). e: the 図鑑 entry, or null
  // with pendingKind ('species' / 'other') for a new name
  function kabuAsk(e, pendingKind) {
    if (pendingKind) return pendingKind === 'species' ? 'nick' : 'never';
    if (!e || e._type === 'seedling') return 'never';
    if (e._type === 'clone' || (e._tags || []).indexOf('individual') !== -1 || e._selectedFrom) return 'always';
    return e._type === 'species' ? 'nick' : 'never';
  }
  // a species epithet as typed, for the GBIF check: one plain word (or word var. word)
  function gbifWord(q) {
    var s = stripGenus(q).replace(/^['"]+|['"]+$/g, '');
    return /^[A-Za-z][a-z-]{3,}(?:\s+(?:var|subsp)\.\s+[a-z][a-z-]{2,})?$/.test(s) ? s.toLowerCase() : '';
  }
  // 「KOS」「BVEP」: capitals only, 2–5 letters, as people shorten a name ('King of Spades'). The 図鑑 finds the ones it
  // knows as other names (aliases); one it does not know is not made a new name straight away (QA 12-19)
  function isAbbr(q) {
    var s = stripGenus(q).replace(/^['"]+|['"]+$/g, '').trim();
    return /^[A-Z]{2,5}$/.test(s);
  }

  // ---------- the last name typed, kept a few minutes (closing the sheet by mistake does not lose it) ----------
  var DRAFT = 'ao-preg-draft', DRAFT_MS = 5 * 60 * 1000;
  function saveDraft(q) {
    try {
      if (String(q || '').trim()) sessionStorage.setItem(DRAFT, JSON.stringify({ q: String(q).slice(0, 200), at: Date.now() }));
      else sessionStorage.removeItem(DRAFT);
    } catch (e) { /* private mode */ }
  }
  function readDraft(now) {
    try {
      var d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
      if (d && typeof d.q === 'string' && d.q.trim() && (now || Date.now()) - d.at < DRAFT_MS) return d.q;
      sessionStorage.removeItem(DRAFT);
    } catch (e) { /* private mode, or not ours */ }
    return '';
  }
  // plants.js clears it once the plant (or its photos) is registered
  function clearDraft() { try { sessionStorage.removeItem(DRAFT); } catch (e) { /* private mode */ } }

  // ---------- the sheet ----------
  var _st = null;   // { q, rows, plants, plantsReady, plantsMissing, step, near, pend, kind, gbif }
  var _gbif = {};
  // the species-name dictionary (js/species-dict.js + data/anthurium-species.json, owner 12-20): read when this
  // sheet first opens. 'loading' / 'ok' / 'failed' (then GBIF is asked, as before)
  var _dict = null, _dictState = '';
  function dictLoad() {
    if (_dict) return _dict;
    _dictState = 'loading';
    var me = document.querySelector('script[src*="plant-register.js"]'), src = (me && me.src) || '';
    _dict = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src ? src.replace('plant-register.js', 'species-dict.js') : 'js/species-dict.js';
      s.onload = function () { resolve(window.aoSpeciesDict ? window.aoSpeciesDict.ready : false); };
      s.onerror = function () { resolve(false); };
      document.body.appendChild(s);
    }).then(function (ok) { _dictState = ok ? 'ok' : 'failed'; if (!ok) _dict = null; return !!ok; });
    return _dict;
  }
  function dictFind(q) { return _dictState === 'ok' && window.aoSpeciesDict ? window.aoSpeciesDict.find(q) : null; }
  // what the new-name step does with the dictionary's answer (pure: tests). null = no dictionary
  //   rec      the kind card to recommend      name  the list's spelling of a 原種 ('acutifolium var. herrerae')
  //   note     'in' 「Kew の一覧にある原種名」 / 'out' 「Kew の一覧にない名前です」 on the 原種 card (it stays selectable)
  //   toName   a synonym's current name (to: its epithet, an Anthurium)   suggest  near spellings   hybrid  × hero: 交配種
  function dictAdvice(res) {
    if (!res) return null;
    var k = res.kind;
    if (k === 'accepted' || k === 'held' || k === 'new') return { rec: 'species', name: res.n, note: 'in' };
    if (k === 'hybrid') return { rec: 'other', hybrid: res.n, formula: res.f || '' };
    // a synonym: its current name (toName); to = the epithet when it is still an Anthurium (gloriosum → Philodendron gloriosum is not)
    if (k === 'synonym') { var tn = String(res.to || ''); return { to: /^Anthurium\s+/.test(tn) ? tn.replace(/^Anthurium\s+/, '') : '', toName: tn }; }
    if (k === 'maybe') return { suggest: (res.suggest || []).slice(0, 3), note: 'out' };
    if (k === 'unknown') return { note: 'out' };
    return {};   // unplaced, sp. / aff. / cf., a ' ' name, a cross: nothing is said
  }
  function isOn() { return !!(window.aoNewUi && window.aoNewUi()); }
  function data() { return (typeof cultivarData !== 'undefined' && cultivarData) || window.cultivarData || {}; }
  var _idx = null, _idxN = -1;
  function index() {
    var d = data(), n = Object.keys(d).length;
    if (!_idx || n !== _idxN) { _idx = buildIndex(d, me() && me().id); _idxN = n; }
    return _idx;
  }
  // a word that is a 原種 in the 図鑑 → its epithet as the 図鑑 writes it (for a cross typed with capitals)
  function speciesEp(word) {
    var f = fold(word);
    if (!f) return '';
    var hit = index().filter(function (x) { return x.e._type === 'species' && !x.accepted && x.keys[0].k === f; })[0];
    var ep = hit ? hit.name.replace(/^Anthurium\s+/, '') : '';
    return /^[a-z][a-z-]*$/.test(ep) ? ep : '';
  }
  // a cross goes to 実生 once that entrance is there (plants.seed_mark, SQL 20261220120000); before, それ以外 takes it as it did
  function exactName(t) {
    var h = searchIndex(index(), t, 3).filter(function (r) { return r.rank === 0 && r.e._type !== 'seedling'; })[0];
    return h ? (h.accepted || h.name) : '';
  }
  function redirectOf(t) { return seedRedirectAny(t, exactName, speciesEp); }
  // the 図鑑 name the 自分の実生 text starts with ('Galaxy' self → Anthurium 'Galaxy'; the longest that is one)
  function headName(t) {
    var w = stripGenus(t || '').replace(/[‘’]/g, "'").trim().split(/\s+/).slice(0, 6);
    for (var k = w.length; k > 0; k--) { var n = /[A-Za-z]/.test(w.slice(0, k).join(' ')) ? exactName(w.slice(0, k).join(' ')) : ''; if (n) return n; }
    return '';
  }
  function shownAs(raw, k) { return displayFor(raw, k, speciesEp, true); }
  function selfParent(raw) {
    var s = stripGenusX(raw || ''), cps = crossOf(s);
    var p = cps && fold(cps[0]) === fold(cps[1]) ? cps[0] : s.replace(/[()]/g, ' ').replace(/\s*(?:[x×]\s*)?self(?:ing|ed)?(?:[^a-z].*)?$/i, '').trim();
    if (!p) return '';
    var ep = speciesEp(p.replace(/^['"]+|['"]+$/g, ''));
    if (ep) return ep;
    var d = displayFor(p, 'other', null, true);
    return d.error ? '' : d.body;
  }
  // 実生 with 母 = the parent and 父 = self, filled in once the form is there
  function openSelfSeedling(parent) {
    openSeedling();
    var tries = 0;
    (function fill() {
      var box = $('seedling-formula-inputs'), ins = box ? box.querySelectorAll('input') : [];
      if (ins.length < 2) { if (++tries < 40) setTimeout(fill, 100); return; }
      [[ins[0], parent], [ins[1], 'self']].forEach(function (x) { x[0].value = x[1]; x[0].dispatchEvent(new Event('input', { bubbles: true })); x[0].dispatchEvent(new Event('change', { bubbles: true })); });
    })();
  }
  function kindText(e) {
    if (!e) return '';
    var tags = e._tags || [];
    if (tags.indexOf('individual') !== -1 || e._selectedFrom) return L('原種Clone（ネームド個体）', 'Species clone (named)');
    if (tags.indexOf('synonym') !== -1) return L('異名', 'Synonym');
    var k = ({ species: L('原種', 'Species'), hybrid: 'Hybrid', clone: 'Clone', seedling: L('実生', 'Seedling') })[e._type] || '';
    if (window.EntryMeta && window.EntryMeta.kind) { try { k = window.EntryMeta.kind({ type: e._type, tags: tags }, en()); } catch (er) { /* as above */ } }
    // a name registered from a plant whose kind the team has not decided yet
    return tags.indexOf('needs_kind') !== -1 ? L('区分の確認待ち', 'Kind not checked yet') : k;
  }
  function thumbHtml(name) {
    var p = window._thumbMap && window._thumbMap[name];
    var src = p && window.galleryImg ? window.galleryImg(p, 120) : '';
    return '<span class="photo-pick__thumb">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : '<span>' + (window._thumbsReady ? L('写真なし', 'No photo') : '…') + '</span>') + '</span>';
  }
  function nameRow(x, i, act) {
    var sub = [kindText(x.e)], mine = ownCount(x.name);
    // owner 12-20 (おすすめ): a seedling says whose it is (someone's public seedling can be one you were given or bought)
    if (x.e && x.e._type === 'seedling' && sub[0]) {
      var u0 = me();
      if (u0 && x.e._userId === u0.id) sub[0] = L('自分の実生', 'Your seedling');
      else if (x.e._posterName) sub[0] = L('実生・' + x.e._posterName + ' さん', 'Seedling · ' + x.e._posterName);
    }
    if (mine) sub.push(L('自分の株 ' + mine, 'Mine: ' + mine));
    if (x.accepted) sub.push(L('今の学名 ', 'Current name ') + x.accepted);
    else if (x.alias) sub.push(L('別名 ', 'Also called ') + x.alias);
    return '<li><button type="button" data-preg-' + (act || 'pick') + '="' + i + '">'
      + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(x.name) + '</span><span class="sheet-rows__d">' + esc(sub.filter(Boolean).join(L('・', ' · '))) + '</span></span>'
      + '<span class="photo-pick__go">' + (act === 'yes' ? L('これです', 'This one') : L('選ぶ', 'Choose')) + '</span></button></li>';
  }
  // owner 12-19: no photos in the rows (a photo made a row look like someone else's page); black 図鑑 / green 株 instead
  function markHtml(k) {
    return '<span class="preg-mark" aria-hidden="true">' + (k === 'kabu' ? '<span class="pl-kabu">' + L('株', 'Plant') + '</span>' : k === 'seed' ? '<span class="preg-newmark">' + L('実生', 'Seedling') + '</span>' : k === 'new' ? '<span class="preg-newmark">' + L('新', 'New') + '</span>' : '<span class="pl-zukan">' + L('図鑑', 'Archive') + '</span>') + '</span>';
  }
  function ymShort(ym) { var m = /^(\d{4})-(\d{2})/.exec(ym || ''); return m ? L(m[1] + '年' + (+m[2]) + '月', m[1] + '-' + m[2]) : ''; }
  function plantRow(p, i) {
    var title = p.nickname ? esc(p.nickname) : sci(shown(p.cultivar_name));
    var sub = [p.nickname ? sci(shown(p.cultivar_name)) : '', p.acquired_ym ? esc(L('入手 ', 'Got ') + ymShort(p.acquired_ym)) : '', esc(L('自分の株', 'My plant'))].filter(Boolean).join(L('・', ' · '));
    return '<li><button type="button" data-preg-plant="' + i + '">' + markHtml('kabu')
      + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + title + '</span><span class="sheet-rows__d">' + sub + '</span></span>'
      + '<span class="photo-pick__go">' + L('写真を追加', 'Add photos') + '</span></button></li>';
  }
  function ownCount(name) {
    var n = shown(name);
    return (_st && _st.plants || []).filter(function (p) { return p.status !== 'gone' && shown(p.cultivar_name) === n; }).length;
  }
  function myPlantsFor(q) {
    var list = (_st.plants || []).filter(function (p) { return p.status !== 'gone'; });
    var fq = foldQ(q);
    if (!fq) return list.slice(0, 6);
    return list.filter(function (p) {
      return fold(shown(p.cultivar_name)).indexOf(fq) !== -1 || (p.nickname && fold(p.nickname).indexOf(fq) !== -1);
    }).slice(0, 5);
  }
  // the name part lives in the one form (#photo-sheet, 12-19 owner): searching (s1), これですか？ (s2), 原種/それ以外 (s3),
  // or the name chosen (chip). Each replaces the one before in place; the photos below stay as they are.
  function host() { return $('photo-sheet'); }
  function hostOpen() { var h = host(), r = $('plant-reg'); return !!(h && h.open && r && !r.hidden); }
  function show(step) {
    var moved = _st.step !== step;
    _st.step = step;
    ['s1', 's2', 's3', 'chip'].forEach(function (k) { var el = $('preg-' + k); if (el) el.hidden = k !== step; });
    // SPEC mock 4・9・10: the name as typed stays in view above the question about it (typing in it goes back to the list)
    var s1 = $('preg-s1'), asked = (step === 's2' || step === 's3') && !_st.fromWay;
    if (s1) { s1.hidden = step !== 's1' && !asked; s1.classList.toggle('is-asked', asked); }
    var admF = $('preg-admin'); if (admF) admF.classList.toggle('d-none', step !== 's1');
    var seedWay = (step === 's3' && !!_st.fromWay) || (step === 'chip' && !!(_st.target && _st.target.seedling)), wp = $('preg-way-plant'), ws = $('preg-seed');
    if (wp && ws) { wp.classList.toggle('is-on', !seedWay); wp.setAttribute('aria-pressed', String(!seedWay)); ws.classList.toggle('is-on', seedWay); ws.setAttribute('aria-pressed', String(seedWay)); }
    var st1 = $('preg-step'); if (st1) { st1.textContent = seedWay ? L('① 親と名前', '1. Parents and name') : L('① 名前', '1. Name'); st1.hidden = !(seedWay || step === 'chip'); }
    var wl = $('preg-way-line'); if (wl) wl.textContent = seedWay ? L('自分で種をまいた株。母・父の株とつなげます', 'A plant you sowed. Linked to its mother and father') : L('手に入れた株。ラベルの名前で登録します', 'A plant you got. Added by the name on its label');
    var pr = $('plant-reg'); if (pr) pr.classList.toggle('is-seedway', seedWay);
    var h = host(), part = $('plant-reg');
    if (h && part && moved && step !== 'chip') { var top = part.offsetTop - 8; if (h.scrollTop > top) h.scrollTop = top; }
    // the button pressed is in the step now hidden: the reader (and the keyboard) go to the new step's question
    var t = moved && step !== 's1' && step !== 'chip' ? document.querySelector('#preg-' + step + ' .preg-q') : null;
    if (t) { t.setAttribute('tabindex', '-1'); try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }
  }
  // a screen reader hears how many rows the typed name found (once typing pauses), not each redraw
  var _sayT = 0;
  function sayCount(n) {
    clearTimeout(_sayT);
    _sayT = setTimeout(function () {
      var st = $('preg-status'); if (!st) return;
      st.textContent = n < 0 ? '' : n ? L(n + ' 件見つかりました', n + (n === 1 ? ' match' : ' matches')) : L('図鑑にまだない名前です', 'Not in the archive yet');
    }, 700);
  }
  function draw() {
    if (!_st) return;
    var q = $('preg-q').value, box = $('preg-list'), html = '';
    _st.q = q;
    if (q !== _st.preQ) saveDraft(q);   // a plant page's own name (＋投稿 there) is not kept as typed
    if (!window._dataFullyLoaded && Date.now() - (_st.t0 || 0) < 8000) {
      box.innerHTML = foldQ(q) ? '<p class="photo-pick__none">' + L('図鑑を読み込んでいます…', 'Loading the archive…') + '</p>' : '';
      $('preg-new').classList.add('d-none'); var nh0 = $('preg-new-h'); if (nh0) nh0.classList.add('d-none'); sayCount(-1);
      clearTimeout(_st.dt); _st.dt = setTimeout(function () { if (_st && hostOpen() && _st.step === 's1') draw(); }, 400);
      return;
    }
    var fq = foldQ(q), latin = /[A-Za-z]/.test(stripGenusX(q));
    // owner 12-19 夜 3: the search lists 図鑑 names only (not each plant); a person's own plants of a name are chosen
    // after the name (「どの株に入れますか」, plants.js), and a name row says how many they have
    var plants = [];
    _st.shownPlants = plants;
    _st.rows = fq ? searchIndex(index(), q, 20) : [];
    if (plants.length) html += '<p class="photo-pick__head">' + L('自分の株（写真を追加）', 'My plants (add photos)') + '</p><ul class="sheet-rows photo-pick__rows">' + plants.map(plantRow).join('') + '</ul>';
    // ＋投稿 opens here (12-19): with nothing typed, say how a new plant starts as well as how photos are added
    if (!fq && plants.length) html += '<p class="photo-pick__none preg-start">' + L('新しく追加する株は、上の欄で名前を探してください。', 'For a new plant, search its name above.') + '</p>';
    if (_st.rows.length) html += '<p class="photo-pick__head">' + L('図鑑の名前', 'Names in the archive') + '</p><ul class="sheet-rows photo-pick__rows">' + _st.rows.map(function (x, i) { return nameRow(x, i); }).join('') + '</ul>';
    // 「Anthurium」 alone (or 「A.」 on the way to a name) is not a name yet
    // plan B: 「ラベルのとおりに打ってください」 above the box says it
    if (!fq && !plants.length) html = '';
    if (fq && !plants.length && !_st.rows.length) html = '<p class="photo-pick__none">' + L('図鑑にまだない名前です', 'Not in the archive yet') + '</p>';
    // a new name is written in the Latin alphabet: katakana finds names, but cannot become one
    if (fq && !latin && !_st.rows.some(function (x) { return x.rank === 0; })) html += '<p class="preg-warn preg-kana">' + L('新しい名前は、ラベルのアルファベットで打ってください', 'Type a new name in the Latin alphabet, as on the label') + '</p>';
    // 「KOS」 and nothing here is exactly it: most likely a short form, so the full name on the label is asked for first
    // (a name really written that way can still be added: 略していない名前です)
    var exact = _st.rows.some(function (x) { return x.rank === 0; });
    var abbr = !exact && isAbbr(q) && _st.abbrOk !== fq;
    if (abbr) {
      var ab = esc(stripGenus(q).replace(/^['"]+|['"]+$/g, '').trim());
      html += '<p class="preg-warn preg-abbr"><span>' + L('略さない名前で打ってください', 'Please type the full name, not "' + ab + '"') + '</span><button type="button" class="preg-link" id="preg-abbr-ok">' + L('略していません', 'It is the full name') + '</button></p>';
    }
    box.innerHTML = carryHtml() + html;
    sayCount(fq ? plants.length + _st.rows.length : -1);
    // the new-name button: whenever a name is typed and nothing is exactly it
    var nb = $('preg-new');
    nb.classList.toggle('d-none', fq.length < 2 || !latin || exact || abbr);
    nb.disabled = false; nb.removeAttribute('aria-busy');
    // SPEC 3-4: the last row of the candidates' card (its own heading is not shown)
    nb.innerHTML = newRowHtml(L('「' + esc(stripGenus(q)) + '」を新しい名前で登録', 'Add "' + esc(stripGenus(q)) + '" as a new name'), _st.rows.length ? L('この中にないとき', 'Not in this list') : '');
    nb.classList.toggle('is-joined', !!_st.rows.length);
    box.classList.toggle('is-joined', !!_st.rows.length && !nb.classList.contains('d-none'));
    var nh = $('preg-new-h'); if (nh) nh.classList.add('d-none');
    // a species epithet with nothing exact here and no dictionary: ask GBIF in the background, for 「これですか？」
    var w = gbifWord(q);
    clearTimeout(_st.gt);
    if (w && !exact && _dictState === 'failed') _st.gt = setTimeout(function () { gbif(w); }, 600);
  }
  var _redrawT = 0;
  function redraw() { clearTimeout(_redrawT); _redrawT = setTimeout(function () { var d = host(); if (hostOpen() && _st && _st.step === 's1') { var y = d.scrollTop; draw(); d.scrollTop = y; } }, 40); }
  document.addEventListener('ao:thumbs', function () { window._thumbsReady = true; redraw(); });

  // GBIF's list of scientific names: EXACT / a synonym (with its current name) / the nearest spelling (FUZZY)
  function gbif(word) {
    if (_gbif[word]) return _gbif[word];
    var ctl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) ctl.abort(); }, 5000);
    _gbif[word] = fetch('https://api.gbif.org/v1/species/match?kingdom=Plantae&genus=' + GENUS + '&name=' + encodeURIComponent(GENUS + ' ' + word), ctl ? { signal: ctl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error('gbif ' + r.status); return r.json(); })   // a busy GBIF is asked again next time
      .then(function (d) {
        clearTimeout(to);
        if (!d || d.genus !== GENUS || !d.canonicalName || !/^(SPECIES|SUBSPECIES|VARIETY)$/.test(d.rank || '')) return { status: 'none' };
        var name = d.canonicalName.replace(/ (var|subsp)\. /, ' $1. ');
        if (d.status === 'SYNONYM' && d.species) return { status: 'synonym', name: name, accepted: d.species };
        if (d.matchType === 'EXACT') return { status: 'exact', name: name };
        if (d.matchType === 'FUZZY') return { status: 'fuzzy', name: name };
        return { status: 'none' };
      })
      .catch(function () { clearTimeout(to); delete _gbif[word]; return { status: 'none' }; });
    return _gbif[word];
  }

  // ---------- 2. これですか？ ----------
  function nearFor(q) {
    var fq = foldQ(q);
    var rows = searchIndex(index(), q, 20).filter(function (x) { return x.rank === 3 || (x.rank === 1 && fq.length >= 3 && x.e._type !== 'seedling'); });
    return rows.slice(0, 3);
  }
  function startNew() {
    var q = $('preg-q').value, st = _st, my = ++st.seq;
    st.carry = null;
    var near = nearFor(q);
    var w = gbifWord(q);
    var nb = $('preg-new');
    var go = function (g, adv) {
      // only the last press counts, and only while the sheet is still on this name (not closed, retyped or a row
      // chosen meanwhile)
      if (_st !== st || st.seq !== my || st.q !== q || st.step !== 's1' || !hostOpen()) return;
      nb.disabled = false; nb.removeAttribute('aria-busy');
      _st.gbifRes = g || null;
      _st.adv = adv || null;
      var extra = [];
      // the dictionary: a synonym's current name, or the near spellings — a 図鑑 row when the 図鑑 has it
      if (adv && (adv.to || (!adv.toName && adv.suggest && adv.suggest.length))) {
        (adv.to ? [adv.to] : adv.suggest).forEach(function (n) {
          var hit = searchIndex(index(), GENUS + ' ' + n, 3).filter(function (x) { return x.rank === 0; })[0];
          if (hit) { if (!near.some(function (x) { return x.key === hit.key; })) near.unshift(hit); }
          else extra.push({ gbif: n, why: adv.to ? 'synonym' : 'fuzzy', kew: true });
        });
      } else if (!adv && g && (g.status === 'fuzzy' || g.status === 'synonym')) {
        var want = g.status === 'synonym' ? g.accepted : g.name;
        var hit = searchIndex(index(), want, 3).filter(function (x) { return x.rank === 0; })[0];
        if (hit && !near.some(function (x) { return x.key === hit.key; })) near.unshift(hit);
        if (!hit && fold(stripGenus(want)) !== foldQ(q)) extra.push({ gbif: stripGenus(want), why: g.status });
      }
      _st.near = near.slice(0, 3); _st.extra = extra;
      if (!_st.near.length && !extra.length && !(adv && adv.toName)) { openNew(q, g); return; }
      drawNear(q);
      show('s2');
    };
    var withGbif = function () {
      if (!w) { go(null); return; }
      // GBIF answers in time, or the question goes on without it (2.5 s)
      var late = setTimeout(function () { late = null; go(null); }, 2500);
      gbif(w).then(function (g) { if (late) { clearTimeout(late); late = null; go(g); } });
    };
    if (_dictState === 'ok') { go(null, dictAdvice(dictFind(q))); return; }
    if (_dictState === 'failed' && !w) { go(null); return; }
    nb.disabled = true; nb.setAttribute('aria-busy', 'true');
    nb.textContent = L('名前を確かめています…', 'Checking the name…');
    if (_dictState === 'failed') { withGbif(); return; }
    // the dictionary on its way: wait for it a little (2.5 s), then GBIF as before
    var late = setTimeout(function () { late = null; withGbif(); }, 2500);
    dictLoad().then(function (ok) { if (!late) return; clearTimeout(late); late = null; if (ok) go(null, dictAdvice(dictFind(q))); else withGbif(); });
  }
  function drawNear(q) {
    // SPEC 3-5: one card — the near names, GBIF's, and 「ちがう」 as its last row
    // a synonym (the dictionary): one notice, 「今の正しい名前は ○○ です」, and the name as typed stays possible
    var syn = _st.adv && _st.adv.toName, typed = esc(stripGenus(q));
    var html = '<p class="preg-q">' + (syn ? L('今の正しい名前は ' + sci(syn) + ' です', 'The current name is ' + sci(syn)) : L('もしかして、これですか？', 'Did you mean this?')) + '</p><div class="preg-cand">'
      + (_st.near.length ? '<ul class="sheet-rows photo-pick__rows">' + _st.near.map(function (x, i) { return nameRow(x, i, 'yes'); }).join('') + '</ul>' : '')
      + _st.extra.map(function (x, i) {
        var d = x.kew ? (x.why === 'synonym' ? L('Kew の一覧の今の名前・図鑑にはまだありません', 'Current name (Kew list) · not in the archive yet') : L('Kew の一覧の綴り・図鑑にはまだありません', 'Spelling in the Kew list · not in the archive yet'))
          : x.why === 'synonym' ? L('今の学名（GBIF）・図鑑にはまだありません', 'Current name (GBIF) · not in the archive yet') : L('GBIF の綴り・図鑑にはまだありません', 'GBIF spelling · not in the archive yet');
        return '<ul class="sheet-rows photo-pick__rows"><li><button type="button" data-preg-gbif="' + i + '"><span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(GENUS + ' ' + x.gbif) + '</span><span class="sheet-rows__d">'
          + esc(d) + '</span></span><span class="photo-pick__go">' + (x.kew ? L('これにする', 'Use this') : L('これです', 'This one')) + '</span></button></li></ul>';
      }).join('')
      // linking is what keeps the 図鑑 in one place, so the new name is the quieter row
      + '<button type="button" class="preg-new preg-newrow is-joined" id="preg-not">' + (syn
        ? newRowHtml(L('「' + typed + '」のまま登録', 'Keep "' + typed + '"'), L('Kew の一覧では異名（古い名前）です', 'A synonym (older name) in the Kew list'))
        : newRowHtml(L('ちがう・「' + typed + '」で登録', 'No, add "' + typed + '"'), L('図鑑にまだない名前のとき', 'When the name is not in the archive yet'))) + '</button></div>'
      + '<p class="preg-seed"><button type="button" class="preg-link" id="preg-back2">' + L('名前を打ち直す', 'Type the name again') + '</button></p>';
    $('preg-s2').innerHTML = html;
  }

  // ---------- 3. a new name: 原種 or それ以外 ----------
  function openNew(q, g, kind) {
    // whether the plant tables are there is known from the first read of your plants: wait for it (a few seconds at
    // most) so that a quick tap does not make a name with no plant page
    var st = _st;
    if (!st.plantsKnown && st.plantsRead) {
      var nb = $('preg-new');
      if (st.step === 's1' && nb) { nb.disabled = true; nb.setAttribute('aria-busy', 'true'); nb.textContent = L('名前を確かめています…', 'Checking the name…'); }
      // still the same name and step when the answer comes (not retyped, closed or another row chosen)
      var at = st.q + '\n' + st.step + '\n' + st.seq;
      var still = function () { return _st === st && hostOpen() && st.q + '\n' + st.step + '\n' + st.seq === at; };
      var wait = setTimeout(function () { wait = null; st.plantsKnown = true; if (still()) openNew(q, g, kind); }, 4000);
      st.plantsRead.then(function () { if (wait) { clearTimeout(wait); wait = null; if (still()) openNew(q, g, kind); } });
      return;
    }
    // the plant tables are not there yet (before tonight's SQL): a new name cannot become a plant page, so it goes to
    // the posting form, as 写真を追加 did
    if (_st.plantsMissing) { leave(goContribute); return; }
    _st.newRaw = stripGenus(q);
    _st.kind = kind || '';
    _st.seedText = _st.newRaw;
    _st.fromWay = false;
    _st.auto = false;
    _st.selfGuide = false;
    _st.named = null;
    _st.spConfirm = false;
    // the dictionary on the name now being added: a 原種 in Kew's list is written as the list writes it
    // ('acutifolium var herrerae' → var.), and a named hybrid (× hero) is a 交配種, not a cross of two plants
    var adv = _st.adv = dictAdvice(dictFind(q));
    if (adv && adv.name) _st.newRaw = adv.name;
    if (adv && adv.hybrid) { _st.kind = ''; drawNew(); show('s3'); return; }
    // plan B: a cross or a seedling's mark. A 図鑑 name + its mark ('Angels dream' self, papillilaminum 'Ralph Lynam'
    // S2) is that name with 種から and the mark (plants.js); a named plant the 図鑑 does not have ('Ralph Lynam' self) is
    // told how; anything else is 自分の実生, with the text carried over
    if (_st.seedOk && /[A-Za-z]/.test(_st.newRaw) && crossText(_st.newRaw, exactName)) {
      var rd = redirectOf(_st.newRaw);
      if (!rd && shownAs(_st.newRaw, 'other').error === 'self') { var sp = selfParent(_st.newRaw), hn = sp ? exactName(GENUS + ' ' + sp) : ''; if (hn && /'/.test(hn)) rd = { name: hn, nick: '', mark: 'self' }; }
      if (rd) { setTarget({ name: rd.name, nick: rd.nick, mark: rd.mark }); return; }
      if (namedSeedText(_st.newRaw)) { _st.selfGuide = true; drawNew(); show('s3'); return; }
      _st.autoWhy = autoWhyOf(_st.newRaw);
      openSeedWay(_st.newRaw, true);
      return;
    }
    // a name that can be one kind only ('Luckyleaf' in ' ' is not a 原種): that kind straight away (「こう登録します」 and
    // 直す are there to change it)
    if (kind && !shownAs(_st.newRaw, kind).error) { chooseKind(kind); return; }
    if (/[A-Za-z]/.test(_st.newRaw) && !(!_st.seedOk && shownAs(_st.newRaw, 'other').error === 'self')) {
      var ok = ['species', 'other'].filter(function (k) { return !shownAs(_st.newRaw, k).error; });
      if (ok.length === 1) { chooseKind(ok[0]); return; }
    }
    _st.gbifRes = g || _st.gbifRes || null;
    drawNew();
    show('s3');
  }
  // 原種 / 交配種（名前あり） chosen: the name as the 図鑑 will show it. A 原種 is always lower case; for a 交配種 the
  // capitals are offered under the chip. A kind the name cannot be says why under the chips
  function chooseKind(k, sure) {
    var hy = _st.adv && _st.adv.hybrid;
    if (hy && k === 'species') return;
    // owner 12-20: a 原種 name Kew's list does not have stays possible (unpublished names exist), asked once
    if (k === 'species' && !sure && spConfirmWord()) { _st.spConfirm = true; drawNew(); show('s3'); return; }
    _st.spConfirm = false;
    var d = hy ? { name: GENUS + ' × ' + hy } : shownAs(_st.newRaw, k);
    _st.kind = k;
    if (d.error) { drawNew(); show('s3'); return; }
    var name = d.name, fix = d.fix;
    if (k === 'species' && fix) { name = fix.name; fix = null; }
    // the name this page shows already (typed again in another way): that one, not a second row
    var same = searchIndex(index(), name, 3).filter(function (r) { return r.rank === 0; })[0];
    if (same) { setTarget({ name: same.accepted || same.name }); return; }
    setTarget({ pending: { name: name, kind: k }, fix: fix ? { name: fix.name, label: fix.label } : null });
  }
  function drawNew() {
    var raw = _st.newRaw;
    var latin = /[A-Za-z]/.test(raw), seedOn = !!_st.seedOk;
    // 自分の実生 (owner 12-20 「実生←交配式で管理しているもの」「自分の実生のメリットは親を紐付け出来ること」): 母・父 first
    // (optional, they fill the name), then one free field after a fixed 「Anthurium」, kept as written; no 図鑑 name
    if (_st.fromWay) {
      var aw = _st.autoWhy === '×' ? L('× があるので「自分の実生」に移しました', 'There is a ×, so it is under "My seedling"')
        : L(esc(_st.autoWhy || 'self') + ' は実生の書き方なので「自分の実生」に移しました', esc(_st.autoWhy || 'self') + ' is how seedlings are written, so it is under "My seedling"');
      $('preg-s3').innerHTML = '<div class="preg-sdl">' + (_st.auto ? '<p class="preg-band"><span>' + aw + '</span><button type="button" class="preg-link" data-preg-unauto>' + L('戻す', 'Undo') + '</button></p>' : '')
        + '<div class="preg-par" id="preg-par"></div>'
        + '<div class="preg-seedf"><label class="form-label" for="preg-seed-name">' + L('名前', 'Name') + '</label>'
        + '<div class="preg-seedf__row"><i class="preg-seedf__g">' + GENUS + '</i><input type="text" id="preg-seed-name" class="form-input" maxlength="' + SEED_MAX + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-describedby="preg-seed-err" placeholder="forgetii × \'Titanium\'" value="' + esc(_st.seedText || '') + '"></div>'
        + '<p class="preg-seedf__alt" id="preg-seed-alt"></p>'
        + '<p class="preg-opt__err" id="preg-seed-err" aria-live="polite">' + esc(seedErr(seedName(_st.seedText || '').error)) + '</p>'
        + '<div id="preg-seed-to" aria-live="polite"></div></div>'
        + '<p class="preg-sdl__foot">' + L('図鑑には載らず、自分の株に入ります', 'Not in the archive; it goes to your plants') + '</p></div>';
      _st.hintFor = null;
      if (window.aoPlants && window.aoPlants.mountSeedParents) window.aoPlants.mountSeedParents($('preg-par'), parentsChanged);
      seedAux();
      return;
    }
    var back = '<p class="preg-seed"><button type="button" class="preg-link" id="preg-back3">' + L('名前を打ち直す', 'Type the name again') + '</button></p>';
    // fix B (owner 12-20): 「'Ralph Lynam' self」 and the 図鑑 has no 'Ralph Lynam': a species' plant or a hybrid — asked
    if (_st.selfGuide) { $('preg-s3').innerHTML = namedHtml(raw) + back; return; }
    // before the SQL 20261220120000 (no 自分の実生): self goes to the 実生 form, as it did
    if (!seedOn && latin && shownAs(raw, 'other').error === 'self') {
      $('preg-s3').innerHTML = '<p class="preg-q">' + L('self は名前には入れません', 'self is not part of a name') + '</p>'
        + '<p class="preg-warn">' + L('self（同じ株の花粉で受粉）の株は、実生として追加します。名前は「' + esc((_st.selfParent = selfParent(raw)) || '○○') + ' self」になり、図鑑の一覧ではなく実生記録に並びます。ほかの人がまいた実生なら、作出者の欄にその人の名前を入れてください。', 'A self (its own pollen) is added as a seedling, named "' + esc(_st.selfParent || '...') + ' self". It is listed under seedlings, not in the archive lists. If someone else sowed it, put their name as the breeder.') + '</p>'
        + '<div class="preg-actions">' + (_st.selfParent ? '<button type="button" class="btn btn--primary preg-btn" id="preg-selfseed">' + L('実生として追加（母 ' + esc(_st.selfParent) + '・父 self）', 'Add as a seedling (' + esc(_st.selfParent) + ' × self)') + '</button>' : '')
        + '<button type="button" class="btn btn--secondary preg-btn" id="preg-back3">' + L('名前を直す', 'Fix the name') + '</button></div>';
      return;
    }
    if (!latin) { $('preg-s3').innerHTML = '<p class="preg-warn">' + L('名前はアルファベットで入れてください', 'Please type the name in the Latin alphabet') + '</p>' + back; return; }
    // SPEC 3-6: two cards, each with the name it would become; one the name cannot be is dashed, with why
    // the species-name dictionary: the card it points to is marked, and the 原種 card says whether Kew's list has the
    // name (a name not there stays selectable: new names are published every month)
    var adv = _st.adv || {};
    var card = function (k, t) {
      var d = adv.hybrid ? (k === 'species' ? { error: 'hybrid' } : { name: GENUS + ' × ' + adv.hybrid }) : shownAs(raw, k), nm = k === 'species' && d.fix ? d.fix.name : d.name;
      var w = !d.error ? '' : d.error === 'hybrid' ? L('Kew の一覧では交配種です', 'A hybrid in the Kew list') + (adv.formula ? '（' + adv.formula + '）' : '')
        : d.error === 'self' ? (seedOn ? L('self の付いた名前は「自分の実生」から', 'A name with self goes under "My seedling"') : L('self は名前には入れません', 'self is not part of a name'))
        : d.error === 'species_marks' ? L('\' \' の付いた名前は交配種です', 'A name in quotes is a hybrid')
        : d.error === 'species_form' ? L('原種は小文字の 1 語です', 'A species is one lower-case word') : L('この形では登録できません', 'This can\'t be registered as it is');
      var note = w || k !== 'species' ? '' : adv.note === 'in' ? L('Kew の一覧にある原種名', 'A species name in the Kew list') : adv.note === 'out' ? L('Kew の一覧にない名前です', 'Not in the Kew list') : '';
      return kindCard('data-preg-kind="' + k + '"', t, w ? '' : sci(nm), w, { rec: !w && adv.rec === k, note: note });
    };
    $('preg-s3').innerHTML = '<p class="preg-q">' + L('図鑑にない名前です。どちらですか？', 'Not in the archive. Which is it?') + '</p>'
      + '<div class="preg-kinds" role="group" aria-label="' + L('名前の区分', 'Kind of name') + '">' + card('species', L('原種', 'Species')) + card('other', L('交配種（名前あり）', 'Hybrid (named)')) + '</div>'
      + (_st.spConfirm ? spConfirmHtml() : '') + back;
  }
  // one card of 「どちらですか？」: the kind, the name it becomes (or why it cannot), 選ぶ
  // the 原種 card for a name Kew's list does not have (owner 12-20): the epithet asked about, or '' when nothing is asked
  // (in the list, a synonym, a hybrid, sp. / aff. / cf., or no dictionary)
  function spConfirmWord() {
    if (!_st.adv || _st.adv.note !== 'out' || _st.adv.hybrid) return '';
    var d = shownAs(_st.newRaw, 'species');
    return d.error ? '' : (d.fix ? d.fix.body : d.body);
  }
  function spConfirmHtml() {
    var w = esc(spConfirmWord()), sp = 'sp. &quot;' + w + '&quot;';
    return '<div class="preg-warn preg-spconf" id="preg-spconf" role="group" aria-live="polite">'
      + '<p class="preg-spconf__q">' + L('<i>' + w + '</i> は原種名の一覧（Kew）にない名前です。原種として登録しますか？', '<i>' + w + '</i> is not in the list of species names (Kew). Add it as a species?') + '</p>'
      + '<p class="preg-spconf__a"><button type="button" class="btn btn--primary preg-btn" data-preg-spyes>' + L('原種として登録する', 'Add as a species') + '</button>'
      + '<button type="button" class="preg-link" data-preg-spfix>' + L('名前を直す', 'Fix the name') + '</button></p>'
      + '<p class="preg-spconf__sp">' + L('まだ発表されていない種なら sp. "○○" の形も使えます', 'For a species not yet published, sp. "…" can be used') + ' <button type="button" class="preg-link" data-preg-spsp>' + L(sp + ' にする', 'Use ' + sp) + '</button></p></div>';
  }
  // o.rec: the one the species-name dictionary points to; o.note: a small line under the name
  function kindCard(attr, k, name, off, o) {
    o = o || {};
    return '<button type="button" class="preg-kind' + (off ? ' is-off' : '') + (o.rec ? ' is-rec' : '') + '" ' + attr + (off ? ' aria-disabled="true"' : '') + '><span class="preg-kind__t"><span class="preg-kind__k">' + k + '</span>'
      + (off ? '<span class="preg-kind__why">' + esc(off) + '</span>' : '<span class="preg-kind__n">' + name + '</span>')
      + (o.note ? '<span class="preg-kind__note">' + esc(o.note) + '</span>' : '') + '</span>' + (off ? '' : '<span class="preg-kind__go">' + L('選ぶ', 'Choose') + '</span>') + '</button>';
  }
  // fix B: 「'Ralph Lynam' は図鑑にない名前です。どちらですか？」 — 原種の個体名 (choose the species; 個体名 and the mark come
  // with it) or 交配種の名前 (a new name, 種から + the mark). A 'Ralph Lynam' already known here comes first
  function namedHtml(raw) {
    var np = namedSeedParts(raw);
    _st.named = np;
    if (!np) return guideHtml(raw);
    var hy = shownAs("'" + np.nick + "'", 'other'), g = namedGuess(np.nick), mk = ' ' + esc(np.mark);
    _st.namedGuess = g;
    return '<p class="preg-q">' + L('\'' + esc(np.nick) + '\' は図鑑にない名前です。どちらですか？', '\'' + esc(np.nick) + '\' is not in the archive. Which is it?') + '</p><div class="preg-kinds preg-kinds--named">'
      + (g ? kindCard('data-preg-named="guess"', L('これですか？', 'Is it this one?'), sci(g.name + (g.nick ? " '" + g.nick + "'" : '')) + mk, '') : '')
      + kindCard('data-preg-named="species"', L('原種の個体名', 'A species plant\'s own name'), L('原種を選ぶ → ', 'Choose the species → ') + '\'' + esc(np.nick) + '\'' + mk, '')
      + kindCard('data-preg-named="other"', L('交配種の名前', 'A hybrid name'), hy.error ? '' : sci(hy.name) + mk, hy.error ? L('この形では登録できません', 'This can\'t be registered as it is') : '')
      + '</div>';
  }
  // the same 'Ralph Lynam' already here (nothing is asked of the server): a 図鑑 name that ends in it, or one of the
  // person's own plants with that 個体名 on a 原種
  function namedGuess(nick) {
    var want = "'" + String(nick).toLowerCase() + "'", d = data(), hit = '';
    Object.keys(d).some(function (k) {
      var e = d[k], n = shown(k).replace(/[‘’]/g, "'");
      if (!e || e._type === 'seedling' || e._isPrivate || n.toLowerCase().slice(-want.length) !== want) return false;
      hit = shown(k); return true;
    });
    if (hit) return { name: hit, nick: '' };
    var p = (_st.plants || []).filter(function (x) { return x.nickname && String(x.nickname).replace(/^['‘’]+|['‘’]+$/g, '').trim().toLowerCase() === String(nick).toLowerCase(); })[0];
    var e2 = p ? (d[shown(p.cultivar_name)] || null) : null;
    return e2 && kabuAsk(e2) === 'nick' ? { name: shown(p.cultivar_name), nick: nick } : null;
  }
  function namedChoose(which) {
    var np = _st.named; if (!np) return;
    if (which === 'guess' && _st.namedGuess) { setTarget({ name: _st.namedGuess.name, nick: _st.namedGuess.nick, mark: np.mark }); return; }
    if (which === 'other') {
      var hy = shownAs("'" + np.nick + "'", 'other');
      if (hy.error) return;
      var same = searchIndex(index(), hy.name, 3).filter(function (r) { return r.rank === 0; })[0];
      setTarget(same ? { name: same.accepted || same.name, nick: '', mark: np.mark } : { pending: { name: hy.name, kind: 'other' }, mark: np.mark });
      return;
    }
    // 原種の個体名: to the search; the 原種 chosen there comes with the 個体名 and 種から + the mark (pickName)
    _st.selfGuide = false;
    back('');
    _st.carry = { nick: np.nick, mark: np.mark };
    draw();
  }
  // over the list while the 個体名 waits for its 原種
  function carryHtml() {
    var c = _st && _st.carry;
    return c ? '<p class="preg-warn preg-carry"><span>' + L('原種を選ぶと、個体名 \'' + esc(c.nick) + '\' と 種から ' + esc(c.mark) + ' が入ります', 'Choose the species: \'' + esc(c.nick) + '\' and from seed ' + esc(c.mark) + ' come with it') + '</span><button type="button" class="preg-link" data-preg-uncarry>' + L('やめる', 'Cancel') + '</button></p>' : '';
  }
  // a 図鑑 name chosen in the list: with the waiting 個体名 and mark when it is a 原種
  function pickName(name, e) {
    var c = _st.carry; _st.carry = null;
    setTarget(c && kabuAsk(e) === 'nick' ? { name: name, nick: c.nick, mark: c.mark } : { name: name });
  }
  // 母・父 chosen in 自分の実生: the name follows them (「crystallinum × 'Ace'」, 「crystallinum self」) unless the person
  // has written their own
  function parentsChanged() {
    if (_st) _st.hintFor = null;   // the rows were drawn again: the 母 hint is written again
    var fm = window.aoPlants && window.aoPlants.seedFormula ? window.aoPlants.seedFormula() : '', inp = $('preg-seed-name');
    if (!inp) return;
    var cur = inp.value.trim();
    if (fm && (!cur || cur === _st.parFill)) { inp.value = fm; _st.parFill = fm; seedInput(fm); }
    else if (!fm && cur && cur === _st.parFill) { inp.value = ''; _st.parFill = ''; seedInput(''); }
    seedAux();
    if (window.aoPhotoSheet && window.aoPlants && window.aoPlants.syncFinal) window.aoPlants.syncFinal();
  }
  // under the 自分の実生 field: 「母 × 父 で書く」/「F1 で書く」 while the name is the one the parents gave, and
  // 「母に自分の 'Galaxy' を選びますか？」 when the text starts with a 図鑑 name the person has a plant of (no 母 yet)
  function seedAux() {
    var ap = window.aoPlants, alt = $('preg-seed-alt'), to = $('preg-seed-to'), inp = $('preg-seed-name');
    if (!ap || !inp) return;
    var a = ap.seedFormulaAlt ? ap.seedFormulaAlt() : '';
    // F1 | 母 × 父 (SPEC 3-9): both in view, the one in use lit ('cross' = F1 now, 母 × 父 offered)
    var f1 = a === 'cross';
    if (alt) alt.innerHTML = a && inp.value.trim() === _st.parFill ? '<span class="preg-two" role="group" aria-label="' + L('名前の書き方', 'How the name is written') + '">'
      + '<button type="button"' + (f1 ? ' class="is-on"' : '') + ' aria-pressed="' + f1 + '" data-preg-f1>F1</button>'
      + '<button type="button"' + (f1 ? '' : ' class="is-on"') + ' aria-pressed="' + !f1 + '" data-preg-f1>' + L('母 × 父', 'Mother × father') + '</button></span>' : '';
    var hn = ap.seedHasMother && ap.seedHasMother() ? '' : headName(inp.value);
    to = document.querySelector('#preg-par [data-sdl-hint]') || to;
    if (hn === _st.hintFor) return;
    _st.hintFor = hn;
    if (to) to.innerHTML = '';
    if (!hn || !ap.seedOwnOf) return;
    var st = _st;
    ap.seedOwnOf(hn).then(function (list) {
      var box = document.querySelector('#preg-par [data-sdl-hint]') || $('preg-seed-to');
      if (_st !== st || st.hintFor !== hn || !list.length || !box) return;
      box.innerHTML = '<p class="preg-band"><span>' + L('母に自分の ' + sci(stripGenus(hn)) + ' を選びますか？', 'Use your ' + sci(stripGenus(hn)) + ' as the mother?') + '</span><button type="button" class="preg-link" data-preg-mother="' + esc(hn) + '">' + L('選ぶ', 'Choose') + '</button></p>';
    });
  }
  function seedErr(code) {
    return code === 'long' ? L(SEED_MAX + ' 文字までです', 'Up to ' + SEED_MAX + ' characters')
      : code === 'chars' ? L('< > [ ] { } \\ は使えません', '< > [ ] { } \\ can\'t be used') : '';
  }
  // typing in the 実生 field: the button and the note follow, the field keeps its place and focus
  // the named plant in 「'Ralph Lynam' self」 / 「Ralph Lynam self」
  function guideName(t) {
    var b = stripGenus(t || '').replace(/[‘’]/g, "'"), q = /'([^']+)'/.exec(b), m = q ? null : MARK_WORD.exec(b.trim());
    return q ? q[1].trim() : m ? m[1].trim() : '';
  }
  function guideHtml(t) {
    var n = guideName(t);
    return '<p class="preg-warn">' + (n ? L('原種名を選んで、個体名に \'' + esc(n) + '\' と入れてください', 'Choose the species, then type \'' + esc(n) + '\' as the plant name')
      : L('原種名を選んで、個体名を入れてください', 'Choose the species, then type the plant name')) + '</p>';
  }
  function seedInput(v) {
    _st.seedText = v;
    var sn = seedName(v), er = $('preg-seed-err');
    if (er) er.textContent = seedErr(sn.error);
    seedAux();
    clearTimeout(_st.lt); _st.lt = setTimeout(liveSeed, 250);
  }
  // 自分の実生 (design pass 12-20 「この名前にする」 was an extra step): the field is the name. A name that can be kept
  // is the form's name at once (the photos and 「こう登録します」 follow); emptied, the form has no name again. Only the
  // name changes while it is typed: what was chosen below it stays (plants.js prepareSheet, rename)
  function liveSeed() {
    if (!_st || !_st.fromWay || _st.step !== 's3' || !hostOpen()) return;
    clearTimeout(_st.lt);
    var sn = seedName(_st.seedText || ''), want = sn.error ? '' : sn.name;
    var cur = _st.target && _st.target.seedling ? _st.target.seedling.name : '';
    if (want === cur) return;
    if (!want) { dropTarget(); return; }
    _st.target = { seedling: { name: want } };
    if (!cur) { window._aoPlantIntent = { at: Date.now() }; if (typeof gtag === 'function') gtag('event', 'plant_register_choice', { kind: 'seedling' }); }
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName(want, { seedling: true, rename: !!cur });
  }
  // 自分の実生 (owner 12-20 「友人から頂いた種子を育てた時の記録には名前がないので実生から登録して欲しい」「自分の実生は分けたい」):
  // its own way in, with what was typed. auto: sent here from 名前のある株 because the name is a cross (戻す undoes it)
  function openSeedWay(text, auto) {
    _st.seq++;
    _st.newRaw = stripGenus(text || '');
    _st.seedText = _st.newRaw;
    _st.kind = 'seed';
    _st.fromWay = true;
    _st.auto = !!auto;
    _st.selfGuide = false;
    drawNew();
    show('s3');
    liveSeed();
    var f = $('preg-seed-name'); if (f && !auto) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
  }
  // 直す (「こう登録します」, plants.js): back to where the name was made — 自分の実生's field, the two chips, or the search
  function fixName() {
    var t = _st && _st.target;
    if (!t || !hostOpen()) return;
    if (t.seedling) { var sf = $('preg-seed-name'); if (sf) { sf.scrollIntoView({ block: 'center' }); try { sf.focus({ preventScroll: true }); } catch (e) { sf.focus(); } } return; }
    if (t.pending && _st.newRaw) { dropTarget(); _st.fromWay = false; _st.selfGuide = !!(t.mark != null && _st.named); drawNew(); show('s3'); return; }
    unsetTarget();
  }

    // ---------- the name chosen: shown as a chip in the one form, the photos stay (12-19 owner: no jump to a chooser) ----------
  function setTarget(t) {
    _st.seq++;   // a 「これですか？」 still on its way is not wanted any more
    _st.target = t;
    if (typeof gtag === 'function') gtag('event', 'plant_register_choice', { kind: t.pending ? 'new' : t.seedling ? 'seedling' : t.plantId ? 'mine' : 'archive' });
    // a 図鑑 name or a new one starts a new plant page (your plants of that name are still listed to pick)
    window._aoPlantIntent = t.plantId ? null : { at: Date.now() };
    drawChip(t);
    show('chip');
    var name = t.pending ? t.pending.name : t.seedling ? t.seedling.name : t.name;
    // a 実生 from the 実生 entrance has no 図鑑 name; 'X' self typed in comes with 「この株は」 on self (plants.js)
    var opts = t.pending ? { pending: t.pending, mark: t.mark != null ? t.mark : null } : t.seedling ? { seedling: true } : t.plantId ? { plantId: t.plantId, cultivarId: t.cultivarId, isPrivate: t.isPrivate } : t.mark ? { mark: t.mark, nick: t.nick || '' } : null;
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName(name, opts);
    if (window.aoPlants && window.aoPlants.mountTag) window.aoPlants.mountTag();
    var ch = $('preg-chip-change'); if (ch) { try { ch.focus({ preventScroll: true }); } catch (e) { ch.focus(); } }
  }
  function newRowHtml(t, d) {
    return '<span class="preg-plus" aria-hidden="true">＋</span><span class="photo-pick__txt"><span class="sheet-rows__t">' + t + '</span>' + (d ? '<span class="sheet-rows__d">' + d + '</span>' : '') + '</span>';
  }
  // the 名札 (SPEC 3-7): the name (it follows 個体名・番号 and 種から's mark as they are typed: plants.js syncPreview), one
  // small line and 変える; 個体名・番号 under it and 「その株そのもの？ 種から？」 in its hem (plants.js mountTag moves them in)
  function drawChip(t) {
    var name = t.pending ? t.pending.name : t.seedling ? t.seedling.name : t.name, e = t.pending || t.seedling ? null : (data()[name] || data()[name + ' [Seedling]']);
    var sub = t.pending ? (t.pending.kind === 'species' ? L('新しい名前', 'A new name') : L('新しい名前・運営が確かめます', 'A new name · the team checks it')) : t.seedling ? L('実生', 'Seedling')
      : t.plantId ? (t.nickname ? t.nickname + L('・', ' · ') : '') + L('自分の株に写真を追加', 'Add photos to my plant') : L('図鑑の名前・', 'In the archive · ') + kindText(e);
    // 個体名 and the hem keep what was typed while the 名札 is drawn again
    if (window.aoPlants && window.aoPlants.parkTag) window.aoPlants.parkTag();
    $('preg-chip').innerHTML = '<div class="preg-tag"><div class="preg-tag__head"><div class="preg-tag__nm"><p class="preg-tag__name" id="preg-tag-name">' + sci(shown(name)) + '</p><p class="preg-tag__sub">' + esc(sub) + '</p></div>'
      + '<button type="button" class="preg-link preg-chip__change" id="preg-chip-change" aria-label="' + L('名前を変える（いまは ', 'Change the name (now ') + esc(shown(name)) + L('）', ')') + '">' + L('変える', 'Change') + '</button></div>'
      + (t.pending && t.fix ? '<p class="preg-tag__fix">' + L('もしかして ', 'Maybe ') + sci(stripGenus(t.fix.name)) + L('？', '?') + ' <button type="button" class="preg-link" data-preg-refix>' + L('これにする', 'Use this') + '</button></p>' : '')
      + '<div id="preg-tag-rows"></div><div id="preg-tag-hem"></div></div>';
  }
  // 「変える」: back to the name search with what was typed; the photos and what was written below stay
  function dropTarget() {
    _st.target = null;
    window._aoPlantIntent = null;
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName('', null);
  }
  function unsetTarget() {
    dropTarget();
    _st.fromWay = false;
    show('s1');
    draw();
    setTimeout(function () { var q = $('preg-q'); if (q) q.focus(); }, 0);
  }
  // a link out of the form (実生・運営): with something in the form, it asks first, as やめる does
  function leave(then) {
    if (window.aoPhotoSheet && window.aoPhotoSheet.askClose) window.aoPhotoSheet.askClose(then);
    else { var h = host(); if (h && h.open) h.close(); then(); }
  }
  // Esc on これですか？ or 原種/それ以外 goes back to the name, not out of the form (forms.js asks this first)
  function back(q) { if (_st.target) dropTarget(); _st.fromWay = false; _st.auto = false; if (q != null) $('preg-q').value = q; show('s1'); draw(); setTimeout(function () { $('preg-q').focus(); }, 0); }
  function stepBack() { if (_st && hostOpen() && (_st.step === 's2' || _st.step === 's3')) { back(); return true; } return false; }

  // 書き方の例 (owner 12-20; SPEC 3-3): 「書き方の例」 opens a white card of 4 rows, each opening on its own: the
  // example as typed (a green rule at its left), then two short sentences, the second on its own line
  function howtoHtml() {
    var row = function (t, ex, d) { return '<details class="preg-howto__case"><summary>' + t + '</summary><p><span class="preg-howto__ex">' + esc(ex) + '</span><br>' + d + '</p></details>'; };
    return '<details class="preg-howto" id="preg-howto"><summary>' + L('書き方の例', 'Examples') + '</summary><div class="preg-howto__list">'
      + row(L('原種の場合', 'A species'), 'crystallinum', L('原種名を打って選びます。<br>番号や個体名は、選んだあとの欄に。', 'Type the species and choose it.<br>A number or plant name goes in the box after.'))
      + row(L('交配種・Clone 名の場合', 'A hybrid or clone name'), 'Galaxy', L('名前だけ打ちます。<br>\' \' は自動で付きます。', 'Type the name only.<br>The \' \' are added for you.'))
      + row(L('名前のある株の実生（self など）', 'A seedling of a named plant (self …)'), "'Ralph Lynam' self", L('名前を選んで「種から」を押します。<br>self・S2 などを付けられます。', 'Choose the name, then "From seed".<br>Add self, S2 and so on.'))
      + row(L('交配式・名前のない実生', 'A cross, a seedling with no name'), "forgetii × 'Titanium'", L('「自分の実生」から入ります。<br>母・父を選ぶと名前も入ります。', 'Use "My seedling".<br>Choosing the mother and father fills in the name.'))
      + '</div></details>';
  }
  function build() {
    if ($('plant-reg')) return $('plant-reg');
    var h = host();
    if (!h) return null;
    var dlg = document.createElement('div');
    dlg.id = 'plant-reg'; dlg.className = 'photo-pick preg'; dlg.hidden = true;
    dlg.innerHTML = ''
      // owner 12-20 「自分の実生は分けたい」 (SPEC 3-1): the 株 / 実生 shelves' pill, one line for the side chosen
      + '<div class="preg-way" role="group" aria-label="' + L('何を追加するか', 'What to add') + '">'
      +   '<button type="button" class="preg-way__b is-on" aria-pressed="true" id="preg-way-plant">' + L('名前のある株', 'A named plant') + '</button>'
      +   '<button type="button" class="preg-way__b" aria-pressed="false" id="preg-seed">' + L('自分の実生', 'My seedling') + '</button></div>'
      + '<p class="preg-way__line" id="preg-way-line">' + L('手に入れた株。ラベルの名前で登録します', 'A plant you got. Added by the name on its label') + '</p>'
      + '<p class="photo-sheet__sec preg-step" id="preg-step" hidden>' + L('① 名前', '1. Name') + '</p>'
      // plan B: one box; the site sorts what is typed
      + '<div id="preg-s1"><label class="preg-q" id="preg-q-l" for="preg-q">' + L('① この株を何と呼んでいますか？', '1. What do you call this plant?') + '</label>'
      + '<p class="pl-sr" id="preg-q-d">' + L('ラベルのとおりに打ってください', 'Type it as on the label') + '</p>'
      + '<input type="search" id="preg-q" aria-describedby="preg-q-d" aria-controls="preg-list" class="form-input preg-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="' + L('ラベルのとおりに（例 crystallinum）', 'As on the label (e.g. crystallinum)') + '">'
      + howtoHtml()
      + '<p class="pl-sr" id="preg-status" role="status" aria-live="polite"></p><div id="preg-list" class="photo-pick__list"></div>'
      + '<p class="photo-pick__head preg-new-h d-none" id="preg-new-h">' + L('この中にないとき', 'Not in this list') + '</p>'
      + '<button type="button" class="preg-new preg-newrow d-none" id="preg-new"></button>'
      // the team's tools, folded (admin only; ＋投稿 opens this form in the new look, 12-19)
      + '<details class="preg-admin" id="preg-admin" hidden><summary><span class="preg-admin__lab" aria-hidden="true">' + L('運営', 'Admin') + '</span>' + L('運営だけの登録', 'Admin-only forms') + '</summary>'
      + '<p class="preg-admin__d">' + L('入れた名前を引き継いで開きます。この枠は運営にだけ見えています。', 'Opens with the name typed above. Only the admin sees this.') + '</p>'
      + '<button type="button" class="preg-link" id="preg-adm-new">' + L('図鑑に名前を登録（由来つきの入力）', 'Register a name with its origin') + '</button>'
      + '<button type="button" class="preg-link" id="preg-adm-ind">' + L('原種Clone（ネームド個体）を登録', 'Register a named species clone') + '</button></details></div>'
      + '<div id="preg-s2" hidden></div><div id="preg-s3" hidden></div><div id="preg-chip" hidden></div>';
    // under the form's title, above the photos
    var after = $('photo-sheet-name') || h.firstElementChild;
    after.parentNode.insertBefore(dlg, after.nextSibling);
    // the team's fold sits at the end of the form, above the buttons (Fable 12-19: not between 名前 and 写真)
    var adm = $('preg-admin'), acts = h.querySelector('.dialog-actions');
    if (adm && acts) acts.parentNode.insertBefore(adm, acts);
    if (adm) adm.addEventListener('click', function (e) {
      var q0 = _st ? _st.q : '';
      if (e.target.closest('#preg-adm-new')) leave(function () { adminNew(q0); });
      else if (e.target.closest('#preg-adm-ind')) leave(function () { adminIndividual(q0); });
    });
    $('preg-q').addEventListener('input', function () {
      // retyped under これですか／どちらですか: back to the list
      if (_st && (_st.step === 's2' || _st.step === 's3') && !_st.fromWay) { _st.seq++; _st.auto = false; _st.selfGuide = false; show('s1'); }
      draw();
    });
    dlg.addEventListener('input', function (e) { if (e.target && e.target.id === 'preg-seed-name' && _st) seedInput(e.target.value); });
    dlg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing || !e.target || e.target.id !== 'preg-seed-name') return;
      e.preventDefault();
      e.target.blur();
    });
    $('preg-q').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      var nb = $('preg-new');
      if (!nb.classList.contains('d-none') && !nb.disabled) startNew();
    });
    dlg.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target : null;
      if (!t || !_st) return;
      var b;
      if ((b = t.closest('[data-preg-plant]'))) {
        var p = _st.shownPlants[+b.getAttribute('data-preg-plant')];
        var ent = p && (data()[shown(p.cultivar_name)] || data()[shown(p.cultivar_name) + ' [Seedling]']);
        if (p) setTarget({ name: shown(p.cultivar_name), plantId: p.id, cultivarId: p.cultivar_id, isPrivate: !!(ent && ent._isPrivate), nickname: p.nickname || '', cover: p.cover_path || '' });
        return;
      }
      if ((b = t.closest('[data-preg-pick]'))) { var x = _st.rows[+b.getAttribute('data-preg-pick')]; if (x) pickName(x.accepted || x.name, x.accepted ? data()[x.accepted] : x.e); return; }
      if ((b = t.closest('[data-preg-yes]'))) { var y = _st.near[+b.getAttribute('data-preg-yes')]; if (y) pickName(y.accepted || y.name, y.accepted ? data()[y.accepted] : y.e); return; }
      if ((b = t.closest('[data-preg-named]'))) { if (b.getAttribute('aria-disabled') !== 'true') namedChoose(b.getAttribute('data-preg-named')); return; }
      if (t.closest('[data-preg-uncarry]')) { _st.carry = null; draw(); return; }
      if ((b = t.closest('[data-preg-gbif]'))) { var gx = _st.extra[+b.getAttribute('data-preg-gbif')]; if (gx) openNew(gx.gbif, { status: 'exact', name: gx.gbif }, 'species'); return; }
      if (t.closest('[data-preg-spyes]')) { chooseKind('species', true); return; }
      if (t.closest('[data-preg-spfix]')) { _st.spConfirm = false; back(); return; }
      if (t.closest('[data-preg-spsp]')) { var spw = spConfirmWord(); if (spw) { _st.newRaw = 'sp. "' + spw + '"'; _st.adv = {}; chooseKind('species', true); } return; }
      if ((b = t.closest('[data-preg-kind]'))) { if (b.getAttribute('aria-disabled') !== 'true') chooseKind(b.getAttribute('data-preg-kind')); return; }
      if (t.closest('[data-preg-refix]') && _st.target && _st.target.fix) { var tf = _st.target; setTarget({ pending: { name: tf.fix.name, kind: tf.pending.kind }, mark: tf.mark }); return; }
      if (t.closest('[data-preg-unauto]')) { if (_st.target) dropTarget(); _st.fromWay = false; _st.auto = false; _st.newRaw = stripGenus(_st.seedText || _st.newRaw); _st.kind = ''; drawNew(); show('s3'); return; }
      if (t.closest('#preg-way-plant')) { if (_st.step !== 's1' || _st.target) back(); return; }
      if (t.closest('#preg-chip-change')) { unsetTarget(); return; }
      if (t.closest('#preg-abbr-ok')) { _st.abbrOk = foldQ($('preg-q').value); draw(); var nb2 = $('preg-new'); if (nb2 && !nb2.classList.contains('d-none')) nb2.focus(); return; }
      if (t.closest('#preg-new')) { startNew(); return; }
      if (t.closest('#preg-not')) { openNew(_st.q, _st.gbifRes); return; }
      if (t.closest('#preg-back2') || t.closest('#preg-back3')) { _st.carry = null; back(); return; }
      if ((b = t.closest('[data-preg-mother]')) && window.aoPlants && window.aoPlants.seedPickMother) { window.aoPlants.seedPickMother(b.getAttribute('data-preg-mother')); return; }
      if ((b = t.closest('[data-preg-f1]')) && window.aoPlants && window.aoPlants.seedToggleF1) { if (!b.classList.contains('is-on')) { window.aoPlants.seedToggleF1(); parentsChanged(); } return; }
      var q0 = _st.q;
      if (t.closest('#preg-adm-new')) { leave(function () { adminNew(q0); }); return; }
      if (t.closest('#preg-adm-ind')) { leave(function () { adminIndividual(q0); }); return; }
      // 実生: the new entrance once it is there (SQL 20261220120000); the 実生 form before
      if (t.closest('#preg-seed')) {
        if (!_st.seedOk) { leave(openSeedling); return; }
        if (_st.fromWay && _st.step === 's3') return;
        var keep = _st.target && _st.target.seedling ? _st.seedText : stripGenus(_st.q || '');
        if (_st.target) dropTarget();
        openSeedWay(keep, false);
      }
      if (t.closest('#preg-selfseed') && _st.selfParent) { var sp0 = _st.selfParent; leave(function () { openSelfSeedling(sp0); }); }
    });
    return dlg;
  }
  // ---------- 運営: the full forms, with the typed name carried over where the form can take it ----------
  // 実生: on a plant page 「この名前を親に実生を記録」 (the parent filled in), as the old ＋投稿 did there; else the 実生 form
  function openSeedling() {
    var sdl = onEntryBtn('detail-add-seedling');
    if (sdl) { sdl.click(); return; }
    var l = document.createElement('a');
    l.href = (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute'; l.setAttribute('data-nav', 'contribute'); l.setAttribute('data-contribute-type', 'seedling');
    l.style.display = 'none'; document.body.appendChild(l); l.click(); l.remove();
  }
  function onEntryBtn(id) {
    var pg = document.querySelector('.page.active');
    var b = pg && pg.id === 'page-cultivar' ? $(id) : null;
    return b && !b.classList.contains('d-none') && b.style.display !== 'none' ? b : null;
  }
  function goContribute() {
    var l = document.createElement('a');
    l.href = (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute'; l.setAttribute('data-nav', 'contribute');
    l.style.display = 'none'; document.body.appendChild(l); l.click(); l.remove();
  }
  // what the posting form can be started with (pure: tests): a 原種's epithet, or a cross as a Hybrid; a single
  // cultivar name may be a Clone or a Hybrid, so only the name box is filled and the kind is left to the team
  function contributeSeed(raw) {
    var s = stripGenusX(raw || '');
    if (!s || !/[A-Za-z]/.test(s)) return null;
    if (gbifWord(s) && !/['"]/.test(s) && s === s.toLowerCase()) return { type: 'species', epithet: s.replace(/\s+(var|subsp)\.\s+.*$/, ''), infra: (s.match(/\s(?:var|subsp)\.\s+(\S+)$/) || [])[1] || '' };
    var cp = crossOf(s);
    if (cp) return { type: 'hybrid', cultivar: cp[0] + ' × ' + cp[1] };
    if (/^[^'"]*$|^'[^']+'$|^"[^"]+"$/.test(s) && !/(^|\s)(?:sp|aff|cf)\./.test(s)) return { type: '', cultivar: s.replace(/^['"]+|['"]+$/g, '') };
    return null;
  }
  function adminNew(q) {
    var seed = contributeSeed(q);
    goContribute();
    if (!seed) return;
    // the form may still be loading (post-lazy.js): fill it once it is on screen, for a few seconds at most
    var tries = 0;
    (function fill() {
      var pg = $('page-contribute'), ep = $('nb-epithet'), cv = $('nb-cultivar');
      if (!(pg && pg.classList.contains('active') && ep && cv)) { if (++tries < 40) setTimeout(fill, 125); return; }
      setTimeout(function () {
        if (seed.type) {
          var r = document.querySelector('#page-contribute input[name="cultivar-type"][value="' + seed.type + '"]');
          if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        var put = function (el, v) { if (el && v && !el.value) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
        if (seed.type === 'species') { put(ep, seed.epithet); put($('nb-infra'), seed.infra); }
        else put(cv, seed.cultivar);
      }, 60);
    })();
  }
  function adminIndividual(q) {
    // on a 原種's page: its own form with the species filled in
    var ib = onEntryBtn('detail-add-individual');
    if (ib) { ib.click(); return; }
    // elsewhere: choose the 原種 first (the band under the top bar), with the typed name in the search
    if (typeof window.aoStartPick !== 'function') return;
    window.aoStartPick('individual');
    var w = stripGenus(q || '');
    if (!w) return;
    setTimeout(function () {
      var si = document.querySelector('#page-explore .search-bar__input');
      if (si && !si.value) { si.value = w; si.dispatchEvent(new Event('input', { bubbles: true })); }
    }, 400);
  }

  // own plants (one read each time the sheet opens). The plant tables not there yet (before tonight's SQL): the
  // sheet still finds names (the photo sheet then sends to the 図鑑 only, as before), and a new name goes to the
  // posting form (openNew)
  function loadPlants(st) {
    var c = sb(), u = me();
    if (!c || !u) { st.plantsMissing = true; st.plantsKnown = true; return; }
    // whether a plant can have no 図鑑 name yet (plants.js seedCol): the 実生 entrance and 「この株は」's mark
    var sc = window.aoPlants && window.aoPlants.seedCol ? window.aoPlants.seedCol() : Promise.resolve(false);
    Promise.resolve(sc).then(function (ok) {
      if (_st !== st) return;
      st.seedOk = !!ok;
    }, function () { /* stays without it */ });
    st.plantsRead = Promise.all([c.rpc('list_plants', { p_cultivar_id: null, p_user_id: u.id, p_limit: 60 }), Promise.resolve(sc).catch(function () { return false; })]).then(function (rs) {
      var r = rs[0];
      if (_st === st) st.seedOk = !!rs[1];
      st.plantsKnown = true;
      if (_st !== st) return;
      if (r.error) { if (window.aoPlants && window.aoPlants.isMissing && window.aoPlants.isMissing(r.error)) st.plantsMissing = true; return; }
      // owner 12-20: only the genera the site shows (genera.is_visible; Anthurium for now), as the profile does
      st.plants = Array.isArray(r.data) ? r.data.filter(function (p) { return p.mine !== false && (!p.user_id || p.user_id === u.id) && genusShown(p.cultivar_name); }) : [];
      redraw();
    }, function () { st.plantsKnown = true; });
  }
  function open() {
    if (window.requireLogin && !window.requireLogin({ a: 'photo-pick', path: location.pathname })) return;
    var dlg = build();
    if (!dlg || !window.openPhotoSheet || !window.aoPhotoSheet) return;
    _st = { q: '', rows: [], plants: [], shownPlants: [], near: [], extra: [], step: '', seq: 0, t0: Date.now() };
    dictLoad();
    if (window.aoPlants && window.aoPlants.seedParentsReset) window.aoPlants.seedParentsReset();
    loadPlants(_st);
    // ＋投稿 on a plant page starts on that page's name (archive.js oneEntrance); otherwise the last name typed
    var pre = window._aoRegPrefill; window._aoRegPrefill = null;
    if (pre && pre.q && Date.now() - pre.at < 30000) _st.preQ = stripGenus(pre.q);
    $('preg-q').value = _st.preQ || readDraft();
    var u = me(), adm = $('preg-admin');
    if (adm) { adm.hidden = !(u && u.app_metadata && u.app_metadata.role === 'admin'); adm.open = false; }
    document.querySelectorAll('#preg-howto, #preg-howto details').forEach(function (d) { d.open = false; });
    window._aoPlantIntent = null;
    // the one form: no name, no photos yet (forms.js shows this part and the ＋ 写真を追加)
    window.openPhotoSheet('', [], { register: true });
    show('s1');
    draw();
    if (!window._thumbsReady && typeof window.loadCultivarThumbnails === 'function') window.loadCultivarThumbnails();
  }
  window.aoPlantRegister = {
    wanted: isOn,
    open: open,
    openSeedling: openSeedling,
    clearDraft: clearDraft,
    stepBack: stepBack,
    fix: fixName,
    // for the tests
    _stripGenus: stripGenus, _foldQ: foldQ, _rankKey: rankKey, _buildIndex: buildIndex, _search: searchIndex,
    _displayFor: displayFor, _selfParent: selfParent, _crossOf: crossOf, _gbifWord: gbifWord,
    _isAbbr: isAbbr, _saveDraft: saveDraft, _readDraft: readDraft, _contributeSeed: contributeSeed, _seedName: seedName, _seedRedirect: seedRedirectAny, _namedSeedText: namedSeedText, _crossText: crossText, _autoWhy: autoWhyOf, _namedSeedParts: namedSeedParts, _dictAdvice: dictAdvice, _spConfirmWord: function (raw, adv) { var o = _st; _st = { newRaw: raw, adv: adv }; try { return spConfirmWord(); } finally { _st = o; } },
    // plants.js asks it which names get 「その株そのもの？ 種から？」
    kabuAsk: kabuAsk
  };
})();
