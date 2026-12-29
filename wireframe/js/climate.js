/* ============================================================
   現地の気候, plan C (12-23): /climate/ and /climate/<country>/
   The year first, the map second. A country page answers with one sheet: the twelve months of rain, temperature, humidity and
   wind together, beside Tokyo. What the sheet is about can be the country, a height, a species (the mean of its places) or one
   place; the map and the lists are ways to choose it. The first page compares the countries in one month, four numbers a row.
   archive.js loads this file and css/climate.css when one of these pages opens. The numbers (data/climate/*.json) and the
   pictures (images/climate/<country>/) are made by scripts/climate-map/; no person and no AI fills them. Places are squares
   of 0.1 degree (about 11 km); no finer position is in the files.
   ============================================================ */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src;
  var root = me ? new URL('../', me).href : '/', cache = {}, C = null, seq = 0, last = null;
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(x) { return Number(x).toLocaleString('en-US'); }
  function base() { return window._aoClimate.base(); }
  var MEN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function mName(i) { return L((i + 1) + '月', MEN[i]); }
  function mShort(i) { return L((i + 1) + '月', MEN[i].slice(0, 3)); }
  function pad(m) { return (m < 9 ? '0' : '') + (m + 1); }
  function nm(o) { return en() ? o.en : o.ja; }
  function two(a) { return en() ? a[1] : a[0]; }
  function rng(s) { return en() ? s.replace(/〜/g, '–') : s; }
  // the four things. k = the scale in the data
  var V = {
    pr: { k: 'rain', ja: '雨', en: 'Rain', u: 'mm', unit: ['1か月の雨（mm）', 'Rain in the month (mm)'] },
    tas: { k: 'temp', ja: '気温', en: 'Temperature', u: '℃', unit: ['平均気温（℃）', 'Mean temperature (℃)'] },
    rh: { k: 'rh', ja: '湿度', en: 'Humidity', u: '%', unit: ['平均の湿度（%）', 'Mean relative humidity (%)'] },
    wind: { k: 'wind', ja: '風', en: 'Wind', u: 'm/s', unit: ['平均の風速（m/s）', 'Mean wind speed (m/s)'] }
  };
  var VK = ['pr', 'tas', 'rh', 'wind'];
  function vShort(k) { return L(V[k].ja, k === 'tas' ? 'Temp.' : V[k].en); }
  var month = new Date().getMonth(), view = 'pr', band = -1, cell = null, sp = '', zoom = 1, more = false, timer = 0, sortK = '', sortUp = false, mode = 'year';
  function cls(S, x) { var i = 0; while (i < S[0].length && x >= S[0][i]) i++; return S[1][i]; }
  function dark(hex) { var n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) < 140; }
  function get(slug) {
    if (!cache[slug]) cache[slug] = (window._aoClimate.got[slug] || fetch(root + window.aoAsset('data/climate/' + slug + '.json'))).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function (e) { delete cache[slug]; delete window._aoClimate.got[slug]; throw e; });
    return cache[slug];
  }
  // the pictures are made together with the country's numbers, so they carry the version of that file
  function pic(slug, name) { return root + 'images/climate/' + slug + '/' + name + window.aoAsset('data/climate/' + slug + '.json').replace(/^[^?]*/, ''); }
  var I = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M7 4.5v15l12-7.5z"/></svg>', stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>', down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg>'
  };
  function q(s) { return document.querySelector('#climate-body ' + s); }
  function qa(s) { return Array.prototype.slice.call(document.querySelectorAll('#climate-body ' + s)); }
  function pct(x) { return (x * 100).toFixed(2) + '%'; }

  /* ---------- the parts both pages share ---------- */
  function stepHtml(play) {
    return '<div class="ao-cl__step"><button type="button" data-go="-1" aria-label="' + esc(L('前の月', 'Previous month')) + '">' + I.prev + '</button><span class="ao-cl__now" aria-live="polite"></span><button type="button" data-go="1" aria-label="' + esc(L('次の月', 'Next month')) + '">' + I.next + '</button>'
      + (play ? '<button type="button" class="ao-cl__play" data-play></button>' : '') + '</div>';
  }
  function segHtml() {
    return '<div class="ao-cl__seg" role="group" aria-label="' + esc(L('地図で見るもの', 'What the map shows')) + '">' + VK.map(function (k) { return '<button type="button" data-v="' + k + '">' + esc(vShort(k)) + '</button>'; }).join('') + '</div>';
  }
  function mapHtml(slug, inner, alt) {
    var D = C.d;
    return '<div class="ao-cl__mapbox"><div class="ao-cl__scroll" tabindex="0" role="group" aria-label="' + esc(alt) + '" style="aspect-ratio:' + D.asp + '"><div class="ao-cl__map" style="aspect-ratio:' + D.asp + '">'
      + '<img class="ao-cl__clim" alt="" width="' + D.w + '" height="' + D.h + '"><img class="ao-cl__relief" src="' + esc(pic(slug, 'relief.webp')) + '" alt=""><img src="' + esc(pic(slug, 'lines.webp')) + '" alt="">' + inner + '</div></div>'
      + (slug === 'all' ? '' : '<div class="ao-cl__zoom"><button type="button" data-zoom="2" aria-label="' + esc(L('地図を大きく', 'Zoom in')) + '">' + I.plus + '</button><button type="button" data-zoom=".5" aria-label="' + esc(L('地図を小さく', 'Zoom out')) + '" disabled>' + I.minus + '</button></div>')
      + '</div><div class="ao-cl__key" aria-hidden="true"></div><p class="ao-cl__unit"></p>';
  }
  function X(lo) { var b = C.d.b; return (lo - b[0]) / (b[2] - b[0]); }
  function Y(la) { var b = C.d.b; return (b[3] - la) / (b[3] - b[1]); }
  // names that would lie on another name, on the buttons or over the edge wait until the map is larger
  function labels() {
    var m = q('.ao-cl__map'), z = q('.ao-cl__zoom'), M = m && m.getBoundingClientRect(), kept = [], gap = C.slug === 'all' ? -5 : zoom === 1 ? 12 : 3, hit = function (a, b) { return a.left < b.right + 3 && a.right > b.left - 3 && a.top < b.bottom + gap && a.bottom > b.top - gap; };
    if (!m || !M.width) return;
    if (z && zoom === 1) kept.push(z.getBoundingClientRect());
    qa('.ao-cl__labs > *').forEach(function (e) {
      var r = e.getBoundingClientRect(), ok = r.left >= M.left + 2 && r.right <= M.right - 2 && r.top >= M.top && r.bottom <= M.bottom && !kept.some(function (k) { return hit(r, k); });
      e.style.visibility = ok ? '' : 'hidden'; if (ok) kept.push(r);
    });
  }
  function drawMap(slug) {
    var S = C.d.s[V[view].k], im = q('.ao-cl__clim');
    im.src = pic(slug, view + '-' + pad(month) + '.webp');
    im.alt = L(C.name + 'の' + mName(month) + 'の' + V[view].ja + 'の地図', V[view].en + ' in ' + C.name + ', ' + mName(month));
    qa('.ao-cl__now').forEach(function (e) { e.textContent = mShort(month); });
    qa('.ao-cl__seg [data-v]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === view); });
    q('.ao-cl__key').innerHTML = S[1].map(function (c, i) { return '<span style="--c:' + c + '"><em>' + (i ? S[0][i - 1] : view === 'pr' || view === 'wind' ? 0 : '') + '</em></span>'; }).join('');
    q('.ao-cl__unit').textContent = L(mName(month) + 'の' + V[view].unit[0], V[view].unit[1] + ', ' + mName(month)) + (C.mark ? L('　', '; ') + C.mark() : '');
    var b = q('[data-play]'); if (b) b.innerHTML = (timer ? I.stop : I.play) + '<span>' + esc(timer ? L('止める', 'Stop') : L('1年を続けて見る', 'Play the year')) + '</span>';
  }
  function stop() { if (timer) { clearInterval(timer); timer = 0; if (C) C.draw(); } }
  // Tokyo as means (the same shape as a country) and as a place (low and high, day and dawn)
  function tokyoMean() { var t = C.d.tokyo; return { pr: t[0].map(Math.round), tas: t[5], rh: t[3], wind: t[4] }; }
  function tokyoPlace() {
    if (C.tk) return C.tk;
    var t = C.d.tokyo, es = function (x) { return Math.exp(17.62 * x / (243.12 + x)); }, r = function (at) { return t[5].map(function (m, i) { return Math.round(Math.min(100, t[3][i] * es(m) / es(at[i]))); }); }, R = Math.round;
    return (C.tk = [t[0].map(R), t[1].map(R), t[2].map(R), r(t[2]), r(t[1]), t[4]]);
  }
  // four lines of twelve months, here (a) and in Tokyo (t): one number a month, or two (low and high)
  function series(S) {
    if (S.k) { var k = S.k, t = tokyoPlace(); return [{ k: 'pr', a: [k[0]], t: [t[0]] }, { k: 'tas', a: [k[1], k[2]], t: [t[1], t[2]] }, { k: 'rh', a: [k[3], k[4]], t: [t[3], t[4]] }, { k: 'wind', a: [k[5]], t: [t[5]] }]; }
    var m = tokyoMean(); return VK.map(function (v) { return { k: v, a: [S.r[v]], t: [m[v]] }; });
  }
  function fmt(k, a, i) {
    var two2 = a.length === 2, x = a[0][i], y = two2 ? a[1][i] : x;
    return rng(k === 'pr' ? num(x) + ' mm' : k === 'wind' ? x.toFixed(1) + ' m/s' : k === 'tas' ? (two2 ? x + '〜' + y + '℃' : x.toFixed(1) + '℃') : (two2 ? (x === y ? x : x + '〜' + y) : Math.round(x)) + '%');
  }
  function kind(k, two2) { return k === 'tas' ? (two2 ? L('最低〜最高', 'low to high') : L('平均', 'mean')) : k === 'rh' ? (two2 ? L('昼〜明け方', 'day to dawn') : L('平均', 'mean')) : k === 'pr' ? L('1か月', 'in the month') : L('平均', 'mean'); }
  function notes() {
    var D = C.d, n = [
      L('数字は1991〜2020年ごろの平均で、特定の年の天気ではありません。標本が採れた場所の広い範囲の気候で、林の中や葉のまわりの温度・湿度・風とは違います。', 'The numbers are averages of about 1991–2020, not the weather of one year. They describe the area around each place, not the air inside the forest or around a leaf.'),
      L('気温と雨は、地形に合わせて細かく計算した世界の気候データ（CHELSA）を、中南米の公式の観測所の平年値に合わせて直した値です。観測所を1か所ずつ外して確かめたときのずれは、最高気温が平均 1.0℃、最低気温が 1.0℃、雨が月に 2 割ほどでした。', 'Temperature and rain come from CHELSA, a world climate model fitted to the terrain, moved to the official normals of weather stations in Latin America. Leaving out each station in turn, the error was 1.0℃ for the high, 1.0℃ for the low, and about a fifth for monthly rain.'),
      L('湿度は、空気中の水分（NASA）とその場所の気温からの計算です。昼の値は最高気温のとき、明け方の値は最低気温のときのものです。空港の観測とのずれは平均 4〜5 ポイントでした。', 'Humidity is worked out from the moisture in the air (NASA) and the temperature of the place: by day at the high, before dawn at the low. Against airport records the error was 4 to 5 points.'),
      L('風は地上10mの開けた場所の計算値で、林の中ではずっと弱くなります。目安として見てください。', 'Wind is a computed value for open ground at 10 m; inside a forest it is far weaker. Take it as a rough guide.'),
      L('場所は約11km四方にまとめています。同じ四方の中でも、標高が違えば気候も変わります。原種を選んだときの数字は、その原種が採れた四方の数字を、このページで平均したものです。', 'Places are squares of about 11 km. Within one square the climate still changes with elevation. The numbers for a chosen species are the mean, worked out on this page, of the squares where it was collected.'),
      L('栽培株、位置の誤差が大きい標本、ラベルの県や標高が地図と合わない標本、公式の分布がその国にない原種は外しています。標本の名前の付け直しまでは確かめていません。', 'Grown plants, uncertain positions, labels that disagree with the map, and species not recorded for the country are left out. The names on the specimens were not re-identified.')];
    return '<details class="ao-cl__note"><summary>' + esc(L('数字の意味と確かさ、標本の選び方、出典', 'About the numbers, the specimens and the sources')) + '</summary><ul>' + n.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p>' + esc(L('出典: ', 'Sources: ')) + 'GBIF.org' + esc(L('（CC0・CC BY の標本だけ）', ' (CC0 and CC BY specimens only)')) + ', CHELSA v2.1, WMO Climate Normals 1991–2020 (NOAA NCEI), WMO World Weather Information Service, NASA POWER, ' + esc(L('気象庁（東京）', 'Japan Meteorological Agency (Tokyo)')) + ', WCVP (Royal Botanic Gardens, Kew), Terrain Tiles, Natural Earth</p>'
      + (D.inst && D.inst.length ? '<p>' + esc(L('標本を持つ機関: ', 'Where the specimens are kept: ')) + esc(D.inst.join(', ')) + '</p>' : '') + '</details>';
  }

  /* ---------- /climate/: the countries side by side, one month ---------- */
  function tableAll() {
    var D = C.d, t = tokyoMean(), rows = D.c.slice();
    if (sortK) rows.sort(function (a, b) { return (b[sortK][month] - a[sortK][month]) * (sortUp ? -1 : 1); });
    var td = function (r, k) { var c = cls(D.s[V[k].k], r[k][month]); return '<td' + (k === view ? ' class="is-v"' : '') + '><span style="background:' + c + '"' + (dark(c) ? ' class="d"' : '') + '>' + esc(fmt(k, [r[k]], month).replace(/ ?(mm|m\/s|℃|%)$/, '')) + '</span></td>'; };
    return '<table class="ao-cl__tb"><caption>' + esc(L(mName(month) + 'の国ごとの平均（標本が採れた場所）', 'Means by country in ' + mName(month) + ' (where specimens were collected)')) + '</caption><thead><tr><th scope="col"><button type="button" data-sort="" aria-pressed="' + !sortK + '">' + esc(L('北から順', 'North first')) + '</button></th>'
      + VK.map(function (k) { return '<th scope="col"' + (sortK === k ? ' aria-sort="' + (sortUp ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-sort="' + k + '" aria-pressed="' + (sortK === k) + '" aria-label="' + esc(sortK === k && !sortUp ? L(V[k].ja + 'の低い順に並べる', 'Sort by ' + V[k].en.toLowerCase() + ', lowest first') : L(V[k].ja + 'の高い順に並べる', 'Sort by ' + V[k].en.toLowerCase() + ', highest first')) + '"><b>' + esc(vShort(k)) + '</b><small>' + V[k].u + '</small></button></th>'; }).join('') + '</tr></thead><tbody>'
      + '<tr class="ao-cl__tk"><th scope="row"><span class="ao-cl__cn"><b>' + esc(L('東京', 'Tokyo')) + '</b><small>' + esc(L('くらべる目安', 'for comparison')) + '</small></span></th>' + VK.map(function (k) { return td(t, k); }).join('') + '</tr>'
      + rows.map(function (c) { return '<tr><th scope="row"><a class="ao-cl__cn" href="' + esc(base() + 'climate/' + c.slug + '/') + '" data-nav="climate" data-country="' + c.slug + '"><b>' + esc(nm(c)) + '</b><small>' + esc(L(num(c.n) + ' か所・' + c.species + ' 種', num(c.n) + ' places, ' + c.species + ' sp.')) + '</small></a></th>' + VK.map(function (k) { return td(c, k); }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  // the year of every country as twelve colours, with the month and the number of its lowest and highest month
  function stripsAll() {
    var D = C.d, S = D.s[V[view].k], t = tokyoMean(), h = '';
    var row = function (r, name) {
      var a = r[view], lo = best(a, function (x, y) { return x < y; }), hi = best(a, function (x, y) { return x > y; }), f = function (i) { return fmt(view, [a], i).replace(/ ?(mm|m\/s|℃|%)$/, ''); };
      return '<li' + (r === t ? ' class="ao-cl__tk"' : '') + '>' + name + '<span class="ao-cl__st"><span class="ao-cl__bar" aria-hidden="true">' + a.map(function (x, i) { return '<i' + (i === month ? ' class="on"' : '') + ' style="background:' + cls(S, x) + '"></i>'; }).join('') + '</span><small>'
        + esc(L((view === 'pr' ? '少ない ' : '低い ') + (lo + 1) + '月 ' + f(lo) + '　' + (view === 'pr' ? '多い ' : '高い ') + (hi + 1) + '月 ' + f(hi), 'low ' + MEN[lo].slice(0, 3) + ' ' + f(lo) + ', high ' + MEN[hi].slice(0, 3) + ' ' + f(hi)) + ' ' + V[view].u) + '</small></span></li>';
    };
    for (var i = 0; i < 12; i++) h += '<i' + (i === month ? ' class="on"' : '') + '>' + (i + 1) + '</i>';
    return '<div class="ao-cl__sthead" aria-hidden="true"><span></span><span class="ao-cl__months">' + h + '</span></div><ul class="ao-cl__strips">' + row(t, '<span class="ao-cl__cn"><b>' + esc(L('東京', 'Tokyo')) + '</b></span>')
      + D.c.map(function (c) { return row(c, '<a class="ao-cl__cn" href="' + esc(base() + 'climate/' + c.slug + '/') + '" data-nav="climate" data-country="' + c.slug + '"><b>' + esc(nm(c)) + '</b></a>'); }).join('') + '</ul>';
  }
  function drawAll() {
    var yr = mode === 'year', D = C.d;
    qa('[data-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode); });
    q('.ao-cl__ctl--y').hidden = !yr; q('.ao-cl__ctl--m').hidden = yr;
    q('.ao-cl__tbbox').innerHTML = yr ? stripsAll() : tableAll();
    q('.ao-cl__cap').textContent = (yr ? L('帯は1月から12月まで、色は地図と同じです。帯の下は、いちばん低い月といちばん高い月の数字です。', 'Each strip runs from January to December in the colours of the map; under it, the lowest and the highest month.')
      : L('色は地図と同じです。見出しを押すと多い順、もう一度押すと少ない順に並びます。', 'The colours are those of the map. Press a heading to sort by it, again for the other way round.'))
      + L('どれも標本が採れた場所の平均で、標高を確かめられない場所は入れていません。まだこの図鑑にない原種も含みます（全部で ' + num(D.species) + ' 種）。', ' All are means of the places where specimens were collected, without the places whose elevation could not be checked. Species not yet on this site are included (' + num(D.species) + ').');
    drawMap('all');
  }
  function pageAll(D) {
    var body = document.getElementById('climate-body');
    D.c.sort(function (a, b) { return b.at[1] - a.at[1]; });
    C = { d: D, name: L('中南米', 'Latin America'), slug: 'all', draw: drawAll, mark: function () { return L('黒い点は標本が採れた場所', 'dark dots: where specimens were collected'); } };
    var total = D.c.reduce(function (n, c) { return n + c.places; }, 0), lab = D.c.slice().sort(function (a, b) { return b.species - a.species; });
    body.innerHTML = '<div class="ao-cl"><p class="ao-cl__lead">' + esc(L('アンスリウムの標本が採れた ' + num(total) + ' か所の気候を、国ごとに1月から12月まで見られます。', 'Rain, temperature, humidity and wind, January to December, at the ' + num(total) + ' places where Anthurium specimens were collected, country by country.')) + '</p>'
      + '<div class="ao-cl__grid ao-cl__grid--all"><section class="ao-cl__colB" aria-label="' + esc(L('地図', 'Map')) + '">' + segHtml() + stepHtml(true)
      + mapHtml('all', '<div class="ao-cl__labs">' + lab.map(function (c) { return '<a class="ao-cl__cty" href="' + esc(base() + 'climate/' + c.slug + '/') + '" data-nav="climate" data-country="' + c.slug + '" style="left:' + pct(X(c.at[0])) + ';top:' + pct(Y(c.at[1])) + '">' + esc(nm(c)) + '</a>'; }).join('') + '</div>', L('中南米の地図', 'Map of Latin America')) + '</section>'
      + '<section class="ao-cl__colA" aria-labelledby="ao-cl-cmp"><h2 class="ao-cl__h" id="ao-cl-cmp">' + esc(L('国ごとにくらべる', 'Country by country')) + '</h2><p class="ao-cl__sub">' + esc(L('国の名前を押すと、その国の1年が出ます。', 'Press a country for its year.')) + '</p>'
      + '<div class="ao-cl__mode" role="group" aria-label="' + esc(L('くらべかた', 'How to compare')) + '"><button type="button" data-mode="year">' + esc(L('1年の流れ', 'The whole year')) + '</button><button type="button" data-mode="month">' + esc(L('1か月の数字', 'One month')) + '</button></div>'
      + '<div class="ao-cl__ctl--y">' + segHtml() + '</div><div class="ao-cl__ctl--m">' + stepHtml(false) + '</div><div class="ao-cl__tbbox"></div><p class="ao-cl__sub ao-cl__cap"></p></section></div>' + notes() + '</div>';
    drawAll(); labels();
  }

  /* ---------- /climate/<country>/ ---------- */
  function lat10(c) { return c[1] / 10 + .05; }
  function where(c) {
    var a = c[3], t = two(C.d.city[a[0]]);
    if (a[1] === null) return L(t + 'の近く', 'Near ' + t);
    return L(t + 'の' + ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][a[1]] + ' ' + a[2] + ' km', a[2] + ' km ' + ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][a[1]] + ' of ' + t);
  }
  function elev(e) { return (e[0] === e[1] ? num(e[0]) : num(e[0]) + L('〜', '–') + num(e[1])) + ' m'; }
  function bandName(r) { var z = r.z; return z[1] > 8000 ? L(num(z[0]) + ' m〜', 'above ' + num(z[0]) + ' m') : z[0] === 0 ? L('〜' + z[1] + ' m', 'below ' + z[1] + ' m') : L(num(z[0]) + '〜' + num(z[1]) + ' m', num(z[0]) + '–' + num(z[1]) + ' m'); }
  function has(c, i) { for (var k = 0; k < c[6].length; k += 2) if (c[6][k] === i) return c[6][k + 1]; return 0; }
  function spCells() { var i = C.d.names.indexOf(sp); return i < 0 ? [] : C.d.cells.filter(function (c) { return has(c, i); }); }
  // the mean of some places, rounded the way the files round one place
  function meanOf(cs) {
    return [0, 1, 2, 3, 4, 5].map(function (j) { var o = []; for (var m = 0; m < 12; m++) { var s = 0; cs.forEach(function (c) { s += c[5][j][m]; }); s /= cs.length; o.push(j === 0 ? Math.round(s / 5) * 5 : j === 5 ? Math.round(s * 10) / 10 : Math.round(s)); } return o; });
  }
  // what the sheet is about: one place, the places of a species, a height, or the country
  function subject() {
    var D = C.d, n;
    if (cell) return { kind: 'cell', title: esc(where(cell)), sub: two(D.prov[cell[2]]) + (cell[4] ? L('　標高 ', ', elevation ') + elev(cell[4]) : ''), k: cell[5] || null, here: L('この場所', 'This place'),
      none: L('標高を確かめられた標本がないため、この場所の気候は出していません。', 'No specimen here has an elevation we could check, so its climate is not shown.') };
    if (sp) {
      var cs = spCells(), ok = cs.filter(function (c) { return c[5]; }), lo = 1e9, hi = -1e9; n = cs.length;
      cs.forEach(function (c) { if (c[4]) { lo = Math.min(lo, c[4][0]); hi = Math.max(hi, c[4][1]); } });
      return { kind: 'sp', title: '<i>Anthurium ' + esc(sp) + '</i>' + esc(n === 1 ? L(' が採れた 1 か所', ': the one place where it was collected') : L(' が採れた ' + n + ' か所の平均', ': mean of the ' + n + ' places where it was collected')),
        sub: (hi > -1e9 ? L('標本のラベルの標高 ', 'Elevation on the labels ') + elev([lo, hi]) : '') + (ok.length < n ? L('　気候を出せるのは ' + ok.length + ' か所', '; climate for ' + ok.length + ' of them') : '') , wide: n > 1 && hi - lo >= 1000,
        k: ok.length ? meanOf(ok) : null, here: L('採れた場所', 'Its places'), none: L('標高を確かめられた標本がないため、この原種の場所の気候は出していません。', 'No specimen of this species has an elevation we could check, so no climate is shown.') };
    }
    if (band >= 0 && D.bands[band]) { var r = D.bands[band]; return { kind: 'band', title: esc(L(C.name + '　標高 ' + bandName(r) + ' の ' + num(r.n) + ' か所の平均', C.name + ', ' + bandName(r) + ': mean of ' + num(r.n) + ' places')), sub: L('標本が採れた場所を、標高で分けた平均です。', 'Places where specimens were collected, grouped by elevation.'), r: r, here: bandName(r) }; }
    return { kind: 'all', title: esc(L(C.name + 'の ' + num(C.n) + ' か所の平均', C.name + ': mean of ' + num(C.n) + ' places')), sub: L('アンスリウムの標本が採れた場所です。8 割は標高 ' + elev(C.row.el) + ' の間にあります。', 'Where Anthurium specimens were collected; eight in ten lie at ' + elev(C.row.el) + '.') + (C.n < D.cells.length ? L('標高を確かめられない ' + num(D.cells.length - C.n) + ' か所は入れていません。', ' Left out: ' + num(D.cells.length - C.n) + ' places whose elevation could not be checked.') : ''), r: C.row, here: C.name };
  }
  function scale(s) {
    var all = [].concat.apply([], s.a.concat(s.t)), mx = Math.max.apply(0, all), mn = Math.min.apply(0, all), lo = 0, hi, st;
    if (s.k === 'pr') { hi = Math.max(200, Math.ceil(mx / 100) * 100); st = hi > 800 ? 400 : hi > 300 ? 200 : 100; hi = Math.ceil(hi / st) * st; }
    else if (s.k === 'wind') { hi = Math.max(4, Math.ceil(mx)); hi += hi % 2; st = 2; }
    else if (s.k === 'tas') { lo = Math.floor(mn / 5) * 5; hi = Math.max(lo + 15, Math.ceil(mx / 5) * 5); st = 5; }   // 12-23 (Yuta さん「左側の値が粗すぎてわからない」): every 5℃ and every 10%, each with its number
    else { lo = Math.min(60, Math.floor(mn / 10) * 10); hi = 100; st = 10; }
    return { lo: lo, hi: hi, st: st };
  }
  function rowHtml(s) {
    var sc = scale(s), S = C.d.s[V[s.k].k], two2 = s.a.length === 2, y = function (x) { return ((x - sc.lo) / (sc.hi - sc.lo) * 100).toFixed(1); }, ax = '', n = Math.round((sc.hi - sc.lo) / sc.st), cols = '';
    for (var j = 0; j <= n; j++) { var v = sc.lo + j * sc.st; ax += '<i style="bottom:' + y(v) + '%">' + (n <= 3 || s.k === 'tas' || s.k === 'rh' || j % 2 === 0 ? '<em>' + num(v) + '</em>' : '') + '</i>'; }
    var mark = function (tag, a, i, col) {
      var lo = a[0][i], hi = two2 ? a[1][i] : lo, st;
      if (two2) st = 'bottom:' + y(lo) + '%;height:max(4px,' + (y(hi) - y(lo)).toFixed(1) + '%)' + (col ? ';background:' + cls(S, (lo + hi) / 2) : '');
      else if (s.k === 'pr' || s.k === 'wind') st = 'bottom:0;height:max(2px,' + y(lo) + '%)' + (col ? ';background:' + cls(S, lo) : '');
      else st = 'bottom:calc(' + y(lo) + '% - 4px);height:8px' + (col ? ';background:' + cls(S, lo) : '');
      return '<' + tag + ' style="' + st + '"></' + tag + '>';
    };
    for (var i = 0; i < 12; i++) cols += '<span' + (i === month ? ' class="on"' : '') + '>' + mark('i', s.a, i, 1) + mark('u', s.t, i, 0) + '</span>';
    return '<div class="ao-cl__r ao-cl__r--' + s.k + '"><p class="ao-cl__rcap"><b>' + esc(L(V[s.k].ja, V[s.k].en)) + '</b><span>' + esc(V[s.k].u + L('　', ', ') + kind(s.k, two2)) + '</span></p><div class="ao-cl__plot" style="--n:' + n + '"><div class="ao-cl__ax">' + ax + '</div><div class="ao-cl__cols">' + cols + '</div></div></div>';
  }
  function best(a, f) { var k = 0; for (var i = 1; i < 12; i++) if (f(a[i], a[k])) k = i; return k; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function facts(ser) {
    var pr = ser[0], ta = ser[1], gt = function (x, y) { return x > y; }, lt = function (x, y) { return x < y; }, w = best(pr.a[0], gt), d = best(pr.a[0], lt), o = [], r10 = function (x) { return num(Math.round(x / 10) * 10); };
    o.push(L('1年の雨は合わせて約 ' + r10(sum(pr.a[0])) + ' mm（東京は約 ' + r10(sum(pr.t[0])) + ' mm）。', 'About ' + r10(sum(pr.a[0])) + ' mm of rain in the year (Tokyo: about ' + r10(sum(pr.t[0])) + ' mm).'));
    o.push(L('雨がいちばん多いのは ' + mName(w) + '（' + fmt('pr', pr.a, w) + '）、少ないのは ' + mName(d) + '（' + fmt('pr', pr.a, d) + '）。', 'Wettest month: ' + mName(w) + ' (' + fmt('pr', pr.a, w) + '); driest: ' + mName(d) + ' (' + fmt('pr', pr.a, d) + ').'));
    if (ta.a.length === 2) { var c = best(ta.a[0], lt), h = best(ta.a[1], gt), tc = best(ta.t[0], lt), th = best(ta.t[1], gt);
      o.push(L('1年でいちばん低い月の最低気温は ' + ta.a[0][c] + '℃（' + mName(c) + '）、いちばん高い月の最高気温は ' + ta.a[1][h] + '℃（' + mName(h) + '）。東京は ' + ta.t[0][tc] + '℃ と ' + ta.t[1][th] + '℃。', 'Lowest monthly low: ' + ta.a[0][c] + '℃ (' + mName(c) + '); highest monthly high: ' + ta.a[1][h] + '℃ (' + mName(h) + '). Tokyo: ' + ta.t[0][tc] + '℃ and ' + ta.t[1][th] + '℃.')); }
    else { var a = ta.a[0], t = ta.t[0], hi = best(a, gt), lo = best(a, lt);
      o.push(L('平均気温は ' + a[lo].toFixed(1) + '℃（' + mName(lo) + '）から ' + a[hi].toFixed(1) + '℃（' + mName(hi) + '）で、1年の差は ' + (a[hi] - a[lo]).toFixed(1) + '℃。東京の差は ' + (Math.max.apply(0, t) - Math.min.apply(0, t)).toFixed(1) + '℃。', 'Mean temperature runs from ' + a[lo].toFixed(1) + '℃ (' + mName(lo) + ') to ' + a[hi].toFixed(1) + '℃ (' + mName(hi) + '): ' + (a[hi] - a[lo]).toFixed(1) + '℃ across the year. In Tokyo: ' + (Math.max.apply(0, t) - Math.min.apply(0, t)).toFixed(1) + '℃.')); }
    return '<ul class="ao-cl__facts">' + o.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
  }
  function numTable(ser, S) {
    var h = '<tr><th scope="col"></th><th scope="col"></th>', i; for (i = 0; i < 12; i++) h += '<th scope="col"' + (i === month ? ' class="on"' : '') + '>' + (en() ? MEN[i].slice(0, 3) : i + 1 + '月') + '</th>';
    var b = ser.map(function (s) {
      var line = function (a) { var o = ''; for (var i = 0; i < 12; i++) o += '<td' + (i === month ? ' class="on"' : '') + '>' + esc(fmt(s.k, a, i).replace(/ ?(mm|m\/s|℃|%)$/, '')) + '</td>'; return o; };
      return '<tr class="a"><th scope="rowgroup" rowspan="2">' + esc(L(V[s.k].ja, V[s.k].en)) + '<small>' + V[s.k].u + '</small></th><th scope="row">' + esc(S.here) + '</th>' + line(s.a) + '</tr><tr><th scope="row">' + esc(L('東京', 'Tokyo')) + '</th>' + line(s.t) + '</tr>';
    }).join('');
    return '<details class="ao-cl__nums"' + (C.open ? ' open' : '') + '><summary>' + esc(L('12か月の数字を表で見る', 'All twelve months as a table')) + '</summary><div class="ao-cl__wide" tabindex="0" role="group" aria-label="' + esc(L('12か月の数字の表', 'Table of the twelve months')) + '"><table><thead>' + h + '</tr></thead><tbody>' + b + '</tbody></table></div></details>';
  }
  function topHtml(S) {
    return '<h2 class="ao-cl__h">' + S.title + '</h2>' + (S.sub ? '<p class="ao-cl__sub">' + esc(S.sub) + '</p>' : '')
      + (S.wide ? '<p class="ao-cl__warn">' + esc(L('標高の幅が広く、低い所と高い所をならした数字です。', 'These numbers blend low and high places.')) + ' <button type="button" class="ao-cl__back" data-toplaces>' + esc(L('場所ごとに見る', 'See each place')) + '</button></p>' : '')
      + (S.kind === 'cell' && sp ? '<button type="button" class="ao-cl__back" data-clear="cell">' + L('<i>' + esc(sp) + '</i> の全部の場所に戻す', 'Back to all places of <i>' + esc(sp) + '</i>') + '</button>' : '')
      + (S.kind !== 'all' ? '<button type="button" class="ao-cl__back" data-clear="all">' + esc(L(C.name + 'の平均に戻す', 'Back to the mean of ' + C.name)) + '</button>' : '')
      + (!S.k && !S.r ? '<p class="ao-cl__none">' + esc(S.none) + '</p>' : '');
  }
  // the month in four numbers; each of them is also the button that puts its picture on the map
  function tilesHtml(S) {
    var ser = S.k || S.r ? series(S) : null, bare = function (s) { return s.replace(/ ?(mm|m\/s|℃|%)$/, ''); };
    return '<div class="ao-cl__tiles" role="group" aria-label="' + esc(L(mName(month) + 'の数字。押すと地図が切り替わります', mName(month) + ' in numbers; press one to see it on the map')) + '">' + VK.map(function (k, n) {
      var s = ser && ser[n], w = s && s.a.length === 2;
      return '<button type="button" data-v="' + k + '" aria-pressed="' + (k === view) + '"' + (s ? ' aria-label="' + esc(L(V[k].ja, V[k].en) + ' ' + fmt(k, s.a, month) + L('（', ' (') + kind(k, w) + L('）、東京 ', '), Tokyo ') + fmt(k, s.t, month)) + '"' : '') + '><span>' + esc(vShort(k)) + (en() ? '' : ' <small>' + V[k].u + '</small>') + '</span><b>' + (s ? esc(bare(fmt(k, s.a, month))) : '–') + '</b>' + (s ? '<small>' + esc(en() ? V[k].u + ' ' + (k === 'pr' ? 'total' : w ? 'range' : 'mean') : kind(k, w)) + '</small>' : '') + '</button>';
    }).join('') + '</div>' + (ser ? '<div class="ao-cl__tyo" aria-hidden="true"><span>' + esc(L('東京の' + mName(month), 'Tokyo, ' + mName(month))) + '</span>' + ser.map(function (s) { return '<b>' + esc(fmt(s.k, s.t, month)) + '</b>'; }).join('') + '</div>' : '');
  }
  function yearHtml(S) {
    if (!S.k && !S.r) return '';
    var ser = series(S), mb = '', h = '<h2 class="ao-cl__h">' + esc(L(S.here + 'の1年', S.kind === 'all' || S.kind === 'band' ? 'The year: ' + S.here : 'The year here')) + '</h2>';
    for (var i = 0; i < 12; i++) mb += '<button type="button" data-m="' + i + '" tabindex="' + (i === month ? 0 : -1) + '" aria-pressed="' + (i === month) + '" aria-label="' + esc(mName(i) + ': ' + ser.map(function (s) { return L(V[s.k].ja, V[s.k].en) + ' ' + fmt(s.k, s.a, i); }).join(L('、', ', '))) + '">' + (i + 1) + '</button>';
    h += '<div class="ao-cl__sheet"><p class="ao-cl__leg" aria-hidden="true"><span><i></i>' + esc(S.here) + '</span><span><u></u>' + esc(L('東京', 'Tokyo')) + '</span></p>' + ser.map(rowHtml).join('') + '<div class="ao-cl__mbtn" role="group" aria-label="' + esc(L('月を選ぶ（左右の矢印キーでも動かせます）', 'Choose a month (the left and right arrow keys work too)')) + '">' + mb + '</div></div>';
    return h + facts(ser) + numTable(ser, S);
  }
  function spHtml(S) {
    var D = C.d, G = C.guide, N = 12, h = '', one = function (x) { return '<li><button type="button" data-sp="' + esc(x[0]) + '"><i>' + esc(x[0]) + '</i></button><small>' + esc(L(x[1] + '回', '×' + x[1])) + '</small></li>'; };
    if (S.kind === 'cell') {
      var inn = [], out = [], c = cell;
      for (var i = 0; i < c[6].length; i += 2) { var n = D.names[c[6][i]]; (G[n] ? inn : out).push([n, c[6][i + 1]]); }
      h = '<h2 class="ao-cl__h">' + esc(L('ここで採れた原種 ' + (c[6].length / 2) + ' 種', (c[6].length / 2) + ' species collected here')) + '</h2>';
      if (inn.length) h += '<h3>' + esc(L('この図鑑にある原種', 'On this site')) + '</h3><p class="ao-cl__in">' + inn.map(function (x) { return G[x[0]]; }).join('') + '</p>';
      if (out.length) h += (inn.length ? '<h3>' + esc(L('まだ図鑑にない原種', 'Not on this site yet')) + '</h3>' : '') + '<ul>' + (more ? out : out.slice(0, N)).map(one).join('') + '</ul>' + (out.length > N && !more ? '<button type="button" class="ao-cl__more" data-more>' + esc(L('残り ' + (out.length - N) + ' 種を見る', 'Show ' + (out.length - N) + ' more')) + '</button>' : '');
      return h + '<p class="ao-cl__sub">' + esc(L('回数は標本が採られた回数です。名前を押すと、その原種が採れた場所の気候に切り替わります。', 'The number is how often it was collected. Press a name for the climate of the places where that species was collected.')) + '</p>';
    }
    if (S.kind === 'sp') {
      var k = D.names.indexOf(sp), cs = spCells().sort(function (a, b) { return has(b, k) - has(a, k); });
      h = '<h2 class="ao-cl__h">' + L('<i>' + esc(sp) + '</i> が採れた場所', 'Where <i>' + esc(sp) + '</i> was collected') + '</h2>' + (G[sp] ? '<p class="ao-cl__in">' + G[sp] + '</p><p class="ao-cl__sub">' + esc(L('上の名前から図鑑のページへ行けます。', 'The name above opens its page on this site.')) + '</p>' : '<p class="ao-cl__sub">' + esc(L('この原種は、まだ図鑑にありません。', 'This species is not on this site yet.')) + '</p>')
        + '<ul class="ao-cl__pl">' + (more ? cs : cs.slice(0, N)).map(function (c) { return '<li><button type="button" data-cell="' + D.cells.indexOf(c) + '">' + esc(where(c)) + '</button><small>' + esc((c[4] ? elev(c[4]) + L('・', ', ') : '') + L(has(c, k) + '回', '×' + has(c, k))) + '</small></li>'; }).join('') + '</ul>'
        + (cs.length > N && !more ? '<button type="button" class="ao-cl__more" data-more>' + esc(L('残り ' + (cs.length - N) + ' か所を見る', 'Show ' + (cs.length - N) + ' more')) + '</button>' : '');
      return h + '<p class="ao-cl__sub">' + esc(L('場所を押すと、その場所だけの1年に切り替わります。', 'Press a place for the year of that place alone.')) + '</p>';
    }
    var inG = D.names.filter(function (n) { return G[n]; });
    h = '<h2 class="ao-cl__h">' + esc(L(C.name + 'で採れた原種 ' + D.names.length + ' 種', D.names.length + ' species collected in ' + C.name)) + '</h2>';
    if (inG.length) h += '<h3>' + esc(L('この図鑑にある原種 ' + inG.length + ' 種', inG.length + ' of them on this site')) + '</h3><p class="ao-cl__in">' + (more ? inG : inG.slice(0, N)).map(function (n) { return G[n]; }).join('') + '</p>' + (inG.length > N && !more ? '<button type="button" class="ao-cl__more" data-more>' + esc(L('残り ' + (inG.length - N) + ' 種を見る', 'Show ' + (inG.length - N) + ' more')) + '</button>' : '');
    return h + '<p class="ao-cl__sub">' + esc(L('名前を押すと図鑑のページが開きます。原種ごとの気候は、このページのはじめの「原種」で選ぶと出ます。', 'A name opens its page on this site. For the climate of one species, choose it under “Species” at the top of this page.')) + '</p>';
  }
  function peekHtml(S) {
    if (S.kind === 'cell') return '<div class="ao-cl__got"><p class="ao-cl__pt">' + S.title + '</p>' + (S.k ? '<dl><dt>' + esc(mName(month)) + '</dt>' + series(S).map(function (s) { return '<dd><span>' + esc(vShort(s.k)) + '</span> <b>' + esc(fmt(s.k, s.a, month)) + '</b></dd>'; }).join('') + '</dl><button type="button" class="ao-cl__tosheet" data-toyear>' + I.down + '<span>' + esc(L('この場所の1年を見る', 'See the year of this place')) + '</span></button>' : '<p class="ao-cl__sub">' + esc(S.none) + '</p>') + '</div>';
    if (S.kind === 'sp') { var cs = spCells(), k = C.d.names.indexOf(sp), t = 0; cs.forEach(function (c) { t += has(c, k); }); return '<p class="ao-cl__sub">' + esc(L('黄色の四角が採れた場所です（' + t + ' 回）。押すと、その場所だけの気候が出ます。', 'Yellow squares: where it was collected (' + t + (t === 1 ? ' time' : ' times') + '). Press one for that place alone.')) + '</p>'; }
    return '<p class="ao-cl__sub">' + esc(L('四角を押すと、その場所の気候と採れた原種が出ます。小さくて押しにくいときは、＋で地図を大きくしてください。', 'Press a square for the climate of that place and its species. If the squares are too small, enlarge the map with +.')) + '</p>';
  }
  function placeOpts(p) {
    var D = C.d, cs = D.cells.filter(function (c) { return c[2] === p; }).sort(function (a, b) { return two(D.city[a[3][0]]).localeCompare(two(D.city[b[3][0]]), en() ? 'en' : 'ja') || a[3][2] - b[3][2]; });
    return '<option value="">' + esc(L('場所を選ぶ（' + cs.length + ' か所）', 'Choose a place (' + cs.length + ')')) + '</option>' + cs.map(function (c) { return '<option value="' + D.cells.indexOf(c) + '">' + esc(where(c) + (c[4] ? L('　', ', ') + elev(c[4]) : '') + (c[5] ? '' : L('（気候なし）', ' (no climate)'))) + '</option>'; }).join('');
  }
  function syncPickers() {
    var D = C.d, pv = q('#ao-cl-prov'), pl = q('#ao-cl-place'), p = cell ? cell[2] : pv.value === '' ? -1 : +pv.value;
    q('#ao-cl-pick').value = sp; if (q('#ao-cl-band')) q('#ao-cl-band').value = cell || sp ? -1 : band;
    if (cell) pv.value = p;
    if (pl.getAttribute('data-p') !== String(p)) { pl.innerHTML = p < 0 ? '<option value="">' + esc(L('先に地域を選ぶ', 'Choose a region first')) + '</option>' : placeOpts(p); pl.setAttribute('data-p', p); pl.disabled = p < 0; }
    pl.value = cell ? D.cells.indexOf(cell) : '';
  }
  function drawOne() {
    var S = subject(), D = C.d, i = sp ? D.names.indexOf(sp) : -1, s = q('.ao-cl__sel');
    drawMap(C.slug);
    q('.ao-cl__top').innerHTML = topHtml(S);
    q('.ao-cl__nowbox').innerHTML = tilesHtml(S);
    q('#ao-cl-year').innerHTML = yearHtml(S); q('#ao-cl-year').hidden = !S.k && !S.r;
    q('.ao-cl__spp').innerHTML = spHtml(S);
    q('.ao-cl__peek').innerHTML = peekHtml(S);
    D.cells.forEach(function (c) { c.el.classList.toggle('on', i >= 0 && !!has(c, i)); });
    q('.ao-cl__map').classList.toggle('is-pick', i >= 0);
    s.hidden = !cell; if (cell) { s.style.left = pct(X(cell[0] / 10 + .05)); s.style.top = pct(Y(lat10(cell))); }
    syncPickers();
  }
  function centre() { if (!cell) return; var s = q('.ao-cl__scroll'), m = q('.ao-cl__map'); s.scrollTo(X(cell[0] / 10 + .05) * m.offsetWidth - s.clientWidth / 2, Y(lat10(cell)) * m.offsetHeight - s.clientHeight / 2); }
  // the first step goes to the chosen place; after that the middle of what is on the screen stays in the middle
  function setZoom(z) {
    var s = q('.ao-cl__scroll'), m = q('.ao-cl__map'), first = zoom === 1 && cell, x = (s.scrollLeft + s.clientWidth / 2) / m.offsetWidth, y = (s.scrollTop + s.clientHeight / 2) / m.offsetHeight;
    zoom = Math.max(1, Math.min(8, z)); m.style.width = zoom * 100 + '%'; q('[data-zoom="2"]').disabled = zoom >= 8; q('[data-zoom=".5"]').disabled = zoom <= 1;
    labels();
    if (first) centre(); else s.scrollTo(x * m.offsetWidth - s.clientWidth / 2, y * m.offsetHeight - s.clientHeight / 2);
  }
  function pageOne(D, A, want, back) {
    var body = document.getElementById('climate-body'), W = 1000, H = Math.round(W / D.asp), b = D.b, cw = W * .1 / (b[2] - b[0]), ch = H * .1 / (b[3] - b[1]), k = Math.max(.5, Math.min(3, 8 / cw));
    C = { d: D, name: nm(D), slug: D.slug, row: A.c.filter(function (c) { return c.slug === D.slug; })[0], draw: drawOne, guide: window._aoClimate.guide(D.names), open: false, n: D.cells.filter(function (c) { return c[5]; }).length,
      mark: function () { return sp ? L('黄色の四角は選んだ原種が採れた場所', 'yellow squares: the chosen species') : L('白い四角は標本が採れた場所', 'white squares: where specimens were collected'); } };
    if (last !== D.slug || (want && !back)) { cell = null; sp = want && D.names.indexOf(want) !== -1 ? want : ''; band = -1; more = false; } last = D.slug; zoom = 1;
    var inG = D.names.filter(function (n) { return C.guide[n]; }), opt = function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; };
    var provs = D.prov.map(function (p, i) { return [two(p), i, D.cells.filter(function (c) { return c[2] === i; }).length]; }).sort(function (x, y) { return x[0].localeCompare(y[0], en() ? 'en' : 'ja'); });
    body.innerHTML = '<div class="ao-cl"><p class="ao-cl__lead">' + esc(L('アンスリウムの標本が採れた場所の気候を、1月から12月まで、東京とならべて見られます。', 'The climate, January to December, of the places in ' + C.name + ' where Anthurium specimens were collected, beside Tokyo.')) + '</p>'
      + '<div class="ao-cl__who">' + (D.bands.length > 1 ? '<label><span>' + esc(L('標高', 'Elevation')) + '</span><select id="ao-cl-band"><option value="-1">' + esc(L('すべて', 'All')) + '</option>' + D.bands.map(function (r, i) { return '<option value="' + i + '">' + esc(bandName(r)) + '</option>'; }).join('') + '</select></label>' : '')
      + '<label><span>' + esc(D.bands.length > 1 ? L('または 原種', 'or Species') : L('原種', 'Species')) + '</span><select id="ao-cl-pick"><option value="">' + esc(L('すべて（' + D.names.length + ' 種）', 'All (' + D.names.length + ')')) + '</option>' + (inG.length ? '<optgroup label="' + esc(L('この図鑑にある原種', 'On this site')) + '">' + inG.map(opt).join('') + '</optgroup>' : '') + '<optgroup label="' + esc(L('まだ図鑑にない原種', 'Not on this site yet')) + '">' + D.names.filter(function (n) { return !C.guide[n]; }).map(opt).join('') + '</optgroup></select></label></div>'
      + '<div class="ao-cl__grid"><section class="ao-cl__card" id="ao-cl-sheet" tabindex="-1" aria-label="' + esc(L('その月の気候と地図', 'The month and the map')) + '"><div class="ao-cl__top"></div>' + stepHtml(true) + '<div class="ao-cl__nowbox"></div>'
      + mapHtml(D.slug, '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"></svg><div class="ao-cl__labs">' + D.lab.map(function (l) { return '<span class="ao-cl__lab' + (l[4] ? ' ao-cl__lab--c' : '') + '" style="left:' + pct(X(l[2])) + ';top:' + pct(Y(l[3])) + '">' + esc(two(l)) + '</span>'; }).join('') + '</div><div class="ao-cl__sel" hidden></div>', L(C.name + 'の地図', 'Map of ' + C.name))
      + '<div class="ao-cl__peek" aria-live="polite"></div>'
      + '<details class="ao-cl__names"><summary>' + esc(L('地名の一覧から場所を選ぶ', 'Choose a place by name')) + '</summary><div class="ao-cl__two"><select id="ao-cl-prov" aria-label="' + esc(L('地域', 'Region')) + '"><option value="">' + esc(L('地域を選ぶ', 'Choose a region')) + '</option>' + provs.map(function (p) { return '<option value="' + p[1] + '">' + esc(p[0] + L('（' + p[2] + '）', ' (' + p[2] + ')')) + '</option>'; }).join('') + '</select><select id="ao-cl-place" aria-label="' + esc(L('場所', 'Place')) + '" disabled></select></div></details></section>'
      + '<div class="ao-cl__right"><section class="ao-cl__card" id="ao-cl-year" tabindex="-1" aria-label="' + esc(L('1年の気候', 'The year')) + '"></section>'
      + '<section class="ao-cl__spp" tabindex="-1" aria-label="' + esc(L('原種と場所', 'Species and places')) + '"></section></div></div>'
      + '<p class="ao-cl__links">' + (window._aoClimate.place(D.en) || '') + '<a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('ほかの国の気候を見る', 'Other countries')) + '</a></p>' + notes() + '</div>';
    var svg = q('.ao-cl__map svg'), NS = 'http://www.w3.org/2000/svg';
    D.cells.forEach(function (c) { var r = document.createElementNS(NS, 'rect'); r.setAttribute('x', (X(c[0] / 10 + .05) * W - cw * k / 2).toFixed(1)); r.setAttribute('y', (Y(lat10(c)) * H - ch * k / 2).toFixed(1)); r.setAttribute('width', (cw * k).toFixed(1)); r.setAttribute('height', (ch * k).toFixed(1)); svg.appendChild(r); c.el = r; });
    drawOne(); labels(); q('.ao-cl__map').classList.toggle('is-many', D.cells.length > 1200);
  }

  /* ---------- pressing things ---------- */
  function calm() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function goTo(sel) { var e = q(sel); if (!e) return; e.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); e.focus({ preventScroll: true }); }
  // after a choice in a list the result is brought to the top, unless it is already there
  function show() { var e = q('#ao-cl-sheet'), t = e.getBoundingClientRect().top; if (t < 56 || t > window.innerHeight * .3) e.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }
  // the redrawn button keeps the keyboard's place
  function redraw(b) {
    var keys = ['data-m', 'data-go', 'data-v', 'data-band', 'data-sort', 'data-sp', 'data-cell', 'data-more', 'data-clear', 'data-mode'], sel = '', box = '';
    if (b) { keys.some(function (k) { if (b.hasAttribute(k)) { sel = '[' + k + '="' + b.getAttribute(k) + '"]'; return true; } }); ['#ao-cl-sheet', '#ao-cl-year', '.ao-cl__colB', '.ao-cl__spp', '.ao-cl__colA'].some(function (x) { if (b.closest(x)) { box = x + ' '; return true; } }); }
    var had = b && document.activeElement === b;
    C.draw();
    if (had && sel && !document.body.contains(b)) { var f = q(box + sel) || q(box.trim()); if (f && f.focus) f.focus({ preventScroll: true }); }
  }
  function onClick(e) {
    if (!C) return;
    var b = e.target.closest('[data-m],[data-v],[data-go],[data-play],[data-zoom],[data-sp],[data-more],[data-sort],[data-mode],[data-cell],[data-clear],[data-toyear],[data-toplaces]');
    if (!b) {
      var sh = e.target.closest('.ao-cl__cols,.ao-cl__bar,.ao-cl__months');
      if (sh) { var R = sh.getBoundingClientRect(), mi = Math.max(0, Math.min(11, Math.floor((e.clientX - R.left) / R.width * 12))); stop(); month = mi; C.draw(); return; }
      var m = C.slug !== 'all' && e.target.closest('.ao-cl__map'); if (!m) return;
      var r = m.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, bestC = null, bd = 1e9, i = sp ? C.d.names.indexOf(sp) : -1;
      C.d.cells.forEach(function (c) { if (i >= 0 && !has(c, i)) return; var d = Math.hypot(X(c[0] / 10 + .05) * r.width - x, Y(lat10(c)) * r.height - y); if (d < bd) { bd = d; bestC = c; } });
      if (bestC && bd < 44) { cell = bestC; band = -1; more = false; C.draw(); var pk = q('.ao-cl__got'); if (pk && pk.offsetHeight && pk.getBoundingClientRect().bottom > window.innerHeight - 84) pk.scrollIntoView({ block: 'end', behavior: calm() ? 'auto' : 'smooth' }); } return;
    }
    if (b.hasAttribute('data-toyear')) { goTo('#ao-cl-year'); return; }
    if (b.hasAttribute('data-toplaces')) { goTo('.ao-cl__spp'); return; }
    if (b.hasAttribute('data-play')) {
      if (timer) { stop(); q('[data-play]').focus({ preventScroll: true }); return; }
      for (var j = 0; j < 12; j++) (new Image()).src = pic(C.slug, view + '-' + pad(j) + '.webp');
      timer = setInterval(function () { if (!C || !document.getElementById('page-climate').classList.contains('active')) { stop(); return; } month = (month + 1) % 12; var a = document.activeElement, pl = a && a.hasAttribute && a.hasAttribute('data-play'); C.draw(); if (pl) q('[data-play]').focus({ preventScroll: true }); }, 1300);
      C.draw(); q('[data-play]').focus({ preventScroll: true }); return;
    }
    if (b.hasAttribute('data-zoom')) { setZoom(zoom * +b.getAttribute('data-zoom')); return; }
    if (b.hasAttribute('data-more')) more = true;
    else if (b.hasAttribute('data-sp')) { sp = b.getAttribute('data-sp'); cell = null; band = -1; more = false; C.draw(); goTo('#ao-cl-sheet'); return; }
    else if (b.hasAttribute('data-cell')) { cell = C.d.cells[+b.getAttribute('data-cell')]; more = false; C.draw(); centre(); goTo('#ao-cl-sheet'); return; }
    else if (b.hasAttribute('data-clear')) { cell = null; more = false; if (b.getAttribute('data-clear') === 'all') { sp = ''; band = -1; } C.draw(); q('#ao-cl-sheet').focus({ preventScroll: true }); return; }
    else if (b.hasAttribute('data-mode')) mode = b.getAttribute('data-mode');
    else if (b.hasAttribute('data-sort')) { var sk = b.getAttribute('data-sort'); sortUp = sk !== '' && sk === sortK && !sortUp; sortK = sk; if (sortK) view = sortK; }
    else if (b.hasAttribute('data-v')) view = b.getAttribute('data-v');
    else { stop(); month = b.hasAttribute('data-m') ? +b.getAttribute('data-m') : (month + 12 + +b.getAttribute('data-go')) % 12; }
    redraw(b);
  }
  function onChange(e) {
    if (!C || C.slug === 'all') return; var t = e.target;
    if (t.id === 'ao-cl-pick') { sp = t.value; cell = null; band = -1; more = false; C.draw(); show(); }
    else if (t.id === 'ao-cl-band') { band = +t.value; cell = null; sp = ''; more = false; C.draw(); show(); }
    else if (t.id === 'ao-cl-prov') { cell = null; more = false; C.draw(); }
    else if (t.id === 'ao-cl-place' && t.value !== '') { cell = C.d.cells[+t.value]; band = -1; more = false; C.draw(); centre(); show(); }
  }
  function onKey(e) {   // on the month buttons of the sheet the arrow keys move the month
    var b = e.target.closest && e.target.closest('.ao-cl__mbtn [data-m]'); if (!b || !C || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); stop(); month = (month + (e.key === 'ArrowLeft' ? 11 : 1)) % 12; C.draw(); var f = q('.ao-cl__mbtn [data-m="' + month + '"]'); if (f) f.focus({ preventScroll: true });
  }

  window._aoRenderClimate = function (slug, want, back) {   // want: the species to open with (?sp=); after 戻る the reader's own last choice stays
    var body = document.getElementById('climate-body'), my = ++seq; if (!body) return;
    if (!body._ao) {
      body._ao = true; body.addEventListener('click', onClick); body.addEventListener('change', onChange); body.addEventListener('keydown', onKey);
      body.addEventListener('toggle', function (e) { if (C && e.target.classList && e.target.classList.contains('ao-cl__nums')) C.open = e.target.open; }, true);
    }
    if (timer) { clearInterval(timer); timer = 0; } C = null;
    if (!body._aoSize) { body._aoSize = true; var t = 0; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (C) labels(); }, 200); }); }
    var known = window._aoClimate.countries.filter(function (c) { return c[0] === slug; })[0], title = document.getElementById('climate-title'), cr = document.getElementById('climate-crumb');
    if (slug && !known) { title.textContent = L('現地の気候', 'Climate in the wild'); body.innerHTML = '<p class="empty-state">' + esc(L('この国の気候のページはありません。', 'There is no climate page for this country.')) + '</p><p class="ao-cl__links"><a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('国の一覧へ', 'All countries')) + '</a></p>'; return; }
    title.textContent = slug ? L(known[1] + 'の気候', 'Climate of ' + known[2]) : L('現地の気候', 'Climate in the wild');
    cr.innerHTML = slug ? '<a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('現地の気候', 'Climate in the wild')) + '</a><span class="breadcrumb__sep">/</span><span>' + esc(L(known[1], known[2])) + '</span>' : '<span>' + esc(L('現地の気候', 'Climate in the wild')) + '</span>';
    body.innerHTML = '<div class="loading-text p-xl">' + esc(L('読み込み中…', 'Loading…')) + '</div>';
    Promise.all([get(slug || 'all'), get('all')]).then(function (r) { if (my !== seq) return; if (!slug) { pageAll(r[0]); return; } /* nothing in it comes from the records */ window._aoClimate.ready(function () { if (my !== seq) return; pageOne(r[0], r[1], want, back); }); }, function () { if (my === seq) body.innerHTML = '<p class="empty-state">' + esc(L('気候のデータを読み込めませんでした。通信を確かめて、もう一度開いてください。', 'The climate data could not be loaded. Check the connection and open the page again.')) + '</p>'; });
  };
})();
