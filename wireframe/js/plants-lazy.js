/* ============================================================
   個人の株ページは運営（はれ）だけ読み込む (12-19)
   js/plants.js (~190 KB), js/plant-register.js (~33 KB) and css/ao-new.css (~70 KB: the new look under html.ao-new
   and the plant parts) are an admin-only trial. Every visitor used to download them on every page and nothing in
   them ever drew for anyone else. They now load only once the sign-in says the admin account (app_metadata.role
   'admin', as plants.js decides it):
     - at once, when this browser was the admin last time (localStorage 'ao-plants-admin', or the new look's own
       first-paint hint 'ao-new-ui'); js/textsize.js has then already put css/ao-new.css in <head>. The files only
       define things: nothing of the admin's shows before plants.js itself has read the sign-in;
     - otherwise when the sign-in comes in (ao:auth) and is the admin's: the stylesheet first, then the scripts.
   Afterwards, what they missed is drawn: the sign-in (plants.js and the top page's line listen to ao:auth), the
   species page's 「みんなの株」 and 由来の1行, the profile's 株, 自分の株 (株のページへ buttons).
   Everyone else: the callers already ask (window.aoPlants && …), as they did when plants.js drew nothing for them.
   /plant/<id>/ for anyone else: the same as before, 「読み込み中…」 and then the not-found page (the stub below).
   Opening the feature to everyone = load these files from index.html again (and drop this file).
   ============================================================ */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src;
  var ver = me && me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
  function url(file) { return me ? new URL(file + ver, me).href : 'js/' + file + ver; }
  var HINT = 'ao-plants-admin';
  function $(id) { return document.getElementById(id); }
  function isAdmin(u) { return !!(u && u.app_metadata && u.app_metadata.role === 'admin'); }
  function hinted() {
    try { return localStorage.getItem(HINT) === '1' || localStorage.getItem('ao-new-ui') === '1'; } catch (e) { return false; }
  }
  function setHint(on) {
    try { if (on) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch (e) { /* private mode */ }
  }
  // the sign-in is known (the session may still be on its way, as in plants.js whenAuth)
  function whenAuth() {
    if (window._currentUser) return Promise.resolve(window._currentUser);
    var c = window._supabaseClient;
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') return Promise.resolve(null);
    return c.auth.getSession().then(function (r) { return (r && r.data && r.data.session && r.data.session.user) || window._currentUser || null; }, function () { return window._currentUser || null; });
  }

  // ---------- the files ----------
  // the stylesheet goes in before the scripts run, so the new look never draws unstyled
  function addCss() {
    return new Promise(function (resolve) {
      var l = $('ao-new-css');
      if (l && l.sheet) { resolve(); return; }
      if (!l) {
        l = document.createElement('link');
        l.id = 'ao-new-css';
        l.rel = 'stylesheet';
        l.href = url('../css/ao-new.css');
        document.head.appendChild(l);
      }
      var done = function () { clearTimeout(t); resolve(); };
      var t = setTimeout(done, 4000);   // a stylesheet that never answers does not hold the plant parts back
      l.addEventListener('load', done);
      l.addEventListener('error', done);
    });
  }
  function addScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;   // downloaded side by side, run in this order (plant-register.js uses plants.js)
      s.onload = resolve;
      s.onerror = function () { reject(new Error('load failed: ' + src)); };
      document.body.appendChild(s);
    });
  }
  var promise = null, ready = false;
  function load() {
    if (!promise) {
      promise = addCss().then(function () {
        return Promise.all([addScript(url('plants.js')), addScript(url('plant-register.js'))]);
      }).then(function () { ready = true; catchUp(); }, function (err) {
        promise = null;   // the next sign-in event or plant page tries again
        throw err;
      });
    }
    return promise;
  }
  function active(id) { var e = $(id); return !!e && e.classList.contains('active'); }
  // what was drawn before the files were here
  function catchUp() {
    var P = window.aoPlants;
    if (!P) return;
    // the sign-in as the listeners saw it: plants.js (the look, 実生の親選び, the page on screen) and the top page's line
    if (window._currentUser) { try { document.dispatchEvent(new CustomEvent('ao:auth', { detail: { event: 'AO_PLANTS_LOADED' } })); } catch (e) { /* ignore */ } }
    try {
      var d = window._aoSpecD;
      if (active('page-cultivar') && d && d.fullName && window._aoSpecPath === location.pathname) {
        P.drawEntrySection(d.fullName);
        document.dispatchEvent(new CustomEvent('ao:specimen'));
      }
      if (active('page-profile') && window._aoProfileUid) P.drawProfileSection(window._aoProfileUid);
      if (active('page-mypost') && window._currentUser && typeof window.loadMyPosts === 'function') window.loadMyPosts();
    } catch (e) { console.warn(e); }
  }

  // ---------- /plant/<id>/ before plants.js is here ----------
  // plants.js puts its own renderPlantPage over this one when it loads
  var _want = null;
  function stub(id) {
    _want = id;
    if (!id) { notFound(); return; }
    var s = $('page-plant');
    if (s) s.innerHTML = '<div class="container container--narrow pl-page"><p class="text-muted">' + (window.currentLang === 'en' ? 'Loading…' : '読み込み中…') + '</p></div>';
    whenAuth().then(function (u) {
      if (_want !== id) return;
      if (!isAdmin(u)) { _want = null; notFound(); return; }
      load().then(function () {
        if (_want === id && window.renderPlantPage !== stub && typeof window.renderPlantPage === 'function') { _want = null; window.renderPlantPage(id); }
      }, function () {
        if (_want !== id || !s) return;
        s.innerHTML = '<div class="container container--narrow pl-page pl-load-err"><p>' + (window.currentLang === 'en' ? 'Couldn\'t load the plant page. Please try again.' : '株のページを読み込めませんでした。電波のよい所で、もう一度お試しください。') + '</p></div>';
      });
    });
  }
  function notFound() { if (typeof navigateTo === 'function') navigateTo('notfound', {}, false); }
  window.renderPlantPage = stub;
  document.addEventListener('ao:page', function (e) { if (e.detail !== 'plant') _want = null; });

  // ---------- when ----------
  function check(u) {
    if (isAdmin(u)) { setHint(true); load().catch(function () { /* tried again later */ }); }
    else setHint(false);
  }
  document.addEventListener('ao:auth', function () { check(window._currentUser); });
  if (window._currentUser) check(window._currentUser);
  else if (hinted()) {
    load().catch(function () { /* tried again on the sign-in */ });
    // a sign-in that has gone since (signed out elsewhere, the session ran out): forget the hint
    whenAuth().then(function (u) { if (!isAdmin(u)) setHint(false); });
  }

  window.aoPlantsLazy = { load: load, ready: function () { return ready; } };
})();
