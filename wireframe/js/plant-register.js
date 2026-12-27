/* ============================================================
   自分の株を登録 (12-19, Yuta: 「入力の形も簡単尚且つしっかり全体の図鑑に既存の同じ種があれば紐づける形で、なければ新規として
   作成。時間をかけて全体図鑑を構築。ユーザーは自分の株の投稿だけに集中できる形。」 / 「原種orそれ以外で良くなったのでは？」)
   One sheet. photo-pick.js hands over to it; for everyone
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
      for the SQL 20261220120000 (plants.seed_mark, checked by plants.js seedCol; applied 12-20). A read that fails is
      said in the list with 「もう一度」 (gap review 12-20: no silent way out to /contribute or the old 実生 form).
   4. all of it in ONE form (12-19 夜, Yuta: 「投稿のUIの中で種名などを書いてそこにこれですか？…写真も追加後にちゃんと登録の
      ページに戻る…写真を選択後に取り消す方法もない」): this part sits inside the photo sheet (forms.js openPhotoSheet
      register mode + plants.js). A chosen name becomes a chip (「変える」 keeps the photos); ＋ 写真を追加 and × are in the
      same form; nickname, 公開/自分だけ for a 実生 only. Nothing is sent and no name is made before 株のページを作る /
      追加する (register_plant for a new name), and that button waits for a name and a photo.
   The 実生 way at the top opens the 実生 entrance (12-20).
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
    body = body.replace(/(\S) [xX](?= \S)/g, '$1 ×');   // crystallinum x magnificum → × (12-27)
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
    // an x between words is a cross ('Dark Mama' x crystallinum), never a mark
    if (!mark || mark.length > 20 || /[<>\[\]{}\\×]/.test(mark) || /(^|\s)[xX](\s|$)/.test(mark)) return null;
    if (/^(?:s1|self)$/i.test(mark)) mark = 'self';
    var n = exact(base);
    if (n && /'/.test(n)) return { name: n, nick: '', mark: mark };
    var p = /^([a-z][a-z-]+)\s+'([^']+)'$/.exec(base), ep = p ? isSp(p[1]) : '';
    return ep ? { name: GENUS + ' ' + ep, nick: p[2].trim(), mark: mark } : null;
  }
  // owner 12-27: a 図鑑 種 and a cross of two of its plants — 「sp. antolakii 'Tezula' × 'RA10'」 — is a 実生 of that 種, not
  // a name of its own. Each side is one plant's name ('RA10' or RA10); a side that is another 図鑑 name ('Dark Mama')
  // makes it a hybrid: null. spExact(text) → the 図鑑 種's name or ''
  function crossUnder(raw, spExact, exact) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").replace(/^(sp|aff|cf)\.\s*/i, '$1. ').trim(), s = b.split(/\s*[×✕✖]\s*|\s+[xX]\s+/);
    if (s.length !== 2) return null;
    var one = "('[^']+'|[A-Z0-9][A-Za-z0-9.#-]*)$", m = new RegExp('^(.*\\S)\\s+' + one).exec(s[0].trim()), r = new RegExp('^' + one).exec(s[1].trim());
    if (!m || !r) return null;
    var head = spExact(m[1].trim()), mark = m[2] + ' × ' + r[1];
    if (!head || mark.length > 40 || exact(r[1]) || exact(m[2])) return null;
    return { name: head, nick: '', mark: mark };
  }
  // the label typed without the quotes, a seller's letters last: 「Red crystallinum NSE」 → 'Red Crystallinum' + NSE. Only
  // capitals and digits (a word could be part of another name)
  function lettersUnder(raw, exact) {
    var m = /^([^'"“”×]*\S)\s+([A-Z][A-Z0-9]{1,7})$/.exec(stripGenus(raw || '').trim()), n = m ? exact(m[1]) : '';
    return n && (/'/.test(n) || (/"/.test(n) && SELLER.test(m[2]))) ? { name: n, nick: '', mark: m[2] } : null;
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
  // 「この株は？」 (owner 12-27): 'always' = Clone / 実生 / わからない, for every name but a 原種 (a Hybrid too: 'Red
  // Crystallinum' is sold both ways), 'nick' = a 原種 or sp.: 実生 / わからない, and Clone once it has a 個体名; 'never' for a
  // 実生 record. e: the 図鑑 entry, or null with pendingKind ('species' / 'other') for a new name
  function kabuAsk(e, pendingKind) {
    if (pendingKind) return pendingKind === 'species' ? 'nick' : 'always';
    if (!e || e._type === 'seedling') return 'never';
    if ((e._tags || []).indexOf('individual') !== -1 || e._selectedFrom) return 'always';
    return e._type === 'species' ? 'nick' : 'always';
  }
  // a species epithet as typed (the posting form's 種小名): one plain word (or word var. word)
  function epithetWord(q) {
    var s = stripGenus(q).replace(/^['"]+|['"]+$/g, '');
    return /^[A-Za-z][a-z-]{3,}(?:\s+(?:var|subsp)\.\s+[a-z][a-z-]{2,})?$/.test(s) ? s.toLowerCase() : '';
  }
  // 「KOS」「BVEP」: capitals only, 2–5 letters, as people shorten a name ('King of Spades'). The 図鑑 finds the ones it
  // knows as other names (aliases); one it does not know is not made a new name straight away (QA 12-19)
  function isAbbr(q) {
    var s = stripGenus(q).replace(/^['"]+|['"]+$/g, '').trim();
    return /^[A-Z]{2,5}$/.test(s);
  }

  // ---------- 第2版 (Fable 5.2 SPEC2, owner 12-20 「全部それでお願いします」): one list, each row the name it registers ----------
  // 3-7: 「papillilaminum 'Ralph Lynam' self」「crystallinum No.3」「rugulosum 'Big' S2」 → the 原種, its 個体名 and its mark.
  // spOf(head) → the 原種's epithet (the 図鑑's, or the species list's) or ''. → { head, ep, nick, mark } or null
  // gap review 12-20 (4・5): the 個体名 may come without ' ' (crystallinum dark form → 'Dark Form', crystallinum 2 → '2'),
  // and a mark may come alone (crystallinum self / F2 / S2 → the 原種 種から + the mark). Never taken as a 個体名: a cross
  // (x, ×), a rank or a qualifier (var. aff. sp. …), 'hybrid' and the like, or a word that is itself a 原種 (crystallinum
  // magnificum is two 原種, not crystallinum 'Magnificum')
  var MARK_1 = /^(?:self(?:ing|ed)?|s\d{1,2}|f\d{1,2}|sibs?)$/i;
  var NOT_NICK = /^(?:x|×|hybrids?|hyb|cross|seedlings?|clone|tc|sp|aff|cf|var|subsp|ssp|f|forma|nothosubsp)\.?$/i;
  // an unquoted 個体名 as the 図鑑 writes one: each word's first letter a capital, but not of / the / and … inside it
  function capWords(s) { return s.replace(/(^|[\s-])([a-z]+)/g, function (m, a, w, at) { return a + (at > 0 && SMALL.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)); }); }
  // capitals only, no number, no ' ' (crystallinum NSE): a seller's letters, not a 個体名 (owner 12-28). RA10, No.3 and
  // anything in ' ' stay the 個体名
  var SELLER = /^[A-Z]{2,5}$/;
  function splitTyped(raw, spOf) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").trim();
    var m = /^([A-Za-z][a-z-]+(?:\s+(?:var|subsp)\.\s+[a-z][a-z-]+)?)\s+(.+)$/.exec(b), r, nick = '', mark = '';
    if (!m) return null;
    var rest = m[2].trim();
    if ((r = /^'([^']+)'(?:\s+(.+))?$/.exec(rest))) { nick = r[1].trim(); mark = (r[2] || '').trim(); }
    else if ((r = /^((?:no\.?\s*|#)\d+[a-z]?)(?:\s+(.+))?$/i.exec(rest))) { nick = r[1]; mark = (r[2] || '').trim(); }
    else {
      if (/['"“”×✕✖<>\[\]{}\\]/.test(rest)) return null;
      var w = rest.split(/\s+/);
      if (MARK_1.test(w[w.length - 1]) || (SELLER.test(w[w.length - 1]) && !NOT_NICK.test(w[w.length - 1]))) mark = w.pop();
      if (w.length > 4 || w.some(function (x) { return NOT_NICK.test(x) || MARK_1.test(x) || (/^[a-z][a-z-]{3,}$/i.test(x) && spOf(x)); })) return null;
      nick = w.join(' ');
      if (nick && (!/^[A-Za-z0-9][A-Za-z0-9 .#-]*$/.test(nick) || nick.length > 40 || (!/\d/.test(nick) && nick.replace(/[^A-Za-z]/g, '').length < 2))) return null;
      nick = capWords(nick);
      if (!nick && !mark) return null;
    }
    if ((!nick && !mark) || (mark && (mark.length > 20 || /[<>\[\]{}\\×'"]/.test(mark)))) return null;
    if (/^(?:s1|self)$/i.test(mark)) mark = 'self';
    var ep = spOf(m[1]);
    return ep ? { head: m[1], ep: ep, nick: nick, mark: mark } : null;
  }
  // 3-5・3-6・3-9: the names a new name can become, in the order shown. look: the species list's answer (null = no
  // list); shownFn = displayFor's way of writing a kind. → [{ k: 'other' | 'species' | 'sp', name, fix, dict }]
  // headSp(word) (optional) → the 原種's epithet or '': a name that starts with a 原種 (crystallinum dark …) is never made
  // a 交配種's name (gap review 12-20: it became Anthurium 'Crystallinum dark …'); a cross is kept (戻す, A × B)
  function newOptions(raw, look, shownFn, headSp) {
    var b = stripGenus(raw || '').replace(/[‘’]/g, "'").trim(), k = look && look.kind;
    if (!/[A-Za-z]/.test(b) || b.replace(/['"\s]/g, '').length < 2) return [];
    if (k === 'accepted' || k === 'held' || k === 'new' || k === 'hybrid') return [];   // the list's own row is the name
    var o = shownFn(b, 'other'), s = shownFn(b, 'species'), res = [];
    var oOk = !o.error ? { k: 'other', name: o.name, fix: o.fix || null } : null;
    // gap review 12-20 (13): sp. "Rio Guanche", besseae aff., warocqueanum var. foo are a 原種's way of writing only
    if (/(^|\s)(?:sp|aff|cf)\.|\s(?:var|subsp|ssp|f)\.(\s|$)/i.test(b)) oOk = null;
    var hw = /^([A-Za-z][a-z-]+)\s+\S/.exec(b);
    if (oOk && hw && headSp && !crossOf(b) && headSp(hw[1])) oOk = null;
    // 小文字 1 語 (moonlight): 交配種の名前 first (most names not in the list are), then 原種, then sp. "…"
    if (/^[a-z][a-z-]+$/.test(b) && !s.error) {
      if (oOk) res.push(oOk);
      res.push({ k: 'species', name: s.name, dict: look ? 'out' : '' });
      if (look) res.push({ k: 'sp', name: GENUS + ' sp. "' + b + '"' });
      return res;
    }
    // sp. "Peru" / aff. / var.: a 原種's way of writing first
    var spForm = !s.error && /(^|\s)(?:sp|aff|cf)\.|\s(?:var|subsp|ssp|f)\.\s/i.test(b);
    if (spForm) res.push({ k: 'species', name: s.fix ? s.fix.name : s.name, dict: '' });
    if (oOk) res.push(oOk);
    // two words, capitals, ' ', digits: a 交配種's name only (Moonlight, Luna Verde); a 原種 only when it cannot be one
    if (!res.length && !s.error) res.push({ k: 'species', name: s.fix ? s.fix.name : s.name, dict: '' });
    return res;
  }
  // 3-2・3-4: the list's rows for what was typed, without the names the 図鑑 has (zukanOf(name) → its row or null).
  // res: aoSpeciesDict.search(). → { sp: [原種], spMore, hy: [named hybrids], syn: [{ n, to, ep, hit }], exact }
  function dictRows(res, zukanOf) {
    var out = { sp: [], spMore: 0, hy: [], syn: [], exact: '' };
    if (!res) return out;
    res.rows.forEach(function (e) {
      if (e.kind === 'synonym') {
        var to = String(e.to || ''), an = /^Anthurium\s+/.test(to);
        out.syn.push({ n: e.n, to: to, ep: an ? to.replace(/^Anthurium\s+/, '') : '', hit: an ? zukanOf(to) : null, exact: e.exact });
        if (e.exact && !out.exact) out.exact = 'synonym';
        return;
      }
      var hy = e.kind === 'hybrid';
      if (zukanOf(GENUS + (hy ? ' × ' : ' ') + e.n)) { if (e.exact) out.exact = 'zukan'; return; }
      (hy ? out.hy : out.sp).push(e);
      if (e.exact && (!out.exact || out.exact === 'synonym')) out.exact = hy ? 'hybrid' : 'species';
    });
    out.spMore = res.more;
    return out;
  }
  // 4-A・4-B (自分の実生's name field): the word at the caret (split at spaces, × and brackets)
  var MARK_ONLY = /^(?:self(?:ing|ed)?|sibs?|f\d{1,2}|s\d{1,2}|x)$/i;
  function seedWordAt(text, caret) {
    var t = String(text || ''), c = caret == null ? t.length : Math.min(caret, t.length);
    var a = /[^\s×✕()]*$/.exec(t.slice(0, c))[0], z = /^[^\s×✕()]*/.exec(t.slice(c))[0];
    return { start: c - a.length, end: c + z.length, word: a + z };
  }
  // 続きの候補: up to 3 names starting with the word — your plants' (mine), the 図鑑's, the species list's. Each as it is
  // put in: a 原種 lower case, a 交配種・Clone in ' ', no genus. src: { mine: [], zukan: [], dict(prefix) → [] }
  function seedSuggest(text, caret, src) {
    var w = seedWordAt(text, caret), word = w.word.replace(/^'/, '');
    if (word.length < 2 || MARK_ONLY.test(word) || /'/.test(word)) return null;
    var lw = word.toLowerCase(), items = [], seen = {}, same = false;
    var bare = function (s) { return String(s).replace(/^'|'$/g, '').toLowerCase(); };
    var add = function (ins, mine) {
      var k = bare(ins);
      if (k.indexOf(lw) !== 0) return;
      if (k === lw) same = true;
      if (seen[k] || items.length >= 3) return;
      seen[k] = 1; items.push({ ins: ins, mine: !!mine });
    };
    (src.mine || []).forEach(function (s) { add(s, true); });
    (src.zukan || []).forEach(function (s) { add(s); });
    (src.dict ? src.dict(lw) : []).forEach(function (s) { add(s); });
    return same || !items.length ? null : { start: w.start, end: w.end, word: w.word, items: items };
  }
  // 綴り: the first lower-case word (not in ' ', not a mark) that neither the 図鑑 nor the list has and the list has a
  // near spelling of. known(word) → true when it is a name; near(word) → the list's spelling or ''
  function seedFix(text, known, near) {
    var t = String(text || ''), re = /'[^']*'?|[^\s×✕()']+/g, m;
    while ((m = re.exec(t))) {
      var w = m[0];
      if (/^'/.test(w) || !/^[a-z][a-z-]{3,}$/.test(w) || MARK_ONLY.test(w) || known(w)) continue;
      var to = near(w);
      if (to && to !== w) return { start: m.index, end: m.index + w.length, word: w, to: to };
    }
    return null;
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
  var _st = null;   // { q, rows (図鑑), drows (the list), nrows (names to make), typed, plants, loadErr, step, carry, newOpen }
  // the species-name dictionary (js/species-dict.js + data/anthurium-species.json, owner 12-20): read when this
  // sheet first opens. 'loading' / 'ok' / 'failed' (SPEC2 3-9: then the list has no 原種 rows, and GBIF is not asked)
  var _dict = null, _dictState = '';
  function dictLoad() {
    if (_dict) return _dict;
    _dictState = 'loading';
    var me = document.querySelector('script[src*="plant-register.js"]'), src = (me && me.src) || '', file = window.aoAsset('js/species-dict.js');
    _dict = window.aoSpeciesDictLoad ? window.aoSpeciesDictLoad() : new Promise(function (resolve) {   // archive.js: one copy with the search screen
      var s = document.createElement('script');
      s.src = src ? new URL('../' + file, src).href : file;
      s.onload = function () { resolve(window.aoSpeciesDict ? window.aoSpeciesDict.ready : false); };
      s.onerror = function () { resolve(false); };
      document.body.appendChild(s);
    });
    _dict = _dict.then(function (ok) { _dictState = ok ? 'ok' : 'failed'; if (!ok) _dict = null; redraw(); return !!ok; });
    return _dict;
  }
  function dictOn() { return _dictState === 'ok' && !!window.aoSpeciesDict; }
  function dictFind(q) { return dictOn() ? window.aoSpeciesDict.find(q) : null; }
  function dictSearch(q, n) { return dictOn() && window.aoSpeciesDict.search ? window.aoSpeciesDict.search(q, n || 400) : null; }
  function isSpKind(k) { return k === 'accepted' || k === 'held' || k === 'new'; }
  function isOn() { return !(window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()); }   // 運営として投稿 has no plant pages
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
  function nameRow(x, i, o) {
    o = o || {};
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
    return rowHtml('data-preg-pick="' + i + '"', sci(x.name) + (o.suffix || ''), o.sub != null ? o.sub : esc(sub.filter(Boolean).join(L('・', ' · '))));
  }
  // one row of the list: the name it registers, a small line, 選ぶ at the right (SPEC2 3-2)
  function rowHtml(attr, nameHtml, subHtml, go) {
    return '<li><button type="button" ' + attr + '><span class="photo-pick__txt"><span class="sheet-rows__t">' + nameHtml + '</span>'
      + (subHtml ? '<span class="sheet-rows__d">' + subHtml + '</span>' : '') + '</span><span class="photo-pick__go">' + (go || L('選ぶ', 'Choose')) + '</span></button></li>';
  }
  // a small heading said once, then the white card of rows; 「ほか 11 件」 at its foot
  function listHtml(head, rows, more) {
    return (head ? '<p class="photo-pick__head">' + head + '</p>' : '') + '<ul class="sheet-rows photo-pick__rows">' + rows + (more ? '<li class="preg-more">' + more + '</li>' : '') + '</ul>';
  }
  // 「Sodiro, 1901」 in the names' face; 「Croat, 2026 年発表」 for a name only IPNI has so far (not in Kew's list yet)
  function byHtml(e) {
    var y = e.y ? (e.kind === 'new' ? L(e.y + ' 年発表', 'published ' + e.y) : String(e.y)) : '', by = [e.a, y].filter(Boolean).join(', ');
    return by ? '<span class="preg-by">' + esc(by) + '</span>' : '';
  }
  // a name without 「Anthurium」, its epithet in italics (前に登録した名前, 続きの候補)
  function bareSci(name) { return sci(name).replace(/^<i>Anthurium ([^<]*)<\/i>/, '<i>$1</i>').replace(/^Anthurium /, ''); }
  // 「A. crystallinum × A. veitchii」 → crystallinum × veitchii, in italics
  function formulaHtml(f) { return esc(String(f || '').replace(/\bA\.\s+/g, '')).replace(/\b([a-z][a-z-]{2,})\b/g, '<i>$1</i>'); }
  function ownCount(name) {
    var n = shown(name);
    return (_st && _st.plants || []).filter(function (p) { return p.status !== 'gone' && shown(p.cultivar_name) === n; }).length;
  }
  // the name part lives in the one form (#photo-sheet, 12-19 owner): the list (s1), 自分の実生 (s3), or the name chosen
  // (chip). Each replaces the one before in place; the photos below stay as they are.
  function host() { return $('photo-sheet'); }
  function hostOpen() { var h = host(), r = $('plant-reg'); return !!(h && h.open && r && !r.hidden); }
  function show(step) {
    var moved = _st.step !== step;
    _st.step = step;
    ['s1', 's3', 'chip'].forEach(function (k) { var el = $('preg-' + k); if (el) el.hidden = k !== step; });
    // SPEC mock 4・9・10: the name as typed stays in view above the question about it (typing in it goes back to the list)
    var s1 = $('preg-s1'), asked = step === 's3' && !_st.fromWay;
    if (s1) { s1.hidden = step !== 's1' && !asked; s1.classList.toggle('is-asked', asked); }
    var admF = $('preg-admin'); if (admF) admF.classList.toggle('d-none', step !== 's1');
    var seedWay = (step === 's3' && !!_st.fromWay) || (step === 'chip' && !!(_st.target && _st.target.seedling && !_st.target.bought)), wp = $('preg-way-plant'), ws = $('preg-seed');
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
  function sayCount(n, said) {
    clearTimeout(_sayT);
    _sayT = setTimeout(function () {
      var st = $('preg-status'); if (!st) return;
      st.textContent = said ? said : n < 0 ? '' : n ?L(n + ' 件見つかりました', n + (n === 1 ? ' match' : ' matches')) : L('図鑑にも原種の一覧にもない名前です', 'Not in the archive or the species list');
    }, 700);
  }
  // the 図鑑's row for a name written exactly so (not a 実生 record), or null
  function zukanHit(name) { return searchIndex(index(), name, 3).filter(function (r) { return r.rank === 0 && r.e._type !== 'seedling'; })[0] || null; }
  // a word that is a 原種 here or in the species list → its epithet, else ''
  function spOfWord(h) { var ep = speciesEp(h); if (ep) return ep; var d = dictFind(h); return d && isSpKind(d.kind) ? d.n : ''; }
  // SPEC2 3-7: what was typed as 原種名・個体名・印 in one go → the row's target, or null. A 図鑑 name + its mark
  // ('Angels dream' self, papillilaminum 'Ralph Lynam' S2: redirectOf) first, then a 原種 (the 図鑑's or the list's)
  // with its 個体名 (crystallinum No.3, rugulosum 'Big' S2)
  function typedOf(q) {
    var rd = redirectOf(q);
    if (!rd && shownAs(q, 'other').error === 'self') { var sp = selfParent(q), hn = sp ? exactName(GENUS + ' ' + sp) : ''; if (hn && /'/.test(hn)) rd = { name: hn, nick: '', mark: 'self' }; }
    if (rd) return { name: rd.name, nick: rd.nick, mark: rd.mark, e: data()[rd.name] || null };
    var cu = crossUnder(q, function (h) { var n = exactName(h), e = n && data()[n]; return e && e._type === 'species' && !e._selectedFrom && (e._tags || []).indexOf('individual') === -1 ? n : ''; }, exactName) || lettersUnder(q, exactName);
    if (cu) return { name: cu.name, nick: '', mark: cu.mark, e: data()[cu.name] || null, more: true };   // more: the ways to make a new name stay under it
    var t = splitTyped(q, spOfWord);
    if (!t) return null;
    if (speciesEp(t.head)) { var zn = GENUS + ' ' + t.ep; return { name: zn, nick: t.nick, mark: t.mark, e: data()[zn] || null }; }
    return { pending: { name: GENUS + ' ' + t.ep, kind: 'species', dict: 'in' }, nick: t.nick, mark: t.mark };
  }
  // 「'Ralph Lynam' self」 as the row shows it
  function tailOf(nick, mark) { return (nick ? " '" + esc(nick) + "'" : '') + (mark ? ' ' + esc(mark) : ''); }
  function tailSub(nick, mark) {
    return [nick ? L('個体名 \'' + esc(nick) + '\'', 'plant name \'' + esc(nick) + '\'') : '', mark ? (/^(?:self|sib|[sf]\d)| × /i.test(mark) ? L('種から ' + esc(mark), 'from seed ' + esc(mark)) : esc(mark)) : ''].filter(Boolean).join(L('・', ' · '));
  }
  // SPEC2 3-1: the names of your plants, newest first, three at most (one tap: the second plant of a name)
  function recentHtml() {
    var seen = {}, list = [];
    (_st.plants || []).filter(function (p) { return p.status !== 'gone' && p.cultivar_id; }).slice()
      .sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); })
      .forEach(function (p) {
        var nm = shown(p.cultivar_name || ''), e = data()[nm];
        if (seen[nm] || list.length >= 3 || !e || e._type === 'seedling') return;
        seen[nm] = 1; list.push({ name: nm, e: e });
      });
    _st.recent = list;
    return list.length ? '<p class="photo-pick__head">' + L('前に登録した名前', 'Names you added before') + '</p><div class="preg-recent">'
      + list.map(function (x, i) { return '<button type="button" data-preg-recent="' + i + '">' + bareSci(x.name) + '</button>'; }).join('') + '</div>' : '';
  }
  // owner 12-20: a cross typed under 名前のある株 (A × B, (A × B) × self / sib, A × B F2: a plant bought or given, sown by
  // someone else) is kept under that name as it is typed, with no 図鑑 entry — saved as 自分の実生 is (no 図鑑 name,
  // propagation seed) but without parents, and the person stays on 名前のある株. The second, smaller row is the way
  // to 自分の実生 (自分で種をまいた株). A mark without × (forgetii hybrid F2, X self) keeps its one 自分の実生 row
  function boughtOptions(q) {
    var why = autoWhyOf(q), sn = why === '×' ? seedName(q) : null;
    return (sn && !sn.error && sn.name ? [{ k: 'bought', name: sn.name }] : []).concat([{ k: 'seedway', why: why }]);
  }
  // the rows that make a name (＋ at the left): o.attr, o.name (html), o.sub
  function makeHtml(items) {
    return '<div class="preg-make">' + items.map(function (o) { return '<button type="button" class="preg-newrow preg-make__row' + (o.cls ? ' ' + o.cls : '') + '" ' + o.attr + '>' + newRowHtml(o.name, o.sub) + '</button>'; }).join('') + '</div>';
  }
  function makeSub(o, joined, only) {
    if (o.k === 'sp') return L('まだ発表されていない種として登録', 'Add as a species not yet published');
    if (o.k === 'species') return L('原種として登録', 'Add as a species');
    if (only) return joined ? L('この中にないとき・新しい交配種の名前', 'Not in this list · a new hybrid name') : L('新しい交配種の名前で登録・運営が確かめます', 'Add as a new hybrid name · the team checks it');
    return L('交配種の名前として登録', 'Add as a hybrid name');
  }
  function draw() {
    if (!_st) return;
    var q = $('preg-q').value, box = $('preg-list'), mk = $('preg-new'), html = '';
    _st.q = q;
    if (q !== _st.preQ) saveDraft(q);   // a plant page's own name (＋投稿 there) is not kept as typed
    _st.rows = []; _st.drows = []; _st.nrows = []; _st.typed = null; _st.recent = [];
    mk.innerHTML = '';
    var cb = $('preg-carry'); if (cb) cb.innerHTML = carryHtml();
    $('preg-q').placeholder = _st.carry ? L('原種名（例 papillilaminum）', 'The species (e.g. papillilaminum)') : L('ラベルのとおりに（例 crystallinum）', 'As on the label (e.g. crystallinum)');
    if (!window._dataFullyLoaded && Date.now() - (_st.t0 || 0) < 8000) {
      box.innerHTML = foldQ(q) ? '<p class="photo-pick__none">' + L('図鑑を読み込んでいます…', 'Loading the archive…') + '</p>' : '';
      sayCount(-1);
      clearTimeout(_st.dt); _st.dt = setTimeout(function () { if (_st && hostOpen() && _st.step === 's1') draw(); }, 400);
      return;
    }
    var fq = foldQ(q), latin = /[A-Za-z]/.test(stripGenusX(q));
    // gap review 12-20 (9): your plants or the 実生 check could not be read — said here, with 「もう一度」, instead of
    // sending the name to another form
    var errHtml = _st.loadErr ? '<p class="preg-warn preg-loaderr" role="alert"><span>' + L('読み込めませんでした。', 'Could not load.') + '</span><button type="button" class="preg-link" data-preg-retry>' + L('もう一度', 'Try again') + '</button></p>' : '';
    // SPEC2 3-1: nothing typed — the names you added before
    if (!fq) { box.innerHTML = errHtml + (_st.carry ? '' : recentHtml()); sayCount(-1); return; }
    // gap review 12-20 (16): a name cannot carry < > [ ] { } \ — said at once (it used to end on 図鑑にまだない名前です)
    if (/[<>\[\]{}\\]/.test(stripGenus(q))) { box.innerHTML = errHtml + '<p class="preg-warn preg-chars">' + esc(seedErr('chars')) + '</p>'; sayCount(-1, seedErr('chars')); return; }
    var zrows = searchIndex(index(), q, 20), exact = zrows.some(function (x) { return x.rank === 0; });
    var ZH = L('図鑑の名前', 'Names in the archive'), KH = L('図鑑にまだない原種', 'Species not in the archive yet');
    var dRow = function (t, nameHtml, sub) { _st.drows.push(t); return rowHtml('data-preg-dict="' + (_st.drows.length - 1) + '"', nameHtml, sub); };
    var zRow = function (x, o) { _st.rows.push(x); return nameRow(x, _st.rows.length - 1, o); };
    var spTarget = function (n) { return { pending: { name: GENUS + ' ' + n, kind: 'species', dict: 'in' } }; };
    // SPEC2 3-7: a 個体名 waiting for its 原種 — 原種 rows only, each as the name it becomes
    if (_st.carry) {
      var c = _st.carry, suf = tailOf(c.nick, c.mark);
      var zs = zrows.filter(function (x) { return x.rank < 3 && kabuAsk(x.accepted ? data()[x.accepted] : x.e) === 'nick'; }).slice(0, 6);
      var ds = latin ? dictRows(dictSearch(q), zukanHit).sp.slice(0, 4) : [];
      if (zs.length) html += listHtml(ZH, zs.map(function (x) { return zRow(x, { suffix: suf }); }).join(''));
      if (ds.length) html += listHtml(KH, ds.map(function (e) { var t = spTarget(e.n); t.nick = c.nick; t.mark = c.mark; return dRow(t, sci(GENUS + ' ' + e.n) + suf, byHtml(e)); }).join(''));
      box.innerHTML = html || (fq.length >= 2 ? '<p class="photo-pick__none">' + L('原種名が見つかりません', 'No species found') + '</p>' : '');
      sayCount(_st.rows.length + _st.drows.length);
      return;
    }
    var look = latin ? dictFind(q) : null, dr = dictRows(latin ? dictSearch(q) : null, zukanHit);
    var typed = latin && !exact ? typedOf(q) : null, zmain = zrows.filter(function (x) { return x.rank < 3; }), near = [];
    var abbr = !exact && isAbbr(q) && _st.abbrOk !== fq, lead = '', notice = '';
    if (typed) {
      // SPEC2 3-7: one row, the whole name; a 図鑑 name before one only in the species list
      _st.typed = typed;
      var tName = (typed.pending ? typed.pending.name : typed.name), tSub = [typed.e ? kindText(typed.e) : L('原種', 'Species'), tailSub(typed.nick, typed.mark)].filter(Boolean).join(L('・', ' · '));
      html += listHtml(typed.pending ? KH : ZH, '<li><button type="button" data-preg-typed><span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(tName) + tailOf(typed.nick, typed.mark)
        + '</span><span class="sheet-rows__d">' + tSub + '</span></span><span class="photo-pick__go">' + L('選ぶ', 'Choose') + '</span></button></li>');
      if (zmain.length) html += listHtml('', zmain.slice(0, 6).map(function (x) { return zRow(x); }).join(''));
    } else if (dr.exact === 'species') {
      // SPEC2 3-2 (mock 3): typed to the end — the list's name alone, the 図鑑's 「含む」 under it
      var e0 = dr.sp.filter(function (e) { return e.exact; })[0];
      html += listHtml(KH, dRow(spTarget(e0.n), sci(GENUS + ' ' + e0.n), byHtml(e0)));
      if (zmain.length) html += listHtml(ZH, zmain.slice(0, 6).map(function (x) { return zRow(x); }).join(''));
    } else {
      var sps = dr.sp.filter(function (e) { return !e.exact; }).slice(0, 4), more = dr.sp.length - sps.length + dr.spMore;
      if (zmain.length) html += listHtml(ZH, zmain.slice(0, sps.length || dr.hy.length ? 6 : 20).map(function (x) { return zRow(x); }).join(''));
      if (sps.length) html += listHtml(KH, sps.map(function (e) { return dRow(spTarget(e.n), sci(GENUS + ' ' + e.n), byHtml(e)); }).join(''), more > 0 ? esc(L('ほか ' + more + ' 件', more + ' more')) : '');
      // a named hybrid of the list (× hero): a 交配種, never a 原種
      if (dr.hy.length) html += listHtml(L('図鑑にまだない名前', 'Names not in the archive yet'), dr.hy.slice(0, 3).map(function (e) {
        return dRow({ pending: { name: GENUS + ' × ' + e.n, kind: 'other', dict: 'in' } }, '<i>' + GENUS + '</i> × <i>' + esc(e.n) + '</i>', esc(L('交配種', 'Hybrid')) + (e.f ? L('・', ' · ') + formulaHtml(e.f) : ''));
      }).join(''));
      // SPEC2 3-4: an old name (synonym) — the current one; one now in another genus is only said
      var syn = dr.syn.filter(function (x) { return x.exact || (!zmain.length && !sps.length); }).slice(0, 3), sh = '';
      syn.forEach(function (x) {
        var why = '<i>' + esc(x.n) + '</i>' + esc(L(' は古い名前（異名）です・原種', ' is an old name (synonym) · species'));
        if (x.hit) { if (!_st.rows.some(function (r) { return r.key === x.hit.key; })) sh += zRow(x.hit, { sub: why }); }
        else if (x.ep) sh += dRow(spTarget(x.ep), sci(x.to), why);
        else if (x.exact) notice = '<i>' + esc(x.n) + '</i>' + L(' は今は ', ' is now ') + sci(x.to) + L(' の名前です', '');
      });
      if (sh) html += listHtml(L('今の正しい名前', 'The current name'), sh);
      if (notice) html += '<p class="photo-pick__none">' + notice + '</p>';
      // SPEC2 3-3: nothing starts with it — the near spellings (the 図鑑's, then the list's)
      if (!zmain.length && !sps.length && !dr.hy.length && !sh) {
        zrows.filter(function (x) { return x.rank === 3; }).forEach(function (x) { if (near.length < 3) near.push(zRow(x)); });
        if (look && look.kind === 'maybe') look.suggest.forEach(function (n) {
          if (near.length >= 3) return;
          var hit = zukanHit(GENUS + ' ' + n);
          if (hit) { if (!_st.rows.some(function (r) { return r.key === hit.key; })) near.push(zRow(hit)); }
          else near.push(dRow(spTarget(n), sci(GENUS + ' ' + n), byHtml(dictFind(n) || {})));
        });
        if (near.length) html += listHtml(L('もしかして', 'Did you mean'), near.join(''));
      }
      // SPEC2 3-4: katakana — the 図鑑's other names found it already; the list's 原種 by their reading
      if (!latin && !exact) {
        var kn = dictOn() && window.aoSpeciesDict.kana ? window.aoSpeciesDict.kana(q, 3) : [], kr = '';
        kn.forEach(function (n) {
          var hit = zukanHit(GENUS + ' ' + n);
          if (hit) { if (!_st.rows.some(function (r) { return r.key === hit.key; })) kr += zRow(hit); }
          else kr += dRow(spTarget(n), sci(GENUS + ' ' + n), byHtml(dictFind(n) || {}));
        });
        if (kr) html += listHtml(L('もしかして', 'Did you mean'), kr, esc(L('ないときは、ラベルのアルファベットで打ってください', 'If it is not here, type it in the Latin alphabet, as on the label')));
        else html += '<p class="preg-warn preg-kana">' + L('新しい名前は、ラベルのアルファベットで打ってください', 'Type a new name in the Latin alphabet, as on the label') + '</p>';
      }
    }
    // 「KOS」 and nothing here is exactly it: most likely a short form, so the full name on the label is asked for first
    // (a name really written that way can still be added: 略していない名前です)
    if (abbr) {
      var ab = esc(stripGenus(q).replace(/^['"]+|['"]+$/g, '').trim());
      html += '<p class="preg-warn preg-abbr"><span>' + L('略さない名前で打ってください', 'Please type the full name, not "' + ab + '"') + '</span><button type="button" class="preg-link" id="preg-abbr-ok">' + L('略していません', 'It is the full name') + '</button></p>';
    }
    var cands = !!(_st.rows.length || _st.drows.length || notice || typed);
    // the names a new name can become (SPEC2 3-5・3-6・3-9; a cross or a seedling's mark goes to 自分の実生 as before)
    // SPEC2 3-4 (gap review 15): a name now in another genus (gloriosum) is that one line only, nothing to register
    if (latin && fq.length >= 2 && !exact && !abbr && (!typed || typed.more) && !notice && dr.exact !== 'species' && dr.exact !== 'hybrid') {
      var typedQ = esc(stripGenus(q)), named = false;
      if (_st.unauto !== fq && crossText(q, exactName)) {
        if (namedSeedText(q)) { html += namedRowsHtml(q); named = true; }
        // under a 図鑑 種 the row above takes its place: two rows, as before (owner 「入口が多くならない？」)
        else _st.nrows = typed ? boughtOptions(q).filter(function (o) { return o.k === 'seedway'; }) : boughtOptions(q);
      } else _st.nrows = newOptions(q, look || (dictOn() ? { kind: 'unknown' } : null), shownAs, spOfWord);
      // a cross (owner 12-20): its two rows are always in view, never folded under 「…を新しい名前で登録」
      var nr = _st.nrows, cross = !!nr.length && (nr[0].k === 'bought' || (!!typed && nr[0].k === 'seedway')), open = cross || !cands || nr.length < 2 || _st.newOpen === fq;
      if (!named && nr.length) {
        if (!cands) lead = nr[0].k === 'seedway' || cross ? '' : nr.some(function (o) { return o.k === 'sp'; }) ? '<b>' + esc(stripGenus(q)) + '</b>' + L(' は図鑑にも原種名の一覧（Kew）にもない名前です', ' is not in the archive or the list of species names (Kew)')
          : dictOn() ? L('図鑑にも原種の一覧にもない名前です', 'Not in the archive or the species list') : L('図鑑にまだない名前です', 'Not in the archive yet');
        var items = [];
        // more than one way and something above: folded into 「「mag」を新しい名前で登録」 until pressed (SPEC2 3-6)
        if (cands && nr.length > 1 && !cross) {
          var synKeep = dr.exact === 'synonym';
          items.push({ attr: 'data-preg-open aria-expanded="' + open + '" aria-controls="preg-new"', name: synKeep ? L('「' + typedQ + '」のまま登録', 'Keep "' + typedQ + '"') : L('「' + typedQ + '」を新しい名前で登録', 'Add "' + typedQ + '" as a new name'),
            sub: synKeep ? L('古い名前で登録するとき', 'To add it by the old name') : near.length ? L('ちがうとき', 'When it is none of these') : L('この中にないとき', 'Not in this list') });
        }
        if (open) nr.forEach(function (o, i) {
          // gap review 12-20 (6): it goes to 自分の実生, and says so (the owner may change where a cross goes later)
          // owner 12-20: a bought cross is the plant's own name (no 図鑑 entry); 自分で種をまいた株 goes on to 自分の実生
          items.push(o.k === 'bought' ? { attr: 'data-preg-make="' + i + '"', name: L(bareSci(o.name) + ' の名前で登録', 'Add as ' + bareSci(o.name)), sub: L('図鑑には入れません', 'Not added to the archive') }
            : o.k === 'seedway' && cross ? { attr: 'data-preg-make="' + i + '"', cls: 'preg-make__row--sub', name: L('自分で種をまいた株なら 自分の実生へ', 'Sown by you? To My seedling'), sub: L('母・父とつなげます', 'Linked to its mother and father') }
            : o.k === 'seedway' ? { attr: 'data-preg-make="' + i + '"', name: o.why === '×' ? L('自分の実生として追加（交配式）', 'Add as my seedling (a cross)') : L('自分の実生として追加', 'Add as my seedling'), sub: cands ? L('この中にないとき', 'Not in this list') : '' }
            : { attr: 'data-preg-make="' + i + '"', name: sci(o.name), sub: makeSub(o, cands, nr.length === 1) });
        });
        mk.innerHTML = (lead ? '<p class="photo-pick__none preg-make__lead">' + lead + '</p>' : '') + makeHtml(items);
      }
    }
    if (!html && !mk.innerHTML && fq && latin && !abbr) html = '<p class="photo-pick__none">' + L('図鑑にまだない名前です', 'Not in the archive yet') + '</p>';
    box.innerHTML = errHtml + html;
    sayCount(_st.rows.length + _st.drows.length + (_st.typed ? 1 : 0), notice && !_st.rows.length && !_st.drows.length ? notice.replace(/<[^>]+>/g, '') : '');
  }
  var _redrawT = 0;
  function redraw() { clearTimeout(_redrawT); _redrawT = setTimeout(function () { var d = host(); if (hostOpen() && _st && _st.step === 's1') { var y = d.scrollTop; draw(); d.scrollTop = y; } }, 40); }
  document.addEventListener('ao:thumbs', function () { window._thumbsReady = true; redraw(); });

  // a new name, a mark (self / S2 …) and 自分の実生 need your plants and the 実生 check (plants.seed_mark) read first:
  // wait for them, a few seconds at most, so that a quick tap does not make a name with no plant page. anyStep: the
  // tap was not in the list (自分の実生 from the 名札). A read that failed is said with 「もう一度」 (gap review 12-20 (9):
  // it used to send the name to the posting form or the old 実生 form)
  function whenPlants(fn, anyStep) {
    var st = _st;
    if (!st.plantsKnown && st.plantsRead) {
      var at = st.q, step = st.step, still = function () { return _st === st && hostOpen() && st.step === step && (anyStep || (st.q === at && st.step === 's1')); };
      var wait = setTimeout(function () { wait = null; st.plantsKnown = true; if (still()) whenPlants(fn, anyStep); }, 4000);
      st.plantsRead.then(function () { if (wait) { clearTimeout(wait); wait = null; if (still()) whenPlants(fn, anyStep); } });
      return;
    }
    if (st.loadErr || st.seedOk === false) { loadFailed(); return; }
    fn();
  }
  function loadFailed() {
    if (!_st) return;
    _st.loadErr = true;
    if (_st.step !== 's1') back();
    else draw();
    var r = document.querySelector('#preg-list [data-preg-retry]');
    if (r) { try { r.focus({ preventScroll: true }); } catch (e) { r.focus(); } }
  }
  function retryLoad() {
    if (!_st) return;
    _st.loadErr = false; _st.seedOk = undefined; _st.plantsKnown = false; _st.plantsRead = null;
    loadPlants(_st);
    draw();
    var q = $('preg-q'); if (q) { try { q.focus({ preventScroll: true }); } catch (e) { q.focus(); } }
  }
  // a cross or a seedling's mark typed under 名前のある株: to 自分の実生 with the text (plan B)
  function openNew(q) {
    _st.newRaw = stripGenus(q);
    _st.autoWhy = autoWhyOf(_st.newRaw);
    openSeedWay(_st.newRaw, true);
  }
  // a row that makes a name (SPEC2 3-5・3-6): the name as the row showed it. sp. "…" is a 原種's way of writing; for a
  // 交配種 the capitals are offered on the 名札 (displayFor's fix). A name this page has already: that one
  function makeChoose(o) {
    whenPlants(function () {
      if (o.k === 'seedway') { openNew(_st.q); return; }
      // a bought cross: the 自分の実生 way of saving, no parents (a 母・父 chosen on the other tab before is let go)
      if (o.k === 'bought') { if (window.aoPlants && window.aoPlants.seedParentsReset) window.aoPlants.seedParentsReset(); setTarget({ seedling: { name: o.name }, bought: true }); return; }
      var same = zukanHit(o.name);
      if (same) { setTarget({ name: same.accepted || same.name }); return; }
      var fix = o.k === 'other' && o.fix ? { name: o.fix.name, label: o.fix.label } : null;
      setTarget({ pending: { name: o.name, kind: o.k === 'other' ? 'other' : 'species', dict: o.dict || '' }, fix: fix });
    });
  }
  function drawNew() {
    // 自分の実生 (owner 12-20 「実生←交配式で管理しているもの」「自分の実生のメリットは親を紐付け出来ること」): 母・父 first
    // (optional, they fill the name), then one free field after a fixed 「Anthurium」, kept as written; no 図鑑 name
    var aw = _st.autoWhy === '×' ? L('× があるので「自分の実生」に移しました', 'There is a ×, so it is under "My seedling"')
      : L(esc(_st.autoWhy || 'self') + ' は実生の書き方なので「自分の実生」に移しました', esc(_st.autoWhy || 'self') + ' is how seedlings are written, so it is under "My seedling"');
    $('preg-s3').innerHTML = '<div class="preg-sdl">' + (_st.auto ? '<p class="preg-band"><span>' + aw + '</span><button type="button" class="preg-link" data-preg-unauto>' + L('戻す', 'Undo') + '</button></p>' : '')
      + '<div class="preg-par" id="preg-par"></div>'
      + '<div class="preg-seedf"><label class="form-label" for="preg-seed-name">' + L('名前', 'Name') + '</label>'
      + '<div class="preg-seedf__row"><i class="preg-seedf__g">' + GENUS + '</i><input type="text" id="preg-seed-name" class="form-input" maxlength="' + SEED_MAX + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-describedby="preg-seed-err" placeholder="forgetii × \'Titanium\'" value="' + esc(_st.seedText || '') + '"></div>'
      + '<div class="preg-sug" id="preg-seed-sug" role="group" aria-label="' + L('続きの候補', 'Suggestions') + '"></div>'
      + '<p class="preg-fixline" id="preg-seed-fix" aria-live="polite"></p>'
      + '<p class="preg-seedf__alt" id="preg-seed-alt"></p>'
      + '<p class="preg-opt__err" id="preg-seed-err" aria-live="polite">' + esc(seedErr(seedName(_st.seedText || '').error)) + '</p>'
      + '<div id="preg-seed-to" aria-live="polite"></div></div>'
      + '<p class="preg-sdl__foot">' + L('図鑑には載らず、自分の株に入ります', 'Not in the archive; it goes to your plants') + '</p></div>';
    _st.hintFor = null;
    if (window.aoPlants && window.aoPlants.mountSeedParents) window.aoPlants.mountSeedParents($('preg-par'), parentsChanged);
    seedAux();
  }
  // fix B (owner 12-20), SPEC2 3-7: 「'Ralph Lynam' self」 and the 図鑑 has no 'Ralph Lynam' — in the list: one line, then
  // 原種の個体名 (原種名を足す) and the 交配種 name it would be. A 'Ralph Lynam' already known here comes first
  function namedRowsHtml(raw) {
    var np = namedSeedParts(raw);
    _st.named = np;
    if (!np) return guideHtml(raw);
    var hy = shownAs("'" + np.nick + "'", 'other'), g = namedGuess(np.nick), mk = ' ' + esc(np.mark);
    _st.namedGuess = g;
    var rows = (g ? rowHtml('data-preg-named="guess"', sci(g.name + (g.nick ? " '" + g.nick + "'" : '')) + mk, esc(kindText(data()[g.name]))) : '')
      + rowHtml('data-preg-named="species"', L('原種の個体名', 'A species plant\'s own name'), L('例 ', 'e.g. ') + '<i>papillilaminum</i> \'' + esc(np.nick) + '\'' + mk, L('原種名を足す', 'Add the species'));
    var h = '<p class="photo-pick__none"><b>\'' + esc(np.nick) + '\'</b>' + L(' は図鑑にない名前です', ' is not in the archive') + '</p>' + listHtml('', rows);
    if (!hy.error) h += makeHtml([{ attr: 'data-preg-named="other"', name: sci(hy.name) + mk, sub: L('交配種の名前として登録', 'Add as a hybrid name') }]);
    return h;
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
    var e2 = p ? (data()[shown(p.cultivar_name)] || null) : null;
    return e2 && kabuAsk(e2) === 'nick' ? { name: shown(p.cultivar_name), nick: nick } : null;
  }
  function namedChoose(which) {
    var np = _st.named; if (!np) return;
    if (which === 'guess' && _st.namedGuess) { setTarget({ name: _st.namedGuess.name, nick: _st.namedGuess.nick, mark: np.mark }); return; }
    if (which === 'other') {
      var hy = shownAs("'" + np.nick + "'", 'other');
      if (hy.error) return;
      var same = zukanHit(hy.name);
      if (same) { setTarget({ name: same.accepted || same.name, nick: '', mark: np.mark }); return; }
      whenPlants(function () { setTarget({ pending: { name: hy.name, kind: 'other' }, mark: np.mark }); });
      return;
    }
    // 原種の個体名: the field asks for the 原種 only; the 原種 chosen comes with the 個体名 and 種から + the mark (pickName)
    back('');
    _st.carry = { nick: np.nick, mark: np.mark };
    draw();
  }
  // under the field while the 個体名 waits for its 原種 (SPEC2 3-7)
  function carryHtml() {
    var c = _st && _st.carry;
    return c ? '<p class="preg-band preg-carry"><span>' + L('<b>' + tailOf(c.nick, c.mark).trim() + '</b> を付けます', 'Adds <b>' + tailOf(c.nick, c.mark).trim() + '</b>') + '</span><button type="button" class="preg-link" data-preg-uncarry>' + L('やめる', 'Cancel') + '</button></p>' : '';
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
  // under the 自分の実生 field: the two ways the parents write it (母 × 父 | F1, self | F2, sib | 母 × 父) while the name is the
  // one the parents gave, and
  // 「母に自分の 'Galaxy' を選びますか？」 when the text starts with a 図鑑 name the person has a plant of (no 母 yet);
  // SPEC2 4-C: 「父に自分の magnificum を選びますか？」 for the name after ×, the same way (no 父 yet)
  function seedAux() {
    var ap = window.aoPlants, alt = $('preg-seed-alt'), inp = $('preg-seed-name');
    if (!ap || !inp) return;
    var w = ap.seedWays ? ap.seedWays() : null;
    // both in view, the one in use lit (SPEC 3-9); owner 12-20 「F1表記の優先度は低めです。実際は〇〇×△△がいい」: 母 × 父
    // first. The name each writes is in the field; the button says the way only
    var lab = { cross: L('母 × 父', 'Mother × father'), f1: 'F1', self: 'self', f2: 'F2', sib: 'sib' };
    if (alt) alt.innerHTML = w && inp.value.trim() === _st.parFill ? '<span class="preg-two" role="group" aria-label="' + L('名前の書き方', 'How the name is written') + '">'
      + w.ways.map(function (x) { var on = x.k === w.on; return '<button type="button"' + (on ? ' class="is-on"' : '') + ' aria-pressed="' + on + '" data-preg-way="' + x.k + '" title="' + esc(x.name) + '">' + lab[x.k] + '</button>'; }).join('') + '</span>' : '';
    var has = function (r) { return ap.seedHas ? ap.seedHas(r) : r === 'mother' && ap.seedHasMother && ap.seedHasMother(); };
    var mn = has('mother') ? '' : (headName(inp.value) || _st.motherHint || ''), fn = has('father') ? '' : tailName(inp.value), key = mn + '\n' + fn;
    if (key === _st.hintFor) return;
    _st.hintFor = key;
    var st = _st;
    var put = function (role, hn) {
      var at = function () { return document.querySelector(role === 'mother' ? '#preg-par [data-sdl-hint]' : '#preg-par [data-sdl-hint-f]') || (role === 'mother' ? $('preg-seed-to') : null); };
      var b0 = at(); if (b0) b0.innerHTML = '';
      if (!hn || !ap.seedOwnOf) return;
      ap.seedOwnOf(hn).then(function (list) {
        var box = at();
        if (_st !== st || st.hintFor !== key || !list.length || !box) return;
        box.innerHTML = '<p class="preg-band"><span>' + (role === 'mother' ? L('母に自分の ' + sci(stripGenus(hn)) + ' を選びますか？', 'Use your ' + sci(stripGenus(hn)) + ' as the mother?')
          : L('父に自分の ' + sci(stripGenus(hn)) + ' を選びますか？', 'Use your ' + sci(stripGenus(hn)) + ' as the father?'))
          + '</span><button type="button" class="preg-link" data-preg-' + role + '="' + esc(hn) + '">' + L('選ぶ', 'Choose') + '</button></p>';
      });
    };
    put('mother', mn);
    put('father', fn);
  }
  // the 図鑑 name after the last × of the 自分の実生 text (crystallinum × magnificum → Anthurium magnificum)
  function tailName(t) {
    var parts = stripGenus(t || '').split(/\s*[×✕✖]\s*|\s+[xX]\s+/);
    return parts.length > 1 ? headName(parts[parts.length - 1]) : '';
  }
  // SPEC2 4-A: what 続きの候補 draws from (read once a form): your plants' names, the 図鑑's, the species list's
  function seedSources() {
    if (_st.seedSrc) return _st.seedSrc;
    var ins = function (n) { var b = stripGenus(shown(n)); return b && !/[×✕]/.test(b) ? b : ''; };
    var mine = (_st.plants || []).filter(function (p) { return p.cultivar_id && p.status !== 'gone'; }).map(function (p) { return ins(p.cultivar_name); }).filter(Boolean);
    var zukan = index().filter(function (x) { return x.e._type !== 'seedling' && !x.accepted; }).map(function (x) { return ins(x.name); }).filter(Boolean);
    _st.seedSrc = { mine: mine, zukan: zukan, dict: function (p) { var r = dictSearch(p, 8); return r ? r.rows.filter(function (e) { return isSpKind(e.kind) && e.n.indexOf(' ') === -1; }).map(function (e) { return e.n; }) : []; } };
    return _st.seedSrc;
  }
  function seedSug() {
    var box = $('preg-seed-sug'), inp = $('preg-seed-name');
    if (!box || !inp) return;
    var r = _st.sug = seedSuggest(inp.value, inp.selectionStart, seedSources());
    box.innerHTML = r ? r.items.map(function (it, i) { return '<button type="button" data-preg-sug="' + i + '">' + bareSci(GENUS + ' ' + it.ins) + (it.mine ? '<small>' + L('自分の株', 'Mine') + '</small>' : '') + '</button>'; }).join('') : '';
  }
  // SPEC2 4-B: once typing pauses, one word the list spells differently (an old name is left as the label has it)
  function seedFixDraw() {
    var box = $('preg-seed-fix'), inp = $('preg-seed-name');
    if (!_st || !box || !inp || !_st.fromWay) return;
    var r = _st.fix1 = dictOn() ? seedFix(inp.value, function (w) {
      if (speciesEp(w) || exactName(GENUS + ' ' + w)) return true;
      var d = dictFind(w); return !!(d && d.kind !== 'maybe' && d.kind !== 'unknown');
    }, function (w) { var d = dictFind(w); return d && d.kind === 'maybe' ? d.suggest[0] : ''; }) : null;
    box.innerHTML = r ? '<span>' + L('もしかして ', 'Did you mean ') + '<b><i>' + esc(r.to) + '</i></b>' + L('？', '?') + '</span><button type="button" class="preg-link" data-preg-segfix>' + L('直す', 'Fix') + '</button>' : '';
  }
  // one word of the field replaced (a suggestion, a spelling); the caret after it
  function seedPut(start, end, text) {
    var inp = $('preg-seed-name');
    if (!inp) return;
    var v = inp.value, head = v.slice(0, start) + text, tail = v.slice(end);
    if (/ $/.test(text)) tail = tail.replace(/^\s+/, '');
    inp.value = head + tail;
    try { inp.focus({ preventScroll: true }); inp.setSelectionRange(head.length, head.length); } catch (e) { /* not focusable */ }
    seedInput(inp.value);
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
    seedSug();
    var fx = $('preg-seed-fix'); if (fx) fx.innerHTML = '';
    clearTimeout(_st.ft); _st.ft = setTimeout(seedFixDraw, 600);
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
    _st.newRaw = stripGenus(text || '');
    _st.seedText = _st.newRaw;
    _st.fromWay = true;
    _st.auto = !!auto;
    drawNew();
    show('s3');
    liveSeed();
    var f = $('preg-seed-name'); if (f && !auto) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
  }
  // 直す (「こう登録します」, plants.js): back to where the name was made — 自分の実生's field, or the list with what was typed
  function fixName() {
    var t = _st && _st.target;
    if (!t || !hostOpen()) return;
    if (t.seedling && !t.bought) { var sf = $('preg-seed-name'); if (sf) { sf.scrollIntoView({ block: 'center' }); try { sf.focus({ preventScroll: true }); } catch (e) { sf.focus(); } } return; }
    unsetTarget();
  }

    // ---------- the name chosen: shown as a chip in the one form, the photos stay (12-19 owner: no jump to a chooser) ----------
  function setTarget(t) {
    _st.target = t;
    if (typeof gtag === 'function') gtag('event', 'plant_register_choice', { kind: t.pending ? 'new' : t.seedling ? 'seedling' : t.plantId ? 'mine' : 'archive' });
    // a 図鑑 name or a new one starts a new plant page (your plants of that name are still listed to pick)
    window._aoPlantIntent = t.plantId ? null : { at: Date.now() };
    drawChip(t);
    show('chip');
    var name = t.pending ? t.pending.name : t.seedling ? t.seedling.name : t.name;
    // a 実生 from the 実生 entrance has no 図鑑 name; 'X' self typed in comes with 「この株は」 on self (plants.js)
    var opts = t.pending ? { pending: t.pending, mark: t.mark ? t.mark : null, nick: t.nick || '' } : t.seedling ? { seedling: true } : t.plantId ? { plantId: t.plantId, cultivarId: t.cultivarId, isPrivate: t.isPrivate } : t.mark || t.nick ? { mark: t.mark || null, nick: t.nick || '' } : null;
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName(name, opts);
    if (window.aoPlants && window.aoPlants.mountTag) window.aoPlants.mountTag();
    // gap review 12-20 (19): the reader (and the keyboard) are on the name chosen, not on 「変える」 (a heavy box there)
    var nm = $('preg-tag-name'); if (nm) { nm.setAttribute('tabindex', '-1'); try { nm.focus({ preventScroll: true }); } catch (e) { nm.focus(); } }
  }
  function newRowHtml(t, d) {
    return '<span class="preg-plus" aria-hidden="true">＋</span><span class="photo-pick__txt"><span class="sheet-rows__t">' + t + '</span>' + (d ? '<span class="sheet-rows__d">' + d + '</span>' : '') + '</span>';
  }
  // the 名札 (SPEC 3-7): the name (it follows 個体名・番号 and 種から's mark as they are typed: plants.js syncPreview), one
  // small line and 変える; 個体名・番号 under it (plants.js mountTag moves it in); 編集 has 「この株は？」 in its hem
  function drawChip(t) {
    var name = t.pending ? t.pending.name : t.seedling ? t.seedling.name : t.name, e = t.pending || t.seedling ? null : (data()[name] || data()[name + ' [Seedling]']);
    var sub = t.edit ? (t.loose ? L('実生', 'Seedling') : e ? L('図鑑の名前・', 'In the archive · ') + kindText(e) : '') : t.pending ? (t.pending.kind === 'species' && t.pending.dict === 'in' ? L('原種・図鑑にはまだページがありません', 'Species · no page in the archive yet') : L('新しい名前・運営が確かめます', 'A new name · the team checks it')) : t.bought ? L('交配の名前・図鑑には入れません', 'A cross · not added to the archive') : t.seedling ? L('実生', 'Seedling')
      : t.plantId ? (t.nickname ? t.nickname + L('・', ' · ') : '') + L('自分の株に写真を追加', 'Add photos to my plant') : L('図鑑の名前・', 'In the archive · ') + kindText(e);
    // 個体名 and the hem keep what was typed while the 名札 is drawn again
    if (window.aoPlants && window.aoPlants.parkTag) window.aoPlants.parkTag();
    $('preg-chip').innerHTML = '<div class="preg-tag"><div class="preg-tag__head"><div class="preg-tag__nm"><p class="preg-tag__name" id="preg-tag-name">' + sci(shown(name)) + '</p><p class="preg-tag__sub">' + esc(sub) + '</p></div>'
      // 編集: the name is the plant's own (no 変える)
      + (t.edit ? '' : '<button type="button" class="preg-link preg-chip__change" id="preg-chip-change" aria-label="' + L('名前を変える（いまは ', 'Change the name (now ') + esc(shown(name)) + L('）', ')') + '">' + L('変える', 'Change') + '</button>') + '</div>'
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
  // Esc on 自分の実生 goes back to the name, not out of the form (forms.js asks this first)
  function back(q) { if (_st.target) dropTarget(); _st.fromWay = false; _st.auto = false; if (q != null) $('preg-q').value = q; show('s1'); draw(); setTimeout(function () { $('preg-q').focus(); }, 0); }
  function stepBack() { if (_st && hostOpen() && _st.step === 's3') { back(); return true; } return false; }

  // 書き方の例 (owner 12-20; SPEC 3-3): 「書き方の例」 opens a white card of 4 rows, each opening on its own: the
  // example as typed (a green rule at its left), then two short sentences, the second on its own line
  function howtoHtml() {
    var row = function (t, ex, d) { return '<details class="preg-howto__case"><summary>' + t + '</summary><p><span class="preg-howto__ex">' + esc(ex) + '</span><br>' + d + '</p></details>'; };
    return '<details class="preg-howto" id="preg-howto"><summary>' + L('書き方の例', 'Examples') + '</summary><div class="preg-howto__list">'
      + row(L('原種の場合', 'A species'), 'crystallinum', L('原種名を打って選びます。<br>番号や個体名は、選んだあとの欄に。', 'Type the species and choose it.<br>A number or plant name goes in the box after.'))
      + row(L('交配種・Clone 名の場合', 'A hybrid or clone name'), 'Galaxy', L('名前だけ打ちます。<br>\' \' は自動で付きます。', 'Type the name only.<br>The \' \' are added for you.'))
      + row(L('名前のある株の実生（self など）', 'A seedling of a named plant (self …)'), "papillilaminum 'Ralph Lynam' self", L('ラベルのとおりに続けて打ちます。<br>self・S2 などは、名前の下に出ます。', 'Type it as on the label, all in one go.<br>self, S2 and so on are shown under the name.'))
      + row(L('NSE などの文字が付いている場合', 'With letters such as NSE'), "'Red Crystallinum' NSE", L('これもラベルのとおりに続けて打ちます。<br>NSE は、名前の下に出ます。', 'Type these as on the label too.<br>NSE is shown under the name.'))
      + row(L('同じ原種の株どうしの交配', 'A cross within one species'), "sp. antolakii 'Tezula' × 'RA10'", L('原種名から続けて打ちます。<br>その原種の実生として登録できます。', 'Start with the species.<br>It can be added as a seedling of that species.'))
      + row(L('交配式・名前のない実生', 'A cross, a seedling with no name'), "forgetii × 'Titanium'", L('「自分の実生」から入ります。<br>母・父を選ぶと「母 × 父」の名前が入ります。', 'Use "My seedling".<br>Choosing the mother and father fills in "mother × father".'))
      + row(L('交配式の実生の self・sib', 'Self or sib of a cross'), '(forgetii × magnificum) × self', L('( ) でくくって × self・× sib と続けます。<br>F2 なら forgetii × magnificum F2 とも書けます。', 'Put the cross in ( ), then × self or × sib.<br>forgetii × magnificum F2 works too.'))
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
      + '<input type="search" id="preg-q" aria-describedby="preg-q-d" aria-controls="preg-list preg-new" class="form-input preg-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="' + L('ラベルのとおりに（例 crystallinum）', 'As on the label (e.g. crystallinum)') + '">'
      + '<div id="preg-carry"></div>'
      + howtoHtml()
      + '<p class="pl-sr" id="preg-status" role="status" aria-live="polite"></p><div id="preg-list" class="photo-pick__list"></div>'
      + '<div id="preg-new"></div>'
      // the team's tools, folded (admin only; ＋投稿 opens this form in the new look, 12-19)
      + '<details class="preg-admin" id="preg-admin" hidden><summary><span class="preg-admin__lab" aria-hidden="true">' + L('運営', 'Admin') + '</span>' + L('運営だけの登録', 'Admin-only forms') + '</summary>'
      + '<p class="preg-admin__d">' + L('入れた名前を引き継いで開きます。この枠は運営にだけ見えています。', 'Opens with the name typed above. Only the admin sees this.') + '</p>'
      + '<button type="button" class="preg-link" id="preg-adm-new">' + L('図鑑に名前を登録（由来つきの入力）', 'Register a name with its origin') + '</button>'
      + '<button type="button" class="preg-link" id="preg-adm-ind">' + L('原種Clone（ネームド個体）を登録', 'Register a named species clone') + '</button>'
      + '<button type="button" class="preg-link" id="preg-adm-seed">' + L('実生を記録（前の入力ページ）', 'Record a seedling (the old form)') + '</button></details></div>'
      + '<div id="preg-s3" hidden></div><div id="preg-chip" hidden></div>';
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
      else if (e.target.closest('#preg-adm-seed')) leave(openSeedling);
    });
    $('preg-q').addEventListener('input', function () {
      // retyped under the 実生 form's self notice: back to the list
      if (_st && _st.step === 's3' && !_st.fromWay) { _st.auto = false; show('s1'); }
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
      // one row only: Enter chooses it (or opens the folded new names)
      var bs = document.querySelectorAll('#preg-list button[data-preg-pick], #preg-list button[data-preg-dict], #preg-list button[data-preg-typed], #preg-new button');
      if (bs.length === 1) bs[0].click();
    });
    dlg.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target : null;
      if (!t || !_st) return;
      var b;
      if ((b = t.closest('[data-preg-pick]'))) { var x = _st.rows[+b.getAttribute('data-preg-pick')]; if (x) pickName(x.accepted || x.name, x.accepted ? data()[x.accepted] : x.e); return; }
      if ((b = t.closest('[data-preg-dict]'))) { var dt = _st.drows[+b.getAttribute('data-preg-dict')]; if (dt) { _st.carry = null; whenPlants(function () { setTarget(dt); }); } return; }
      if (t.closest('[data-preg-typed]') && _st.typed) { var ty = _st.typed; whenPlants(function () { setTarget(ty.pending ? ty : { name: ty.name, nick: ty.nick, mark: ty.mark }); }); return; }
      if (t.closest('[data-preg-retry]')) { retryLoad(); return; }
      if ((b = t.closest('[data-preg-make]'))) { var mo = _st.nrows[+b.getAttribute('data-preg-make')]; if (mo) makeChoose(mo); return; }
      if (t.closest('[data-preg-open]')) { _st.newOpen = _st.newOpen === foldQ(_st.q) ? null : foldQ(_st.q); draw(); var op = document.querySelector('#preg-new [data-preg-open]'); if (op) op.focus(); return; }
      if ((b = t.closest('[data-preg-recent]'))) { var rc = _st.recent[+b.getAttribute('data-preg-recent')]; if (rc) pickName(rc.name, rc.e); return; }
      if ((b = t.closest('[data-preg-named]'))) { namedChoose(b.getAttribute('data-preg-named')); return; }
      if (t.closest('[data-preg-uncarry]')) { _st.carry = null; draw(); return; }
      if ((b = t.closest('[data-preg-sug]')) && _st.sug) { var it = _st.sug.items[+b.getAttribute('data-preg-sug')]; if (it) seedPut(_st.sug.start, _st.sug.end, it.ins + ' '); return; }
      if (t.closest('[data-preg-segfix]') && _st.fix1) { seedPut(_st.fix1.start, _st.fix1.end, _st.fix1.to); return; }
      if ((b = t.closest('[data-preg-father]')) && window.aoPlants && window.aoPlants.seedPickFather) { window.aoPlants.seedPickFather(b.getAttribute('data-preg-father')); return; }
      // gap review 12-20 (17): the 個体名, the mark and where the name was found come along
      if (t.closest('[data-preg-refix]') && _st.target && _st.target.fix) { var tf = _st.target; setTarget({ pending: { name: tf.fix.name, kind: tf.pending.kind, dict: tf.pending.dict || '' }, mark: tf.mark, nick: tf.nick || '' }); return; }
      // 戻す: back to the list with the text, taken as a name this time (a 交配種 named with ×)
      if (t.closest('[data-preg-unauto]')) { var ut = stripGenus(_st.seedText || _st.newRaw); _st.unauto = foldQ(ut); back(ut); return; }
      if (t.closest('#preg-way-plant')) { if (_st.step !== 's1' || _st.target) back(); return; }
      if (t.closest('#preg-chip-change')) { unsetTarget(); return; }
      if (t.closest('#preg-abbr-ok')) { _st.abbrOk = foldQ($('preg-q').value); draw(); var nb2 = document.querySelector('#preg-new button'); if (nb2) nb2.focus(); return; }
      if ((b = t.closest('[data-preg-mother]')) && window.aoPlants && window.aoPlants.seedPickMother) { window.aoPlants.seedPickMother(b.getAttribute('data-preg-mother')); return; }
      if ((b = t.closest('[data-preg-way]')) && window.aoPlants && window.aoPlants.seedSetWay) { if (!b.classList.contains('is-on')) { window.aoPlants.seedSetWay(b.getAttribute('data-preg-way')); parentsChanged(); } return; }
      var q0 = _st.q;
      if (t.closest('#preg-adm-new')) { leave(function () { adminNew(q0); }); return; }
      if (t.closest('#preg-adm-ind')) { leave(function () { adminIndividual(q0); }); return; }
      // 自分の実生 (plants.seed_mark, SQL 20261220120000): once your plants and the 実生 check are read
      if (t.closest('#preg-seed')) {
        if (_st.fromWay && _st.step === 's3') return;
        whenPlants(function () {
          if (_st.fromWay && _st.step === 's3') return;
          var keep = _st.target && _st.target.seedling && !_st.target.bought ? _st.seedText : stripGenus(_st.q || '');
          if (_st.target) dropTarget();
          openSeedWay(keep, false);
        }, true);
      }
    });
    return dlg;
  }
  // ---------- 運営: the full forms, with the typed name carried over where the form can take it ----------
  // 実生: on a plant page 「この名前を親に実生を記録」 (the parent filled in), as the old ＋投稿 did there; else the 実生 form
  function openSeedling() {
    // archive.js sends the 実生 links to 自分の実生 in the new look; this tap is the admin's way to the old form
    window._aoOldSeedForm = Date.now();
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
    if (epithetWord(s) && !/['"]/.test(s) && s === s.toLowerCase()) return { type: 'species', epithet: s.replace(/\s+(var|subsp)\.\s+.*$/, ''), infra: (s.match(/\s(?:var|subsp)\.\s+(\S+)$/) || [])[1] || '' };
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

  // own plants and the 実生 check (one read each time the sheet opens). Either failing: the sheet still finds names, and
  // a new name, a mark or 自分の実生 waits on 「読み込めませんでした。もう一度」 (whenPlants)
  function loadPlants(st) {
    var c = sb(), u = me();
    if (!c || !u) { st.loadErr = true; st.plantsKnown = true; return; }
    // whether a plant can have no 図鑑 name yet (plants.js seedCol): the 実生 entrance and 「この株は」's mark
    var sc = window.aoPlants && window.aoPlants.seedCol ? window.aoPlants.seedCol() : Promise.resolve(false);
    Promise.resolve(sc).then(function (ok) {
      if (_st !== st) return;
      st.seedOk = !!ok;
      if (!ok) { st.loadErr = true; redraw(); }
    }, function () { if (_st === st) { st.seedOk = false; st.loadErr = true; redraw(); } });
    st.plantsRead = Promise.all([c.rpc('list_plants', { p_cultivar_id: null, p_user_id: u.id, p_limit: 60 }), Promise.resolve(sc).catch(function () { return false; })]).then(function (rs) {
      var r = rs[0];
      if (_st === st) st.seedOk = !!rs[1];
      st.plantsKnown = true;
      if (_st !== st) return;
      if (!r || r.error) { st.loadErr = true; redraw(); return; }
      // owner 12-20: only the genera the site shows (genera.is_visible; Anthurium for now), as the profile does
      st.plants = Array.isArray(r.data) ? r.data.filter(function (p) { return p.mine !== false && (!p.user_id || p.user_id === u.id) && genusShown(p.cultivar_name); }) : [];
      if (!st.seedOk) st.loadErr = true;
      redraw();
    }, function () { st.plantsKnown = true; if (_st === st) { st.loadErr = true; redraw(); } });
  }
  // o (all optional): q — the name to start on (a 図鑑 page's); seed — open on 自分の実生 (a 実生 way in, owner 12-20);
  // mother — a 図鑑 name that becomes the 母 when it is one of the person's own plants. Logged out: the login sheet,
  // and this again after the sign-in (app-core.js resumeLoginIntent 'plant-add')
  function open(o) {
    o = o || {};
    if (o.edit) { openEdit(o.edit); return; }
    if (window.requireLogin && !window.requireLogin({ a: 'plant-add', q: o.q || '', seed: !!o.seed, mother: o.mother || '', name: o.name || '', path: location.pathname })) return;
    var dlg = build();
    if (!dlg || !window.openPhotoSheet || !window.aoPhotoSheet) return;
    _st = { q: '', rows: [], drows: [], nrows: [], plants: [], step: '', t0: Date.now() };
    dictLoad();
    if (window.aoPlants && window.aoPlants.seedParentsReset) window.aoPlants.seedParentsReset();
    loadPlants(_st);
    // ＋投稿 on a plant page starts on that page's name (archive.js oneEntrance); otherwise the last name typed
    var pre = window._aoRegPrefill; window._aoRegPrefill = null;
    if (pre && pre.q && Date.now() - pre.at < 30000) _st.preQ = stripGenus(pre.q);
    if (o.q) _st.preQ = stripGenus(o.q);
    if (o.name && !o.q) _st.preQ = stripGenus(shown(o.name));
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
    if (o.seed) startSeed(o.mother || '');
    // photos already picked (a sheet that had them, 12-21): into the form, before the name
    if (o.files && o.files.length && window.aoPhotoSheet.addFiles) window.aoPhotoSheet.addFiles(o.files);
    // the 図鑑's own 株を追加 (owner 12-21): its name chosen at once — the 名札 with 「変える」, not the list
    var t = o.name && !o.seed ? pageNamePick(index(), o.name) : null;
    if (t) whenPlants(function () { setTarget(t); });
  }
  // 編集 (owner 12-21 「株を追加と編集は同じフォーム」): the same form, the 名札 fixed (no 変える); plants.js prepareEdit fills
  // in the rest from the plant (a plant page's own, so the person is signed in)
  function openEdit(p) {
    var dlg = build();
    if (!dlg || !window.openPhotoSheet || !window.aoPhotoSheet) return;
    _st = { q: '', rows: [], drows: [], nrows: [], plants: [], step: '', t0: Date.now(), edit: true };
    var adm = $('preg-admin'); if (adm) { adm.hidden = true; adm.open = false; }
    window._aoPlantIntent = null;
    window.openPhotoSheet('', [], { register: true, edit: true });
    _st.target = { name: shown(p.cultivar_name || ''), edit: true, loose: !p.cultivar_id };
    drawChip(_st.target);
    show('chip');
    if (window.aoPlants && window.aoPlants.prepareEdit) window.aoPlants.prepareEdit(p);
    var h = host(); if (h) h.scrollTop = 0;
  }
  // the one 図鑑 name that is exactly this page's (pure: tests): its accepted name when it is a synonym; null when
  // there is none or more than one, or it is a seedling record
  function pageNamePick(idx, name) {
    var n = shown(name);
    var hits = (idx || []).filter(function (x) { return (x.key === name || x.name === n) && x.e && x.e._type !== 'seedling'; });
    return hits.length === 1 ? { name: hits[0].accepted || hits[0].name } : null;
  }
  // 自分の実生 at once (as its tab does, once your plants and the 実生 check are read)
  function startSeed(mother) {
    whenPlants(function () {
      if (_st.fromWay && _st.step === 's3') return;
      openSeedWay('', false);
      if (mother) seedMother(mother);
    }, true);
  }
  // the page's name as the 母: one plant of that name is chosen; several are offered (「母に自分の … を選びますか？」);
  // none, or another person's: nothing (the person chooses)
  function seedMother(name) {
    var ap = window.aoPlants, st = _st;
    if (!ap || !ap.seedOwnOf) return;
    ap.seedOwnOf(name).then(function (list) {
      if (_st !== st || !st.fromWay || st.step !== 's3' || (ap.seedHas && ap.seedHas('mother')) || !list.length) return;
      if (list.length === 1 && ap.seedPickMother) { ap.seedPickMother(name); return; }
      st.motherHint = name; st.hintFor = null; seedAux();
    });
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
    _displayFor: displayFor, _selfParent: selfParent, _crossOf: crossOf, _epithetWord: epithetWord,
    _isAbbr: isAbbr, _saveDraft: saveDraft, _readDraft: readDraft, _contributeSeed: contributeSeed, _seedName: seedName, _seedRedirect: seedRedirectAny, _crossUnder: crossUnder, _lettersUnder: lettersUnder, _namedSeedText: namedSeedText, _crossText: crossText, _autoWhy: autoWhyOf, _namedSeedParts: namedSeedParts, _splitTyped: splitTyped, _newOptions: newOptions, _dictRows: dictRows, _seedSuggest: seedSuggest, _seedFix: seedFix, _seedWordAt: seedWordAt,
    // tests/gap-1220.test.js: the list drawn for a typed name (a stub document there)
    _boughtOptions: boughtOptions,
    _pageNamePick: pageNamePick,
    _drawFor: function (q, st, dictOk) {
      _st = Object.assign({ q: '', rows: [], drows: [], nrows: [], plants: [], step: 's1', t0: 0 }, st || {});
      _dictState = dictOk ? 'ok' : '';
      $('preg-q').value = q;
      draw();
      return { list: $('preg-list').innerHTML, make: $('preg-new').innerHTML, nrows: _st.nrows, typed: _st.typed };
    },
    // plants.js asks it which names get 「この株は？」, and with which answers
    kabuAsk: kabuAsk
  };
})();
