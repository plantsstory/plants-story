/* ============================================================
   動き (12-25, docs/design-rules.md 8): what moves under a finger, in one file.
   1. the photo opens out of its place on the page and goes back into it; pulled down or up, it closes (window.aoPhotoMove)
   2. a sheet that comes up from the bottom of a phone follows the finger down and closes
   3. the strip of sections on a name's page
   Everything here only adds to what works without it: with 「視差効果を減らす」 on, nothing moves by itself.
   ============================================================ */
(function () {
  'use strict';
  function still() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function L(ja, en) { return window.currentLang === 'en' ? en : ja; }
  var EASE = 'cubic-bezier(.2, .8, .2, 1)';

  /* ---------- 1. the photo ---------- */
  // the part of an <img> box that holds the picture (object-fit: contain, or cover)
  function painted(box, nw, nh, cover) {
    var k = cover ? Math.max(box.width / nw, box.height / nh) : Math.min(box.width / nw, box.height / nh);
    var w = nw * k, h = nh * k;
    return { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w: w, h: h };
  }
  // the transform and the crop that lay the large picture exactly over the small one
  function overSmall(big, small) {
    var nw = small.naturalWidth, nh = small.naturalHeight, b = { left: 0, top: 0, width: big.offsetWidth, height: big.offsetHeight };
    var s = small.getBoundingClientRect();
    if (!nw || !nh || !b.width || !b.height || !s.width || !s.height) return null;
    if (s.bottom < 0 || s.top > window.innerHeight || s.right < 0 || s.left > window.innerWidth) return null;
    var to = painted(b, nw, nh, false), at = painted(s, nw, nh, getComputedStyle(small).objectFit === 'cover');
    var o = big.offsetParent ? big.parentNode.getBoundingClientRect() : { left: 0, top: 0 };
    var k = at.w / to.w, tx = at.x - o.left - k * to.x, ty = at.y - o.top - k * to.y;
    var crop = [(s.top - o.top - ty) / k, b.width - (s.right - o.left - tx) / k, b.height - (s.bottom - o.top - ty) / k, (s.left - o.left - tx) / k]
      .map(function (v) { return Math.max(0, v).toFixed(1) + 'px'; }).join(' ');
    return { transform: 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + k.toFixed(4) + ')', clipPath: 'inset(' + crop + ' round ' + (14 / k).toFixed(1) + 'px)' };
  }
  var WHOLE = { transform: 'none', clipPath: 'inset(0px 0px 0px 0px round 0px)' };
  // dlg: the black screen (a dialog); getBig: its picture in view; getSmall: the same picture on the page, or null;
  // free: true while one finger is not needed for a zoomed photo
  window.aoPhotoMove = function (dlg, getBig, getSmall, free) {
    var closing = false, g = null;
    function shade(v) { dlg.style.setProperty('--zoom-shade', v); dlg.classList.toggle('is-moving', v < 1); }
    function run(el, frames, ms, done) {
      if (!el.animate) { done(); return; }
      el.style.transformOrigin = '0 0';
      var ended = false, end = function () { if (ended) return; ended = true; done(); };
      var a = el.animate(frames, { duration: ms, easing: EASE });
      a.onfinish = end; a.oncancel = end; setTimeout(end, ms + 120);
    }
    function opened() {
      closing = false; shade(1);
      var big = getBig(), small = getSmall && getSmall();
      if (still() || !big || !small || !dlg.animate) return;
      var from = overSmall(big, small); if (!from) return;
      dlg.classList.add('is-moving');
      dlg.animate([{ backgroundColor: 'rgba(0, 0, 0, 0)' }, { backgroundColor: 'rgb(0, 0, 0)' }], { duration: 260, easing: 'ease-out' });
      run(big, [from, WHOLE], 260, function () { dlg.classList.remove('is-moving'); });
    }
    function finish() { closing = false; if (dlg.open) dlg.close(); shade(1); }
    // now: where a finger let go of the picture
    function close(now) {
      if (closing || !dlg.open) return;
      var big = getBig(), small = getSmall && getSmall(), to = !still() && big && small ? overSmall(big, small) : null;
      if (!to || !free()) { if (big) big.style.transform = ''; finish(); return; }
      closing = true; dlg.classList.add('is-moving');
      var from = now || WHOLE, dark = +(dlg.style.getPropertyValue('--zoom-shade') || 1);
      big.style.transform = '';
      if (dlg.animate) dlg.animate([{ backgroundColor: 'rgba(0, 0, 0, ' + dark + ')' }, { backgroundColor: 'rgba(0, 0, 0, 0)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
      run(big, [from, to], 220, function () {
        finish();
        if (dlg.getAnimations) dlg.getAnimations().forEach(function (a) { a.cancel(); });
      });
    }
    // one finger down or up: the picture follows, the black gives way; far or fast enough, it closes
    dlg.addEventListener('touchstart', function (e) {
      g = e.touches.length === 1 && free() && !closing && !(e.target.closest && e.target.closest('button, a')) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), on: false, dy: 0, dx: 0 } : null;
    }, { passive: true });
    dlg.addEventListener('touchmove', function (e) {
      if (!g) return;
      if (e.touches.length !== 1 || !free()) { back(); return; }
      var dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) > Math.abs(dy) * 0.8) { g = null; return; }   // sideways is the next photo
        g.on = true;
      }
      if (e.cancelable) e.preventDefault();
      g.dx = dx; g.dy = dy;
      var big = getBig(); if (!big) return;
      var far = Math.abs(dy), k = 1 - Math.min(0.25, far / 1600), w = big.offsetWidth;
      big.style.transition = ''; big.style.transformOrigin = '0 0';
      g.t = 'translate(' + (g.dx + w * (1 - k) / 2).toFixed(1) + 'px,' + g.dy.toFixed(1) + 'px) scale(' + k.toFixed(3) + ')';
      big.style.transform = g.t;
      shade(Math.max(0.25, 1 - far / 420).toFixed(2));
    }, { passive: false });
    function back() {
      var big = getBig(), was = g; g = null;
      if (!was || !was.on || !big) return;
      big.style.transition = still() ? '' : 'transform .2s ease'; big.style.transform = 'translate(0px, 0px) scale(1)';
      setTimeout(function () { if (free() && !g) { big.style.transition = ''; big.style.transform = ''; } }, 220);
      shade(1);
    }
    dlg.addEventListener('touchend', function () {
      if (!g || !g.on) { g = null; return; }
      var far = Math.abs(g.dy), quick = far > 40 && far / Math.max(1, Date.now() - g.at) > 0.5;
      if (far < 110 && !quick) { back(); return; }
      var now = { transform: g.t, clipPath: WHOLE.clipPath }; g = null;
      if (typeof gtag === 'function') gtag('event', 'photo_zoom_pull', {});
      close(now);
    });
    dlg.addEventListener('touchcancel', back);
    // Esc goes back into its place too
    dlg.addEventListener('cancel', function (e) { if (!still() && !closing) { e.preventDefault(); close(); } });
    return { opened: opened, close: close };
  };

  /* ---------- 2. sheets from the bottom of a phone ---------- */
  // The same type for every one: a small bar at the top (ao-new.css), a tap outside, Back, or a pull downwards.
  // A sheet that fills the screen (sheet-dialog--full) holds a long form and is closed by its own button only.
  var d = null;
  var SHEET = 'dialog.sheet-dialog[open]:not(.sheet-dialog--full)';
  function phone() { return window.matchMedia && window.matchMedia('(max-width: 640px)').matches && document.documentElement.classList.contains('app-ui'); }
  document.addEventListener('touchstart', function (e) {
    var s = e.target.closest && e.target.closest(SHEET);
    d = null;
    if (!s || e.touches.length !== 1 || !phone() || s._leaving) return;
    if (e.target === s && e.touches[0].clientY < s.getBoundingClientRect().top) return;   // the dark part outside
    // a field, or a photo being put in its place with the finger (株の写真の位置, プロフィールの写真)
    if (e.target.closest('input, textarea, select, [contenteditable], .framer, .avatar-crop__stage')) return;
    // the sheet, or a list inside it, is scrolled down: the finger is scrolling back up
    for (var up = e.target; up; up = up === s ? null : up.parentElement) if (up.scrollTop > 0) return;
    d = { s: s, x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), on: false, dy: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!d) return;
    var dx = e.touches[0].clientX - d.x, dy = e.touches[0].clientY - d.y;
    if (!d.on) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy <= 0 || Math.abs(dx) > dy || !e.cancelable) { d = null; return; }
      d.on = true; d.s.style.animation = 'none'; d.s.style.transition = 'none';
    }
    e.preventDefault();
    d.dy = Math.max(0, dy);
    d.s.style.transform = 'translateY(' + d.dy + 'px)';
  }, { passive: false });
  function letGo(cancelled) {
    var x = d; d = null;
    if (!x || !x.on) return;
    var s = x.s, h = s.offsetHeight || 1, quick = x.dy > 30 && x.dy / Math.max(1, Date.now() - x.at) > 0.5;
    var ms = still() ? 0 : 200, away = !cancelled && (quick || x.dy > Math.min(140, h * 0.3));
    // a sheet with something written in it goes back up and asks (12-25: plants.js 出来事を追加)
    if (away && s._aoHold && s._aoHold()) away = false;
    var clean = function () { s.style.transform = ''; s.style.transition = ''; s.style.animation = ''; s._leaving = false; };
    s.style.transition = 'transform ' + ms + 'ms ' + EASE;
    s.style.transform = away ? 'translateY(' + (h + 20) + 'px)' : 'translateY(0px)';
    s._leaving = away;
    setTimeout(function () {
      if (away && s.open) {
        // the photo sheet knows what to do with what was typed; the others only close
        var stop = s.id === 'photo-sheet' ? document.getElementById('photo-sheet-cancel') : null;
        if (stop) stop.click(); else s.close();
      }
      clean();
    }, ms + 10);
  }
  document.addEventListener('touchend', function () { letGo(false); });
  document.addEventListener('touchcancel', function () { letGo(true); });

  /* ---------- 3. the sections of a name's page ---------- */
  // Shown once the name and the photo are behind the reader, on a page long enough to need it. It hangs under the bar
  // that already stays at the top, over the page: nothing below it moves.
  var page = document.getElementById('page-cultivar'), strip = null, items = [], raf = 0, lock = 0, on = false;
  function vis(el) { return !!el && el.offsetParent !== null && el.offsetHeight > 0; }
  function sections() {
    var origins = document.getElementById('origins-container');
    var h = origins && origins.parentNode.querySelector('h2');
    var list = [
      [document.getElementById('specimen-label'), L('名前の情報', 'About the name')],
      [document.getElementById('species-map'), L('標本と気候', 'Specimens and climate')],
      [h, L('由来', 'Origins')],
      [document.getElementById('plants-section'), L('みんなの株', 'Plants')],
      [document.getElementById('individuals-section'), 'Clone'],
      [document.getElementById('related-section'), L('関連する名前', 'Related')]
    ];
    return list.filter(function (x) { return vis(x[0]); }).sort(function (a, b) { return a[0].getBoundingClientRect().top - b[0].getBoundingClientRect().top; });
  }
  function bar() {
    var tb = document.getElementById('topbar'), hd = document.querySelector('.header');
    return tb && getComputedStyle(tb).display !== 'none' ? tb : hd;
  }
  function build() {
    if (!strip) {
      strip = document.createElement('nav'); strip.className = 'toc'; strip.setAttribute('data-ui-keep', '');
      strip.innerHTML = '<div class="toc__row"></div>';
      strip.addEventListener('click', function (e) {
        var b = e.target.closest('[data-toc-i]'); if (!b) return;
        var it = items[+b.getAttribute('data-toc-i')]; if (!it) return;
        mark(items.indexOf(it)); go(it[0]);
        if (typeof gtag === 'function') gtag('event', 'toc_jump', { n: +b.getAttribute('data-toc-i') });
      });
    }
    strip.setAttribute('aria-label', L('このページの目次', 'On this page'));
    var next = sections(), row = strip.firstChild;
    var same = next.length === items.length && next.every(function (x, i) { return x[0] === items[i][0] && x[1] === items[i][1]; });
    items = next;
    if (!same || row.children.length !== next.length) {
      row.innerHTML = '';
      next.forEach(function (x, i) { var b = document.createElement('button'); b.type = 'button'; b.className = 'toc__item'; b.setAttribute('data-toc-i', i); b.textContent = x[1]; row.appendChild(b); });
    }
  }
  function edge() { var r = bar().getBoundingClientRect(); return r.bottom + (strip ? strip.offsetHeight : 0); }
  function mark(i) {
    [].forEach.call(strip.firstChild.children, function (b, j) {
      if (j === i) {
        if (b.getAttribute('aria-current') === 'true') return;
        b.setAttribute('aria-current', 'true');
        var row = strip.firstChild, left = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
        if (row.scrollTo) row.scrollTo({ left: left, behavior: still() ? 'auto' : 'smooth' }); else row.scrollLeft = left;
      } else b.removeAttribute('aria-current');
    });
  }
  function go(el) {
    var y = function () { return Math.max(0, el.getBoundingClientRect().top + window.scrollY - edge() - 12); };
    lock = Date.now() + 1200;
    var hand = false, off = function () { hand = true; };
    ['touchstart', 'wheel', 'keydown'].forEach(function (n) { window.addEventListener(n, off, { passive: true, once: true }); });
    window.scrollTo({ top: y(), behavior: still() ? 'auto' : 'smooth' });
    // a map or a photo above may have taken its height on the way: once more, unless the reader is scrolling
    setTimeout(function () { if (!hand && Math.abs(y() - window.scrollY) > 12) window.scrollTo({ top: y(), behavior: 'auto' }); }, 900);
  }
  function step() {
    raf = 0;
    var active = page && page.classList.contains('active'), host = active ? bar() : null;
    // the look before 12-15 (運営として投稿, ?preview=new-off) has no style for it
    if (!host || !document.documentElement.classList.contains('ao-new')) { hide(); return; }
    var label = document.getElementById('specimen-label');
    var past = vis(label) && label.getBoundingClientRect().top < host.getBoundingClientRect().bottom + 64;
    if (!past || page.offsetHeight < window.innerHeight * 3) { hide(); return; }
    build();
    if (items.length < 3) { hide(); return; }
    if (strip.parentNode !== host) host.appendChild(strip);
    // a PC: over the column of text, beside the photo that stays
    var col = window.innerWidth > 640 ? label.getBoundingClientRect() : null;
    strip.style.left = col ? Math.round(col.left - host.getBoundingClientRect().left) + 'px' : ''; strip.style.width = col ? Math.round(col.width) + 'px' : '';
    if (!on) { on = true; strip.classList.add('is-on'); }
    if (Date.now() < lock) return;
    var line = edge() + 40, at = 0;
    items.forEach(function (x, i) { if (x[0].getBoundingClientRect().top <= line) at = i; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) at = items.length - 1;
    mark(at);
  }
  function hide() { if (on) { on = false; strip.classList.remove('is-on'); } }
  function ask() { if (!raf) raf = requestAnimationFrame(step); }
  if (page) {
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    document.addEventListener('ao:page', function () { lock = 0; items = []; hide(); ask(); });
  }
})();
