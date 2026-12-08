/* ============================================================
   投稿の部分は使う時だけ読む (12-08, 改善提案 4)
   The posting form (forms-post.js: 新しい種・品種の登録・編集・記録の追加・下書き), 原種Clone (named.js), 写真を追加の
   名前選び (photo-pick.js) and 運営として投稿 (official-post.js) used to load on every page, about 200 KB that a
   reader who only looks never runs. They now load:
     - right away for a logged-in person (the only people who can post), in the background after the page is up;
     - when /contribute is opened (the address, Back, a link), before the page is shown;
     - on a tap that starts posting (＋投稿, 編集, 記録を追加 …) before the bundle is in: the tap waits for it and is
       then made again, so every handler runs as it did when everything loaded at once.
   The functions other scripts call (enterEditMode, setIndividualMode …) stay at their names here; sp-ask.js and
   archive.js wrap these, and the files above put the real ones in window.aoPost.real.
   ============================================================ */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src;
  var ver = me && me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
  function url(file) { return me ? new URL(file + ver, me).href : 'js/' + file + ver; }
  var FILES = ['forms-post.js', 'named.js', 'photo-pick.js', 'official-post.js'];
  var real = {};
  var promise = null, ready = false;

  function addScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;   // downloaded side by side, run in this order (named.js needs forms-post.js)
      s.onload = resolve;
      s.onerror = function () { reject(new Error('load failed: ' + src)); };
      document.body.appendChild(s);
    });
  }
  function afterLoad() {
    ready = true;
    // what happened before the form's own handlers were there: the genus the list preselected, the seedling
    // choice, the language
    var sel = document.querySelector('#page-contribute .form-select');
    if (sel && sel.value) sel.dispatchEvent(new Event('change'));
    if (typeof real.updateSeedlingVisibility === 'function') { try { real.updateSeedlingVisibility(); } catch (e) {} }
    // English: the form's words set while it loaded are put into English again, as at the first load
    if (typeof currentLang !== 'undefined' && currentLang === 'en' && typeof window.applyLanguage === 'function') {
      var en = function () { if (currentLang === 'en') { try { window.applyLanguage('en'); } catch (e) {} } };
      if (typeof _translationsReady !== 'undefined' && _translationsReady && _translationsReady.then) _translationsReady.then(en, en); else en();
    }
    try { document.dispatchEvent(new CustomEvent('ao:post-ready')); } catch (e) {}
  }
  function load() {
    if (!promise) {
      promise = Promise.all(FILES.map(function (f) { return addScript(url(f)); })).then(afterLoad, function (err) {
        promise = null;   // a later tap tries again (e.g. back online)
        if (typeof showToast === 'function') showToast('投稿の画面を読み込めませんでした。通信を確かめて、もう一度お試しください', true);
        throw err;
      });
    }
    return promise;
  }
  window.aoPost = { real: real, load: load, ready: function () { return ready; } };

  // ---------- the names other scripts call ----------
  function call(name, self, args) { var f = real[name]; return typeof f === 'function' ? f.apply(self, args) : undefined; }
  // not loaded yet: load, then go through the whole chain again (sp-ask.js and archive.js wrap it and act on the
  // filled form afterwards)
  function later(name, args) { load().then(function () { window[name].apply(window, args); }, function () {}); }

  window.enterEditMode = function () {
    if (ready) return call('enterEditMode', this, arguments);
    later('enterEditMode', [].slice.call(arguments));
  };
  // nothing to leave while the form has never been there
  window.exitEditMode = function () { if (ready) return call('exitEditMode', this, arguments); };
  window.isContributeEditMode = function () { return ready ? !!call('isContributeEditMode', this, arguments) : false; };
  window.setIndividualMode = function (tgt) {
    if (ready) return call('setIndividualMode', this, arguments);
    if (tgt) later('setIndividualMode', [tgt]);
  };
  window.updateSeedlingVisibility = function () { if (ready) return call('updateSeedlingVisibility', this, arguments); };
  window.saveContributeDraft = function () { if (ready) return call('saveContributeDraft', this, arguments); };
  window.restoreContributeDraft = function () {
    if (ready) return call('restoreContributeDraft', this, arguments);
    load().then(function () { call('restoreContributeDraft', window, []); }, function () {});
    return false;
  };
  // the two sheets ask for the login themselves; a reader who is not logged in gets the login sheet without the bundle
  function loggedOutAsk(intent) {
    if (window._currentUser || !window._supabaseClient || typeof window.requireLogin !== 'function') return false;
    return !window.requireLogin(intent);
  }
  window.aoOpenNamed = function (pre) {
    if (!ready && loggedOutAsk({ a: 'named', target: pre || {}, path: (typeof _basePath === 'string' ? _basePath : '/') + 'contribute' })) return;
    if (ready) return call('aoOpenNamed', this, arguments);
    var args = [].slice.call(arguments);
    load().then(function () { call('aoOpenNamed', window, args); }, function () {});
  };
  window.aoOpenPhotoPick = function () {
    if (!ready && loggedOutAsk({ a: 'photo-pick', path: location.pathname })) return;
    if (ready) return call('aoOpenPhotoPick', this, arguments);
    load().then(function () { call('aoOpenPhotoPick', window, []); }, function () {});
  };

  // ---------- /contribute waits for the form ----------
  if (typeof navigateTo === 'function') {
    var _nav = navigateTo;
    navigateTo = function (page, options, pushHistory) {
      if (page !== 'contribute' || ready) return _nav.apply(this, arguments);
      var self = this, args = arguments, pop = typeof _isPopstate !== 'undefined' ? _isPopstate : false;
      var go = function () {
        var keep = typeof _isPopstate !== 'undefined' ? _isPopstate : false;
        if (typeof _isPopstate !== 'undefined') _isPopstate = pop;
        try { _nav.apply(self, args); } finally { if (typeof _isPopstate !== 'undefined') _isPopstate = keep; }
      };
      load().then(go, go);
    };
    window.navigateTo = navigateTo;
  }

  // ---------- a tap that starts posting waits for the bundle, then is made again ----------
  var TAPS = '[data-nav="contribute"], #detail-edit-btn, #btn-add-origin, #detail-add-record-btn';
  document.addEventListener('click', function (e) {
    if (ready) return;
    var el = e.target && e.target.closest ? e.target.closest(TAPS) : null;
    if (!el) return;
    var loggedIn = !!window._currentUser;
    // logged out: these taps only show the login sheet (or a notice), which needs nothing from the bundle
    if (!loggedIn && el.getAttribute('data-edit') !== 'true') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    load().then(function () {
      var detached = !el.isConnected;
      if (detached) { el.style.display = 'none'; document.body.appendChild(el); }
      el.click();
      if (detached) el.remove();
    }, function () {});
  }, true);

  // ---------- 運営として投稿 (the admin screen's frame, or a tab opened with ?as=official): load it at once ----------
  var official = false;
  try { official = !!(window.frameElement && window.frameElement.id === 'op-post-frame'); } catch (e) {}
  try { official = official || /(?:[?&]|%3F|%26)as(?:=|%3D)official\b/i.test(location.search) || sessionStorage.getItem('ao-as-official') === '1'; } catch (e) {}
  if (official) load().catch(function () {});

  // ---------- a logged-in person: load it in the background once the page is up ----------
  var tries = 0;
  (function check() {
    if (ready || promise) return;
    if (window._currentUser) {
      var start = function () { load().catch(function () {}); };
      if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 3000 }); else setTimeout(start, 500);
      return;
    }
    if (++tries < 30) setTimeout(check, 1000);
  })();
})();
