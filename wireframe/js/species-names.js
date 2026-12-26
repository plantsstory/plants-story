/* ============================================================
   学名をしらべる (/species-names/, 12-27, Yuta さん「A」): type a scientific name of Anthurium, read whether it is in use or an
   old name, and what the plant is called now. The list is the one 株を追加 uses (js/species-dict.js: Kew's WCVP, and
   IPNI for names WCVP does not have yet); its names are not put in the 図鑑, and only a name the 図鑑 has, written
   exactly the same, gets a link. Nothing typed here is sent anywhere.
   Loaded, with css/species-names.css, only when the page opens (archive.js renderSpeciesNamesPage). The page's own
   words are in both languages here; the title and the lead are in index.html (i18n/ui-en.json).
   ============================================================ */
(function () {
  'use strict';
  var D = null, base = '/', told = '';
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return String(n || 0).replace(/\B(?=(\d{3})+$)/g, ','); }
  function by(e) { return e.a ? esc(e.a) + (e.y ? L('、' + e.y + ' 年', ', ' + e.y) : '') : e.y ? L(e.y + ' 年', String(e.y)) : ''; }
  function full(e) { return D.full(e); }
  function count(n) { return '<span class="num">' + L(n + ' 件', String(n)) + '</span>'; }
  function src(kind) {
    return kind === 'new' ? L('出典は IPNI（国際植物名索引）で、' + D.day('ipni') + 'に確かめました。', 'Source: IPNI, the International Plant Names Index, read on ' + D.day('ipni', 1) + '.')
      : L('出典は Kew の WCVP（世界の植物名の一覧）の ' + D.day('wcvp') + '版です。', 'Source: WCVP, Kew’s World Checklist of Vascular Plants, release of ' + D.day('wcvp', 1) + '.');
  }
  // a link that looks the name up here; it is a page of its own, so Back returns to the name before
  function ask(q, cls, html) { return '<a class="' + cls + '" href="' + esc(base + 'species-names/?q=' + encodeURIComponent(q)) + '" data-nav="species-names" data-name-q="' + esc(q) + '">' + html + '</a>'; }
  function said(e) { return (e.kind === 'hybrid' ? '× ' : '') + e.n; }
  function name(e, small) { return '<span class="spn-name' + (small ? ' spn-name--sm' : '') + '" lang="la">' + esc(full(e)) + '</span>' + (by(e) ? '<span class="spn-by">' + by(e) + '</span>' : ''); }
  function go(n) {
    var x = window.aoSpeciesEntry ? window.aoSpeciesEntry(n) : null;
    return x ? '<a class="btn btn--secondary spn-go" href="' + esc(x.href) + '" ' + x.attrs + '>' + esc(L('図鑑の ' + n + ' を見る', 'See ' + n + ' in the archive')) + '</a>' : '';
  }
  function olds(list, first) {
    var li = function (s) { return '<li>' + name(s, true) + '</li>'; }, rest = list.slice(first);
    return '<ul class="spn-list">' + list.slice(0, first).map(li).join('') + '</ul>'
      + (rest.length ? '<details class="spn-more"><summary>' + esc(L('残りの ' + rest.length + ' 件も見る', 'Show the other ' + rest.length)) + '</summary><ul class="spn-list">' + rest.map(li).join('') + '</ul></details>' : '');
  }
  var KIND = {
    accepted: ['今も使われている名前です。', 'This name is in use.'], held: ['今も使われている名前です。', 'This name is in use.'],
    synonym: ['古い名前（異名）です。', 'This is an old name (a synonym).'], hybrid: ['名前のついた交配種です。', 'This is a named hybrid.'],
    'new': ['新しく発表された名前です。', 'This is a newly published name.'], unplaced: ['今の名前が決まっていない名前です。', 'This name has not been placed.']
  };
  var NOTE = { inval: ['正式な発表の条件を満たしていない名前として、記録されています。', 'recorded as not validly published.'], illeg: ['命名の決まりに合わない名前として、記録されています。', 'recorded as against the rules of naming (illegitimate).'], orth: ['綴りの違う書き方として、記録されています。', 'recorded as a different spelling.'] };
  function others(list) {
    if (!list.length) return '';
    return '<h3 class="spn-sub">' + L('同じ綴りの、別の名前', 'Other names spelled the same') + count(list.length) + '</h3><p class="spn-note">'
      + L('同じ綴りでも、発表した人が違えば別の名前として記録されています。', 'Names published by different people are separate names, even when the spelling is the same.') + '</p><ul class="spn-list">'
      + list.map(function (e) {
        return '<li><span class="spn-name spn-name--sm" lang="la">' + esc(full(e)) + '</span><span class="spn-by">' + (by(e) ? by(e) + L('。', '. ') : '')
          + (e.kind === 'synonym' ? L('古い名前で、今は ' + esc(e.to) + ' と呼ばれます。', 'An old name, now called ' + esc(e.to) + '.')
            : e.kind === 'unplaced' ? L('今のどの名前にあたるかは、決まっていません。', 'Which current name it belongs to is not settled.') : esc(L(KIND[e.kind][0], KIND[e.kind][1]))) + '</span></li>';
      }).join('') + '</ul>';
  }
  function card(a) {
    var e = a.e, k = a.kind, key = full(e), h = '<h2 class="spn-verdict">' + esc(L(KIND[k][0], KIND[k][1])) + '</h2>', o;
    var lead = function (ja, e2) { return '<p class="spn-lead">' + L(ja, e2) + '</p>'; };
    var now = function (dt, dd) { return '<div class="spn-now"><dt' + (dt ? '' : ' class="visually-hidden"') + '>' + (dt || L('名前', 'Name')) + '</dt><dd>' + dd + '</dd></div>'; };
    if (k === 'synonym') {
      var to = D.current(e.to), away = !/^Anthurium /.test(e.to || '');
      o = D.olds(e.to).filter(function (s) { return !(s.n === e.n && s.a === e.a && s.y === e.y); });
      h += lead('異名は、今は使われない、別の名前です。' + (away ? '今は Anthurium ではなく、別の属の名前で呼ばれます。' : '今は下の名前で呼ばれます。'),
        'A synonym is another name that is no longer used. ' + (away ? 'The plant is now placed in another genus.' : 'The plant is now called by the name below.'))
        + '<dl class="spn-pair">' + now(L('今の名前', 'Name now'), (to ? name(to) : '<span class="spn-name" lang="la">' + esc(e.to) + '</span>') + (to ? ask(said(to), 'spn-link', L('この名前を引く', 'Look up this name')) : ''))
        + '<div><dt>' + L('入れた名前', 'The name you typed') + '</dt><dd>' + name(e, true) + '</dd></div></dl>'
        + (NOTE[e.s] ? '<p class="spn-note">' + L('入れた名前は、' + NOTE[e.s][0], 'The name you typed is ' + NOTE[e.s][1]) + '</p>' : '')
        + go(e.to) + go(key)
        + (o.length ? '<h3 class="spn-sub">' + L('同じ名前の、ほかの古い名前', 'Other old names of the same plant') + count(o.length) + '</h3>' + olds(o, 4) : '') + others(a.others);
    } else if (k === 'hybrid') {
      o = D.olds(key);
      h += lead('交配で生まれた植物に、学名が付けられたものです。名前の前に × を書きます。', 'A plant from a cross that was given a scientific name. It is written with × before the name.')
        + '<dl class="spn-pair">' + now('', name(e)) + (e.f ? '<div><dt>' + L('親の組み合わせ', 'Parents') + '</dt><dd class="spn-val" lang="la">' + esc(e.f) + '</dd></div>' : '') + '</dl>'
        + (o.length ? '<h3 class="spn-sub">' + L('古い名前（異名）', 'Old names (synonyms)') + count(o.length) + '</h3>' + olds(o, 6) : '') + others(a.others);
    } else if (k === 'new') {
      h += lead('IPNI には発表の記録があります。Kew の一覧（WCVP）には、まだ載っていません。受理されるかどうかは、これから決まります。', 'IPNI records its publication. Kew’s list (WCVP) does not have it yet, so whether it will be accepted is still to be decided.')
        + '<dl class="spn-pair">' + now('', name(e)) + (e.ref ? '<div><dt>' + L('発表された場所', 'Published in') + '</dt><dd class="spn-val">' + esc(e.ref) + '</dd></div>' : '') + '</dl>' + go(key) + others(a.others);
    } else if (k === 'unplaced') {
      h += lead('発表の記録はあります。今のどの名前にあたるかは、一覧では決まっていません。', 'Its publication is recorded, but the list does not settle which current name it belongs to.')
        + '<dl class="spn-pair"><div><dt>' + L('入れた名前', 'The name you typed') + '</dt><dd>' + name(e) + '</dd></div></dl>' + others(a.others);
    } else {
      o = D.olds(key);
      h += lead('学名の一覧で、正式な名前（受理名）とされています。', 'The list gives it as the accepted name.') + '<dl class="spn-pair">' + now('', name(e)) + '</dl>' + go(key)
        + (o.length ? '<h3 class="spn-sub">' + L('古い名前（異名）', 'Old names (synonyms)') + count(o.length) + '</h3><p class="spn-note">' + L('異名は、今は使われない、別の名前です。昔の本や古い札には、こちらの名前で書かれていることがあります。', 'Names that are no longer used. Older books and labels may carry them.') + '</p>' + olds(o, 6)
          : '<p class="spn-note spn-note--gap">' + L('この名前には、古い名前（異名＝今は使われない、別の名前）の記録がありません。', 'No old names (synonyms) are recorded for it.') + '</p>') + others(a.others);
    }
    return '<div class="spn-card">' + h + '<p class="spn-src">' + src(k) + '</p></div>';
  }
  function rows(list) { return '<ul class="spn-rows">' + list.map(function (e) { return '<li>' + ask(said(e), 'spn-row', '<span>' + name(e, true).replace(/<span class="spn-by">.*$/, '') + '<span class="spn-by">' + (e.line || by(e)) + '</span></span>') + '</li>'; }).join('') + '</ul>'; }
  function answer(a) {
    var q = esc(String(a.q || '').trim());
    if (a.kind === 'start') return '';
    if (KIND[a.kind]) return card(a);
    if (a.kind === 'rows') return '<h2 class="spn-h spn-h--first">' + L('「' + q + '」で始まる名前', 'Names that begin with “' + q + '”') + '</h2><div class="spn-card spn-card--rows">'
      + rows(a.rows.map(function (e) { return Object.assign({}, e, { line: e.kind === 'synonym' ? L('古い名前です。今は ' + esc(e.to) + ' と呼ばれます。', 'An old name, now called ' + esc(e.to) + '.') : esc(L(KIND[e.kind][0], KIND[e.kind][1])) }); })) + '</div>'
      + (a.more ? '<p class="spn-note">' + L('ほかに ' + a.more + ' 件あります。続けて打つと、しぼられます。', a.more + ' more. Keep typing to narrow them down.') + '</p>' : '');
    if (a.kind === 'maybe' || a.kind === 'kana') return '<div class="spn-card"><h2 class="spn-verdict">' + L('この綴りは、一覧にありません。', 'This spelling is not in the list.') + '</h2><p class="spn-lead">'
      + (a.kind === 'kana' ? L('読みの近い名前があります。', 'There are names that read alike. ') : L('<b>' + q + '</b> に近い綴りの名前があります。', 'There are names spelled much like <b>' + q + '</b>. ')) + L('押すと、その名前を引きます。', 'Choose one to look it up.') + '</p>'
      + '<h3 class="spn-sub">' + L('もしかして', 'Did you mean') + '</h3>' + rows(a.suggest) + '<p class="spn-src">' + L('一覧にないだけで、まちがいと決まったわけではありません。', 'Not being in the list does not make a name wrong. ') + src() + '</p></div>';
    if (a.kind === 'skip') return '<div class="spn-card"><h2 class="spn-verdict">' + L('この書き方の名前は、ここでは引けません。', 'Names written this way cannot be looked up here.') + '</h2><p class="spn-lead">'
      + L('sp.・aff.・cf. の付いた名前、‘ ’ で囲んだ Clone の名前、交配式、番号は、学名の一覧の外にあります。種小名（crystallinum など）だけを入れてください。', 'Names with sp., aff. or cf., clone names in ‘ ’, crosses and numbers are outside the list of scientific names. Type the species name alone, such as crystallinum.') + '</p></div>';
    return '<div class="spn-card"><h2 class="spn-verdict">' + L('この名前は、一覧にありません。', 'This name is not in the list.') + '</h2><p class="spn-lead">' + L('<b>' + q + '</b> は、学名の一覧に載っていません。近い綴りの名前も見つかりませんでした。', '<b>' + q + '</b> is not in the list of scientific names, and no name is spelled much like it.') + '</p>'
      + '<p class="spn-note spn-note--gap">' + L('一覧にないだけで、まちがいと決まったわけではありません。園芸での呼び名、Clone や Hybrid の名前、発表されたばかりの名前は、この一覧に載っていません。', 'That does not make it wrong. Garden names, the names of clones and hybrids, and names published very recently are not in this list.') + '</p>'
      + '<button type="button" class="btn btn--secondary spn-go" data-spn-find>' + L('図鑑の中から「' + q + '」をさがす', 'Search the archive for “' + q + '”') + '</button><p class="spn-src">' + src() + '</p></div>';
  }
  function start() {
    var c = (D.meta() || {}).counts || {};
    var row = function (ja, sub, e, sub2, n) { return '<div><dt>' + L(ja, e) + (sub ? '<small>' + L(sub, sub2) + '</small>' : '') + '</dt><dd>' + num(n) + '</dd></div>'; };
    return '<h2 class="spn-h">' + L('ためしに引く', 'Try one') + '</h2><p class="spn-chips">' + ['crystallinum', 'killipianum', '× hero'].map(function (q) { return ask(q, 'spn-chip', esc(q)); }).join('') + '</p>'
      + '<h2 class="spn-h">' + L('この一覧にある名前', 'Names in this list') + '</h2><div class="spn-card spn-card--rows"><dl class="spn-about">'
      + row('今も使われている名前', '受理名。変種や亜種の ' + c.acceptedInfraspecific + ' 件を含みます。', 'Names in use', 'Accepted names, with ' + c.acceptedInfraspecific + ' varieties and subspecies.', c.acceptedSpecies + c.acceptedInfraspecific)
      + row('古い名前', '異名。今は使われない、別の名前です。', 'Old names', 'Synonyms: names no longer used.', c.synonyms)
      + row('新しく発表された名前', 'Kew の一覧には、まだ載っていません。', 'Newly published names', 'Not in Kew’s list yet.', c.ipniNew)
      + row('名前のついた交配種', '', 'Named hybrids', '', c.hybrids) + '</dl></div>'
      + '<p class="spn-note">' + L('Kew の WCVP（' + D.day('wcvp') + '版）と、IPNI（' + D.day('ipni') + 'に取得）をもとにしています。月に 1 回、作り直します。', 'Made from Kew’s WCVP (release of ' + D.day('wcvp', 1) + ') and IPNI (read on ' + D.day('ipni', 1) + '), and made again once a month.') + '</p>'
      + '<p class="spn-note">' + L('ここで引ける名前のうち、図鑑にページがあるのは一部です。ページがある名前には、答えの中にリンクが出ます。', 'Only some of these names have a page in the archive. When one does, the answer links to it.') + '</p>'
      + '<p class="spn-credit" lang="en">' + esc((D.meta() || {}).credit) + '</p>';
  }
  function draw() {
    var inp = document.getElementById('spn-q'), out = document.getElementById('spn-body');
    if (!inp || !out) return;
    D = window.aoSpeciesDict;
    var a = D.ask(inp.value);
    out.innerHTML = answer(a) || start();
    if (a.kind !== 'start' && a.kind !== told && typeof gtag === 'function') { clearTimeout(draw.t); draw.t = setTimeout(function () { told = a.kind; gtag('event', 'name_lookup', { result: a.kind }); }, 1200); }
  }
  // the address follows the name, so a reload, a shared link and Back open the same answer
  function keep() {
    var q = document.getElementById('spn-q').value.trim(), url = base + 'species-names/' + (q ? '?q=' + encodeURIComponent(q) : '');
    if (location.pathname + location.search === url) return;
    try { history.replaceState(Object.assign({}, history.state || {}, { page: 'species-names', q: q }), '', url); } catch (e) { return; }
    if (window.aoTrailHere) window.aoTrailHere();
  }
  var timer = null, wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    var inp = document.getElementById('spn-q'), form = document.getElementById('spn-form');
    inp.addEventListener('input', function () { draw(); clearTimeout(timer); timer = setTimeout(function () { if (document.getElementById('page-species-names').classList.contains('active')) keep(); }, 400); });
    form.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(timer); draw(); keep(); inp.blur(); });
    document.getElementById('spn-body').addEventListener('click', function (e) {
      if (e.target.closest('[data-spn-find]')) { if (window.aoOpenFind) window.aoOpenFind(inp.value.trim(), 'species-names'); else if (typeof globalSearch === 'function') globalSearch(inp.value.trim()); }
      else if (e.target.closest('a[data-nav]')) { clearTimeout(timer); keep(); }   // leaving within the 0.4 s: the address first
    });
  }
  // q: the name in the address ('' = none)
  window._aoRenderSpeciesNames = function (q, b) { base = b || '/'; wire(); document.getElementById('spn-q').value = q || ''; draw(); };
  window._aoRedrawSpeciesNames = draw;
})();
