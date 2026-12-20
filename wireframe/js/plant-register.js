/* ============================================================
   自分の株を登録 (12-19, Yuta: 「入力の形も簡単尚且つしっかり全体の図鑑に既存の同じ種があれば紐づける形で、なければ新規として
   作成。時間をかけて全体図鑑を構築。ユーザーは自分の株の投稿だけに集中できる形。」 / 「原種orそれ以外で良くなったのでは？」)
   One sheet, new look + admin only during the trial (window.aoNewUi). photo-pick.js hands over to it; for everyone
   else nothing here draws, and 写真を追加 stays as it was.

   1. どの植物ですか: one search box. From the first letter: your own plants, then the 図鑑's names (exact → starts
      with → contains → a letter or two off). The typed name is made plain first (「A.」「Anth.」「Anthurium」, quote
      marks, × / x, width, case, spaces, kana); other names (aliases) and synonyms count, a synonym leads to its
      current name.
   2. これですか？: a new name that is close to one here (or to the GBIF spelling of a species) is asked about once.
   3. a new name only: how the 図鑑 will show it, and one question: 原種 or それ以外. Nothing else is asked; the kind
      and the origin are for the team (needs_kind, the admin screen), and no record text is written.
   4. all of it in ONE form (12-19 夜, Yuta: 「投稿のUIの中で種名などを書いてそこにこれですか？…写真も追加後にちゃんと登録の
      ページに戻る…写真を選択後に取り消す方法もない」): this part sits inside the photo sheet (forms.js openPhotoSheet
      register mode + plants.js). A chosen name becomes a chip (「変える」 keeps the photos); ＋ 写真を追加 and × are in the
      same form; nickname, 公開/自分だけ for a 実生 only. Nothing is sent and no name is made before 株のページを作る /
      追加する (register_plant for a new name), and that button waits for a name and a photo.
   Unnamed seedlings (自分で種をまいた株) keep their own way (the 実生 form with parents from your plants).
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
  var SMALL = /^(?:of|the|and|de|del|la|le|von|van|du|da)$/;
  function displayFor(raw, kind, isSpecies) {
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
  function shownAs(raw, k) { return displayFor(raw, k, speciesEp); }
  function selfParent(raw) {
    var s = stripGenusX(raw || ''), cps = crossOf(s);
    var p = cps && fold(cps[0]) === fold(cps[1]) ? cps[0] : s.replace(/[()]/g, ' ').replace(/\s*(?:[x×]\s*)?self(?:ing|ed)?(?:[^a-z].*)?$/i, '').trim();
    if (!p) return '';
    var ep = speciesEp(p.replace(/^['"]+|['"]+$/g, ''));
    if (ep) return ep;
    var d = displayFor(p, 'other');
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
    return '<li><button type="button" data-preg-' + (act || 'pick') + '="' + i + '">' + markHtml('zukan')
      + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(x.name) + '</span><span class="sheet-rows__d">' + esc(sub.filter(Boolean).join(L('・', ' · '))) + '</span></span>'
      + '<span class="photo-pick__go">' + (act === 'yes' ? L('これです', 'This one') : L('選ぶ', 'Choose')) + '</span></button></li>';
  }
  // owner 12-19: no photos in the rows (a photo made a row look like someone else's page); black 図鑑 / green 株 instead
  function markHtml(k) {
    return '<span class="preg-mark" aria-hidden="true">' + (k === 'kabu' ? '<span class="pl-kabu">' + L('株', 'Plant') + '</span>' : k === 'new' ? '<span class="preg-newmark">' + L('新', 'New') + '</span>' : '<span class="pl-zukan">' + L('図鑑', 'Archive') + '</span>') + '</span>';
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
    var admF = $('preg-admin'); if (admF) admF.classList.toggle('d-none', step !== 's1');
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
    if (!fq && !plants.length) html = '<p class="photo-pick__none">' + L('ラベルの名前をそのまま入れてください。図鑑にあればつながり、なければ新しい名前として記録できます。', 'Type the name, as on the label, to find it in the archive.') + '</p>';
    if (fq && !plants.length && !_st.rows.length) html = '<p class="photo-pick__none">' + L('「' + esc(q.trim()) + '」は図鑑にまだありません。', '"' + esc(q.trim()) + '" is not in the archive yet.') + '</p>';
    // a new name is written in the Latin alphabet: katakana finds names, but cannot become one
    if (fq && !latin && !_st.rows.some(function (x) { return x.rank === 0; })) html += '<p class="photo-pick__none preg-kana">' + L('図鑑にない名前は、ラベルにあるアルファベットの名前で入れると新しく登録できます（例: crystallinum）。', 'To add a name that is not in the archive, type it in the Latin alphabet, as on the label (e.g. crystallinum).') + '</p>';
    // 「KOS」 and nothing here is exactly it: most likely a short form, so the full name on the label is asked for first
    // (a name really written that way can still be added: 略していない名前です)
    var exact = _st.rows.some(function (x) { return x.rank === 0; });
    var abbr = !exact && isAbbr(q) && _st.abbrOk !== fq;
    if (abbr) {
      var ab = esc(stripGenus(q).replace(/^['"]+|['"]+$/g, '').trim());
      html += '<div class="preg-abbr"><p class="photo-pick__none">' + L('「' + ab + '」は略した名前かもしれません。図鑑の名前は略さずに載せます。ラベルにある略さない名前で入れてください。', '"' + ab + '" may be a short form. Names in the archive are written in full. Please type the full name as on the label.') + '</p>'
        + '<p class="preg-seed"><button type="button" class="preg-link" id="preg-abbr-ok">' + L('略していない、この名前です', 'This is the full name') + '</button></p></div>';
    }
    box.innerHTML = html;
    sayCount(fq ? plants.length + _st.rows.length : -1);
    // the new-name button: whenever a name is typed and nothing is exactly it
    var nb = $('preg-new');
    nb.classList.toggle('d-none', fq.length < 2 || !latin || exact || abbr);
    nb.disabled = false; nb.removeAttribute('aria-busy');
    nb.innerHTML = newRowHtml(L('「' + esc(stripGenus(q)) + '」を新しい名前で記録', 'Record "' + esc(stripGenus(q)) + '" as a new name'), L('図鑑にまだない名前のとき', 'When the name is not in the archive yet'));
    var nh = $('preg-new-h'); if (nh) nh.classList.toggle('d-none', nb.classList.contains('d-none') || !(_st.rows.length || plants.length));
    // a species epithet with nothing exact here: ask GBIF in the background, for 「これですか？」 and the 原種 hint
    var w = gbifWord(q);
    clearTimeout(_st.gt);
    if (w && !exact) _st.gt = setTimeout(function () { gbif(w); }, 600);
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
    var near = nearFor(q);
    var w = gbifWord(q);
    var nb = $('preg-new');
    var go = function (g) {
      // only the last press counts, and only while the sheet is still on this name (not closed, retyped or a row
      // chosen meanwhile)
      if (_st !== st || st.seq !== my || st.q !== q || st.step !== 's1' || !hostOpen()) return;
      nb.disabled = false; nb.removeAttribute('aria-busy');
      _st.gbifRes = g || null;
      var extra = [];
      if (g && (g.status === 'fuzzy' || g.status === 'synonym')) {
        var want = g.status === 'synonym' ? g.accepted : g.name;
        var hit = searchIndex(index(), want, 3).filter(function (x) { return x.rank === 0; })[0];
        if (hit && !near.some(function (x) { return x.key === hit.key; })) near.unshift(hit);
        if (!hit && fold(stripGenus(want)) !== foldQ(q)) extra.push({ gbif: stripGenus(want), why: g.status });
      }
      _st.near = near.slice(0, 3); _st.extra = extra;
      if (!_st.near.length && !extra.length) { openNew(q, g); return; }
      drawNear(q);
      show('s2');
    };
    if (!w) { go(null); return; }
    nb.disabled = true; nb.setAttribute('aria-busy', 'true');
    nb.textContent = L('名前を確かめています…', 'Checking the name…');
    // GBIF answers in time, or the question goes on without it (2.5 s)
    var late = setTimeout(function () { late = null; go(null); }, 2500);
    gbif(w).then(function (g) { if (late) { clearTimeout(late); late = null; go(g); } });
  }
  function drawNear(q) {
    var html = '<p class="preg-q">' + L('もしかして、これですか？', 'Did you mean this?') + '</p>'
      + '<p class="photo-pick__lead">' + L('「' + esc(stripGenus(q)) + '」に近い名前が図鑑にあります。同じ植物なら、その名前に記録すると図鑑で1つにまとまります。', 'A name close to "' + esc(stripGenus(q)) + '" is in the archive. If it is the same plant, recording under that name keeps the archive in one place.') + '</p>'
      + (_st.near.length ? '<ul class="sheet-rows photo-pick__rows">' + _st.near.map(function (x, i) { return nameRow(x, i, 'yes'); }).join('') + '</ul>' : '')
      + _st.extra.map(function (x, i) {
        return '<ul class="sheet-rows photo-pick__rows"><li><button type="button" data-preg-gbif="' + i + '"><span class="photo-pick__thumb"><span>GBIF</span></span><span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(GENUS + ' ' + x.gbif) + '</span><span class="sheet-rows__d">'
          + esc(x.why === 'synonym' ? L('今の学名（学名の一覧 GBIF）・図鑑にはまだありません', 'Current name (GBIF list) · not in the archive yet') : L('学名の一覧（GBIF）の綴り・図鑑にはまだありません', 'Spelling in the GBIF list · not in the archive yet'))
          + '</span></span><span class="photo-pick__go">' + L('これです', 'This one') + '</span></button></li></ul>';
      }).join('')
      // linking is what keeps the 図鑑 in one place, so the new name is the quieter button
      + '<button type="button" class="preg-new preg-newrow" id="preg-not">' + newRowHtml(L('ちがう・新しい名前で記録', 'No, record a new name'), L('図鑑にまだない名前のとき', 'When the name is not in the archive yet')) + '</button>'
      + '<p class="preg-seed"><button type="button" class="preg-link" id="preg-back2">' + L('名前を入れ直す', 'Change the name') + '</button></p>';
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
    if (!_st.kind && /[A-Za-z]/.test(_st.newRaw)) {
      var ok = ['species', 'other'].filter(function (k) { return !shownAs(_st.newRaw, k).error; });
      if (ok.length === 1) _st.kind = ok[0];
    }
    _st.fixed = {};
    _st.gbifRes = g || _st.gbifRes || null;
    drawNew();
    show('s3');
  }
  function drawNew() {
    var raw = _st.newRaw, g = _st.gbifRes;
    var latin = /[A-Za-z]/.test(raw);
    var opt = function (k, title, ex) {
      var d = shownAs(_st.fixed[k] || raw, k);
      var on = _st.kind === k;
      // the kind this name cannot be: one quiet line, not a choice with an error (Fable 12-19)
      if (d.error === 'self') return '';   // said once above the choices
      if (d.error) return '<p class="preg-opt-no">' + esc(d.error === 'species_marks' ? L('原種にはできません（\' \' や × の付いた名前のため）', 'Not a species (the name has quotes or ×)')
        : d.error === 'species_form' ? L('原種の学名は小文字の1語です（例: crystallinum）', 'A species name is one lower-case word (e.g. crystallinum)') : L('この形では登録できません', 'This can\'t be registered as it is')) + '</p>';
      var prev = d.error ? '<span class="preg-opt__err">' + esc(d.error === 'species_marks' ? L('\' \' や × の付いた名前は「それ以外」です', 'A name with quotes or × is "Other"')
        : d.error === 'species_form' ? L('原種の学名は小文字の1語です（例: crystallinum）', 'A species name is one lower-case word (e.g. crystallinum)') : L('この形では登録できません', 'This can\'t be registered as it is')) + '</span>'
        : '<span class="preg-opt__as">' + L('図鑑では ', 'Shown as ') + '<b class="preg-opt__name">' + sci(d.name) + '</b></span>';
      var hint = k === 'species' && g && g.status === 'exact' && fold(g.name) === fold(raw) ? '<span class="preg-opt__hint">' + L('学名の一覧（GBIF）に載っている名前です', 'This name is in the GBIF list of scientific names') + '</span>' : '';
      return '<button type="button" class="preg-opt' + (on ? ' is-on' : '') + '" data-preg-kind="' + k + '" aria-pressed="' + on + '"' + (d.error ? ' disabled' : '') + '>'
        + '<span class="preg-opt__dot" aria-hidden="true"></span><span class="preg-opt__txt"><b>' + title + '</b><small>' + ex + '</small>' + prev + hint + '</span></button>'
        + (on && d.fix ? '<p class="preg-fix">' + L('もしかして ', 'Maybe ') + '<b>' + sci(d.fix.name) + '</b> <button type="button" class="preg-link" data-preg-fix="' + k + '">' + esc(d.fix.label) + '</button></p>' : '');
    };
    var html = '<p class="preg-q">' + L('「' + esc(raw) + '」は図鑑にまだありません', '"' + esc(raw) + '" is not in the archive yet') + '</p>'
      + '<p class="photo-pick__lead">' + L('新しい名前として記録します。どちらの名前ですか？', 'It will be recorded as a new name. Which kind of name is it?') + '</p>';
    if (latin && shownAs(raw, 'other').error === 'self') {
      html = '<p class="preg-q">' + L('self は名前には入れません', 'self is not part of a name') + '</p>'
        + '<p class="preg-warn">' + L('self（同じ株の花粉で受粉）の株は、実生として追加します。名前は「' + esc((_st.selfParent = selfParent(raw)) || '○○') + ' self」になり、図鑑の一覧ではなく実生記録に並びます。ほかの人がまいた実生なら、作出者の欄にその人の名前を入れてください。', 'A self (its own pollen) is added as a seedling, named "' + esc(_st.selfParent || '...') + ' self". It is listed under seedlings, not in the archive lists. If someone else sowed it, put their name as the breeder.') + '</p>'
        + '<div class="preg-actions">' + (_st.selfParent ? '<button type="button" class="btn btn--primary preg-btn" id="preg-selfseed">' + L('実生として追加（母 ' + esc(_st.selfParent) + '・父 self）', 'Add as a seedling (' + esc(_st.selfParent) + ' × self)') + '</button>' : '')
        + '<button type="button" class="btn btn--secondary preg-btn" id="preg-back3">' + L('名前を直す', 'Fix the name') + '</button></div>';
      $('preg-s3').innerHTML = html;
      return;
    }
    if (!latin) {
      html += '<p class="preg-warn">' + L('図鑑の名前はアルファベットで載せます。ラベルにある名前をアルファベットで入れてください（例: crystallinum）。', 'Names in the archive are written in the Latin alphabet. Please type the name as on the label (e.g. crystallinum).') + '</p>'
        + '<div class="preg-actions"><button type="button" class="btn btn--secondary preg-btn" id="preg-back3">' + L('名前を直す', 'Fix the name') + '</button></div>';
      $('preg-s3').innerHTML = html;
      return;
    }
    html += '<div class="preg-opts" role="group" aria-label="' + L('名前の区分', 'Kind of name') + '">'
      + opt('species', L('原種（野生の種の学名）', 'Species (a wild species\' scientific name)'), L('例: Anthurium ○○ の ○○（小文字の1語）。aff.・cf.・sp. の付いた名前も原種です', 'One lower-case word after Anthurium. Names with aff., cf. or sp. are species too'))
      + opt('other', L('それ以外（交配・名前の付いた株・わからない）', 'Other (a cross, a named plant, or not sure)'), L('例: \'○○\'、○○ × ○○', 'e.g. a name in quotes, or A × B'))
      + '</div>'
      + '<p class="form-hint preg-note">' + L('わからないときは「それ以外」で大丈夫です。細かい区分と由来は運営が確かめます。', 'Not sure? Choose "Other". The team checks the finer kind and the origin.') + '</p>'
      + '<div class="preg-actions"><button type="button" class="btn btn--secondary preg-btn" id="preg-back3">' + L('戻る', 'Back') + '</button>'
      + '<button type="button" class="btn btn--primary preg-btn" id="preg-photos"' + (_st.kind && !shownAs(_st.fixed[_st.kind] || raw, _st.kind).error ? '' : ' disabled') + '>' + L('この名前にする', 'Use this name') + '</button></div>';
    $('preg-s3').innerHTML = html;
  }

  // ---------- the name chosen: shown as a chip in the one form, the photos stay (12-19 owner: no jump to a chooser) ----------
  function setTarget(t) {
    _st.seq++;   // a 「これですか？」 still on its way is not wanted any more
    _st.target = t;
    if (typeof gtag === 'function') gtag('event', 'plant_register_choice', { kind: t.pending ? 'new' : t.plantId ? 'mine' : 'archive' });
    // a 図鑑 name or a new one starts a new plant page (your plants of that name are still listed to pick)
    window._aoPlantIntent = t.plantId ? null : { at: Date.now() };
    drawChip(t);
    show('chip');
    var name = t.pending ? t.pending.name : t.name;
    var opts = t.pending ? { pending: t.pending } : t.plantId ? { plantId: t.plantId, cultivarId: t.cultivarId, isPrivate: t.isPrivate } : null;
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName(name, opts);
    var ch = $('preg-chip-change'); if (ch) { try { ch.focus({ preventScroll: true }); } catch (e) { ch.focus(); } }
  }
  function newRowHtml(t, d) {
    return markHtml('new') + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + t + '</span><span class="sheet-rows__d">' + d + '</span></span>';
  }
  function drawChip(t) {
    var name = t.pending ? t.pending.name : t.name, e = t.pending ? null : (data()[name] || data()[name + ' [Seedling]']);
    var sub = t.pending ? L('図鑑にまだない名前', 'Not in the archive yet')
      : t.plantId ? (t.nickname ? t.nickname + L('・', ' · ') : '') + L('自分の株に写真を追加', 'Add photos to my plant') : kindText(e);
    var thumb = markHtml(t.plantId ? 'kabu' : t.pending ? 'new' : 'zukan');
    $('preg-chip').innerHTML = '<p class="preg-q">' + L('① 名前', '1. Name') + '</p><div class="preg-chip">' + thumb
      + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(shown(name)) + '</span><span class="sheet-rows__d">' + esc(sub) + '</span></span>'
      + '<button type="button" class="preg-link preg-chip__change" id="preg-chip-change" aria-label="' + L('名前を変える（いまは ', 'Change the name (now ') + esc(shown(name)) + L('）', ')') + '">' + L('変える', 'Change') + '</button></div>'
      // a new name is explained once, here (Fable 12-19)
      + (t.pending ? '<p class="preg-newnote">' + L('株を追加すると、この名前が図鑑にも載ります。区分と由来は運営が確かめ、それまで図鑑では「区分の確認待ち」と出ます。', 'When you add the plant, this name is added to the archive too. The team checks its kind and origin; until then the archive shows "Kind not checked yet".') + '</p>' : '');
  }
  // 「変える」: back to the name search with what was typed; the photos and what was written below stay
  function unsetTarget() {
    _st.target = null;
    window._aoPlantIntent = null;
    if (window.aoPhotoSheet) window.aoPhotoSheet.setName('', null);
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
  function back() { show('s1'); draw(); setTimeout(function () { $('preg-q').focus(); }, 0); }
  function stepBack() { if (_st && hostOpen() && (_st.step === 's2' || _st.step === 's3')) { back(); return true; } return false; }

  function build() {
    if ($('plant-reg')) return $('plant-reg');
    var h = host();
    if (!h) return null;
    var dlg = document.createElement('div');
    dlg.id = 'plant-reg'; dlg.className = 'photo-pick preg'; dlg.hidden = true;
    dlg.innerHTML = '<p class="preg-lead">' + L('名前と写真だけで、あなたの株のページができます。', 'A name and a photo are all your plant page needs.') + '</p>'
      // owner 12-20 「実生がせんたくできなくなった」: the two ways in are a choice at the top, not a small link at the end
      + '<div class="preg-way" role="group" aria-label="' + L('何を追加するか', 'What to add') + '">'
      +   '<button type="button" class="preg-way__b is-on" aria-pressed="true" id="preg-way-plant">' + L('自分の株', 'My plant') + '<small>' + L('名前のある株', 'A named plant') + '</small></button>'
      +   '<button type="button" class="preg-way__b" aria-pressed="false" id="preg-seed">' + L('実生', 'Seedling') + '<small>' + L('自分で種をまいた株', 'Grown from your own seed') + '</small></button></div>'
      + '<div id="preg-s1"><p class="preg-q" id="preg-q-l">' + L('① 名前', '1. Name') + '</p>'
      + '<input type="search" id="preg-q" aria-labelledby="preg-q-l" aria-controls="preg-list" class="form-input preg-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="' + L('名前で探す（例: crystallinum、クリスタ）', 'Search a name (e.g. crystallinum)') + '">'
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
    $('preg-q').addEventListener('input', draw);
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
      if ((b = t.closest('[data-preg-pick]'))) { var x = _st.rows[+b.getAttribute('data-preg-pick')]; if (x) setTarget({ name: x.accepted || x.name }); return; }
      if ((b = t.closest('[data-preg-yes]'))) { var y = _st.near[+b.getAttribute('data-preg-yes')]; if (y) setTarget({ name: y.accepted || y.name }); return; }
      if ((b = t.closest('[data-preg-gbif]'))) { var gx = _st.extra[+b.getAttribute('data-preg-gbif')]; if (gx) openNew(gx.gbif, { status: 'exact', name: gx.gbif }, 'species'); return; }
      if ((b = t.closest('[data-preg-kind]'))) { _st.kind = b.getAttribute('data-preg-kind'); drawNew(); var kb = document.querySelector('#preg-s3 [data-preg-kind="' + _st.kind + '"]'); if (kb) kb.focus({ preventScroll: true }); return; }
      if ((b = t.closest('[data-preg-fix]'))) {
        var k = b.getAttribute('data-preg-fix'), d = shownAs(_st.fixed[k] || _st.newRaw, k);
        if (d.fix) _st.fixed[k] = d.fix.body;
        drawNew(); var pb = $('preg-photos'); if (pb) pb.focus({ preventScroll: true }); return;
      }
      if (t.closest('#preg-way-plant')) { if (_st.step !== 's1') back(); return; }
      if (t.closest('#preg-chip-change')) { unsetTarget(); return; }
      if (t.closest('#preg-abbr-ok')) { _st.abbrOk = foldQ($('preg-q').value); draw(); var nb2 = $('preg-new'); if (nb2 && !nb2.classList.contains('d-none')) nb2.focus(); return; }
      if (t.closest('#preg-new')) { startNew(); return; }
      if (t.closest('#preg-not')) { openNew(_st.q, _st.gbifRes); return; }
      if (t.closest('#preg-back2') || t.closest('#preg-back3')) { back(); return; }
      if (t.closest('#preg-photos')) {
        var dn = shownAs(_st.fixed[_st.kind] || _st.newRaw, _st.kind);
        if (!_st.kind || dn.error) return;
        // the name this page shows already (typed again in another way): that one, not a second row
        var same = searchIndex(index(), dn.name, 3).filter(function (r) { return r.rank === 0; })[0];
        if (same) { setTarget({ name: same.accepted || same.name }); return; }
        setTarget({ pending: { name: dn.name, kind: _st.kind } });
        return;
      }
      var q0 = _st.q;
      if (t.closest('#preg-adm-new')) { leave(function () { adminNew(q0); }); return; }
      if (t.closest('#preg-adm-ind')) { leave(function () { adminIndividual(q0); }); return; }
      if (t.closest('#preg-seed')) leave(openSeedling);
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
    st.plantsRead = Promise.resolve(c.rpc('list_plants', { p_cultivar_id: null, p_user_id: u.id, p_limit: 60 })).then(function (r) {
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
    _st = { q: '', rows: [], plants: [], shownPlants: [], near: [], extra: [], step: '', fixed: {}, seq: 0, t0: Date.now() };
    loadPlants(_st);
    // ＋投稿 on a plant page starts on that page's name (archive.js oneEntrance); otherwise the last name typed
    var pre = window._aoRegPrefill; window._aoRegPrefill = null;
    if (pre && pre.q && Date.now() - pre.at < 30000) _st.preQ = stripGenus(pre.q);
    $('preg-q').value = _st.preQ || readDraft();
    var u = me(), adm = $('preg-admin');
    if (adm) { adm.hidden = !(u && u.app_metadata && u.app_metadata.role === 'admin'); adm.open = false; }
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
    // for the tests
    _stripGenus: stripGenus, _foldQ: foldQ, _rankKey: rankKey, _buildIndex: buildIndex, _search: searchIndex,
    _displayFor: displayFor, _selfParent: selfParent, _crossOf: crossOf, _gbifWord: gbifWord,
    _isAbbr: isAbbr, _saveDraft: saveDraft, _readDraft: readDraft, _contributeSeed: contributeSeed
  };
})();
