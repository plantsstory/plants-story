/* Starts, from <head>, what the first screen waits for (12-13, owner: 「今日の一葉を含む最初のサイトの処理が遅い」).
   - data/cultivars.json, the list every page reads (app-core.js loadArchiveRows takes this same request)
   - on the top page, data/story-plan.json (the leaf of each day, decided at deploy by scripts/build-story-plan.js)
     and the photo of today's leaf, the largest thing on the first screen, which used to start loading only after
     every record and photo had come from Supabase (about 6 s on a phone)
   Loaded async: it never holds the page. archive.js draws the leaf; without the plan it picks one as before. */
(function () {
  if (typeof fetch !== 'function') return;
  var w = window;
  var json = function (url) {
    return fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  };
  if (!w._archiveFileP) w._archiveFileP = json('/data/cultivars.json');
  var p = location.pathname;
  if (p !== '/' && p !== '/index.html') return;
  // 12-13 (2): the plan rides in index.html itself (scripts/generate-static-pages.js puts it just before this
  // script), which saves the trip for data/story-plan.json; the file stays for a page built without it
  if (!w._storyPlanP) {
    var inline = null;
    try {
      var el = document.getElementById('story-plan-boot');
      if (el) inline = JSON.parse(el.textContent);
    } catch (e) { inline = null; }
    w._storyPlanP = inline && inline.days ? Promise.resolve(inline) : json('/data/story-plan.json');
  }
  // the reader's language as forms.js decides it
  var lang = null;
  // 12-19: an /en/ address is English whatever was saved (app-core.js aoPathLang)
  var root = location.hostname !== 'plantsstory.github.io' ? '/' : '/plants-story/';
  if ((location.pathname + '/').indexOf(root + 'en/') === 0) lang = 'en';
  // otherwise English only when the reader chose it (app-core.js: a browser's language never decides by itself)
  if (!lang && !(/bot|crawl|spider|slurp|google|headless|prerender|lighthouse|facebookexternalhit/i.test(navigator.userAgent || '') || navigator.webdriver)) try { if (localStorage.getItem('plants-story-lang') === 'en') lang = 'en'; } catch (e) {}
  if (!lang) lang = 'jp';
  var day = Math.floor((Date.now() + 9 * 36e5) / 864e5);   // archive.js storyDay: turns at 0 時 in Japan
  var L = lang === 'en' ? 'en' : 'jp';
  // 12-13 (4): the phone's copies of the photo (scripts/build-story-plan.js photoSet); a PC keeps the 800 copy
  var okSet = function (x) {
    return !!x.srcset && /^\/p\/[0-9a-f]{16}-\d+\.webp \d+w(, \/p\/[0-9a-f]{16}-\d+\.webp \d+w)*$/.test(x.srcset)
      && /^\(max-width: 640px\) \d{1,3}vw, 800px$/.test(x.sizes || '');
  };
  var okImg = function (u) { return !!u && /^(\/p\/|https:\/\/jpgbehsrglsiwijglhjo\.supabase\.co\/)/.test(u); };
  w._storyPlanP.then(function (plan) {
    var days = plan && plan.days;
    var t = days && days[day] && days[day][L];
    if (!t || !okImg(t.img)) return;
    var l = document.createElement('link');
    l.setAttribute('rel', 'preload');
    l.setAttribute('as', 'image');
    l.setAttribute('href', t.img);
    if (okSet(t)) { l.setAttribute('imagesrcset', t.srcset); l.setAttribute('imagesizes', t.sizes); }
    l.setAttribute('fetchpriority', 'high');
    document.head.appendChild(l);
    var ty = days[day - 1] && days[day - 1][L];
    whenStoryBody(function (body) { paint(body, t, ty); });
  });

  // 12-13 (5), owner 「最近追加された品種の表示は早くできる？」→「進めて」: the band 「最近更新された品種」 as the
  // deploy drew it (scripts/build-band.js, in index.html), put up as soon as its place is read. archive.js keeps it
  // when its own band comes out the same and draws the new one when something changed since the deploy.
  // put up in the task after the leaf is drawn, so the leaf goes on screen first
  function afterLeaf(fn) {
    var go = function () { setTimeout(fn, 0); };
    Promise.resolve(w._storyPlanP).then(go, go);
  }
  afterLeaf(function () { whenEl('recently-updated-grid', function (grid) {
    if (!grid.querySelector('.nstrip--wait') || grid.querySelector('.nstrip:not(.nstrip--wait)')) return;
    var band = null;
    try {
      var el = document.getElementById('band-boot');
      if (el) band = JSON.parse(el.textContent);
    } catch (e) { band = null; }
    var html = band && typeof band[L] === 'string' ? band[L] : '';
    if (html.indexOf('<div class="nstrip"') !== 0) return;
    // the photos wait until today's leaf has loaded, so on a slow phone they don't slow the leaf down
    grid.innerHTML = html.replace(/<img src="/g, '<img data-src="');
    var strip = grid.querySelector('.nstrip');
    if (!strip) return;
    strip.setAttribute('data-early', '');
    grid._earlyHtml = html;
    var started = false;
    function photos() {
      if (started) return;
      started = true;
      var imgs = grid.querySelectorAll('img[data-src]');
      for (var i = 0; i < imgs.length; i++) {
        imgs[i].setAttribute('src', imgs[i].getAttribute('data-src'));
        imgs[i].removeAttribute('data-src');
      }
    }
    window.addEventListener('load', photos);
    setTimeout(photos, 5000);
    // after the leaf above is drawn (its plan read first, as the leaf waits on it too)
    Promise.resolve(w._storyPlanP).then(function () {
      whenStoryBody(function (body) {
        setTimeout(function () {
          var img = body.querySelector('.story__figure img');
          if (!img || img.complete) return photos();
          img.addEventListener('load', photos);
          img.addEventListener('error', photos);
        }, 0);
      });
    }, photos);
    // its heading in the reader's language (archive.js newTitle), shown with it
    var sec = document.getElementById('front-new');
    var h = sec && sec.querySelector('.section-title');
    if (h) { h.textContent = L === 'en' ? 'Recently updated' : '最近更新された品種'; sec.classList.add('is-titled'); }
  }); });

  // 12-13 (3), owner 「進めて」: the leaf is drawn here, as soon as its place on the page is read, instead of after
  // every script at the end of the page has loaded and run. The copy this phone kept of today's leaf first (the
  // one archive.js drew, STORY_KEY), else the card the plan carries (scripts/build-story-plan.js cardOf), in
  // archive.js renderStory's markup. archive.js draws the leaf again when it runs and keeps this photo.
  function whenEl(id, fn) {
    var tries = 0;
    (function look() {
      var el = document.getElementById(id);
      if (el) { fn(el); return; }
      if (document.readyState !== 'loading' || ++tries > 600) return;
      setTimeout(look, 16);
    })();
  }
  function whenStoryBody(fn) { whenEl('story-body', fn); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function dateLabel() {
    try { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(/-/g, '.'); } catch (e) { return ''; }
  }
  function paint(body, t, ty) {
    if (!body.querySelector('.loading-text')) return;   // archive.js has drawn it already
    var html = '';
    try {
      var o = JSON.parse(localStorage.getItem('ao-story') || 'null');
      if (o && o.day === day && o.lang === L && o.html) html = o.html;
    } catch (e) { html = ''; }
    if (!html) {
      if (!t.href || !t.title || !t.text) return;   // a plan without the card: archive.js draws it
      var a = function (x, inner, cls) {
        return '<a href="' + esc(x.href) + '" data-nav="cultivar" data-key="' + esc(x.name) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + inner + '</a>';
      };
      html = '<figure class="story__figure">' + a(t, '<img src="' + esc(t.img) + '"' + (okSet(t) ? ' srcset="' + esc(t.srcset) + '" sizes="' + esc(t.sizes) + '"' : '') + ' alt="' + esc(t.alt || t.name) + '" fetchpriority="high" decoding="async">') + '</figure>'
        + '<h2 class="story__title">' + a(t, t.title) + '</h2>'
        + '<p class="story__cite mono">&nbsp;</p>'   // archive.js fills the citation line
        + '<p class="story__body">' + t.text + '</p>'
        + a(t, L === 'en' ? 'Read the full record →' : '全文と出典を読む →', 'story__more')
        + (L !== 'en' && ty && ty.href && ty.title && ty.name !== t.name ? '<p class="story__yesterday">昨日の一葉: ' + a(ty, ty.title) + '<span class="story__tomorrow">次の一葉は 0 時に替わります</span></p>' : '');
    }
    body.innerHTML = html;
    var fig = body.querySelector('.story__figure');
    if (fig) fig.setAttribute('data-early', '');
    var dateEl = document.getElementById('story-date');
    if (dateEl && !dateEl.textContent) dateEl.textContent = dateLabel();
  }
})();
