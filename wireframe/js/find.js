/* ============================================================
   検索の画面 (12-25, design-rules.md 8): the one place names are looked up in. A tap on a search field (home, 調べる,
   検索結果) or on the magnifier in the top bar opens it. On a phone it fills the screen; on a PC it is a panel near the
   top. Rows: a small photo, the name, the kind. Before anything is typed: 最近見た名前 and the ways in.
   The names come from archive.js (window.aoFind); Enter and 「すべて検索」 open the search page (globalSearch).
   A browser without <dialog> keeps the plain field.
   ============================================================ */
(function () {
  'use strict';
  if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return;
  var dlg = null, inp = null, list = null, note = null, clear = null, timer = null, from = null;
  function L(ja, en) { return window.currentLang === 'en' ? en : ja; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(id) { return '<svg class="ico" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function base() { return (typeof window._basePath !== 'undefined' && window._basePath) || '/'; }

  function row(x) {
    return '<li><a class="find__row" href="' + esc(x.href) + '" ' + x.attrs + '>'
      + '<span class="find__img' + (x.img ? '' : ' find__img--none') + '">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" width="48" height="60" loading="lazy" decoding="async">' : ico(x.icon)) + '</span>'
      + '<span class="find__txt"><span class="find__name">' + x.html + '</span><span class="find__sub">' + esc(x.sub) + '</span></span></a></li>';
  }
  function group(title, rows, extra) {
    return rows.length ? '<div class="find__group"><div class="find__head"><h3 class="find__h">' + esc(title) + '</h3>' + (extra || '') + '</div><ul class="find__rows">' + rows.map(row).join('') + '</ul></div>' : '';
  }
  // before anything is typed
  function start() {
    var rec = window.aoRecentFind ? window.aoRecentFind() : [];
    var ways = [['genus', 'species', 'i-species', L('原種', 'Species')], ['genus', 'hybrid', 'i-cross', 'Hybrid'], ['genus', 'clone', 'i-species', 'Clone'],
      ['people', '', 'i-person', L('人物', 'People')], ['locality', '', 'i-place', L('産地', 'Places')]];
    return group(L('最近見た名前', 'Recently viewed'), rec, '<button type="button" class="find__forget">' + L('消す', 'Clear') + '</button>')
      + '<div class="find__group"><div class="find__head"><h3 class="find__h">' + L('一覧から探す', 'Browse the lists') + '</h3></div><p class="find__ways">'
      + ways.map(function (w) {
        return '<a class="find__way" href="' + esc(base() + (w[0] === 'genus' ? 'anthurium/?kind=' + w[1] : w[0] + '/')) + '" data-nav="' + w[0] + '"'
          + (w[0] === 'genus' ? ' data-genus="anthurium" data-kind="' + w[1] + '"' : '') + '>' + ico(w[2]) + '<span>' + esc(w[3]) + '</span></a>';
      }).join('') + '</p></div>';
  }
  function draw() {
    var q = inp.value.trim();
    clear.hidden = !inp.value;
    if (!q) { note.textContent = ''; list.innerHTML = start(); return; }
    var r = window.aoFind ? window.aoFind(q) : null;
    if (!r) { list.innerHTML = '<p class="find__none">' + L('名前を読み込んでいます。', 'Loading the names.') + '</p>'; return; }
    var n = r.plants.length + r.people.length + r.places.length;
    var html = group(L('名前', 'Names'), r.plants) + group(L('人物', 'People'), r.people) + group(L('産地', 'Places'), r.places);
    // only the genus so far: every name has it, so nothing is missing yet
    if (!n && r.genus) { note.textContent = ''; list.innerHTML = '<p class="find__none">' + L('続けて名前を打つと、候補が出ます。', 'Keep typing the name to see suggestions.') + '</p>' + start(); return; }
    var near = !n && r.near || [];
    if (near.length) html = '<p class="find__none">' + esc(L('「' + q + '」に合う名前が見つかりません。', 'No name matches “' + q + '”.')) + '</p>' + group(L('もしかして', 'Did you mean'), near);
    else if (!n) html = '<p class="find__none">' + (q.length < 2 ? esc(L('「' + q + '」で始まる名前はありません。続けて打つと、名前の途中の文字や、人物と産地も探します。', 'No name begins with “' + q + '”. Keep typing to search inside names, people and places too.')) : esc(L('「' + q + '」に合う名前が見つかりません。', 'No name matches “' + q + '”.'))) + '</p>';
    list.innerHTML = html + '<button type="button" class="btn btn--secondary find__all">' + esc(L('「' + q + '」をすべて検索', 'Search everything for “' + q + '”')) + '</button>';
    note.textContent = n ? L(n + ' 件の候補', n + ' suggestions') : near.length ? L('合う名前はありません。近い名前が ' + near.length + ' 件あります', 'No match. ' + near.length + ' similar names') : '';
  }
  // Opening is a step in the history, so that Back closes this screen and never leaves the site (as the enlarged photo
  // does). Closing any other way takes the step back first, and only then goes where the reader chose.
  var pushed = false, waiting = null;
  function close(then) {
    if (dlg && dlg.open) dlg.close();
    if (!pushed || !(history.state && history.state.aoFind)) { pushed = false; if (then) then(); return; }
    pushed = false;
    var done = false, once = function () { if (done) return; done = true; waiting = null; if (then) then(); };
    waiting = once;
    history.back();
    setTimeout(once, 600);
  }
  // asked by the popstate handler in app-core.js: true = this step was only the search screen
  window.aoFindPop = function () {
    if (waiting) { waiting(); return true; }
    if (dlg && dlg.open && pushed) { pushed = false; dlg.close(); return true; }
    return false;
  };
  function isNew() { return document.documentElement.classList.contains('ao-new'); }
  function submit() {
    var q = inp.value.trim();
    if (!q || typeof window.globalSearch !== 'function') return;
    close(function () { window.globalSearch(q); });
  }
  // the keyboard takes the lower half of a phone: the screen is as tall as what is left above it
  function fit() {
    var vv = window.visualViewport;
    if (!dlg || !dlg.open || !vv) return;
    dlg.style.setProperty('--find-h', Math.round(vv.height) + 'px');
    dlg.style.setProperty('--find-top', Math.max(0, Math.round(vv.offsetTop)) + 'px');
  }
  function build() {
    dlg = document.createElement('dialog');
    dlg.id = 'find'; dlg.className = 'find'; dlg.setAttribute('data-ui-keep', '');
    dlg.innerHTML = '<form class="find__bar" role="search">' + ico('i-search')
      + '<input type="search" enterkeyhint="search" class="find__input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">'
      + '<button type="button" class="find__clear" hidden>' + ico('i-close') + '</button><button type="button" class="find__close"></button></form>'
      + '<p class="visually-hidden" role="status"></p><div class="find__list"></div>';
    document.body.appendChild(dlg);
    inp = dlg.querySelector('.find__input'); list = dlg.querySelector('.find__list'); note = dlg.querySelector('[role="status"]'); clear = dlg.querySelector('.find__clear');
    dlg.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    inp.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(draw, 100); });
    clear.addEventListener('click', function () { inp.value = ''; draw(); inp.focus(); });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) { close(); return; }
      if (e.target.closest('.find__close')) { close(); return; }
      if (e.target.closest('.find__all')) { submit(); return; }
      if (e.target.closest('.find__forget')) { if (window.aoForgetRecent) window.aoForgetRecent(); draw(); return; }
      // a link: this closes, then the site's own handler opens it (it listens on the document); a new tab leaves this open
      var a = e.target.closest('a');
      if (a && !a._go && !(e.metaKey || e.ctrlKey || e.shiftKey)) {
        e.preventDefault(); e.stopPropagation();
        close(function () { a._go = true; a.click(); a._go = false; });
      }
    });
    // ↑ ↓ move through the rows
    dlg.addEventListener('keydown', function (e) {
      if (e.isComposing || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      var rows = [].slice.call(list.querySelectorAll('a, .find__all')), i = rows.indexOf(document.activeElement);
      if (!rows.length) return;
      e.preventDefault();
      if (e.key === 'ArrowDown') rows[Math.min(rows.length - 1, i + 1)].focus();
      else if (i <= 0) inp.focus(); else rows[i - 1].focus();
    });
    // Esc closes the dialog itself: take the step back as well
    dlg.addEventListener('close', function () { clearTimeout(timer); if (pushed) close(); });
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', fit); window.visualViewport.addEventListener('scroll', fit); }
    // the names or the photos arrived while it was open
    document.addEventListener('ao:thumbs', function () { if (dlg.open) draw(); });
  }
  function open(q, how) {
    if (!dlg) build();
    if (dlg.open || document.querySelector('dialog[open]')) return;
    dlg.setAttribute('aria-label', L('名前をさがす', 'Search'));
    inp.placeholder = L('名前・人・産地でさがす', 'Search names, people, places'); inp.setAttribute('aria-label', inp.placeholder);
    clear.setAttribute('aria-label', L('入力を消す', 'Clear the text'));
    dlg.querySelector('.find__close').textContent = L('閉じる', 'Close');
    inp.value = q || '';
    draw();
    dlg.showModal(); fit();
    try { history.pushState(Object.assign({}, history.state || {}, { aoFind: 1 }), '', location.href); pushed = true; } catch (er) { pushed = false; }
    // in the same tap, so that an iPhone brings up its keyboard
    inp.focus(); if (q) inp.select();
    if (window.aoFindReady) window.aoFindReady(function () { if (dlg.open) draw(); });
    if (typeof gtag === 'function') gtag('event', 'find_open', { from: how || '' });
  }
  window.aoOpenFind = open;

  // a field on a page is the way in: it shows the words, the typing happens here
  function wire(field, how) {
    var bar = field && field.closest('.search-bar');
    if (!bar) return;
    // the look before 12-15 keeps its plain field: it has no style for this screen
    var sync = function () {
      var y = isNew();
      field.readOnly = y; bar.classList.toggle('search-bar--open', y);
      if (y) field.setAttribute('aria-haspopup', 'dialog'); else field.removeAttribute('aria-haspopup');
    };
    sync();
    ['pointerdown', 'focusin'].forEach(function (n) { bar.addEventListener(n, sync, true); });
    bar.addEventListener('click', function (e) { if (!isNew()) return; e.preventDefault(); e.stopPropagation(); open(field.value.trim(), how); }, true);
    field.addEventListener('keydown', function (e) {
      if (!isNew() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key !== 'Enter' && e.key.length !== 1) return;
      e.preventDefault(); e.stopImmediatePropagation();
      // In Japanese the letter is not carried over: it would come first as a Latin letter (「kうらり」)
      var letter = e.key.length === 1 && e.key !== ' ' && window.currentLang === 'en' ? e.key : '';
      open(letter || field.value.trim(), how);
      if (letter && inp) inp.setSelectionRange(1, 1);
    }, true);
    // words put in by another part of the site (plant-register.js: the 原種 of an individual)
    field.addEventListener('input', function () { if (isNew() && field.value.trim()) open(field.value.trim(), how); });
  }
  wire(document.querySelector('.masthead .search-bar__input'), 'top');
  wire(document.querySelector('#page-explore .search-bar__input'), 'explore');
  wire(document.querySelector('#search-again .search-bar__input'), 'search');
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-find-open]'); if (b) { e.preventDefault(); open('', 'bar'); } });
})();
