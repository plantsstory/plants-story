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
    (dict.accepted || []).concat(dict.ipniNew || []).forEach(function (e) {
      var n = String(e.n || '').toLowerCase();
      if (n && n.indexOf(' ') === -1 && !seen[n]) { seen[n] = 1; words.push(n); }
    });
    return { idx: idx, words: words };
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

  var api = { GENUS: GENUS, makeIndex: makeIndex, norm: norm, lookup: lookup, _dist: dist };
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
  api.meta = function () { return meta; };
  root.aoSpeciesDict = api;
})(typeof window !== 'undefined' ? window : this);
