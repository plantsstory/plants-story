/* Text size, three steps (標準 / 大 / 特大).
   Loaded in <head> so the choice is applied before the first paint: every size in the
   stylesheets is rem-based, so moving the root size scales body text, headings and labels
   together. The choice is per browser (localStorage). */
// The app-like screens are on for everyone (board 9, T117). ?preview=off turns them off on this browser
// (the old one-page screens), ?preview=app turns them back on.
(function () {
  var off = false;
  try {
    var q = location.search;
    if (/[?&]preview=off\b/.test(q)) localStorage.setItem('ao-preview-app', '0');
    if (/[?&]preview=app\b/.test(q)) localStorage.removeItem('ao-preview-app');
    off = localStorage.getItem('ao-preview-app') === '0';
  } catch (e) {}
  if (!off) document.documentElement.classList.add('app-ui');
  // board 13: direction B (tabs with icons, the four entrances, 調べる) — on for everyone since 10-30;
  // ?preview=home-off puts this browser back on the old screen, ?preview=home undoes that
  var homeOff = false;
  try {
    if (/[?&]preview=home(?:&|$)/.test(location.search)) localStorage.removeItem('ao-preview-home');
    if (/[?&]preview=home-off(?:&|$)/.test(location.search)) localStorage.setItem('ao-preview-home', '0');
    homeOff = localStorage.getItem('ao-preview-home') === '0';
  } catch (e) {}
  if (!homeOff) document.documentElement.classList.add('pv-home');
  // board 12: 「読みもの」 links and the plant-page section, shown only with ?preview=reading until the owner's OK
  try {
    if (/[?&]preview=reading(?:&|$)/.test(location.search)) localStorage.setItem('ao-preview-reading', '1');
    if (/[?&]preview=reading-off(?:&|$)/.test(location.search)) localStorage.removeItem('ao-preview-reading');
    if (localStorage.getItem('ao-preview-reading') === '1') document.documentElement.classList.add('pv-reading');
  } catch (e) {}
  // 11-25: the nurseries list, shown only with ?preview=nurseries until the owner opens it (others see 「近日公開」)
  try {
    if (/[?&]preview=nurseries(?:&|$)/.test(location.search)) localStorage.setItem('ao-preview-nurseries', '1');
    if (/[?&]preview=nurseries-off(?:&|$)/.test(location.search)) localStorage.removeItem('ao-preview-nurseries');
    if (localStorage.getItem('ao-preview-nurseries') === '1') document.documentElement.classList.add('pv-nurseries');
  } catch (e) {}
  // board 11 T148: the empty plate as a specimen label, shown only to whoever opens ?preview=plate until approved
  try {
    if (/[?&]preview=plate(?:&|$)/.test(location.search)) localStorage.setItem('ao-preview-plate', '1');
    if (/[?&]preview=plate-off(?:&|$)/.test(location.search)) localStorage.removeItem('ao-preview-plate');
    if (localStorage.getItem('ao-preview-plate') === '1') document.documentElement.classList.add('pv-plate');
  } catch (e) {}
  // 10-31 「名札の図鑑」 (the owner's approved design) — on for everyone since 10-31 (owner: 「公開」);
  // ?preview=label-off puts this browser back on the previous screen, ?preview=label undoes that.
  // The same day's tries (?preview=dark, ?preview=photos) are withdrawn: their flags are cleared wherever they were set.
  var labelOff = false;
  try {
    localStorage.removeItem('ao-preview-dark'); localStorage.removeItem('ao-preview-photos');
    if (/[?&]preview=label(?:&|$)/.test(location.search)) localStorage.removeItem('ao-preview-label');
    if (/[?&]preview=label-off(?:&|$)/.test(location.search)) localStorage.setItem('ao-preview-label', '0');
    labelOff = localStorage.getItem('ao-preview-label') === '0';
  } catch (e) {}
  if (!labelOff) document.documentElement.classList.add('pv-label');
  // アプリっぽい見た目 (admin only for now): a hint for the first paint; js/plants.js syncNewUi() sets the real state after the sign-in
  try { if (localStorage.getItem('ao-new-ui') === '1') document.documentElement.classList.add('ao-new'); } catch (e) {}
  // its styles (css/ao-new.css) load for the admin account only (js/plants-lazy.js, 12-19). A browser that was the
  // admin last time gets them here, as a render-blocking stylesheet, so the first paint has them as it did before
  try {
    if ((localStorage.getItem('ao-plants-admin') === '1' || localStorage.getItem('ao-new-ui') === '1') && !document.getElementById('ao-new-css')) {
      var me = document.currentScript && document.currentScript.src;
      var q = me && me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
      var href = me ? new URL('../css/ao-new.css' + q, me).href : 'css/ao-new.css' + q;
      if (document.readyState === 'loading') document.write('<link rel="stylesheet" id="ao-new-css" href="' + href.replace(/"/g, '%22') + '">');
      else { var l = document.createElement('link'); l.id = 'ao-new-css'; l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
    }
  } catch (e) {}
})();
(function () {
  'use strict';
  var KEY = 'plants-story-textsize';
  var SIZES = ['normal', 'large', 'xlarge'];
  var root = document.documentElement;

  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return SIZES.indexOf(v) !== -1 ? v : 'normal';
    } catch (e) { return 'normal'; }
  }
  function apply(v) {
    if (SIZES.indexOf(v) === -1) v = 'normal';
    if (v === 'normal') root.removeAttribute('data-textsize');
    else root.setAttribute('data-textsize', v);
    return v;
  }
  // before paint
  var current = apply(stored());

  // A shared link (anything but the top page) must not flash the top page while the router waits for data.
  // showPage() clears the flag; a safety timer clears it if routing never happens.
  try {
    var path = location.pathname.replace(/\/(index\.html)?$/, '').replace(/^\/plants-story/, '');
    if (path || /[?&]spa_path=/.test(location.search)) {
      root.setAttribute('data-boot', 'deep');
      // only its own 'deep' flag: by 8 s a plant page may hold 'entry' while it draws, and clearing that showed the
      // page under the stub's first screen, which then jumped up when the stub left (a 0.94 shift, 11-26)
      setTimeout(function () { if (root.getAttribute('data-boot') === 'deep') root.removeAttribute('data-boot'); }, 8000);
    }
  } catch (e) {}

  window.setTextSize = function (v) {
    current = apply(v);
    try { localStorage.setItem(KEY, current); } catch (e) {}
    refreshButtons();
    if (typeof gtag === 'function') gtag('event', 'text_size', { size: current });
  };
  window.getTextSize = function () { return current; };

  function refreshButtons() {
    var btns = document.querySelectorAll('.textsize__btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-size') === current;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      btns[i].classList.toggle('is-active', on);
    }
  }
  function init() {
    var groups = document.querySelectorAll('.textsize');
    for (var i = 0; i < groups.length; i++) {
      groups[i].addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.textsize__btn') : null;
        if (!btn) return;
        e.preventDefault();
        window.setTextSize(btn.getAttribute('data-size'));
      });
    }
    refreshButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* 12-10: the Japanese mincho stylesheet is fetched as print so it does not hold the first paint; turn it on once it
   has arrived (index.html, #font-jp). No inline onload: the page's script policy allows no inline handlers. */
(function () {
  var l = document.getElementById('font-jp');
  if (!l) return;
  var on = function () { l.media = 'all'; };
  if (l.sheet) { on(); return; } // already loaded (from the cache)
  l.addEventListener('load', on);
  // a stylesheet already in the cache can finish before this listener; check once more after parsing
  document.addEventListener('DOMContentLoaded', function () { if (l.sheet) on(); });
})();

/* 12-18: 「本文へ移動」 (index.html, the first thing Tab reaches). The page sets <base href="/">, so the link's own
   "#app-main" would open the top page from any other page; here it moves the focus to what the open page shows
   instead (the stub's first screen, else the page on screen), without leaving the page. In this early file so it
   works from the first paint. */
(function () {
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('.skip-to-content') : null;
    if (!a) return;
    e.preventDefault();
    var main = document.getElementById('app-main');
    var t = document.getElementById('static-entry') || (main && main.querySelector('.page.active')) || main;
    if (!t) return;
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    t.classList.add('skip-target');
    try { t.focus({ preventScroll: true }); } catch (err) { t.focus(); }
    var header = document.querySelector('.header');
    var top = t.getBoundingClientRect().top + window.pageYOffset - (header ? header.offsetHeight : 0);
    window.scrollTo(0, Math.max(0, top));
  });
})();
