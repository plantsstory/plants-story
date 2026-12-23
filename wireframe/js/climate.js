/* ============================================================
   現地の気候 (12-23, Yuta さん): /climate/ and /climate/<country>/
   The months of the places where Anthurium specimens were collected, country by country: rain, temperature, humidity and wind.
   archive.js loads this file and css/climate.css when one of these pages opens. The numbers (data/climate/*.json) and the
   pictures (images/climate/<country>/) are made by scripts/climate-map/; no person and no AI fills them. Places are squares
   of 0.1 degree (about 11 km); no finer position is in the files.
   ============================================================ */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src, ver = me && me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
  var root = me ? new URL('../', me).href : '/', cache = {}, C = null, seq = 0;
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(x) { return Number(x).toLocaleString('en-US'); }
  function base() { return window._aoClimate.base(); }
  function mName(i) { return L((i + 1) + '月', ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][i]); }
  function pad(m) { return (m < 9 ? '0' : '') + (m + 1); }
  function nm(o) { return en() ? o.en : o.ja; }
  function two(a) { return en() ? a[1] : a[0]; }
  // the four things the map can show. k = the scale in the data, row = the averages, f = how a number is written
  var V = {
    pr: { k: 'rain', ja: '雨', en: 'Rain', unit: ['1か月の雨（mm）', 'Rain in the month (mm)'], f: function (x) { return num(x) + ' mm'; } },
    tas: { k: 'temp', ja: '気温', en: 'Temperature', unit: ['平均気温（℃）', 'Mean temperature (℃)'], f: function (x) { return Math.round(x) + '℃'; } },
    rh: { k: 'rh', ja: '湿度', en: 'Humidity', unit: ['平均の湿度（%）', 'Mean relative humidity (%)'], f: function (x) { return Math.round(x) + '%'; } },
    wind: { k: 'wind', ja: '風', en: 'Wind', unit: ['平均の風速（m/s）', 'Mean wind speed (m/s)'], f: function (x) { return x.toFixed(1) + ' m/s'; } }
  };
  var VK = ['pr', 'tas', 'rh', 'wind'];
  var month = new Date().getMonth(), view = 'pr', cell = null, sp = '', zoom = 1, all = false, timer = 0;
  function cls(S, x) { var i = 0; while (i < S[0].length && x >= S[0][i]) i++; return S[1][i]; }
  function get(slug) {
    if (!cache[slug]) cache[slug] = fetch(root + 'data/climate/' + slug + '.json' + ver).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function (e) { delete cache[slug]; throw e; });
    return cache[slug];
  }
  function pic(slug, name) { return root + 'images/climate/' + slug + '/' + name + ver; }
  var I = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M7 4.5v15l12-7.5z"/></svg>', stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>'
  };
  function q(s) { return document.querySelector('#climate-body ' + s); }
  function qa(s) { return Array.prototype.slice.call(document.querySelectorAll('#climate-body ' + s)); }

  /* ---------- the parts both pages share ---------- */
  function barHtml() {
    return '<div class="ao-cl__seg" role="group" aria-label="' + esc(L('地図で見るもの', 'What the map shows')) + '">' + VK.map(function (k) { return '<button type="button" data-v="' + k + '">' + esc(L(V[k].ja, en() && k === 'tas' ? 'Temp.' : V[k].en)) + '</button>'; }).join('') + '</div>'
      + '<div class="ao-cl__step"><button type="button" data-go="-1" aria-label="' + esc(L('前の月', 'Previous month')) + '">' + I.prev + '</button><span class="ao-cl__now" aria-live="polite"></span><button type="button" data-go="1" aria-label="' + esc(L('次の月', 'Next month')) + '">' + I.next + '</button>'
      + '<button type="button" class="ao-cl__play" data-play>' + I.play + '<span></span></button></div>';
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
  function pct(x) { return (x * 100).toFixed(2) + '%'; }
  // the coloured rows: twelve months of each height (a country's page) or of each country (the first page)
  function rowCells(r) { var S = C.d.s[V[view].k]; return r[view].map(function (x, i) { return '<i style="background:' + cls(S, x) + '"' + (i === month ? ' class="on"' : '') + '></i>'; }).join(''); }
  function monthsHtml() { var h = ''; for (var i = 0; i < 12; i++) h += '<button type="button" data-m="' + i + '" aria-label="' + esc(mName(i)) + '" aria-pressed="' + (i === month) + '">' + (i + 1) + '</button>'; return h; }
  function drawShared(slug) {
    var S = C.d.s[V[view].k], key = view + '-' + pad(month), im = q('.ao-cl__clim');
    im.src = pic(slug, key + '.webp');
    im.alt = L(C.name + 'の' + mName(month) + 'の' + V[view].ja + 'の地図', V[view].en + ' in ' + C.name + ', ' + mName(month));
    q('.ao-cl__now').textContent = en() ? mName(month).slice(0, 3) : mName(month);
    qa('[data-v]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === view); });
    q('.ao-cl__months').innerHTML = monthsHtml();
    qa('[data-row]').forEach(function (e) { e.innerHTML = rowCells(C.rows[+e.getAttribute('data-row')]); });
    q('.ao-cl__key').innerHTML = S[1].map(function (c, i) { return '<span style="--c:' + c + '"><em>' + (i ? S[0][i - 1] : view === 'pr' || view === 'wind' ? 0 : '') + '</em></span>'; }).join('');
    q('.ao-cl__unit').textContent = L(V[view].unit[0], V[view].unit[1]) + (C.mark ? L('　', '; ') + C.mark() : '');
  }
  function playTexts() { var b = q('[data-play]'); if (!b) return; b.innerHTML = (timer ? I.stop : I.play) + '<span>' + esc(timer ? L('止める', 'Stop') : L('1年を続けて見る', 'Play the year')) + '</span>'; }
  function stop() { if (timer) { clearInterval(timer); timer = 0; playTexts(); } }

  /* ---------- /climate/: every country ---------- */
  function drawAll() {
    drawShared('all');
    var L0 = C.d.c.filter(function (c) { return c.places >= 5; }).sort(function (a, b) { return b[view][month] - a[view][month]; }), a = L0[0], z = L0[L0.length - 1], t = C.tokyo[{ pr: 0, tas: 5, rh: 3, wind: 4 }[view]][month], f = V[view].f, u = view === 'pr' ? Math.round(t) : t;
    var W = { pr: ['雨が多いのは', '少ないのは', 'Wettest', 'driest'], tas: ['暖かいのは', '涼しいのは', 'Warmest', 'coolest'], rh: ['湿度が高いのは', '低いのは', 'Most humid', 'least'], wind: ['風が強いのは', '弱いのは', 'Windiest', 'calmest'] }[view];
    q('.ao-cl__say').textContent = L(mName(month) + 'に' + W[0] + nm(a) + '（' + f(a[view][month]) + '）、' + W[1] + nm(z) + '（' + f(z[view][month]) + '）。東京は ' + f(u) + '。', W[2] + ' in ' + mName(month) + ': ' + nm(a) + ' (' + f(a[view][month]) + '); ' + W[3] + ': ' + nm(z) + ' (' + f(z[view][month]) + '). Tokyo: ' + f(u) + '.');
  }
  function pageAll(D) {
    var body = document.getElementById('climate-body');
    D.c.sort(function (a, b) { return b.at[1] - a.at[1]; });
    C = { d: D, rows: D.c, name: L('中南米', 'Latin America'), slug: 'all', tokyo: D.tokyo, draw: drawAll, mark: function () { return L('黒い点は標本が採れた場所', 'dark dots: where specimens were collected'); } };
    var total = D.c.reduce(function (n, c) { return n + c.places; }, 0), lab = D.c.slice().sort(function (a, b) { return b.species - a.species; });
    body.innerHTML = '<p class="ao-cl__lead">' + esc(L('アンスリウムの標本が採れた ' + num(total) + ' か所の気候を、国ごとに、1月から12月まで見る地図です。まだこの図鑑にない原種も含みます（' + num(D.species) + ' 種）。国を選ぶと、場所ごとの1年が出ます。', 'The climate, month by month, of the ' + num(total) + ' places where Anthurium specimens were collected, country by country. Species not yet on this site are included (' + num(D.species) + ' species). Choose a country to see each place.')) + '</p>'
      + '<div class="ao-cl__grid ao-cl__grid--all"><section class="ao-cl__main" aria-label="' + esc(L('地図', 'Map')) + '">' + barHtml()
      + mapHtml('all', '<div class="ao-cl__labs">' + lab.map(function (c) { return '<a class="ao-cl__cty" href="' + esc(base() + 'climate/' + c.slug + '/') + '" data-nav="climate" data-country="' + c.slug + '" style="left:' + pct(X(c.at[0])) + ';top:' + pct(Y(c.at[1])) + '">' + esc(nm(c)) + '</a>'; }).join('') + '</div>', L('中南米の地図', 'Map of Latin America')) + '<p class="ao-cl__say" aria-live="polite"></p></section>'
      + '<section aria-labelledby="ao-cl-year"><h2 class="ao-cl__h" id="ao-cl-year">' + esc(L('国ごとの1年', 'The year in each country')) + '</h2><p class="ao-cl__sub">' + esc(L('標本が採れた場所の平均です。北の国から順に並べています。', 'Averages of the places where specimens were collected, from north to south.')) + '</p>'
      + '<div class="ao-cl__year ao-cl__year--links"><span></span><div class="ao-cl__months"></div>' + D.c.map(function (c, i) { return '<a class="ao-cl__name" href="' + esc(base() + 'climate/' + c.slug + '/') + '" data-nav="climate" data-country="' + c.slug + '"><b>' + esc(nm(c)) + '</b><small>' + esc(L(num(c.places) + ' か所・' + c.species + ' 種', num(c.places) + ' places, ' + c.species + ' sp.')) + '</small></a><div class="ao-cl__row" data-row="' + i + '"></div>'; }).join('') + '</div></section></div>' + notes();
    drawAll(); playTexts(); labels();
  }

  /* ---------- /climate/<country>/ ---------- */
  function lat10(c) { return c[1] / 10 + .05; }
  function where(c) {
    var a = c[3], t = two(C.d.city[a[0]]);
    if (a[1] === null) return L(t + 'の近く', 'Near ' + t);
    return L(t + 'の' + ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][a[1]] + ' ' + a[2] + ' km', a[2] + ' km ' + ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][a[1]] + ' of ' + t);
  }
  // the numbers of a place in a month: rain, low to high, humidity by day and before dawn, wind
  function val(k, c, i) { return k === 'pr' ? num(c[0][i]) + ' mm' : k === 'tas' ? c[1][i] + '〜' + c[2][i] + '℃' : k === 'rh' ? (c[3][i] === c[4][i] ? c[3][i] : c[3][i] + '〜' + c[4][i]) + '%' : c[5][i].toFixed(1) + ' m/s'; }
  function enRange(s) { return en() ? s.replace('〜', '–') : s; }
  function tokyoPlace() {   // Tokyo in the same shape as a place
    if (C.tk) return C.tk;
    var t = C.d.tokyo, es = function (x) { return Math.exp(17.62 * x / (243.12 + x)); }, r = function (at) { return t[5].map(function (m, i) { return Math.round(Math.min(100, t[3][i] * es(m) / es(at[i]))); }); }, R = Math.round;
    return (C.tk = [t[0].map(R), t[1].map(R), t[2].map(R), r(t[2]), r(t[1]), t[4]]);
  }
  function chart(c) {
    var t = tokyoPlace(), H = 120, two2 = view === 'tas' || view === 'rh', a = view === 'pr' ? [c[0], t[0]] : view === 'wind' ? [c[5], t[5]] : null, lo = 0, hi, ticks;
    if (view === 'pr') { hi = Math.max(200, Math.ceil(Math.max.apply(0, a[0].concat(a[1])) / 100) * 100); var st = hi > 800 ? 400 : hi > 300 ? 200 : 100; hi = Math.ceil(hi / st) * st; ticks = st; }
    else if (view === 'wind') { hi = Math.max(4, Math.ceil(Math.max.apply(0, a[0].concat(a[1])))); hi += hi % 2; ticks = 2; }
    else if (view === 'tas') { lo = Math.min(0, Math.floor(Math.min.apply(0, c[1]) / 10) * 10); hi = 40; ticks = 10; }
    else { lo = 0; hi = 100; ticks = 25; }
    var y = function (x) { return (H - (x - lo) / (hi - lo) * H).toFixed(1); }, ax = '';
    for (var k = lo; k <= hi; k += ticks) ax += '<i style="top:' + y(k) + 'px"><em>' + num(k) + '</em></i>';
    var A = view === 'tas' ? [c[1], c[2], t[1], t[2]] : [c[3], c[4], t[3], t[4]], cols = '';
    for (var i = 0; i < 12; i++) {
      var bar = two2 ? '<i style="top:' + y(A[1][i]) + 'px;height:' + Math.max(3, y(A[0][i]) - y(A[1][i])).toFixed(1) + 'px"></i><u style="top:' + y(A[3][i]) + 'px;height:' + (y(A[2][i]) - y(A[3][i])).toFixed(1) + 'px"></u>'
        : '<i style="top:' + y(a[0][i]) + 'px;height:' + (H - y(a[0][i])).toFixed(1) + 'px"></i><u style="top:' + y(a[1][i]) + 'px"></u>';
      cols += '<button type="button" data-m="' + i + '" aria-pressed="' + (i === month) + '" aria-label="' + esc(mName(i) + ' ' + enRange(val(view, c, i)) + L('、東京 ', ', Tokyo ') + enRange(val(view, t, i))) + '">' + bar + '<span>' + (i + 1) + '</span></button>';
    }
    var cap = { pr: L('雨（mm）', 'Rain (mm)'), tas: L('気温（℃）最低〜最高', 'Temperature (℃), low to high'), rh: L('湿度（%）昼〜明け方', 'Humidity (%), day to dawn'), wind: L('風速（m/s）', 'Wind (m/s)') }[view];
    return '<div class="ao-cl__ch ao-cl__ch--' + view + (two2 ? ' is-range' : '') + '"><p class="ao-cl__cap"><b>' + esc(cap) + '</b><span><i></i>' + esc(L('東京', 'Tokyo')) + '</span></p><div class="ao-cl__plot"><div aria-hidden="true">' + ax + '</div><div class="ao-cl__cols">' + cols + '</div></div></div>';
  }
  function cardHtml() {
    var c = cell, D = C.d, k = c[5], t = tokyoPlace(), p = D.prov[c[2]], e = c[4];
    var h = '<h2>' + esc(where(c)) + '</h2><p class="ao-cl__sub">' + esc(two(p)) + (e ? L('　標高 ', ', elevation ') + (e[0] === e[1] ? num(e[0]) : num(e[0]) + L('〜', '–') + num(e[1])) + ' m' : '') + '</p>';
    if (k) h += '<p class="ao-cl__cardm">' + esc(mName(month)) + '</p><div class="ao-cl__four">' + VK.map(function (v) { return '<button type="button" data-v="' + v + '" aria-pressed="' + (v === view) + '"><span>' + esc(L(V[v].ja, V[v].en)) + '</span><b>' + esc(enRange(val(v, k, month))) + '</b><small>' + esc(L('東京 ', 'Tokyo ') + enRange(val(v, t, month))) + '</small></button>'; }).join('') + '</div>' + chart(k);
    else h += '<p class="ao-cl__none">' + esc(L('標高を確かめられた標本がないため、この場所の気候は出していません。', 'No specimen here has an elevation we could check, so its climate is not shown.')) + '</p>';
    var inn = [], out = [], G = C.guide;
    for (var i = 0; i < c[6].length; i += 2) { var n = D.names[c[6][i]]; (G[n] ? inn : out).push([n, c[6][i + 1]]); }
    var N = 12, one = function (x) { return '<li><button type="button" data-sp="' + esc(x[0]) + '"><i>' + esc(x[0]) + '</i></button><small>' + esc(L(x[1] + '回', '×' + x[1])) + '</small></li>'; };
    h += '<div class="ao-cl__sp"><h3>' + esc(L('ここで採れた原種 ' + (c[6].length / 2) + ' 種', (c[6].length / 2) + ' species collected here')) + '</h3>';
    if (inn.length) h += '<h4>' + esc(L('この図鑑にある原種', 'On this site')) + '</h4><p class="ao-cl__in">' + inn.map(function (x) { return G[x[0]]; }).join('') + '</p>';
    if (out.length) h += (inn.length ? '<h4>' + esc(L('まだ図鑑にない原種', 'Not on this site yet')) + '</h4>' : '') + '<ul>' + (all ? out : out.slice(0, N)).map(one).join('') + '</ul>' + (out.length > N && !all ? '<button type="button" class="ao-cl__more" data-more>' + esc(L('残り ' + (out.length - N) + ' 種を見る', 'Show ' + (out.length - N) + ' more')) + '</button>' : '')
      + '<p class="ao-cl__sub">' + esc(L('回数は標本が採られた回数です。名前を押すと、採れた場所だけを地図に出します。', 'The number is how often it was collected. Press a name to see only its places on the map.')) + '</p>';
    return h + '</div>';
  }
  function drawCard(keep) { if (!keep) all = false; q('.ao-cl__card').innerHTML = cell ? cardHtml() : ''; }
  function drawOne() {
    drawShared(C.slug);
    var f = V[view].f, t = C.tokyo[{ pr: 0, tas: 5, rh: 3, wind: 4 }[view]][month], u = view === 'pr' ? Math.round(t) : t;
    q('.ao-cl__say').textContent = L(mName(month) + 'の' + { pr: '雨', tas: '平均気温', rh: '平均の湿度', wind: '平均の風' }[view] + 'は、' + C.rows.map(function (r) { var z = r.z; return (z[0] === 0 ? '標高 ' + num(z[1]) + ' m より下で ' : z[1] > 8000 ? num(z[0]) + ' m より上で ' : bandName(r) + ' で ') + f(r[view][month]); }).join('、') + '。東京は ' + f(u) + '。', V[view].en + ' in ' + mName(month) + ': ' + C.rows.map(function (r) { return bandName(r) + ' ' + f(r[view][month]); }).join('; ') + '. Tokyo: ' + f(u) + '.');
    drawCard(true);
  }
  function bandName(r) { var z = r.z; return z[1] > 8000 ? L(num(z[0]) + ' m〜', 'above ' + num(z[0]) + ' m') : z[0] === 0 ? L('〜' + z[1] + ' m', 'below ' + z[1] + ' m') : L(num(z[0]) + '〜' + num(z[1]) + ' m', num(z[0]) + '–' + num(z[1]) + ' m'); }
  function choose(c, go) { cell = c; var s = q('.ao-cl__sel'); s.style.left = pct(X(c[0] / 10 + .05)); s.style.top = pct(Y(lat10(c))); drawCard(); if (go) centre(); }
  function centre() { var s = q('.ao-cl__scroll'), m = q('.ao-cl__map'); s.scrollTo(X(cell[0] / 10 + .05) * m.offsetWidth - s.clientWidth / 2, Y(lat10(cell)) * m.offsetHeight - s.clientHeight / 2); }
  // the first step goes to the chosen place; after that the middle of what is on the screen stays in the middle
  function setZoom(z) {
    var s = q('.ao-cl__scroll'), m = q('.ao-cl__map'), first = zoom === 1, x = (s.scrollLeft + s.clientWidth / 2) / m.offsetWidth, y = (s.scrollTop + s.clientHeight / 2) / m.offsetHeight;
    zoom = Math.max(1, Math.min(8, z)); m.style.width = zoom * 100 + '%'; q('[data-zoom="2"]').disabled = zoom >= 8; q('[data-zoom=".5"]').disabled = zoom <= 1;
    labels();
    if (first) centre(); else s.scrollTo(x * m.offsetWidth - s.clientWidth / 2, y * m.offsetHeight - s.clientHeight / 2);
  }
  function has(c, i) { for (var k = 0; k < c[6].length; k += 2) if (c[6][k] === i) return c[6][k + 1]; return 0; }
  function pick(n) {
    sp = n || ''; q('#ao-cl-pick').value = sp; var i = C.d.names.indexOf(sp), on = [], times = 0;
    C.d.cells.forEach(function (c) { var h = sp ? has(c, i) : 0; c.el.classList.toggle('on', !!h); if (h) { on.push(c); times += h; } });
    q('.ao-cl__map').classList.toggle('is-pick', !!sp);
    q('.ao-cl__picksay').textContent = sp ? L('Anthurium ' + sp + ' は ' + on.length + ' か所で ' + times + ' 回採られています（黄色の四角）。', 'Anthurium ' + sp + ': collected ' + times + (times === 1 ? ' time' : ' times') + ' in ' + on.length + (on.length === 1 ? ' place' : ' places') + ' (yellow squares).') : '';
    if (sp && on.indexOf(cell) < 0) { on.sort(function (a, b) { return !b[5] - !a[5] || has(b, i) - has(a, i); }); on.sort(function (a, b) { return (b[5] ? 1 : 0) - (a[5] ? 1 : 0); }); choose(on[0], true); }
    drawOne();
  }
  function pageOne(D) {
    var body = document.getElementById('climate-body'), W = 1000, H = Math.round(W / D.asp), b = D.b, cw = W * .1 / (b[2] - b[0]), ch = H * .1 / (b[3] - b[1]), k = Math.max(.5, Math.min(3, 8 / cw));
    C = { d: D, rows: D.bands, name: nm(D), slug: D.slug, tokyo: D.tokyo, draw: drawOne, guide: window._aoClimate.guide(D.names), mark: function () { return sp ? L('黄色の四角は選んだ原種が採れた場所', 'yellow squares: the chosen species') : L('白い四角は標本が採れた場所', 'white squares: where specimens were collected'); } };
    cell = null; sp = ''; zoom = 1; all = false;
    var inG = D.names.filter(function (n) { return C.guide[n]; }), opt = function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; };
    body.innerHTML = '<p class="ao-cl__lead">' + esc(L('アンスリウムの標本が採れた ' + num(D.cells.length) + ' か所を、1月から12月まで見る地図です。場所を押すと、その土地の1年と、採れた原種が出ます。', 'The ' + num(D.cells.length) + ' places in ' + C.name + ' where Anthurium specimens were collected, month by month. Press a place for its year and the species found there.')) + '</p>'
      + '<div class="ao-cl__grid"><section class="ao-cl__main" aria-label="' + esc(L('地図', 'Map')) + '">' + barHtml()
      + mapHtml(D.slug, '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"></svg><div class="ao-cl__labs">' + D.lab.map(function (l) { return '<span class="ao-cl__lab' + (l[4] ? ' ao-cl__lab--c' : '') + '" style="left:' + pct(X(l[2])) + ';top:' + pct(Y(l[3])) + '">' + esc(two(l)) + '</span>'; }).join('') + '</div><div class="ao-cl__sel"></div>', L(C.name + 'の地図', 'Map of ' + C.name))
      + '<div class="ao-cl__pick"><label for="ao-cl-pick">' + esc(L('原種で探す', 'Find a species')) + '</label><select id="ao-cl-pick"><option value="">' + esc(L('すべての原種（' + D.names.length + ' 種）', 'All ' + D.names.length + ' species')) + '</option>' + (inG.length ? '<optgroup label="' + esc(L('この図鑑にある原種', 'On this site')) + '">' + inG.map(opt).join('') + '</optgroup>' : '') + '<optgroup label="' + esc(L('まだ図鑑にない原種', 'Not on this site yet')) + '">' + D.names.filter(function (n) { return !C.guide[n]; }).map(opt).join('') + '</optgroup></select></div><p class="ao-cl__sub ao-cl__picksay" aria-live="polite"></p>'
      + '<h2 class="ao-cl__h">' + esc(L('標高ごとの1年', 'The year by elevation')) + '</h2><div class="ao-cl__year"><span></span><div class="ao-cl__months"></div>' + D.bands.map(function (r, i) { return '<span class="ao-cl__name"><b>' + esc(bandName(r)) + '</b></span><div class="ao-cl__row" data-row="' + i + '"></div>'; }).join('') + '</div><p class="ao-cl__say" aria-live="polite"></p></section>'
      + '<section class="ao-cl__card" aria-label="' + esc(L('選んだ場所', 'The chosen place')) + '"></section></div>'
      + '<p class="ao-cl__links">' + (window._aoClimate.place(D.en) || '') + '<a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('ほかの国の気候を見る', 'Other countries')) + '</a></p>' + notes();
    var svg = q('.ao-cl__map svg'), NS = 'http://www.w3.org/2000/svg';
    D.cells.forEach(function (c) { var r = document.createElementNS(NS, 'rect'); r.setAttribute('x', (X(c[0] / 10 + .05) * W - cw * k / 2).toFixed(1)); r.setAttribute('y', (Y(lat10(c)) * H - ch * k / 2).toFixed(1)); r.setAttribute('width', (cw * k).toFixed(1)); r.setAttribute('height', (ch * k).toFixed(1)); svg.appendChild(r); c.el = r; });
    choose(D.cells.filter(function (c) { return c[5]; })[0] || D.cells[0]); drawOne(); playTexts(); labels(); q('.ao-cl__map').classList.toggle('is-many', D.cells.length > 1200);
  }
  function notes() {
    var D = C.d, n = [
      L('数字は1991〜2020年ごろの平均で、特定の年の天気ではありません。標本が採れた場所の広い範囲の気候で、林の中や葉のまわりの温度・湿度・風とは違います。', 'The numbers are averages of about 1991–2020, not the weather of one year. They describe the area around each place, not the air inside the forest or around a leaf.'),
      L('気温と雨は、地形に合わせて細かく計算した世界の気候データ（CHELSA）を、中南米の公式の観測所の平年値に合わせて直した値です。観測所を1か所ずつ外して確かめたときのずれは、最高気温が平均 1.0℃、最低気温が 1.0℃、雨が月に 2 割ほどでした。', 'Temperature and rain come from CHELSA, a world climate model fitted to the terrain, moved to the official normals of weather stations in Latin America. Leaving out each station in turn, the error was 1.0℃ for the high, 1.0℃ for the low, and about a fifth for monthly rain.'),
      L('湿度は、空気中の水分（NASA）とその場所の気温からの計算です。昼の値は最高気温のとき、明け方の値は最低気温のときのものです。空港の観測とのずれは平均 4〜5 ポイントでした。', 'Humidity is worked out from the moisture in the air (NASA) and the temperature of the place: by day at the high, before dawn at the low. Against airport records the error was 4 to 5 points.'),
      L('風は地上10mの開けた場所の計算値で、林の中ではずっと弱くなります。目安として見てください。', 'Wind is a computed value for open ground at 10 m; inside a forest it is far weaker. Take it as a rough guide.'),
      L('場所は約11km四方にまとめています。同じ四方の中でも、標高が違えば気候も変わります。', 'Places are squares of about 11 km. Within one square the climate still changes with elevation.'),
      L('栽培株、位置の誤差が大きい標本、ラベルの県や標高が地図と合わない標本、公式の分布がその国にない原種は外しています。標本の名前の付け直しまでは確かめていません。', 'Grown plants, uncertain positions, labels that disagree with the map, and species not recorded for the country are left out. The names on the specimens were not re-identified.')];
    return '<details class="ao-cl__note"><summary>' + esc(L('この地図の数字と、標本の選び方', 'About the numbers and the specimens')) + '</summary><ul>' + n.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p>' + esc(L('出典: ', 'Sources: ')) + 'GBIF.org' + esc(L('（CC0・CC BY の標本だけ）', ' (CC0 and CC BY specimens only)')) + ', CHELSA v2.1, WMO Climate Normals 1991–2020 (NOAA NCEI), WMO World Weather Information Service, NASA POWER, ' + esc(L('気象庁（東京）', 'Japan Meteorological Agency (Tokyo)')) + ', WCVP (Royal Botanic Gardens, Kew), Terrain Tiles, Natural Earth</p>'
      + (D.inst && D.inst.length ? '<p>' + esc(L('標本を持つ機関: ', 'Where the specimens are kept: ')) + esc(D.inst.join(', ')) + '</p>' : '') + '</details>';
  }

  /* ---------- pressing things ---------- */
  function onClick(e) {
    if (!C) return;
    var b = e.target.closest('[data-m],[data-v],[data-go],[data-play],[data-zoom],[data-sp],[data-more]');
    if (!b) {
      var m = C.slug !== 'all' && e.target.closest('.ao-cl__map'); if (!m) return;
      var r = m.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 1e9, i = sp ? C.d.names.indexOf(sp) : -1;
      C.d.cells.forEach(function (c) { if (i >= 0 && !has(c, i)) return; var d = Math.hypot(X(c[0] / 10 + .05) * r.width - x, Y(lat10(c)) * r.height - y); if (d < bd) { bd = d; best = c; } });
      if (best && bd < 44) choose(best); return;
    }
    if (b.hasAttribute('data-play')) {
      if (timer) { stop(); return; }
      for (var j = 0; j < 12; j++) (new Image()).src = pic(C.slug, view + '-' + pad(j) + '.webp');
      timer = setInterval(function () { if (!C || !document.getElementById('page-climate').classList.contains('active')) { stop(); return; } month = (month + 1) % 12; C.draw(); }, 1300); playTexts(); return;
    }
    if (b.hasAttribute('data-zoom')) { setZoom(zoom * +b.getAttribute('data-zoom')); return; }
    if (b.hasAttribute('data-more')) { all = true; drawCard(true); return; }
    if (b.hasAttribute('data-sp')) { pick(b.getAttribute('data-sp')); q('.ao-cl__main').scrollIntoView({ block: 'start' }); return; }
    var sel = b.hasAttribute('data-m') ? '[data-m="' + b.getAttribute('data-m') + '"]' : b.hasAttribute('data-v') ? '[data-v="' + b.getAttribute('data-v') + '"]' : '', box = b.closest('.ao-cl__card') ? '.ao-cl__card ' : b.closest('.ao-cl__months') ? '.ao-cl__months ' : '';
    if (b.hasAttribute('data-v')) view = b.getAttribute('data-v'); else { stop(); month = b.hasAttribute('data-m') ? +b.getAttribute('data-m') : (month + 12 + +b.getAttribute('data-go')) % 12; }
    C.draw();
    if (box && sel) { var f = q(box + sel); if (f) f.focus({ preventScroll: true }); }   // the redrawn button keeps the keyboard's place
  }

  window._aoRenderClimate = function (slug) {
    var body = document.getElementById('climate-body'), my = ++seq; if (!body) return;
    if (!body._ao) { body._ao = true; body.addEventListener('click', onClick); body.addEventListener('change', function (e) { if (e.target.id === 'ao-cl-pick') pick(e.target.value); }); }
    stop(); C = null;
    if (!body._aoSize) { body._aoSize = true; var t = 0; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (C) labels(); }, 200); }); }
    var known = window._aoClimate.countries.filter(function (c) { return c[0] === slug; })[0], title = document.getElementById('climate-title'), cr = document.getElementById('climate-crumb');
    if (slug && !known) { title.textContent = L('現地の気候', 'Climate in the wild'); body.innerHTML = '<p class="empty-state">' + esc(L('この国の気候のページはありません。', 'There is no climate page for this country.')) + '</p><p class="ao-cl__links"><a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('国の一覧へ', 'All countries')) + '</a></p>'; return; }
    title.textContent = slug ? L(known[1] + 'の気候', 'Climate of ' + known[2]) : L('現地の気候', 'Climate in the wild');
    cr.innerHTML = slug ? '<a href="' + esc(base() + 'climate/') + '" data-nav="climate">' + esc(L('現地の気候', 'Climate in the wild')) + '</a><span class="breadcrumb__sep">/</span><span>' + esc(L(known[1], known[2])) + '</span>' : '<span>' + esc(L('現地の気候', 'Climate in the wild')) + '</span>';
    body.innerHTML = '<div class="loading-text p-xl">' + esc(L('読み込み中…', 'Loading…')) + '</div>';
    get(slug || 'all').then(function (D) { if (my !== seq) return; window._aoClimate.ready(function () { if (my !== seq) return; if (slug) pageOne(D); else pageAll(D); }); }, function () { if (my === seq) body.innerHTML = '<p class="empty-state">' + esc(L('地図を読み込めませんでした。通信を確かめて、もう一度開いてください。', 'The map could not be loaded. Check the connection and open the page again.')) + '</p>'; });
  };
})();
