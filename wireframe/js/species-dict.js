/* ============================================================
   アンスリウムの種名の辞書 (owner 12-20)
   data/anthurium-species.json: Kew の WCVP（受理名・異名・命名された交配種・未整理の名前）と、WCVP にまだ
   載っていない IPNI の新しい名前。scripts/refresh-species-dict.mjs が月に 1 回作り直す。
   株を追加 (js/plant-register.js) が開いたときだけ読み込まれ、打った名前を手元で引くだけ（どこにも送らない）。
   lookup(index, q).kind:
     accepted  WCVP の受理名（変種・亜種も）       held   受理名だったが上流で変わり、運営の確認待ち（原種として扱う）
     new       IPNI に発表済み・WCVP にまだない     synonym 異名 → to が今の名前
     hybrid    命名された交配種（Anthurium × hero） unplaced 名前はあるが受理名がない（何も言わない）
     maybe     ない・近い綴りがある（suggest）      unknown ない
     skip      sp. / aff. / cf.、' ' の名前、交配式、数字: 辞書の外（何も言わない）
   ============================================================ */
(function (root) {
  'use strict';
  var GENUS = 'Anthurium';
  var RANK = { 'var': 'var.', subsp: 'subsp.', ssp: 'subsp.', f: 'f.', forma: 'f.' };

  function makeIndex(dict) {
    var idx = Object.create(null);
    var put = function (kind, e) {
      var k = String(e.n || '').toLowerCase();
      if (!k) return;
      (idx[k] = idx[k] || []).push(Object.assign({ kind: kind }, e));
    };
    (dict.accepted || []).forEach(function (e) { put(e.hold ? 'held' : 'accepted', e); });
    (dict.ipniNew || []).forEach(function (e) { put('new', e); });
    (dict.hybrids || []).forEach(function (e) { put('hybrid', e); });
    (dict.synonyms || []).forEach(function (e) { put('synonym', e); });
    (dict.unplaced || []).forEach(function (e) { put('unplaced', e); });
    // spelling suggestions only from names a person should end up with (one word)
    var seen = Object.create(null), words = [];
    // the reading of a one-word name (kana → its consonants, SPEC2 3-4), for names typed in katakana
    var byKey = Object.create(null);
    (dict.accepted || []).concat(dict.ipniNew || []).forEach(function (e) {
      var n = String(e.n || '').toLowerCase();
      if (n && n.indexOf(' ') === -1 && !seen[n]) {
        seen[n] = 1; words.push(n);
        var k = latinKey(n);
        if (k) (byKey[k] = byKey[k] || []).push(n);
      }
    });
    // every name in name order, for 「打った字で始まる」 (SPEC2 3-2; 2,000 names, a straight walk is enough)
    var list = [];
    Object.keys(idx).forEach(function (k) {
      var es = idx[k], sp = es.some(function (e) { return /^(accepted|held|new)$/.test(e.kind); });
      es.forEach(function (e) { if (e.kind !== 'unplaced' && !(e.kind === 'synonym' && sp)) list.push({ key: k, e: e }); });
    });
    list.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
    // the current name (with the genus) → its old names
    var olds = Object.create(null);
    (dict.synonyms || []).forEach(function (e) { (olds[e.to] = olds[e.to] || []).push(e); });
    return { idx: idx, words: words, list: list, byKey: byKey, olds: olds };
  }

  // a name's consonants, as katakana gives them (SPEC2 3-4): クリスタリナム → krstrnm, crystallinum → krstrnm
  var KANA = { k: 'カキクケコ', g: 'ガギグゲゴジヂ', s: 'サシスセソザズゼゾヅ', t: 'タチツテト', d: 'ダデド', n: 'ナニヌネノン', b: 'バビブベボヴ', p: 'パピプペポ', m: 'マミムメモ', r: 'ラリルレロ', w: 'ワヲ' };
  var KANA_OF = Object.create(null);
  Object.keys(KANA).forEach(function (c) { KANA[c].split('').forEach(function (ch) { KANA_OF[ch] = c; }); });
  function squeeze(s) { return s.replace(/(.)\1+/g, '$1'); }
  function kanaKey(s) {
    s = String(s == null ? '' : s);
    try { s = s.normalize('NFKC'); } catch (e) { /* old browser */ }
    s = s.replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); })   // hiragana → katakana
      .replace(/^(?:アンスリウム|アンスリューム|アンスリュウム)\s*/, '');
    var out = '';
    for (var i = 0; i < s.length; i++) out += KANA_OF[s[i]] || '';   // ア行・ヤ行・ハ行・小さい字・ー・ッ: nothing
    return squeeze(out);
  }
  function latinKey(s) {
    s = String(s == null ? '' : s).toLowerCase().replace(/[^a-z]/g, '')
      .replace(/ph/g, '').replace(/qu/g, 'k').replace(/ck/g, 'k').replace(/tch/g, 't').replace(/ch/g, 'k')
      .replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/l/g, 'r').replace(/v/g, 'b')
      .replace(/th/g, 't').replace(/j/g, 'g').replace(/z/g, 's').replace(/[aeiouyhf]/g, '');
    return squeeze(s);
  }
  // a name typed in kana: the one-word names that read the same (up to limit)
  function kana(index, q, limit) {
    var s = String(q == null ? '' : q);
    if (/[A-Za-z]/.test(s)) return [];
    var k = kanaKey(s);
    return k.length < 2 ? [] : (index.byKey[k] || []).slice(0, limit || 3);
  }
  // the names that start with what was typed (SPEC2 3-2): 原種 (accepted / held / new) first, then a named hybrid
  // (from 3 letters), then an old name (synonym, from 4 letters); one written exactly so comes first in its group.
  // → { rows: [{ kind, n, a, y, to, f, exact }], more }
  var GROUP = { accepted: 0, held: 0, 'new': 0, hybrid: 1, synonym: 2 };
  function search(index, q, limit) {
    var s = norm(q), out = { rows: [], more: 0 };
    if (!s || outside(s)) return out;
    var all = [];
    index.list.forEach(function (x) {
      if (x.key.indexOf(s) !== 0) return;
      var ex = x.key === s, g = GROUP[x.e.kind];
      if (!ex && ((g === 1 && s.length < 3) || (g === 2 && s.length < 4))) return;
      all.push({ g: g, ex: ex, x: x });
    });
    all.sort(function (a, b) { return a.g - b.g || (b.ex ? 1 : 0) - (a.ex ? 1 : 0); });   // the walk is in name order already
    var lim = limit || 4;
    out.rows = all.slice(0, lim).map(function (a) { var e = a.x.e; return { kind: e.kind, n: e.n, a: e.a || '', y: e.y || '', to: e.to || '', f: e.f || '', exact: a.ex }; });
    out.more = Math.max(0, all.length - lim);
    return out;
  }

  // the typed name as the dictionary writes it: no genus, no ×, lower case, ranks as 'var.' / 'subsp.' / 'f.'
  // ('acutifolium var herrerae', 'acutifolium Var.herrerae', 'ssp' → subsp.)
  function norm(q) {
    var s = String(q == null ? '' : q);
    try { s = s.normalize('NFKC'); } catch (e) { /* old browser */ }
    s = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
      .replace(/^(?:anthurium|anth\.|a\.)\s*/i, '')
      .replace(/^(?:×\s*|x\s+)/i, '')
      .toLowerCase();
    s = s.replace(/\s(var|subsp|ssp|forma|f)(?:\.\s*|\s+)(?=[a-z])/g, function (m, r) { return ' ' + RANK[r] + ' '; });
    return s.trim();
  }
  // not a species name to look up: sp. / aff. / cf. / nov., a ' ' name, a cross, a number
  function outside(s) {
    return /['"]/.test(s) || /(^|\s)(sp|spp|aff|cf|nov)\.?(\s|$)/.test(s) || /\s(×|x)\s/.test(s) || /×/.test(s) || /\d/.test(s);
  }

  function dist(a, b, max) { // Damerau-Levenshtein with an early exit
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var p2 = null, p = [], i, j;
    for (j = 0; j <= b.length; j++) p.push(j);
    for (i = 1; i <= a.length; i++) {
      var c = [i], best = i;
      for (j = 1; j <= b.length; j++) {
        var v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v); if (v < best) best = v;
      }
      if (best > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }

  var ORDER = ['accepted', 'held', 'new', 'synonym', 'hybrid', 'unplaced'];
  function lookup(index, q) {
    var s = norm(q);
    if (!s) return { kind: 'unknown' };
    if (outside(s)) return { kind: 'skip' };
    var hits = (index.idx[s] || []).slice().sort(function (a, b) { return ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind); });
    if (hits.length) return hits[0];   // an accepted name wins over a homonym that is a synonym
    if (!/^[a-z-]{4,}$/.test(s)) return { kind: 'unknown' };
    var max = s.length <= 6 ? 1 : 2;
    var suggest = index.words.map(function (w) { return [dist(s, w, max), w]; }).filter(function (x) { return x[0] <= max; })
      .sort(function (a, b) { return a[0] - b[0] || (a[1][0] === s[0] ? -1 : 1); }).slice(0, 3).map(function (x) { return x[1]; });
    return suggest.length ? { kind: 'maybe', suggest: suggest } : { kind: 'unknown' };
  }

  // the whole answer for one typed name (学名をしらべる and the search screen, 12-27):
  //   { kind: 'start' }  nothing typed            { kind: 'skip' }  outside the list (sp., ' ', a cross, a number)
  //   { kind: accepted | held | new | synonym | hybrid | unplaced, e, others }  others = the same spelling by other authors
  //   { kind: 'rows', rows, more }  names that begin so     { kind: 'kana' | 'maybe', suggest: [e] }     { kind: 'unknown' }
  function ask(index, q) {
    var s = norm(q);
    if (!s) return { kind: 'start', q: q };
    var hit = lookup(index, q);
    if (ORDER.indexOf(hit.kind) !== -1) return { kind: hit.kind, e: hit, others: index.idx[s].filter(function (e) { return e !== hit; }), q: q };
    if (hit.kind === 'skip') return { kind: 'skip', q: q };
    var r = search(index, q, 6);
    if (r.rows.length) return { kind: 'rows', rows: r.rows, more: r.more, q: q };
    var one = function (w) { return current(index, GENUS + ' ' + w); }, k = kana(index, q, 3);
    if (k.length) return { kind: 'kana', suggest: k.map(one), q: q };
    return hit.kind === 'maybe' ? { kind: 'maybe', suggest: hit.suggest.map(one), q: q } : { kind: 'unknown', q: q };
  }
  // 'Anthurium crystallinum' / 'Anthurium × hero' → its entry in the list, when it is a name in use
  function current(index, name) {
    var m = /^Anthurium (× )?(.+)$/.exec(name || '');
    return m && (index.idx[m[2].toLowerCase()] || []).filter(function (e) { return e.kind === 'hybrid' ? !!m[1] : !m[1] && /^(accepted|held|new)$/.test(e.kind); })[0] || null;
  }
  function olds(index, name) { return index.olds[name] || []; }
  function full(e) { return GENUS + ' ' + (e.kind === 'hybrid' || e.x ? '× ' : '') + e.n; }

  var api = { GENUS: GENUS, makeIndex: makeIndex, norm: norm, lookup: lookup, search: search, kana: kana, kanaKey: kanaKey, latinKey: latinKey, ask: ask, current: current, olds: olds, full: full, _dist: dist };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- in the page: read the list once, with the build's ?v= (the service worker does not keep it ahead) ----------
  var me = document.currentScript && document.currentScript.src;
  var ver = me && me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
  var url = me ? new URL('../data/anthurium-species.json' + ver, me).href : 'data/anthurium-species.json' + ver;
  var index = null, meta = null;
  api.ready = fetch(url).then(function (r) { if (!r.ok) throw new Error('species list ' + r.status); return r.json(); })
    .then(function (d) {
      if (!d || !Array.isArray(d.accepted) || d.accepted.length < 1000) throw new Error('species list looks wrong');
      index = makeIndex(d); meta = d.meta || null;
      return true;
    })
    .catch(function () { return false; });
  // null until the list is in (or when it could not be read)
  api.find = function (q) { return index ? lookup(index, q) : null; };
  // in the page the list is bound (the node module keeps search(index, q, limit) / kana(index, q, limit) for the tests)
  api.search = function (q, limit) { return index ? search(index, q, limit) : null; };
  api.kana = function (q, limit) { return index ? kana(index, q, limit) : []; };
  api.ask = function (q) { return index ? ask(index, q) : null; };
  api.current = function (name) { return index ? current(index, name) : null; };
  api.olds = function (name) { return index ? olds(index, name) : []; };
  api.meta = function () { return meta; };
  // the date of a source, as the page writes it: 'wcvp' (its release) / 'ipni' (when it was read)
  api.day = function (which, english) {
    var d = meta && (which === 'ipni' ? meta.ipni && meta.ipni.fetched : meta.wcvp && meta.wcvp.released), m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || '');
    return !m ? '' : english ? +m[3] + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m[2] - 1] + ' ' + m[1] : m[1] + ' 年 ' + +m[2] + ' 月 ' + +m[3] + ' 日';
  };
  root.aoSpeciesDict = api;
})(typeof window !== 'undefined' ? window : this);
