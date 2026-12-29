// --- PlantStory Namespace ---
window.PlantStory = window.PlantStory || {};
function psExport(name, val) { window.PlantStory[name] = val; window[name] = val; }

// --- The address of a file that is read later (12-27, 改善提案 4) ---
// Each file of the live site carries a version made from its own contents, so a release makes a phone fetch only the
// files that changed (scripts/hash-assets.js, at deploy). A file that the page's HTML does not name itself (the posting
// form, a data list …) has its version in the list <script id="asset-v"> of the page: aoAsset('data/names.json') →
// 'data/names.json?v=h…'. Without that list (the source, opened locally) the version of this script stands in.
(function() {
  var me = (document.currentScript && document.currentScript.src) || '', list = null;
  var own = me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : '';
  if (/^\?v=h/.test(own)) own = '';   // made from this script's contents: says nothing about another file
  window.aoAsset = function(path) {
    if (!list) { try { list = JSON.parse(document.getElementById('asset-v').textContent); } catch (e) { list = {}; } }
    return path + (list[path] ? '?v=' + list[path] : own);
  };
})();

// --- Global Error Monitoring ---
(function() {
  var errorQueue = [];
  var flushTimer = null;
  var MAX_QUEUE = 10;
  var FLUSH_INTERVAL = 5000;
  var reportedErrors = {};

  function fingerprint(msg, source, lineno) {
    return (msg || '') + '|' + (source || '') + '|' + (lineno || 0);
  }

  function queueError(info) {
    var fp = fingerprint(info.message, info.source, info.lineno);
    if (reportedErrors[fp]) return;
    reportedErrors[fp] = true;
    errorQueue.push(info);
    if (errorQueue.length >= MAX_QUEUE) {
      flushErrors();
    } else if (!flushTimer) {
      flushTimer = setTimeout(flushErrors, FLUSH_INTERVAL);
    }
  }

  // 12-20: other scripts note a problem the reader can see but no script error raises (the bottom bar gone on an iPhone)
  psExport('aoNoteIssue', function (message) { queueError({ message: String(message || '').slice(0, 1000), source: 'note', url: location.href.split('#')[0], userAgent: navigator.userAgent }); });

  function flushErrors() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (!errorQueue.length) return;
    var batch = errorQueue.splice(0, MAX_QUEUE);
    var client = window._supabaseClient;
    if (!client) return;
    batch.forEach(function(err) {
      client.rpc('log_client_error', {
        p_message: (err.message || '').substring(0, 1000),
        p_source: (err.source || '').substring(0, 500),
        p_lineno: err.lineno || null,
        p_colno: err.colno || null,
        p_stack: (err.stack || '').substring(0, 2000),
        p_url: (err.url || '').substring(0, 500),
        p_user_agent: (err.userAgent || '').substring(0, 500)
      }).then(function() {}).catch(function() {});
    });
  }

  // the reader is told only about errors in this site's own scripts: a browser that blocks trackers (Brave),
  // an extension or the browser itself raises errors of its own, which broke nothing here (Brave on a phone
  // showed the toast on every scroll up, 11-26). Every error is still logged.
  var OWN_JS = /(?:aroidorigins\.com|plantsstory\.github\.io|localhost)(?::\d+)?\/(?:[^\s)]*\/)?js\//;
  function ownError(message, source, stack) {
    if (/ResizeObserver loop|^Script error\.?$/i.test(String(message || ''))) return false;
    return OWN_JS.test(String(source || '')) || OWN_JS.test(String(stack || ''));
  }

  // Throttled user-facing error notification
  var _lastUserErrorToast = 0;
  function notifyUser() {
    var now = Date.now();
    if (now - _lastUserErrorToast < 10000) return; // max once per 10s
    _lastUserErrorToast = now;
    if (typeof showToast === 'function') {
      showToast('エラーが発生しました。ページを再読み込みしてください。', true);
    }
  }

  window.onerror = function(message, source, lineno, colno, error) {
    queueError({
      message: String(message),
      source: source,
      lineno: lineno,
      colno: colno,
      stack: error && error.stack ? error.stack : '',
      url: location.href.split('#')[0],
      userAgent: navigator.userAgent
    });
    if (ownError(message, source, error && error.stack)) notifyUser();
  };

  window.addEventListener('unhandledrejection', function(event) {
    var reason = event.reason;
    // Ignore AbortError (from page navigation cleanup)
    if (reason && reason.name === 'AbortError') return;
    var message = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise rejection');
    var stack = reason instanceof Error ? reason.stack || '' : '';
    queueError({
      message: message,
      source: 'unhandledrejection',
      lineno: 0,
      colno: 0,
      stack: stack,
      url: location.href.split('#')[0],
      userAgent: navigator.userAgent
    });
    if (ownError(message, '', stack)) notifyUser();
  });

  psExport('_flushErrorLogs', flushErrors);
})();

// Stubs — overridden by the full implementations in forms.js / pages.js
// Prevents ReferenceError when app-core.js runs before those files load
function t(key) { return key; }
var currentLang = 'jp';
function getTrustClass(pct) { return pct >= 70 ? 'trust--high' : pct >= 40 ? 'trust--mid' : 'trust--low'; }
// Scientific names (ICN/ICNCP): genus and epithets in italics; sp./aff./cf./var., the cultivar epithet in
// quotes, and × stay roman. Returns escaped HTML.
function sciNameHtml(name) {
  var e = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  // 'Ree garden's': an apostrophe inside the quotes belongs to the epithet; a quote left over is kept, not dropped
  var parts = String(name == null ? '' : name).match(/'[^']*'(?:[A-Za-z]+')?|"[^"]*"|‘[^’]*’|“[^”]*”|\s+|[^\s'"‘“’”]+|['"‘“’”]/g) || [];
  var html = '', run = '';
  var flush = function () { if (run) { html += '<i>' + run + '</i>'; run = ''; } };
  parts.forEach(function (p) {
    if (/^\s+$/.test(p)) { if (run) run += ' '; else html += ' '; return; }
    var latin = /^[A-Za-zÀ-ÿ.-]+$/.test(p) && !/^(sp|spp|aff|cf|var|subsp|ssp|f|nothosp)\.$/i.test(p) && !/^\[/.test(p) && p !== '×' && p !== 'x';
    if (latin) { run += e(p); return; }
    flush();
    html += e(p);
  });
  flush();
  return html.replace(/<\/i> <i>/g, ' ').replace(/ +<\/i>/g, '</i> ').trim();
}
window.sciNameHtml = sciNameHtml;

// ---- 12-22 (Yuta 「画像を押した後に拡大できるようにして欲しいが、ページ自体は拡大しないように。全てのページ」):
//      the page itself does not zoom (no-page-zoom.js, the viewport, touch-action on html); a photo opened by a press
//      zooms instead. zoomMath is shared by the 図鑑 photos (archive.js), the plant page (plants.js) and the parent
//      photo (dialogs.js); aoPinch gives one enlarged photo two-finger zoom, a double tap / double click, moving a
//      zoomed photo with one finger or the mouse, and a trackpad pinch (ctrl + wheel).
// zoomMath: the scale and offset of a photo being pinched, and the offset kept inside the frame
//   (tests/gallery-zoom.test.js). The photo is drawn as translate(tx, ty) scale(s) from its top left corner.
function zoomMath() {
  var MAX = 5;
  function clampPan(s, tx, ty, w, h) {
    if (!(s > 1)) return { s: 1, tx: 0, ty: 0 };
    return { s: s, tx: Math.min(0, Math.max(w - s * w, tx)), ty: Math.min(0, Math.max(h - s * h, ty)) };
  }
  // the point under the fingers' middle at the start stays under their middle now
  function pinch(s0, tx0, ty0, mid0, dist0, mid, dist, w, h) {
    var s = Math.max(1, Math.min(MAX, s0 * (dist0 > 0 ? dist / dist0 : 1)));
    var qx = (mid0.x - tx0) / s0, qy = (mid0.y - ty0) / s0;
    return clampPan(s, mid.x - s * qx, mid.y - s * qy, w, h);
  }
  // a double tap: zoomed out → 2.5 times on the tapped point; zoomed in → back to the whole photo
  function toggle(s, tx, ty, x, y, w, h) {
    if (s > 1) return { s: 1, tx: 0, ty: 0 };
    var to = 2.5;
    return clampPan(to, x - to * ((x - tx) / s), y - to * ((y - ty) / s), w, h);
  }
  return { clampPan: clampPan, pinch: pinch, toggle: toggle, MAX: MAX };
} // end zoomMath
window.aoZoomMath = zoomMath;
// the words under an enlarged photo (12-26, owner: nothing is written on a photo). Where they would lie over it (a long
// 一言, a low screen, a PC), the photo is fitted above them; where they do not, it stays in the middle at its full size.
// box: what the photo fills, words included. Zoomed further, the words are hidden (ao-new.css)
window.aoCapRoom = function (box, img, cap) {
  var w = box.clientWidth, h = box.clientHeight, c = cap ? Math.ceil(cap.getBoundingClientRect().height) : 0;
  var ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 4 / 3;   // a photo is framed 3:4 when it is posted; older ones may differ
  var under = (h - Math.min(h, w * ratio)) / 2;                                  // the black under it, in the middle
  box.style.setProperty('--cap-h', (c > under ? c : 0) + 'px');
};
// ---- a row of photos side by side under a finger: the large photos of a 図鑑 page (12-25) and of a plant page (12-27).
// row: the element that scrolls (scroll-snap, one photo to its width); on(): false while there is nothing to turn;
// count(): how many photos
window.aoRowSwipe = function (row, on, count) {
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Which way a finger goes over the photo is decided here (12-25, Yuta さん on his iPhone: scrolling the page with a
  // slightly slanted finger moved the photo sideways). The page takes everything but a clearly sideways move
  // (touch-action: pan-y in the CSS); then the row follows the finger and stops at a photo when it is let go.
  function swipeWay(dx, dy) {
    var x = Math.abs(dx), y = Math.abs(dy);
    if (x < 6 && y < 6) return '';
    if (x > y * 1.5) return 'side';        // within about 34 degrees of level
    if (y >= x) return 'page';
    if (x + y < 28) return '';             // between the two: wait a little, unless the page has begun to move
    return x > y * 1.2 ? 'side' : 'page';
  }
  var dr = null, glideAt = 0, dragged = 0;
  function rowFree(free) { row.style.scrollSnapType = free ? 'none' : ''; }
  function glide(to) {
    var from = row.scrollLeft, id = ++glideAt, t0 = 0;
    var end = function () { row.scrollLeft = to; rowFree(false); };
    if (still || Math.abs(to - from) < 1) { end(); return; }
    requestAnimationFrame(function step(t) {
      if (id !== glideAt) return;
      t0 = t0 || t;
      var k = Math.min(1, (t - t0) / 260);
      row.scrollLeft = from + (to - from) * (1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step); else end();
    });
  }
  // Chrome gives neither way a finger at about 40 to 45 degrees; the page is then moved from here, and runs on a little
  var coast = 0;
  function pageMoved() { return Math.abs(window.pageYOffset - dr.top) > 1; }
  function pageByHand(e, t) {
    if (!dr.hand && pageMoved()) { dr = null; return; }   // the browser has it
    if (!dr.hand) {
      if (Math.abs(t.clientX - dr.lx) + Math.abs(t.clientY - dr.ly) < 28) return;
      dr.hand = true; dr.v = 0; dr.ly = t.clientY; dr.lt = e.timeStamp;
    }
    if (e.cancelable) e.preventDefault();
    var dt = e.timeStamp - dr.lt, dy = dr.ly - t.clientY;
    if (dt > 0) dr.v = 0.7 * dy / dt + 0.3 * dr.v;
    dr.ly = t.clientY; dr.lt = e.timeStamp;
    window.scrollBy(0, dy);
  }
  function runOn(v) {
    var id = ++coast, last = 0;
    if (still || Math.abs(v) < 0.1) return;
    requestAnimationFrame(function step(t) {
      if (id !== coast) return;
      var dt = last ? Math.min(40, t - last) : 16; last = t;
      window.scrollBy(0, v * dt); v *= Math.exp(-dt / 325);
      if (Math.abs(v) > 0.03) requestAnimationFrame(step);
    });
  }
  ['touchstart', 'wheel', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { coast++; }, { passive: true, capture: true }); });
  function letRowGo(e) {
    var x = dr; dr = null;
    if (x && x.hand) { dragged = Date.now(); if (e.type === 'touchend' && e.timeStamp - x.lt < 80) runOn(x.v); return; }
    if (!x || x.way !== 'side') return;
    var w = row.clientWidth, n = count(), dx = x.lx - x.x;
    var speed = e.type === 'touchend' && e.timeStamp - x.lt < 80 ? x.v : 0;
    var step = Math.abs(speed) > 0.3 ? (speed < 0 ? 1 : -1) : Math.abs(dx) > w * 0.25 ? (dx < 0 ? 1 : -1) : 0;
    if (step && step * dx > 0) step = 0;   // flicked back again
    dragged = Date.now();
    glide(Math.max(0, Math.min(n - 1, x.i + step)) * w);
  }
  row.addEventListener('touchstart', function (e) {
    if (dr && dr.way === 'side') { letRowGo(e); return; }   // a second finger
    dr = null;
    if (e.touches.length !== 1 || !on() || !row.clientWidth) return;
    var t = e.touches[0];
    dr = { x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, lt: e.timeStamp, v: 0, way: '', top: window.pageYOffset, i: Math.round(row.scrollLeft / row.clientWidth) };
  }, { passive: true });
  row.addEventListener('touchmove', function (e) {
    if (!dr) return;
    var t = e.touches[0];
    if (dr.way === 'page') { pageByHand(e, t); return; }
    if (!dr.way) {
      var way = swipeWay(t.clientX - dr.x, t.clientY - dr.y);
      if (pageMoved()) { dr = null; return; }
      if (!way) return;
      if (way === 'page') { dr.way = way; dr.lx = t.clientX; dr.ly = t.clientY; return; }
      dr.way = way; dr.from = row.scrollLeft + (t.clientX - dr.x);   // starts where it is, without a jump
      glideAt++; rowFree(true);
    }
    if (e.cancelable) e.preventDefault();
    var dt = e.timeStamp - dr.lt;
    if (dt > 0) dr.v = 0.7 * (t.clientX - dr.lx) / dt + 0.3 * dr.v;
    dr.lx = t.clientX; dr.lt = e.timeStamp;
    row.scrollLeft = dr.from - (t.clientX - dr.x);
  }, { passive: false });
  row.addEventListener('touchend', letRowGo);
  row.addEventListener('touchcancel', letRowGo);
  // the finger that moved the row does not also open the photo
  row.addEventListener('click', function (e) { if (Date.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
};
// frame: the box the photo fills (its size is the photo's room); getImg(): the <img> to scale. Returns reset().
window.aoPinch = function (frame, getImg) {
  var ZM = zoomMath(), zs = { s: 1, tx: 0, ty: 0 }, g = null, lastTap = null, touchAt = 0, drag = null;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  frame.classList.add('pz-frame');
  function draw(anim) {
    var im = getImg(); if (!im) return;
    im.style.transformOrigin = '0 0';
    im.style.transition = anim && !still ? 'transform .2s ease' : '';
    im.style.transform = zs.s > 1 ? 'translate(' + zs.tx + 'px,' + zs.ty + 'px) scale(' + zs.s + ')' : '';
    frame.classList.toggle('is-pz-zoomed', zs.s > 1);
  }
  function rect() { return frame.getBoundingClientRect(); }
  function pt(t, r) { return { x: t.clientX - r.left, y: t.clientY - r.top }; }
  frame.addEventListener('touchstart', function (e) {
    touchAt = Date.now();
    var r = rect();
    if (e.touches.length === 2) {
      var a = pt(e.touches[0], r), b = pt(e.touches[1], r);
      g = { k: 'pinch', s0: zs.s, tx0: zs.tx, ty0: zs.ty, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d0: Math.hypot(a.x - b.x, a.y - b.y) };
    } else if (e.touches.length === 1) {
      g = { k: 'one', p0: pt(e.touches[0], r), tx0: zs.tx, ty0: zs.ty, at: Date.now(), moved: false };
    }
  }, { passive: true });
  frame.addEventListener('touchmove', function (e) {
    if (!g) return;
    var r = rect();
    if (g.k === 'pinch' && e.touches.length === 2) {
      e.preventDefault();
      var a = pt(e.touches[0], r), b = pt(e.touches[1], r);
      zs = ZM.pinch(g.s0, g.tx0, g.ty0, g.mid0, g.d0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.hypot(a.x - b.x, a.y - b.y), r.width, r.height);
      draw(false);
    } else if (g.k === 'one' && e.touches.length === 1) {
      var p = pt(e.touches[0], r);
      if (Math.abs(p.x - g.p0.x) + Math.abs(p.y - g.p0.y) > 10) g.moved = true;
      if (zs.s > 1) { e.preventDefault(); zs = ZM.clampPan(zs.s, g.tx0 + p.x - g.p0.x, g.ty0 + p.y - g.p0.y, r.width, r.height); draw(false); }
    }
  }, { passive: false });
  frame.addEventListener('touchend', function (e) {
    if (!g) return;
    if (g.k === 'pinch') { if (e.touches.length) return; if (zs.s < 1.05) { zs = { s: 1, tx: 0, ty: 0 }; draw(true); } g = null; return; }
    if (!g.moved && Date.now() - g.at < 300) {
      var now = Date.now(), p = g.p0;
      if (lastTap && now - lastTap.at < 320 && Math.abs(p.x - lastTap.p.x) + Math.abs(p.y - lastTap.p.y) < 40) {
        var r = rect(); zs = ZM.toggle(zs.s, zs.tx, zs.ty, p.x, p.y, r.width, r.height); draw(true);
        if (e.cancelable) e.preventDefault();
        lastTap = null;
      } else lastTap = { at: now, p: p };
    }
    g = null;
  });
  frame.addEventListener('touchcancel', function () { g = null; });
  frame.addEventListener('dblclick', function (e) {
    if (Date.now() - touchAt < 1000) return;
    if (e.target.closest && e.target.closest('button, a')) return;
    var r = rect(); zs = ZM.toggle(zs.s, zs.tx, zs.ty, e.clientX - r.left, e.clientY - r.top, r.width, r.height); draw(true);
  });
  frame.addEventListener('mousedown', function (e) {
    if (zs.s <= 1 || e.button !== 0 || (e.target.closest && e.target.closest('button, a'))) return;
    e.preventDefault(); drag = { x: e.clientX, y: e.clientY, tx0: zs.tx, ty0: zs.ty };
  });
  window.addEventListener('mousemove', function (e) {
    if (!drag) return; var r = rect();
    zs = ZM.clampPan(zs.s, drag.tx0 + e.clientX - drag.x, drag.ty0 + e.clientY - drag.y, r.width, r.height); draw(false);
  });
  window.addEventListener('mouseup', function () { drag = null; });
  frame.addEventListener('wheel', function (e) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    var r = rect(), m = { x: e.clientX - r.left, y: e.clientY - r.top };
    zs = ZM.pinch(zs.s, zs.tx, zs.ty, m, 100, m, 100 * Math.exp(-e.deltaY / 100), r.width, r.height); draw(false);
  }, { passive: false });
  frame.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  return { reset: function () { zs = { s: 1, tx: 0, ty: 0 }; g = null; drag = null; draw(false); } };
};
// the stored name of the entry on the detail page (the heading may show sp. "…" instead, T69)
// the plant page has drawn: the stub's first screen gives way without moving the screen
window.releaseStaticEntry = function() {
  var se = document.getElementById('static-entry');
  // someone already reading further down keeps their place: the part they are at stays where it is on the screen
  var y = window.scrollY, at = null;
  if (se && y > 0) {
    [['.static-entry__plate', '.detail-photo'], ['.specimen', '#specimen-label .specimen'], ['.record__body', '#origins-container']].forEach(function(p, i) {
      if (!i && window.innerWidth >= 960) return;   // on a PC the photo is a column of its own, held in view
      var el = se.querySelector(p[0]);
      if (el && el.getBoundingClientRect().top < 160) at = { to: p[1], top: el.getBoundingClientRect().top };
    });
  }
  if (se) se.remove();
  if (document.documentElement.getAttribute('data-boot') === 'entry') document.documentElement.removeAttribute('data-boot');
  clearTimeout(window._staticEntryTimer);
  var now = at && document.querySelector('#page-cultivar ' + at.to);
  if (now && now.getClientRects().length) window.scrollTo(0, window.scrollY + now.getBoundingClientRect().top - at.top);
  setTimeout(runAfterEntry, 60);   // the finished page goes on the screen first
};
// Work for pages that are not on the screen (the home, the lists) waits while a plant page is being finished under its
// first screen (12-25). Any other time it runs at once; leaving the plant page runs what is waiting.
var _afterEntry = [];
window.aoAfterEntry = function(fn) {
  if (document.querySelector('.static-entry--plant')) _afterEntry.push(fn); else fn();
};
function runAfterEntry() {
  _afterEntry.splice(0).forEach(function(fn) { try { fn(); } catch (e) { console.warn(e); } });
}
// One answer for the same question asked several times while a page opens (12-25: a plant page asked for its plants four
// times and its photos twice). An answer is used again only while the stub's first screen is up, a question still on its
// way for 3 s; after that everything is asked anew, so what someone has just added is never missed.
var _shared = {};
window.aoShare = function(key, ask) {
  var s = _shared[key], age = s ? Date.now() - s.at : 0;
  if (s && (document.getElementById('static-entry') ? age < 15000 : !s.done && age < 3000)) return s.p;
  var x = _shared[key] = { at: Date.now(), done: false };
  var drop = function() { if (_shared[key] === x) delete _shared[key]; };
  x.p = Promise.resolve(ask()).then(function(r) { x.done = true; if (!r || r.error) drop(); return r; }, function(e) { drop(); throw e; });
  return x.p;
};
// the plant page has its first draw (12-25): it is finished out of sight, under the stub's first screen, and shown once,
// when the records, the photos, the plants and the habit are in (2.5 s at most) — it used to show at once and then grow
// four times under the reader's eyes
window.settleStaticEntry = function() {
  if (window._staticSettling || !document.getElementById('static-entry')) return;
  window._staticSettling = true;
  var from = Date.now(), quiet = 0;
  (function look() {
    if (!document.getElementById('static-entry')) { window._staticSettling = false; return; }
    var g = document.querySelector('#page-cultivar .gallery');
    var busy = !window._dataFullyLoaded || (g && g._aoDrawNo !== g._aoDoneNo)
      || !!document.querySelector('#page-cultivar .pl-jump.is-loading') || !!(window.aoTraitsBusy && window.aoTraitsBusy());
    quiet = busy ? 0 : quiet + 1;
    if (quiet > 1 || Date.now() - from > 2500) { window._staticSettling = false; window.releaseStaticEntry(); return; }
    setTimeout(look, 50);
  })();
};
function h1Key(el) { return el ? (el.getAttribute('data-name') || el.textContent) : ''; }
window.h1Key = h1Key;
// Scientific names inside escaped prose: "Anthurium warocqueanum" and "A. warocqueanum" in italics,
// the genus alone before sp./aff./cf. (which stay roman). Input is already HTML-escaped text without tags.
var SCI_GENERA = 'Anthurium|Monstera|Philodendron|Platycerium|Alocasia|Syngonium|Rhaphidophora|Amydrium|Epipremnum';
function italicizeSciNames(html) {
  return String(html || '')
    .replace(new RegExp('\\b(' + SCI_GENERA + ')\\s+(?!(?:sp|aff|cf|var|subsp|ssp|x)\\b)([a-z][a-z-]{2,})\\b', 'g'), '<i>$1 $2</i>')
    .replace(new RegExp('\\b(' + SCI_GENERA + ')(?=\\s+(?:sp|aff|cf)\\.)', 'g'), '<i>$1</i>')
    .replace(/(^|[^A-Za-z])([AMP])\.\s?(?!(?:sp|aff|cf)\b)([a-z][a-z-]{3,})\b/g, '$1<i>$2. $3</i>');
}
window.italicizeSciNames = italicizeSciNames;

// ---- Name search: one folded form for the query, the names and the aliases (2026-10-08) ----
// 「アンスリウム クリスタリナム」「くりすたりなむ」「ﾜﾛｸｱﾅﾑ」「ワロッキアナム」 all find crystallinum / warocqueanum.
function foldName(s) {
  s = String(s || '').normalize('NFKC').toLowerCase();
  s = s.replace(/×/g, ' ').replace(/(^|\s)x(?=\s|$)/g, ' ').replace(/(^|\s)(?:var|subsp|ssp|f)\.(?=\s)/g, ' ');
  s = s.replace(/[\u3041-\u3096]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); });   // hiragana → katakana
  s = s.replace(/アンスリウム|アンスリューム|アンスリュウム|anthurium|モンステラ|monstera|フィロデンドロン|philodendron/g, '');
  s = s.replace(/[\s・･\-‐–—'"‘’“”`.,、。()（）]/g, '');
  return s.replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
    .replace(/[ーッ]/g, '')
    .replace(/ァ/g, 'ア').replace(/ィ/g, 'イ').replace(/ゥ/g, 'ウ').replace(/ェ/g, 'エ').replace(/ォ/g, 'オ')
    .replace(/ャ/g, 'ヤ').replace(/ュ/g, 'ユ').replace(/ョ/g, 'ヨ').replace(/ヂ/g, 'ジ').replace(/ヅ/g, 'ズ');
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  var prev = [], cur, i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// the folded names an entry answers to: its name (genus dropped) and every alias
function nameKeys(item) {
  var keys = [foldName(item.fullName)];
  (item.entry && item.entry._aliases || []).forEach(function (a) { keys.push(foldName(a)); });
  return keys.filter(Boolean);
}
// strict: the folded query inside a name or an alias. An empty folded query (only 「アンスリウム」) matches all.
function nameMatches(item, query) {
  var fq = foldName(query);
  if (!fq) return true;
  return nameKeys(item).some(function (k) { return k.indexOf(fq) !== -1; });
}
// loose (when nothing matched): a slip of one letter, two in a long name
function nameNearly(item, query) {
  var fq = foldName(query);
  if (fq.length < 4) return false;
  var allow = fq.length >= 8 ? 2 : 1;
  return nameKeys(item).some(function (k) { return editDistance(fq, k) <= allow; });
}
window.foldName = foldName; window.nameMatches = nameMatches; window.nameNearly = nameNearly;
function getBadgeInfo(type, name) { return { cls: 'badge--' + (type || 'species'), txt: type || 'species' }; }
function paginateGenus(genusEl, page) {}
// An "individual" is a numbered/named single plant of a species ('HR1'): 原種・Clone. Since 11-25 it is in the lists
// (under Clone) and still on its species page
function isIndividualItem(it) { var tg = it && it.entry && it.entry._tags; return !!(tg && tg.indexOf('individual') !== -1); }
window.isIndividualItem = isIndividualItem;
// Row-like object for the shared record gate (wireframe/js/record-gate.js)
function recForGate(fullName, entry, meta) {
  entry = entry || {}; meta = meta || {};
  var ps = entry._parents || [];
  return { cultivar_name: fullName, type: entry._type || meta.type || 'species', origins: entry.origins || [], formula: entry.formula || null,
    parent_a_text: ps[0] || null, parent_b_text: ps[1] || null, formula_status: entry._formulaStatus || null,
    species_qualifier: entry._qualifier || null, selected_from_id: entry._selectedFrom || null, tags: entry._tags || [],
    locality: entry._locality || null, ai_status: entry._aiStatus || meta.ai_status || null, updated_at: entry._updatedAt || null };
}
function recordStateOf(fullName, entry, meta) {
  if (!window.RecordGate) return (entry && entry.origins && entry.origins.length) ? 'ok' : 'none';
  return window.RecordGate.state(recForGate(fullName, entry, meta));
}
window.recForGate = recForGate; window.recordStateOf = recordStateOf;
function filterGenusRows(container, query) {}
function updateCultivarDetail(key, row) {}
function loadCultivarThumbnails() {}

// HTML escape helper to prevent XSS
// the genus name origin line (sourced; only genera with a checked line in the word list), in the language shown
function aoGenusOrigin() {
  document.querySelectorAll('.genus-origin--foot[data-genus-origin]').forEach(function(p) {
    var slug = p.getAttribute('data-genus-origin'), key = 'genus_origin_' + slug, text = t(key), ipni = t('genus_ipni_' + slug);
    if (text === key) { p.hidden = true; p.textContent = ''; return; }
    p.textContent = text + ' ';
    if (ipni !== 'genus_ipni_' + slug) {
      var a = document.createElement('a');
      a.href = 'https://www.ipni.org/n/' + encodeURIComponent(ipni);
      a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'IPNI';
      p.appendChild(a);
    }
    p.hidden = false;
  });
}
window.aoGenusOrigin = aoGenusOrigin;

function escHtml(str) {
  if (!str && str !== 0) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
psExport('escHtml', escHtml);

// An Instagram or X account as typed into a profile: "@name", "＠name", "name", " @ name ", a pasted
// profile URL (with or without https://, www., m., a trailing slash or ?igsh=…) all give the bare handle.
// '' when what is left is not a handle the service allows, so no broken link is ever drawn (12-01).
function snsHandle(v, kind) {
  v = String(v || '');
  if (v.normalize) v = v.normalize('NFKC');           // full-width ＠ and letters → @ and ASCII
  v = v.replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  var host = kind === 'x' ? '(?:x|twitter)\\.com' : '(?:instagram\\.com|instagr\\.am)';
  var bare = v.replace(new RegExp('^(?:https?:)?(?:\\/\\/)?(?:(?:www|m|mobile)\\.)?' + host + '\\/', 'i'), '');
  // after the service's own address, only the first path part is the account; elsewhere a / means it isn't one
  v = (bare !== v ? bare.replace(/[\/?#].*$/, '') : bare.replace(/\/$/, '')).replace(/^@+/, '');
  var ok = kind === 'x' ? /^[A-Za-z0-9_]{1,15}$/ : /^[A-Za-z0-9._]{1,30}$/;
  return ok.test(v) ? v : '';
}
psExport('snsHandle', snsHandle);
function snsUrl(v, kind) {
  var h = snsHandle(v, kind);
  if (!h) return '';
  return kind === 'x' ? 'https://x.com/' + h : 'https://www.instagram.com/' + h + '/';
}
psExport('snsUrl', snsUrl);

// Safe DOM query by data-key attribute (avoids CSS selector injection)
function findByDataKey(selector, key) {
  var els = document.querySelectorAll(selector);
  for (var i = 0; i < els.length; i++) {
    if (els[i].getAttribute('data-key') === key) return els[i];
  }
  return null;
}
psExport('findByDataKey', findByDataKey);

// Validate redirect path (prevents open redirect)
function isValidInternalPath(path) {
  if (!path) return false;
  // Must start with / and not contain protocol or double slashes
  // ' ( ) ! * stay unencoded in a browser's path (a name with a cultivar epithet: carlablackiae 'HR1'), 12-21
  return /^\/[\w\-./%;@~+,'()!*]*$/.test(path) && path.indexOf('//') === -1;
}

// Skeleton loading UI helpers
function skeletonCards(count) {
  var h = '';
  for (var i = 0; i < count; i++) {
    h += '<div class="skeleton-card">' +
      '<div class="skeleton skeleton-card__thumb"></div>' +
      '<div class="skeleton skeleton-card__title"></div>' +
      '<div class="skeleton skeleton-card__sub"></div>' +
      '</div>';
  }
  return h;
}
function skeletonLines(count) {
  var h = '';
  var widths = ['skeleton-line--long', 'skeleton-line--medium', 'skeleton-line--short'];
  for (var i = 0; i < count; i++) {
    h += '<div class="skeleton skeleton-line ' + widths[i % 3] + '"></div>';
  }
  return h;
}
function skeletonRows(count) {
  var h = '';
  for (var i = 0; i < count; i++) {
    h += '<div class="skeleton-row">' +
      '<div class="skeleton skeleton-row__thumb"></div>' +
      '<div class="skeleton-row__body">' +
      '<div class="skeleton skeleton-row__title"></div>' +
      '<div class="skeleton skeleton-row__meta"></div>' +
      '</div></div>';
  }
  return h;
}
psExport('skeletonCards', skeletonCards);
psExport('skeletonLines', skeletonLines);
psExport('skeletonRows', skeletonRows);

// Client-side rate limiter to prevent spam
var _rateLimits = {};
function rateLimit(action, cooldownMs) {
  var now = Date.now();
  if (_rateLimits[action] && now - _rateLimits[action] < cooldownMs) {
    return false;
  }
  _rateLimits[action] = now;
  return true;
}
psExport('rateLimit', rateLimit);

// Safe localStorage wrapper with quota handling
function safeLSSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    if (e.name === 'QuotaExceededError' || e.code === 22) {
      // Clear gallery local data (largest items) and retry
      try {
        localStorage.removeItem('plants-story-gallery');
        localStorage.setItem(key, value);
        return true;
      } catch (e2) {
        console.warn('localStorage quota exceeded, could not save:', key);
        return false;
      }
    }
    return false;
  }
}
psExport('safeLSSet', safeLSSet);

// GA4 custom event helper
function trackEvent(eventName, params) {
  if (typeof gtag === 'function') {
    gtag('event', eventName, params || {});
  }
}
psExport('trackEvent', trackEvent);

// localStorage version management — clears stale cache on version bump
(function() {
  var LS_VERSION_KEY = 'plants-story-ls-version';
  var LS_VERSION = '2026041001'; // Bump this on deploy to invalidate cached data
  var CACHE_KEYS = [
    'plants-story-user-cultivars',
    'plants-story-gallery-images',
    'plants-story-image-votes'
  ];
  // Keys that should NOT be cleared (user preferences, auth state)
  // 'plants-story-lang', 'plants-story-favorites', 'login_return_path'
  try {
    var stored = localStorage.getItem(LS_VERSION_KEY);
    if (stored !== LS_VERSION) {
      CACHE_KEYS.forEach(function(k) { localStorage.removeItem(k); });
      localStorage.setItem(LS_VERSION_KEY, LS_VERSION);
    }
  } catch(e) { /* ignore */ }
})();

// Notices lie on one another like cards (12-25): the front one is read, the edges of up to two more show behind it.
// The newest is in front. A notice that waits behind keeps its time and comes back to the front when the one over it
// goes; one that was already in front long enough to be read does not come back. Pulled down (or sideways) with a finger or a mouse, the front one goes away.
function toastStack(container) {
  if (container._stack) return container._stack;
  function order() {
    return [].slice.call(container.children).filter(function(t) { return !t._gone; }).reverse();
  }
  function lay() {
    var list = order(), front = list[0];
    if (front) {
      container.style.setProperty('--toast-w', front.offsetWidth + 'px');
      container.style.setProperty('--toast-h', front.offsetHeight + 'px');
    }
    list.forEach(function(t, i) {
      t.setAttribute('data-depth', Math.min(i, 3));
      t.inert = i > 0;
      if (i === 0) start(t); else if (!wasRead(t)) stop(t);
    });
  }
  function start(t) { if (t._left > 0 && !t._timer) { t._since = Date.now(); t._timer = setTimeout(function() { t._close(); }, t._left); } }
  function wasRead(t) { return !!t._timer && !t.classList.contains('toast--actionable') && Date.now() - t._since > 2500; }
  function stop(t) { if (t._timer) { clearTimeout(t._timer); t._timer = null; t._left = Math.max(1500, t._left - (Date.now() - t._since)); } }
  // other files take a notice away or change its words: lay them out again
  if (window.MutationObserver) new MutationObserver(lay).observe(container, { childList: true, characterData: true, subtree: true });
  var g = null;
  container.addEventListener('pointerdown', function(e) {
    var t = e.target.closest('.toast-notification');
    if (!t || t.getAttribute('data-depth') !== '0' || e.target.closest('button') || (e.button || 0) !== 0) return;
    g = { t: t, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    stop(t);
    try { t.setPointerCapture(e.pointerId); } catch (er) { /* the pointer is gone already */ }
  });
  container.addEventListener('pointermove', function(e) {
    if (!g) return;
    g.dx = e.clientX - g.x; g.dy = Math.max(-6, e.clientY - g.y);
    g.t.style.transition = 'none';
    g.t.style.transform = 'translate(' + g.dx + 'px,' + g.dy + 'px)';
  });
  function up() {
    if (!g) return;
    var x = g; g = null;
    x.t.style.transition = '';
    if (x.dy > 28 || Math.abs(x.dx) > 80) { x.t.style.transform = 'translate(' + x.dx * 2 + 'px,' + Math.max(0, x.dy) * 3 + 'px)'; x.t._close(); return; }
    x.t.style.transform = ''; start(x.t);
  }
  container.addEventListener('pointerup', up);
  container.addEventListener('pointercancel', up);
  // a finger on the notice moves the notice, not the page under it
  container.addEventListener('touchmove', function(e) { if (g && e.cancelable) e.preventDefault(); }, { passive: false });
  return (container._stack = { lay: lay });
}

// Toast notification helper (non-blocking replacement for alert)
// opts.action = { label, fn } adds a button (e.g. 「もう一度」); opts.sticky keeps it until closed.
function showToast(msg, isError, opts) {
  opts = opts || {};
  var container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');   // only the new notice is read, not the ones behind it
    document.body.appendChild(container);
  }
  var tHost = document.querySelector('dialog:modal') || document.body;
  if (container.parentNode !== tHost) {
    tHost.appendChild(container);
    if (tHost !== document.body) tHost.addEventListener('close', function() { document.body.appendChild(container); }, { once: true });
  }
  var toast = document.createElement('div');
  var actionable = !!(opts.action || opts.sticky);
  toast.className = 'toast-notification' + (isError ? ' toast-error' : '') + (actionable ? ' toast--actionable' : '');
  toast.setAttribute('role', isError ? 'alert' : 'status');
  var text = document.createElement('span');
  text.className = 'toast__msg';
  text.textContent = String(msg).replace(/[！!]$/, '');
  toast.appendChild(text);
  function close() {
    if (toast._gone) return;
    toast._gone = true; clearTimeout(toast._timer);
    toast.classList.remove('show');
    if (container._stack) container._stack.lay();   // the one behind comes forward at once
    setTimeout(function() { toast.remove(); }, 300);
  }
  toast.style.touchAction = 'none';   // a finger on this one notice moves it (an iPhone would take the pull for a scroll)
  toast._close = close;
  toast._left = opts.sticky ? 0 : opts.action ? 8000 : (isError ? 5000 : 3500);
  if (opts.action) {
    var act = document.createElement('button');
    act.type = 'button'; act.className = 'toast__action'; act.textContent = opts.action.label;
    act.addEventListener('click', function() { close(); opts.action.fn(); });
    toast.appendChild(act);
  }
  if (actionable) {
    var x = document.createElement('button');
    x.type = 'button'; x.className = 'toast__close'; x.setAttribute('aria-label', '閉じる'); x.textContent = '×';
    x.addEventListener('click', close);
    toast.appendChild(x);
  }
  container.appendChild(toast);
  toastStack(container).lay();
  setTimeout(function() { toast.classList.add('show'); }, 10);
  return toast;
}

// Copy text with a fallback (12-10): navigator.clipboard is missing or refuses in some in-app browsers
// (Instagram, LINE), where the buttons did nothing. Tries the clipboard, then a hidden textarea + execCommand,
// and last shows the text in a prompt so it can be copied by hand. onDone runs only when the text was copied.
function aoCopyText(text, onDone, promptLabel) {
  text = String(text == null ? '' : text);
  var done = function() { if (typeof onDone === 'function') onDone(); };
  var byHand = function() { try { window.prompt(promptLabel || (document.documentElement.lang === 'en' ? 'Copy this text' : 'コピーしてください'), text); } catch (e) { /* no dialogs */ } };
  var legacy = function() {
    var ok = false, ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0'; ta.style.fontSize = '16px';
    document.body.appendChild(ta);
    try { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    if (ok) done(); else byHand();
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, legacy); return; }
  } catch (e) { /* fall through */ }
  legacy();
}
psExport('aoCopyText', aoCopyText);

// Share with the OS sheet when there is one; when the sheet is missing or refuses (not a cancel), copy instead (12-10)
function aoShareOrCopy(data, copyText, onShared, onCopied) {
  if (navigator.share) {
    var p;
    try { p = navigator.share(data); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(function() { if (onShared) onShared(); }, function(err) {
      if (err && err.name === 'AbortError') return;
      aoCopyText(copyText, onCopied);
    });
    return;
  }
  aoCopyText(copyText, onCopied);
}
psExport('aoShareOrCopy', aoShareOrCopy);

// Submit guard: prevents double submission on buttons
function guardSubmit(btn, asyncFn) {
  if (btn.disabled) return;
  btn.disabled = true;
  var origText = btn.textContent;
  btn.textContent = t('processing');
  Promise.resolve(asyncFn()).then(function() {
    btn.disabled = false;
    btn.textContent = origText;
  }).catch(function(e) {
    btn.disabled = false;
    btn.textContent = origText;
    showToast(window.aoFailText ? window.aoFailText(e, currentLang === 'en' ? 'That did not work' : 'うまくいきませんでした') : 'エラーが発生しました', true);
  });
}
psExport('guardSubmit', guardSubmit);

// SPA redirect restoration (GitHub Pages 404.html redirects here)
(function() {
  // A return from Google carries the session in the URL (#access_token=… or ?code=…). The library reads it when
  // the client is created, further down this file — so nothing here may rewrite the URL first. A stale
  // spa_redirect_path (set by 404.html when 記録 or a profile was opened) used to do exactly that and the login
  // was lost every time (2026-10-30).
  var _authReturn = /(^|[#&?])(access_token|refresh_token|code|error|error_description)=/.test(location.hash + location.search);
  // remembered for the SIGNED_IN handler: the library clears #access_token before it says SIGNED_IN, so the
  // handler cannot read the return from the URL (implicit flow since 10-30; it only looked for ?code=)
  window._aoAuthReturn = _authReturn;
  if (_authReturn) { sessionStorage.removeItem('spa_redirect_path'); return; }
  // Check URL parameter first (more reliable on hard refresh), then sessionStorage
  var params = new URLSearchParams(location.search);
  var redirectPath = params.get('spa_path') || sessionStorage.getItem('spa_redirect_path');
  // 運営として投稿 (admin only, official-post.js): /contribute?as=official opens the form in that mode for this tab
  if (params.get('as') === 'official' || (redirectPath && /[?&]as=official(?:&|$)/.test(redirectPath))) {
    try { sessionStorage.setItem('ao-as-official', '1'); } catch (e) {}
    if (redirectPath) redirectPath = redirectPath.replace(/\?.*$/, '');
  }
  // 12-21: a link with a query (?utm_source=… from Instagram, ?preview=…) used to fail the check as a whole and the
  // reader landed on the top page; the path is checked as before, the query only for its characters
  var _rq = redirectPath ? redirectPath.match(/^([^?#]*)(\?[\w\-./%;@~+,=&:!*()]*)?$/) : null;
  if (_rq && isValidInternalPath(_rq[1])) {
    sessionStorage.removeItem('spa_redirect_path');
    history.replaceState(null, '', _rq[1] + (_rq[2] || ''));
  } else {
    sessionStorage.removeItem('spa_redirect_path');
    // the top page is shown after all: it must not stay hidden behind the deep-link flag for 8 s (12-21)
    if (redirectPath) try { document.documentElement.removeAttribute('data-boot'); } catch (e) {}
  }
  // Legacy hash URL migration: redirect #/path to clean path
  if (location.hash && location.hash.indexOf('#/') === 0) {
    var hashRoute = location.hash.replace(/^#\/?/, '');
    if (hashRoute && /^[\w\-./%;@~+,]*$/.test(hashRoute) && hashRoute.indexOf('//') === -1) {
      var legacyBase = location.hostname !== 'plantsstory.github.io' ? '/' : '/plants-story/';
      history.replaceState(null, '', legacyBase + hashRoute);
    }
  }
})();

// Page navigation — detect custom domain vs GitHub Pages
var _isCustomDomain = location.hostname !== 'plantsstory.github.io';
var _siteBase = _isCustomDomain ? 'https://aroidorigins.com/' : 'https://plantsstory.github.io/plants-story/';
var _defaultTitle = 'Aroid Origins';
var _defaultDesc = '誰が、いつ、どこで名付けたか — アロイドの由来を出典つきで記録する図鑑。';
var _defaultTitleEn = 'Aroid Origins — the origins of aroids, with sources';
var _defaultDescEn = 'Who named it, when and where — an encyclopedia that records the origins of aroids, with sources.';
// the English pages' titles and descriptions; scripts/lib/en-pages.js reads the same words (it loads this block)
// AO_EN_META_START
var AO_PAGE_TITLES_EN = {
  top: 'Aroid Origins — the origins of aroids, with sources',
  about: 'About this encyclopedia | Aroid Origins',
  guide: 'How to use Aroid Origins | Aroid Origins',
  glossary: 'Glossary of origins — sp. / aff. / cf., author, type locality, cross formula, clone | Aroid Origins',
  terms: 'Terms of use | Aroid Origins',
  privacy: 'Privacy policy | Aroid Origins',
  contact: 'Contact | Aroid Origins',
  pricing: 'Prices and services | Aroid Origins',
  search: 'Search results | Aroid Origins',
  contribute: 'Add a plant | Aroid Origins',
  mypost: 'My plants | Aroid Origins',
  explore: 'Explore — species, crosses, people and places | Aroid Origins',
  people: 'People | Aroid Origins',
  locality: 'Places of origin | Aroid Origins',
  climate: 'Climate in the wild — rain, temperature and humidity by month where Anthurium grows | Aroid Origins',
  'species-names': 'Look up a scientific name of Anthurium — in use, or an old name | Aroid Origins',
  tools: 'Tools | Aroid Origins',
  notfound: 'Page not found | Aroid Origins'
};
var AO_PAGE_DESCRIPTIONS_EN = {
  top: 'Who named it, when and where — an encyclopedia that records the origins of aroids, with sources.',
  about: 'About Aroid Origins — an encyclopedia that records who named each aroid, when and where, with sources: how records are kept, prices and who runs it.',
  guide: 'How to look up a plant, read its origin, add a record or a photo, and what species, hybrid, clone and seedling mean here.',
  glossary: 'A glossary for reading the origins of aroids: sp. / aff. / cf., author, type locality, cross formula, F1, clone, TC, and the parts of an Anthurium with photos.',
  terms: 'The terms of use of Aroid Origins.',
  privacy: 'The privacy policy of Aroid Origins.',
  contact: 'Contact Aroid Origins: questions, bug reports and removal requests.',
  'species-names': 'Type a scientific name of Anthurium to see whether it is in use or an old name, and what the plant is called now. From the lists of Kew (WCVP) and IPNI.',
  climate: 'Rain, temperature, humidity and wind, month by month, at the places in Latin America where Anthurium specimens were collected. A map for each country.',
  pricing: 'Prices and services of Aroid Origins: reading and posting are free.'
};
function AO_GENUS_TITLE_EN(g) { return g + ' species and cultivars — author, year and country of origin | Aroid Origins'; }
function AO_GENUS_DESC_EN(g) { return 'Every ' + g + ' in Aroid Origins. Who named it, when and where — the origins of species, hybrids and clones, recorded with sources.'; }
function AO_GLOSSARY_TERM_TITLE_EN(term) { return term + ' — Glossary of origins | Aroid Origins'; }
// AO_EN_META_END
var _defaultOgImage = 'https://aroidorigins.com/images/og-default-2026-12.png';
// Share card of a cultivar (scripts/lib/og-slug.js and the share function carry the same rule)
window.ogSlug = function(genus, name) {
  var rest = String(name || '').replace(' [Seedling]', '');
  if (genus && rest.toLowerCase().indexOf(String(genus).toLowerCase() + ' ') === 0) rest = rest.slice(genus.length + 1);
  var s = (String(genus || '') + ' ' + rest).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'entry';
};
window.ogCardUrl = function(genus, name) { return 'https://aroidorigins.com/images/og/' + window.ogSlug(genus, name) + '.png'; };

function updateMeta(opts) {
  opts = opts || {};
  // 12-19: the English page (/en/…) takes the English title and description where the caller has them
  var _en = typeof _aoLang !== 'undefined' && _aoLang === 'en';
  var title = (_en && opts.titleEn) || opts.title || (_en ? _defaultTitleEn : _defaultTitle);
  var desc = (_en && opts.descriptionEn) || opts.description || (_en ? _defaultDescEn : _defaultDesc);
  var path = opts.path || '';
  // one canonical form: the trailing-slash URL the static stubs and the sitemap use
  if (path && path.indexOf('?') === -1 && !/\/$/.test(path)) path += '/';
  var jaUrl = _siteBase + (path ? path : '');
  var enUrl = _siteBase + 'en/' + (path ? path : '');
  // the page's own address: the English one on an English page
  var url = _en ? enUrl : jaUrl;
  var image = opts.image || _defaultOgImage;
  document.title = title;
  var metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', desc);
  var ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title);
  var ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', desc);
  var ogImage = document.querySelector('meta[property="og:image"]');
  if (ogImage) ogImage.setAttribute('content', image);
  var twTitle = document.querySelector('meta[name="twitter:title"]');
  if (twTitle) twTitle.setAttribute('content', title);
  var twDesc = document.querySelector('meta[name="twitter:description"]');
  if (twDesc) twDesc.setAttribute('content', desc);
  var twImage = document.querySelector('meta[name="twitter:image"]');
  if (twImage) twImage.setAttribute('content', image);
  var canonical = document.getElementById('canonical-link');
  if (canonical) canonical.setAttribute('href', url);
  // Update hreflang tags. hreflang-en and hreflang-x-default are in the page only where the deploy made an English
  // page for it (scripts/generate-static-pages.js), so a language without a page is never announced.
  [['ja', jaUrl], ['en', enUrl], ['x-default', enUrl]].forEach(function(p) {
    var el = document.getElementById('hreflang-' + p[0]);
    if (el) el.setAttribute('href', p[1]);
  });
  var ogLocale = document.querySelector('meta[property="og:locale"]');
  if (ogLocale) ogLocale.setAttribute('content', _en ? 'en_US' : 'ja_JP');
  // noindex for low-value pages (search, profile, mypost, seedlings)
  var robots = document.querySelector('meta[name="robots"]');
  if (!robots) {
    robots = document.createElement('meta');
    robots.setAttribute('name', 'robots');
    document.head.appendChild(robots);
  }
  // an English copy the deploy made without English words of its own stays out of search (en-pages.js mirrorRest)
  var _enNoindex = _en && document.querySelector('meta[name="ao-en-noindex"]');
  robots.setAttribute('content', opts.noindex || _enNoindex ? 'noindex, follow' : 'index, follow, max-image-preview:large');
}

function updateCultivarJsonLd(name, genus, type, description, extraData) {
  var el = document.getElementById('cultivar-jsonld');
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = 'cultivar-jsonld';
    document.head.appendChild(el);
  }
  extraData = extraData || {};
  var cultivarUrl = _pageSiteBase + entryPathOf(name) + '/';
  var data = {
    '@context': 'https://schema.org',
    '@type': 'Thing',
    'name': name,
    'description': description || (name + ' - ' + genus + 'の品種情報'),
    'url': cultivarUrl,
    'isPartOf': {
      '@type': 'CollectionPage',
      'name': genus + ' - 品種一覧',
      'url': _pageSiteBase + genus.toLowerCase()
    }
  };
  if (type !== 'species') data['additionalType'] = 'https://en.wikipedia.org/wiki/Cultivar';   // a wild species is not a cultivar
  if (extraData.alternateName && extraData.alternateName.length) data['alternateName'] = extraData.alternateName;
  if (_jsonLdPhotos[name] && _jsonLdPhotos[name].length) data['image'] = _jsonLdPhotos[name];
  // Add classification info
  if (type) {
    data['additionalProperty'] = [
      { '@type': 'PropertyValue', 'name': 'genus', 'value': genus },
      { '@type': 'PropertyValue', 'name': 'cultivarType', 'value': type }
    ];
  }
  el.textContent = JSON.stringify(data);
  // Breadcrumb: Home > Genus > Cultivar
  updateBreadcrumbJsonLd([
    { name: 'Home', url: _pageSiteBase },
    { name: genus, url: _pageSiteBase + genus.toLowerCase() + '/' },
    { name: name, url: _pageSiteBase + entryPathOf(name) + '/' }
  ]);
}

// the plant's photos in its structured data, once the gallery has them (12-25): the photos, never the share card. Kept
// by name, because the page can be drawn again after the photos are in
var _jsonLdPhotos = {};
window.aoPhotosJsonLd = function (name, urls) {
  _jsonLdPhotos = {};
  _jsonLdPhotos[name] = urls || [];
  var el = document.getElementById('cultivar-jsonld');
  if (!el) return;
  try {
    var d = JSON.parse(el.textContent);
    if (d.name !== name) return;
    if (urls && urls.length) d.image = urls; else delete d.image;
    el.textContent = JSON.stringify(d);
  } catch (e) { /* left as it was */ }
};

// Breadcrumb structured data (Google rich result)
function updateBreadcrumbJsonLd(items) {
  // the static stub carries its own breadcrumb; keep one
  document.querySelectorAll('script[type="application/ld+json"]:not([id])').forEach(function(s) {
    if (s.textContent.indexOf('BreadcrumbList') !== -1) s.remove();
  });
  var el = document.getElementById('breadcrumb-jsonld');
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = 'breadcrumb-jsonld';
    document.head.appendChild(el);
  }
  var data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': items.map(function(item, i) {
      return {
        '@type': 'ListItem',
        'position': i + 1,
        'name': item.name,
        'item': item.url
      };
    })
  };
  el.textContent = JSON.stringify(data);
}

// Genus page structured data (ItemList of cultivars)
function updateGenusJsonLd(genusName, cultivarNames) {
  var el = document.getElementById('genus-jsonld');
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = 'genus-jsonld';
    document.head.appendChild(el);
  }
  var data = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    'name': genusName + ' - 品種一覧',
    'numberOfItems': cultivarNames.length,
    'itemListElement': cultivarNames.slice(0, 100).map(function(name, i) {
      return {
        '@type': 'ListItem',
        'position': i + 1,
        'name': name,
        'url': _pageSiteBase + entryPathOf(name) + '/'
      };
    })
  };
  el.textContent = JSON.stringify(data);
  // Breadcrumb: Home > Genus
  updateBreadcrumbJsonLd([
    { name: 'Home', url: _pageSiteBase },
    { name: genusName, url: _pageSiteBase + genusName.toLowerCase() }
  ]);
}

var _isPopstate = false; // Flag for back/forward navigation

// Page cleanup registry — functions run when leaving a page
var _pageCleanups = {};
psExport('_pageCleanups', _pageCleanups);

// Managed event listener registry — automatically removed on page navigation
var _managedListeners = [];
function addManagedListener(el, event, handler, options) {
  if (!el) return;
  el.addEventListener(event, handler, options);
  _managedListeners.push({ el: el, event: event, handler: handler, options: options });
}
function cleanupManagedListeners() {
  _managedListeners.forEach(function(l) {
    try { l.el.removeEventListener(l.event, l.handler, l.options); } catch(e) {}
  });
  _managedListeners = [];
}
psExport('addManagedListener', addManagedListener);

// Current AbortController for in-flight page requests
window._pageAbort = null;
function getPageAbort() {
  if (window._pageAbort) window._pageAbort.abort();
  window._pageAbort = new AbortController();
  return window._pageAbort.signal;
}
psExport('getPageAbort', getPageAbort);

var _currentPageId = null;
function showPage(pageId) {
  if (pageId === 'glossary') loadGlossaryFont();
  // Run cleanup for the page we're leaving
  if (_currentPageId && _pageCleanups[_currentPageId]) {
    try { _pageCleanups[_currentPageId](); } catch(e) { /* ignore */ }
  }
  // Remove managed event listeners from previous page
  cleanupManagedListeners();
  // Abort any in-flight page requests
  if (window._pageAbort) { window._pageAbort.abort(); window._pageAbort = null; }
  _currentPageId = pageId;
  document.documentElement.removeAttribute('data-boot');
  var staticEntry = document.getElementById('static-entry');
  // A plant page keeps the stub's first screen until it has drawn its own (archive.js calls releaseStaticEntry);
  // any other page replaces it at once. While the records are still on their way (a slow line) or could not be read, it
  // stays: it says everything the page has to say, and taking it away after 8 s left an empty page (12-25).
  if (staticEntry && (pageId === 'cultivar' || pageId === 'ig') && document.body.classList.contains('stub-entry-page')) {
    document.documentElement.setAttribute('data-boot', 'entry');
    clearTimeout(window._staticEntryTimer);
    window._staticEntryTimer = setTimeout(function wait() {
      if (window._dataFullyLoaded) window.releaseStaticEntry();
      else window._staticEntryTimer = setTimeout(wait, 1000);
    }, 8000);
  } else if (staticEntry) { staticEntry.remove(); setTimeout(runAfterEntry, 0); }

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  // profile-edit maps to page-profile-edit
  const target = document.getElementById('page-' + pageId);
  if (target) {
    target.classList.add('active');
    if (!_isPopstate) {
      window.scrollTo(0, 0);
    }
  }
  if (pageId === 'mypost' && typeof window.loadMyPosts === 'function') {
    window.loadMyPosts();
  }
  try { document.dispatchEvent(new CustomEvent('ao:page', { detail: pageId })); } catch (e) {}
}

// Genus content switching
var currentGenus = 'anthurium';
function showGenus(genusName) {
  currentGenus = genusName;
  document.querySelectorAll('.genus-content').forEach(g => g.style.display = 'none');
  const target = document.getElementById('genus-' + genusName);
  if (target) {
    target.style.display = 'block';
    // Reset search and pagination when switching genus
    const searchInput = target.querySelector('.search-bar__input');
    if (searchInput) searchInput.value = '';
    filterGenusRows(target, '');
    paginateGenus(target);
  }
}

// ---- Path-based routing (History API) ----
// Known simple pages (no sub-parameters)
var noStubPages = ['search', 'contribute', 'mypost'];   // no static stub, so no trailing slash
var simplePages = ['search', 'contribute', 'about', 'terms', 'privacy', 'contact', 'tokushoho', 'mypost', 'guide', 'glossary', 'pricing', 'ig', 'reading', 'nurseries', 'explore', 'species-names'];
// Known genus names for URL mapping
var knownGenera = []; // Populated dynamically from genera table
// The site's root: '/' on custom domain, '/plants-story/' on GitHub Pages. Files (images/, data/, icons/,
// admin.html) are always under the root.
var _rootPath = _isCustomDomain ? '/' : '/plants-story/';
// 12-19 (daily proposal 2): the English pages have addresses of their own, /en/ + the Japanese address
// (/en/anthurium/crystallinum/), so search engines can find them. The address decides the language: a Japanese
// address is Japanese, unless the reader chose English with the language button (the saved choice); then the
// address moves to /en/ (same page, no reload). A browser set to another language is never moved by itself
// (Google advises against moving readers by their browser's language, and crawlers often have none): it gets a
// small 「English version」 notice instead (aoEnHint, below). Crawlers are never moved and never see the notice.
// A return from Google's login lands on the root: the page it came from (login_return_path) decides then.
// (any Google fetcher, headless and automated browsers count too, so none of them is moved or shown the notice)
var _aoIsCrawler = /bot|crawl|spider|slurp|google|headless|prerender|lighthouse|facebookexternalhit/i.test(navigator.userAgent || '') || !!navigator.webdriver;
function aoPathLang(p) { p = String(p || ''); return (p + '/').indexOf(_rootPath + 'en/') === 0 ? 'en' : 'jp'; }
// the same page in the other language (path only; search and hash are added by the caller)
function aoPathIn(lang, p) {
  p = String(p || _rootPath);
  var rest = aoPathLang(p) === 'en' ? p.slice((_rootPath + 'en').length) : p.slice(_rootPath.length - 1);
  if (rest.charAt(0) !== '/') rest = '/' + rest;
  return lang === 'en' ? _rootPath + 'en' + rest : _rootPath + rest.slice(1);
}
window.aoPathLang = aoPathLang; window.aoPathIn = aoPathIn;
var _aoLang = (function () {
  var p = location.pathname;
  if (window._aoAuthReturn) {
    var rp = null;
    try { rp = localStorage.getItem('login_return_path') || sessionStorage.getItem('login_return_path'); } catch (e) {}
    if (rp) return aoPathLang(rp);
  }
  if (aoPathLang(p) === 'en') return 'en';
  if (_aoIsCrawler) return 'jp';
  var saved = null;
  try { saved = localStorage.getItem('plants-story-lang'); } catch (e) {}
  return saved === 'en' ? 'en' : 'jp';
})();
window._aoLang = _aoLang;
if (_aoLang === 'en' && !_aoIsCrawler && !window._aoAuthReturn && aoPathLang(location.pathname) !== 'en' && !/\/admin\.html$/.test(location.pathname)) {
  try { history.replaceState(history.state, '', aoPathIn('en', location.pathname) + location.search + location.hash); } catch (e) {}
}
// Base path of the pages (links, the address bar): the root, or root + 'en/' for the English pages
var _basePath = _aoLang === 'en' ? _rootPath + 'en/' : _rootPath;
// the full address of the pages in the structured data (JSON-LD): the English pages' own on an English page
var _pageSiteBase = _aoLang === 'en' ? _siteBase + 'en/' : _siteBase;
// On the English pages, the links written into the page as /about/, /people/ … (the template, the band, lists
// drawn as text) point at the English address too, so a link opened in a new tab or copied stays in English.
// Files and the admin page keep their root address.
var AO_FILE_PATH = /^(?:images|icons|data|js|css|fonts|i18n|admin\.html|manifest\.json|sw\.js|offline\.html|favicon|robots\.txt|sitemap\.xml|googlef|login-check\.html|en(?:\/|$))/;
function aoEnHref(href) {
  if (!href || href.indexOf(_rootPath) !== 0 || href.charAt(_rootPath.length) === '/') return href;
  var rest = href.slice(_rootPath.length);
  // a file written under /en/ by mistake (_basePath + 'admin.html') goes back to the root
  if (/^en\//.test(rest) && AO_FILE_PATH.test(rest.slice(3)) && !/^en\//.test(rest.slice(3))) return _rootPath + rest.slice(3);
  return AO_FILE_PATH.test(rest) ? href : _rootPath + 'en/' + rest;
}
function aoEnLinks(root) {
  if (_aoLang !== 'en' || !root) return;
  var list = root.tagName === 'A' ? [root] : (root.querySelectorAll ? root.querySelectorAll('a[href^="/"]') : []);
  for (var i = 0; i < list.length; i++) {
    var h = list[i].getAttribute('href'), e = aoEnHref(h);
    if (e !== h) list[i].setAttribute('href', e);
  }
}
window.aoEnHref = aoEnHref;
if (_aoLang === 'en') {
  aoEnLinks(document);
  try {
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === 'attributes') { aoEnLinks(m.target); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) if (m.addedNodes[j].nodeType === 1) aoEnLinks(m.addedNodes[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  } catch (e) {}
}
// The 「English version」 notice: a Japanese page, a browser not set to Japanese, no language chosen yet, not a
// crawler, not closed before. Pressing it saves English as the choice and opens this page's /en/ address; × hides it
// for good on this browser.
(function aoEnHint() {
  if (_aoLang !== 'jp' || _aoIsCrawler || window._aoAuthReturn) return;
  var nav = String(navigator.language || '').toLowerCase();
  if (!nav || nav.indexOf('ja') === 0) return;
  try { if (localStorage.getItem('plants-story-lang') || localStorage.getItem('ao-en-hint-off') === '1') return; } catch (e) { return; }
  var main = document.getElementById('app-main');
  if (!main || document.getElementById('ao-en-hint')) return;
  var bar = document.createElement('div');
  bar.id = 'ao-en-hint'; bar.className = 'ao-en-hint'; bar.setAttribute('lang', 'en'); bar.setAttribute('role', 'note');
  bar.innerHTML = '<span>This page is in Japanese.</span> <a href="' + aoPathIn('en', location.pathname) + '" class="ao-en-hint__go" data-ui-keep>English version →</a>'
    + '<button type="button" class="ao-en-hint__x" aria-label="Close">×</button>';
  bar.addEventListener('click', function (e) {
    if (e.target.closest('.ao-en-hint__x')) {
      try { localStorage.setItem('ao-en-hint-off', '1'); } catch (e2) {}
      bar.remove();
    } else if (e.target.closest('.ao-en-hint__go')) {
      e.preventDefault();
      try { localStorage.setItem('plants-story-lang', 'en'); } catch (e3) {}
      location.assign(aoPathIn('en', location.pathname) + location.search + location.hash);
    }
  });
  main.parentNode.insertBefore(bar, main);
})();

// Fix admin link href so it resolves correctly from any SPA route
(function() {
  var adminLink = document.getElementById('admin-footer-link');
  if (adminLink) adminLink.href = _rootPath + 'admin.html';
})();

// An entry's address (site check 11-26, item 8): genus/plain-words, e.g. anthurium/ace-of-spades (EntryMeta.path).
// Old addresses (anthurium/'Ace%20of%20Spades') still open the entry and are rewritten to the new one.
function entryPathOf(name) {
  if (window.EntryMeta && window.EntryMeta.path) return window.EntryMeta.path(name);
  var n = String(name || '').replace(' [Seedling]', ''), g = n.split(' ')[0];
  return g.toLowerCase() + '/' + encodeURIComponent(n.slice(g.length + 1));
}
window.entryPathOf = entryPathOf;
// the stored name for the part of an address after the genus: the static page's own entry, then the records in
// memory; an old-style address is the name itself. Returns '' when the records are needed and not in yet.
function entryNameFromSegment(genusSlug, seg) {
  var E = window.EntryMeta, genusProper = genusSlug.charAt(0).toUpperCase() + genusSlug.slice(1);
  var restOf = function(k) { k = String(k).replace(' [Seedling]', ''); return k.slice(k.split(' ')[0].length + 1); };
  var matches = function(k) {
    if (String(k).split(' ')[0].toLowerCase() !== genusSlug) return false;
    var r = restOf(k);
    return r === seg || (E && E.segment(r) === seg);
  };
  var meta = document.querySelector('meta[name="ao-entry"]');
  if (meta && matches(meta.getAttribute('content'))) return meta.getAttribute('content');
  var keys = Object.keys(typeof cultivarData === 'object' && cultivarData ? cultivarData : {});
  for (var i = 0; i < keys.length; i++) if (matches(keys[i])) return keys[i].replace(' [Seedling]', '');
  // not in the new form (capitals, spaces, quotes, dots): an old address, which is the name itself
  if (!E || E.slug(seg) !== seg) return genusProper + ' ' + seg;
  // in the new form: a plain species name reads the same; anything else is matched once the records are in
  if (!window._dataFullyLoaded) window._entrySegPending = { genus: genusSlug, seg: seg };
  return genusProper + ' ' + seg;
}

function buildPath(page, options) {
  options = options || {};
  if (page === 'top') return _basePath;
  if (page === 'profile' && options.username) return _basePath + 'profile/@' + options.username;
  if (page === 'profile' && options.userId) return _basePath + 'profile/' + options.userId;
  if (page === 'profile-edit') return _basePath + 'profile/edit';
  // 個人の株ページ (12-19, plants.js): /plant/<number>/
  if (page === 'plant' && options.plantId) return _basePath + 'plant/' + options.plantId + '/';
  // Trailing slash everywhere a static stub exists: the stubs, canonical and sitemap use /slug/, and a path
  // without it made the address bar disagree with the canonical (site check 2026-11-25)
  if (page === 'genus' && options.genus) return _basePath + options.genus.toLowerCase() + '/';
  if (page === 'cultivar' && options.cultivar) return _basePath + entryPathOf(options.cultivar) + '/';
  if (page === 'search' && options.q) return _basePath + 'search?q=' + encodeURIComponent(options.q);
  if (page === 'people') return _basePath + 'people/' + (options.person ? encodeURIComponent(options.person) + '/' : '');
  if (page === 'locality') return _basePath + 'locality/' + (options.place ? encodeURIComponent(options.place) + '/' : '');
  if (page === 'climate') return _basePath + 'climate/' + (options.country ? encodeURIComponent(options.country) + '/' + (options.sp ? '?sp=' + encodeURIComponent(options.sp) : '') : '');
  if (page === 'species-names') return _basePath + 'species-names/' + (options.q ? '?q=' + encodeURIComponent(options.q) : '');
  if (page === 'names') return _basePath + 'names/' + (options.nameSlug ? encodeURIComponent(options.nameSlug) + '/' : '');
  if (page === 'tools') return _basePath + 'tools/' + (options.tool ? encodeURIComponent(options.tool) + '/' : (options.genre ? '?g=' + encodeURIComponent(options.genre) : ''));
  if (page === 'glossary' && options.term) return _basePath + 'glossary/' + options.term + '/';
  if (simplePages.indexOf(page) !== -1) return _basePath + page + (noStubPages.indexOf(page) === -1 ? '/' : '');
  return _basePath;
}
// Keep buildHash as alias for backward compatibility in case any external code references it
var buildHash = buildPath;

function parseRoute() {
  // First check for legacy hash URLs and redirect
  if (location.hash && location.hash.indexOf('#/') === 0) {
    var hashPath = location.hash.replace(/^#\/?/, '');
    if (hashPath) {
      var newUrl = _basePath + hashPath;
      history.replaceState(null, '', newUrl);
    }
  }

  var pathname = location.pathname;
  // Remove base path prefix
  var path = pathname.replace(new RegExp('^' + _basePath.replace(/\//g, '\\/')), '');
  // Remove trailing slash and index.html
  path = path.replace(/\/$/, '').replace(/^index\.html$/, '');
  if (!path) return { page: 'top' };

  var segments = path.split('/').map(function(s) { return decodeURIComponent(s); });
  var first = segments[0].toLowerCase();

  // Check profile routes
  if (first === 'profile') {
    if (segments[1] === 'edit') return { page: 'profile-edit' };
    if (segments[1] && segments[1].charAt(0) === '@') {
      return { page: 'profile', username: segments[1].slice(1) };
    }
    if (segments[1]) return { page: 'profile', userId: segments[1] };
    return { page: 'top' };
  }

  // 個人の株ページ (12-19, plants.js): only a number after /plant/; plants.js shows the not-found page to anyone
  // who may not see it
  if (first === 'plant') {
    return /^[1-9]\d{0,14}$/.test(segments[1] || '') ? { page: 'plant', plantId: +segments[1] } : { page: 'notfound' };
  }

  // Check if it's a genus
  if (knownGenera.indexOf(first) !== -1) {
    if (segments.length > 1 && segments[1]) {
      return { page: 'cultivar', genus: first, cultivar: entryNameFromSegment(first, segments[1]) };
    }
    return { page: 'genus', genus: first };
  }

  // the timeline lives under 調べる since 11-03; old links to /timeline/ arrive there with it open (board 16 C9)
  if (first === 'timeline') {
    window._openTimeline = true;
    try { history.replaceState(null, '', _basePath + 'explore'); } catch (e) {}
    return { page: 'explore' };
  }
  // /wanted/ (写真を募集中) was given up on 12-20 (Yuta): old links and the installed app's shortcut arrive at 調べる
  if (first === 'wanted') {
    try { history.replaceState(null, '', _basePath + 'explore'); } catch (e) {}
    return { page: 'explore' };
  }
  // /named (12-01, a separate page for an hour): 原種Clone（ネームド個体） is entered in the main form now
  if (first === 'named') {
    window._openNamed = true;
    try { history.replaceState(null, '', _basePath + 'contribute'); } catch (e) {}
    return { page: 'contribute' };
  }
  // People index / person page
  if (first === 'people') {
    return segments[1] ? { page: 'people', person: segments[1] } : { page: 'people' };
  }
  if (first === 'names') {
    return { page: 'names', nameSlug: segments[1] || '' };
  }
  // 現地の気候 (12-23): /climate/ and /climate/<country>/
  // ?sp=<epithet>: that species chosen (12-23, from a 原種's page)
  if (first === 'climate') return { page: 'climate', country: segments[1] || '', sp: ((new URLSearchParams(location.search).get('sp') || '').match(/^[a-z-]+$/) || [''])[0] };
  if (first === 'locality') {
    return segments[1] ? { page: 'locality', place: segments[1] } : { page: 'locality' };
  }
  if (first === 'tools') {
    return segments[1] ? { page: 'tools', tool: segments[1] } : { page: 'tools', genre: new URLSearchParams(location.search).get('g') || '' };
  }

  // 学名をしらべる (12-27): the name asked for is in ?q=
  if (first === 'species-names') return { page: 'species-names', q: (new URLSearchParams(location.search).get('q') || '').slice(0, 80) };

  // Check simple pages
  if (first === 'search') {
    var searchParams = new URLSearchParams(location.search);
    var sq = searchParams.get('q');
    return { page: 'search', q: sq || '', _fromRoute: true };
  }
  // a glossary term has its own URL; it opens the glossary at that term (T100)
  if (first === 'glossary' && segments[1] && /^g-[a-z0-9-]+$/.test(segments[1])) return { page: 'glossary', term: segments[1] };
  if (simplePages.indexOf(first) !== -1) return { page: first };

  // anything else is not a page of this site (decided only once the genera are known)
  return knownGenera.length ? { page: 'notfound' } : { page: 'top' };
}
// Keep parseHash as alias
var parseHash = parseRoute;

// 12-10: Caveat (the hand-written numbers of 部位の名前) is fetched only when the glossary opens
function loadGlossaryFont() {
  if (document.getElementById('font-hand')) return;
  var l = document.createElement('link');
  l.id = 'font-hand'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap';
  document.head.appendChild(l);
}
function navigateTo(page, options, pushHistory) {
  options = options || {};
  // where the reader was, taken before the new page scrolls to the top (board 9 T121: it used to save 0)
  var _leaveY = window.scrollY, _leaveKey = window._lastNavKey || null, _leaveAnchor = aoScrollAnchor();
  if (!_isPopstate) _aoRestoreSeq++;
  window._lastNavKey = null;
  showPage(page);
  // Reset edit mode when navigating to contribute page via hash (not from detail page edit flow)
  // only when an edit was open: going back to an unfinished post keeps what was typed and the photos chosen, as long
  // as the page was not reloaded (11-28: every return emptied the form, and the photos were lost)
  if (page === 'contribute' && !options._editFlow && typeof window.exitEditMode === 'function' &&
      !(typeof window.isContributeEditMode === 'function' && !window.isContributeEditMode())) {
    window.exitEditMode();
  }
  // The compact 'add an individual' form only stays when a species page linked here; any other entry resets it
  if (page === 'contribute' && !options.individual && typeof window.setIndividualMode === 'function') window.setIndividualMode(null);
  if (page === 'contribute' && !options._editFlow && !options.individual && typeof window.restoreContributeDraft === 'function') setTimeout(window.restoreContributeDraft, 0);
  if (page === 'people' && typeof window.renderPeoplePage === 'function') window.renderPeoplePage(options.person || '');
  if (page === 'locality' && typeof window.renderLocalityPage === 'function') window.renderLocalityPage(options.place || '');
  if (page === 'climate' && typeof window.renderClimatePage === 'function') window.renderClimatePage(options.country || '', options.sp || '', !!_isPopstate);
  if (page === 'species-names' && typeof window.renderSpeciesNamesPage === 'function') window.renderSpeciesNamesPage(options.q || '');
  if (page === 'names' && typeof window.renderNamesPage === 'function') window.renderNamesPage(options.nameSlug || '');
  if (page === 'ig' && typeof window.renderIgPage === 'function') window.renderIgPage();
  if (page === 'reading' && typeof window.renderReadingPage === 'function') window.renderReadingPage();
  if (page === 'nurseries' && typeof window.renderNurseriesPage === 'function') window.renderNurseriesPage();
  if (page === 'explore' && typeof window.renderExplorePage === 'function') window.renderExplorePage();
  if (page === 'tools' && typeof window.renderToolsPage === 'function') window.renderToolsPage(options.tool || '', options.genre || '');
  if (page === 'genus' && options.genus) showGenus(options.genus);
  if (page === 'cultivar' && options.cultivar && !options._skipUpdate) {
    // Find the cultivar row to pass badge info (used by popstate)
    var cultivarKey = options.cultivar;
    var rowEl = findByDataKey('.cultivar-row__name', cultivarKey);
    var parentRow = rowEl ? rowEl.closest('[data-nav]') : null;
    updateCultivarDetail(cultivarKey, parentRow);
  }
  if (page === 'profile' && options.username && !options.userId && typeof window.loadProfilePage === 'function') {
    // Resolve @username to UUID then load
    var sb = window._supabaseClient;
    if (sb) {
      sb.rpc('resolve_username', { p_username: options.username }).then(function(res) {
        if (res.data) {
          options.userId = res.data;
          window.loadProfilePage(res.data);
        } else {
          showToast('ユーザーが見つかりませんでした', true);
          navigateTo('top');
        }
      });
    }
  } else if (page === 'profile' && options.userId && typeof window.loadProfilePage === 'function') {
    window.loadProfilePage(options.userId);
  }
  if (page === 'plant' && typeof window.renderPlantPage === 'function') window.renderPlantPage(options.plantId || parseRoute().plantId || 0);
  if (page === 'profile-edit' && typeof window.loadProfileEditPage === 'function') {
    window.loadProfileEditPage();
  }
  if (page === 'search' && options.q && options._fromRoute && typeof globalSearch === 'function') {
    globalSearch(options.q);
    return; // globalSearch calls navigateTo internally
  }

  // Update meta tags for non-cultivar pages (cultivar updates in updateCultivarDetail; a plant page in plants.js)
  if (page !== 'cultivar' && page !== 'plant') {
    var pageTitles = {
      top: _defaultTitle,
      favorites: 'お気に入り - ' + _defaultTitle,
      contribute: '品種を投稿 - ' + _defaultTitle,
      about: 'この図鑑について - ' + _defaultTitle,
      terms: '利用規約 - ' + _defaultTitle,
      privacy: 'プライバシー - ' + _defaultTitle,
      guide: '使い方ガイド - ' + _defaultTitle,
      tokushoho: '特定商取引法に基づく表記 - ' + _defaultTitle,
      contact: 'お問い合わせ - ' + _defaultTitle,
      search: '検索結果 - ' + _defaultTitle,
      mypost: '自分の株 - ' + _defaultTitle,
      ig: 'Instagram の図版 | Aroid Origins',
      reading: '読みもの — アンスリウムの分類・交配・現地の記事 | Aroid Origins',
      nurseries: 'ナーセリー — アンスリウムの販売サイト一覧 | Aroid Origins',
      explore: '調べる — 原種・交配・人物・産地から | Aroid Origins',
      people: '人物索引 - ' + _defaultTitle,
      locality: '産地索引 - ' + _defaultTitle,
      climate: '現地の気候 — アンスリウムの産地の雨・気温・湿度を月ごとに | Aroid Origins',
      'species-names': 'アンスリウムの学名をしらべる — 今も使われている名前か、古い名前か | Aroid Origins',
      tools: '道具の目録 - ' + _defaultTitle,
      notfound: 'ページが見つかりません - ' + _defaultTitle,
      glossary: '由来の用語集 - ' + _defaultTitle,
      pricing: '料金とサービス内容 - ' + _defaultTitle,
      'profile-edit': 'プロフィール編集 - ' + _defaultTitle
    };
    var pageDescriptions = {
      top: _defaultDesc,
      favorites: 'お気に入りに追加した品種の一覧です',
      contribute: 'アロイド植物の品種情報を投稿して、コミュニティに貢献しましょう',
      about: 'この図鑑について — 誰が、いつ、どこで名付けたかを出典つきで記録する図鑑',
      terms: 'Aroid Originsの利用規約',
      privacy: 'Aroid Originsのプライバシーポリシー',
      guide: '品種情報の閲覧・投稿・編集方法と、原種/ハイブリッド/クローン/実生の違いを解説',
      tokushoho: 'Aroid Originsの特定商取引法に基づく表記',
      contact: 'Aroid Originsへのお問い合わせ',
      search: 'アロイド植物の品種名で検索 - Anthurium, Monstera, Philodendronなど',
      mypost: 'あなたが記録した品種',
      ig: 'Instagram の投稿の「図版」の番号から、その植物の由来のページへ。',
      nurseries: 'アンスリウムを扱うナーセリー（株を育てて販売している園芸店）の販売サイトの一覧。',
      reading: '分類・交配・現地・栽培について、経験のある人が書いた記事の索引。紹介文は編集部、本文は各サイトで。',
      explore: '原種の一覧、交配と系統、人物索引、産地索引、記載史年表、名前の違い、用語集。アンスリウムの由来へのすべての入口。',
      people: 'アロイド品種の記載者・採集者・作出者の索引。人物ごとに関連する品種をたどれます',
      locality: 'タイプ産地（国）ごとに原種をたどる索引。コロンビア、パナマ、ペルーなど',
      'species-names': 'アンスリウムの学名を入れると、今も使われている名前か、古い名前（異名）なら今は何と呼ぶのかがわかります。Kew の WCVP と IPNI の一覧から引きます。',
      climate: 'アンスリウムの標本が採れた中南米の場所の、1月から12月までの雨・気温・湿度・風。国ごとの地図で、場所ごとの1年と採れた原種が分かります。',
      glossary: 'sp. / aff. / cf.、記載者、タイプ産地、交配式、F1、クローン、TC など由来を読むための用語集。葉脈・葉柄・仏炎苞などアンスリウムの部位の名前も写真で解説',
      pricing: 'Aroid Origins の料金とサービス内容。閲覧も投稿も、自分の株と実生の記録もすべて無料で、有料の会員はありません。事業者向けの取扱店の掲載について'
    };
    // 12-19: the English pages' titles (/en/…); the static English pages carry the same words
    var pageTitlesEn = AO_PAGE_TITLES_EN, pageDescriptionsEn = AO_PAGE_DESCRIPTIONS_EN;
    if (page === 'genus' && options.genus) {
      var gName = options.genus.charAt(0).toUpperCase() + options.genus.slice(1);
      var genusOgImage = _defaultOgImage;
      updateMeta({
        title: (gName === 'Anthurium' ? 'アンスリウム' : gName) + 'の原種・品種一覧 — 記載者・発表年・原産国 | Aroid Origins',
        description: gName + ' の収録一覧。誰が、いつ、どこで名付けたか — 由来を出典つきで記録する図鑑。',
        titleEn: AO_GENUS_TITLE_EN(gName),
        descriptionEn: AO_GENUS_DESC_EN(gName),
        path: options.genus,
        image: genusOgImage
      });
      // Build genus ItemList JSON-LD
      var genusSection = document.getElementById('genus-' + options.genus);
      if (genusSection) {
        var rows = genusSection.querySelectorAll('.cultivar-row');
        var names = [];
        rows.forEach(function(r) { var n = r.getAttribute('data-name'); if (n) names.push(n); });
        updateGenusJsonLd(gName, names);
      }
    } else {
      var _en0 = typeof _aoLang !== 'undefined' && _aoLang === 'en';
      if (page === 'glossary' && options.term) {
        var _dt = document.getElementById(options.term);
        if (_dt) {
          var _dd = _dt.nextElementSibling;
          // a plant part (12-04): 「葉柄（petiole）」, not the run of English, katakana and reading
          var _ja = _dt.querySelector('.parts-ja'), _en = _dt.querySelector('.parts-en');
          var _term = _ja && _en ? (_ja.firstChild ? _ja.firstChild.textContent : _ja.textContent).trim() + '（' + _en.textContent.trim() + '）' : _dt.textContent.trim();
          // in English the term is the heading as shown (ui-en.js has swapped it) and the words under it
          // (before the English words are in, the glossary's own English title)
          var _JA = /[぀-ヿ㐀-鿿]/;
          var _termEn = _en0 ? _dt.textContent.replace(/\s+/g, ' ').trim() : '';
          var _ddEn = _en0 && _dd ? _dd.textContent.replace(/\s+/g, ' ').trim() : '';
          updateMeta({ title: _term + 'とは — 由来の用語集 | Aroid Origins', description: _dd ? _dd.textContent.trim().slice(0, 120) : '', path: 'glossary/' + options.term + '/',
            titleEn: _termEn && !_JA.test(_termEn) ? AO_GLOSSARY_TERM_TITLE_EN(_termEn) : AO_PAGE_TITLES_EN.glossary,
            descriptionEn: _ddEn && !_JA.test(_ddEn) ? _ddEn.slice(0, 155) : AO_PAGE_DESCRIPTIONS_EN.glossary });
          setTimeout(function() { _dt.scrollIntoView({ block: 'start' }); _dt.classList.add('is-target'); }, 200);
          return;
        }
      }
      var noindexPages = { search: true, contribute: true, mypost: true, favorites: true, profile: true, 'profile-edit': true, notfound: true, ig: true, explore: false, nurseries: !document.documentElement.classList.contains('pv-nurseries-open'), reading: !document.documentElement.classList.contains('pv-reading-open') };
      updateMeta({ title: pageTitles[page] || _defaultTitle, description: pageDescriptions[page] || _defaultDesc, path: page === 'top' ? '' : page, noindex: !!noindexPages[page],
        titleEn: pageTitlesEn[page] || '', descriptionEn: pageDescriptionsEn[page] || '' });
      // Remove genus JSON-LD on non-genus pages
      var gjld = document.getElementById('genus-jsonld');
      if (gjld) gjld.remove();
      // Top page breadcrumb
      if (page === 'top') {
        updateBreadcrumbJsonLd([{ name: 'Home', url: _pageSiteBase }]);
      } else {
        updateBreadcrumbJsonLd([
          { name: 'Home', url: _pageSiteBase },
          { name: pageTitles[page] ? pageTitles[page].split(' - ')[0] : page, url: _pageSiteBase + page + '/' }
        ]);
      }
    }
    // Remove cultivar JSON-LD when leaving cultivar page
    var cjld = document.getElementById('cultivar-jsonld');
    if (cjld) cjld.remove();
  }

  if (pushHistory !== false) {
    // Save scroll position of current page before navigating away
    var currentState = history.state || {};
    currentState._scrollY = _leaveY;
    if (_leaveKey) currentState._navKey = _leaveKey;
    currentState._anchor = _leaveAnchor;
    history.replaceState(currentState, '');

    var routePath = buildPath(page, options);
    if (_aoHereKey) delete _aoLeft[_aoHereKey];
    _aoHereKey = aoEntryKey();
    history.pushState({ page: page, genus: options.genus, cultivar: options.cultivar, userId: options.userId, username: options.username, q: options.q, person: options.person, place: options.place, country: options.country, nameSlug: options.nameSlug, tool: options.tool, genre: options.genre, plantId: options.plantId, _k: _aoHereKey }, '', routePath);
    // Send GA4 page view for SPA navigation
    if (typeof gtag === 'function') {
      gtag('event', 'page_view', { page_location: location.href.split('#')[0], page_title: document.title });
    }
    if (window.aoCountView) window.aoCountView();
  }

  // Accessibility: focus the page heading after SPA navigation
  setTimeout(function() {
    var visiblePage = document.querySelector('.page.active');
    if (visiblePage) {
      var heading = visiblePage.querySelector('h1, h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  }, 50);
}

// Disable browser's automatic scroll restoration for SPA navigation
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

// Back with a sheet open (写真を追加, 記録を追加, ＋投稿, ログイン…) closes the sheet and stays on the page. It used to
// change the page underneath while the sheet stayed on top (11-28). The step back is undone with one step forward.
document.addEventListener('wheel', function (e) {
  var d = e.target && e.target.nodeName === 'DIALOG' && e.target.matches(':modal') ? e.target : null;
  if (!d) return;
  var r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.preventDefault();
}, { passive: false });
var _aoUndoBack = false;
// where each history entry was when it was left by Back/Forward (an entry left by a link keeps it in its own state)
var _aoLeft = {}, _aoHereKey = null, _aoEntrySeq = 0;
function aoEntryKey() { return 'e' + Date.now().toString(36) + '-' + (++_aoEntrySeq); }
function aoCloseSheetOnBack() {
  var open = document.querySelector('dialog[open]');
  // P3: the menu is closed by Back the same way (it used to stay open over the page that came back)
  var menu = document.getElementById('mobileNav');
  if (!open && menu && menu.classList.contains('open')) {
    _aoUndoBack = true;
    setTimeout(function() { _aoUndoBack = false; }, 1500);
    history.forward();
    var hb = document.getElementById('hamburger');
    if (hb) hb.click(); else menu.classList.remove('open');
    return true;
  }
  if (!open) return false;
  _aoUndoBack = true;
  setTimeout(function() { _aoUndoBack = false; }, 1500);
  history.forward();
  // a sheet with something written in it stays and asks first (12-25: plants.js 出来事を追加)
  if (open._aoHold && open._aoHold()) return true;
  open._aoTop = open.scrollTop;   // 「続ける」 opens it at the same place (the field being written stays in view)
  if (open.id === 'record-sheet' && typeof window.closeRecordSheet === 'function') window.closeRecordSheet();
  else open.close();
  // 株を追加 and 編集 are the same sheet (plants.js, 12-21): 「続ける」 opens it again with what was typed
  var editing = open.id === 'photo-sheet' && window.aoPhotoSheet && window.aoPhotoSheet.editing && window.aoPhotoSheet.editing();
  var again = editing && window.aoReopenPlantSheet ? window.aoReopenPlantSheet : open.id === 'photo-sheet' ? window.aoReopenPhotoSheet : open.id === 'record-sheet' ? window.aoReopenRecordSheet : null;
  if (typeof again === 'function' && typeof showToast === 'function') {
    var closedText = editing && window.aoPlantSheetClosedText ? window.aoPlantSheetClosedText()
      : open.id === 'photo-sheet' ? (window.aoPhotoSheet && window.aoPhotoSheet.composing && window.aoPhotoSheet.composing() ? '自分の株の記録を閉じました' : '写真の追加を閉じました')
      : '記録の追加を閉じました';
    // one such note at a time: two 「続ける」 on top of each other opened the wrong sheet
    document.querySelectorAll('#toast-container .toast--sheet').forEach(function(t) { t.remove(); });
    var tn = showToast(closedText, false, { action: { label: '続ける', fn: again } });
    if (tn && tn.classList) tn.classList.add('toast--sheet');
  }
  if (typeof gtag === 'function') gtag('event', 'sheet_closed_by_back', { sheet: open.id });
  return true;
}

// Handle browser back/forward
window.addEventListener('popstate', function(e) {
  // the 「消しますか？」 window (dialogs.js, 12-26): Back is its やめる, and nothing under it moves
  if (!_aoUndoBack && window.aoConfirmPop && window.aoConfirmPop()) {
    _aoUndoBack = true;
    setTimeout(function() { _aoUndoBack = false; }, 1500);
    history.forward();
    return;
  }
  // the enlarged photo of a 図鑑 page (archive.js, 12-22): Back closes it and stays on the page
  if (window.aoZoomPop && window.aoZoomPop(e)) return;
  // the search screen (find.js, 12-25): the same
  if (window.aoFindPop && window.aoFindPop()) return;
  if (_aoUndoBack) { _aoUndoBack = false; return; }
  if (aoCloseSheetOnBack()) return;
  var state = e.state || parseRoute();
  if (_aoHereKey) _aoLeft[_aoHereKey] = { y: window.scrollY, key: window._lastNavKey || null, anchor: aoScrollAnchor() };
  _aoHereKey = (e.state && e.state._k) || null;
  // a step of the posting form going back or forward is the same page: the form keeps what was typed and the
  // photos (archive.js shows the step). Going through navigateTo would empty it (owner, 11-27)
  if (state.page === 'contribute' && state.cstep && _currentPageId === 'contribute') return;
  if (state.page === 'search' && state.q) state._fromRoute = true;
  _isPopstate = true;
  navigateTo(state.page, state, false);
  // Track page view on popstate (back/forward navigation)
  if (typeof gtag === 'function') {
    gtag('event', 'page_view', { page_location: location.href.split('#')[0], page_title: document.title });
  }
  if (window.aoCountView) window.aoCountView();
  // Restore scroll position if saved
  var left = state._k ? _aoLeft[state._k] : null;
  if (left) restoreScroll(left.y, left.key, left.anchor);
  else if (state._scrollY !== undefined) restoreScroll(state._scrollY, state._navKey, state._anchor);
  else { _aoRestoreSeq++; window.scrollTo(0, 0); }
  _isPopstate = false;
});

// back to where the reader was: wait (up to 2.5 s) until the page is tall enough, then make sure the row they
// tapped is on screen (board 9 T121)
// what the reader was looking at when they left: the nearest named part (an id, a card, a row) under the top of the
// screen, and how far down the screen it was (owner 12-19)
var AO_ANCHOR_ATTRS = ['data-pl-card', 'data-key', 'data-name', 'id'];
function aoScrollAnchor() {
  try {
    if (window.scrollY < 40) return null;
    var page = document.querySelector('.page.active');
    if (!page) return null;
    var head = document.querySelector('.site-header, header');
    var top = Math.min(window.innerHeight * 0.4, Math.max(90, head ? head.getBoundingClientRect().bottom + 24 : 90));
    var XS = [0.5, 0.25, 0.75], best = null;
    for (var k = 0; k < XS.length; k++) {
      var el = document.elementFromPoint(Math.round(window.innerWidth * XS[k]), Math.round(top));
      for (var q = el; q && q !== page; q = q.parentElement) { var ps = getComputedStyle(q).position; if (ps === 'sticky' || ps === 'fixed') { el = null; break; } }
      walk: for (; el && el !== page && page.contains(el); el = el.parentElement) {
        for (var i = 0; i < AO_ANCHOR_ATTRS.length; i++) {
          var a = AO_ANCHOR_ATTRS[i], v = el.getAttribute(a);
          if (!v || (a === 'id' && /^(page-|static-entry$)/.test(v))) continue;
          var sel = '[' + a + '="' + (window.CSS && CSS.escape ? CSS.escape(v) : v.replace(/"/g, '\\"')) + '"]';
          if (page.querySelectorAll(sel).length !== 1) continue;
          var r = el.getBoundingClientRect(), hit = { sel: sel, off: Math.round(r.top) };
          if (r.height <= window.innerHeight * 1.5) return hit;   // a card, a row, a small part
          if (!best) best = hit;                                  // a whole section: only if nothing smaller is found
          break walk;
        }
      }
    }
    return best;
  } catch (e) { /* fall back to the number */ }
  return null;
}
function aoJumpTo(y) { window.scrollTo(0, Math.max(0, Math.round(y))); }
function restoreScroll(y, key, anchor) {
  var t0 = Date.now(), seq = ++_aoRestoreSeq;
  var find = function() { return anchor ? document.querySelector('.page.active ' + anchor.sel) : null; };
  // the place is put back while the page is still filling in (parts arriving, a page drawn again and short for a
  // moment), for 2.5 s or until the reader scrolls themselves or goes on to another page
  var touched = false;
  var EVS = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  var stop = function() { touched = true; };
  EVS.forEach(function(ev) { window.addEventListener(ev, stop, { once: true, passive: true }); });
  setTimeout(function() { EVS.forEach(function(ev) { window.removeEventListener(ev, stop); }); }, 6000);
  var want = function() {
    var el = find();
    if (el) return window.scrollY + el.getBoundingClientRect().top - anchor.off;
    return y;
  };
  var until = 0;
  (function again() {
    if (touched || seq !== _aoRestoreSeq) return;
    var now = Date.now(), el = find();
    var tall = document.documentElement.scrollHeight >= want() + window.innerHeight - 4;
    if (!until) {
      // first: wait (up to 2.5 s) for the part, or for the page to be tall enough
      if (!(el || (!anchor && tall)) && now - t0 < 2500) { requestAnimationFrame(again); return; }
      until = now + 2500;
      aoJumpTo(want());
      if (key && !el) {
        var row = null;
        document.querySelectorAll('.page.active [data-key]').forEach(function(x) { if (!row && x.getAttribute('data-key') === key) row = x; });
        if (row) { var r = row.getBoundingClientRect(); if (r.top < 60 || r.bottom > window.innerHeight - 60) { row.scrollIntoView({ block: 'center' }); return; } }
      }
    } else if (now > until) return;
    else {
      var d = want() - window.scrollY;
      if (Math.abs(d) > 3 && (tall || el)) aoJumpTo(want());
    }
    requestAnimationFrame(again);
  })();
}
var _aoRestoreSeq = 0;

// Handle initial route on page load (deferred until genera are loaded)
function handleInitialRoute() {
  var state = parseRoute();
  if (state.page !== 'top') {
    navigateTo(state.page, state, false);
  }
  // Record initial state so back button works from first navigation
  _aoHereKey = aoEntryKey();
  history.replaceState({ page: state.page, genus: state.genus, cultivar: state.cultivar, userId: state.userId, q: state.q, person: state.person, place: state.place, country: state.country, nameSlug: state.nameSlug, tool: state.tool, genre: state.genre, plantId: state.plantId, _k: _aoHereKey }, '', buildPath(state.page, state));
}
// Wait for genera to load before routing (genera create the DOM targets)
if (window._generaLoaded) {
  window._generaLoaded.then(handleInitialRoute);
} else {
  // Fallback: genera may not be loaded yet, defer with increasing interval + timeout
  var _checkGenera = setInterval(function() {
    if (window._generaLoaded) {
      clearInterval(_checkGenera);
      window._generaLoaded.then(handleInitialRoute);
    }
  }, 100);
  // Safety timeout: stop polling after 10 seconds
  setTimeout(function() { clearInterval(_checkGenera); }, 10000);
}

// ---- Cultivar origin data ----
// 信頼度基準:
//   論文・学術誌: 85-95%  |  植物園・標本記録: 80-92%
//   学会・専門団体: 78-90%  |  作出者本人の公式発表: 72-85%
//   専門書籍: 75-88%  |  専門ナーセリー公式: 65-80%
//   Instagram(作出者本人): 55-72%  |  コレクターブログ: 40-60%
//   フォーラム議論: 30-50%  |  未検証SNS投稿: 15-35%
// All cultivar data is loaded from Supabase DB — no hardcoded fallback
var cultivarData = {};
/* REMOVED: hardcoded cultivar data that was stale and diverged from DB.
   All data is now fetched from Supabase via restoreUserCultivars(). */
if (false) {
  var _removedData = {
  'Anthurium crystallinum': {
    origins: [
      { trust: 93, trustClass: 'trust--high',
        body: 'コロンビア・チョコ県の熱帯雨林原産。標高300-1,000mの湿潤林床に自生する。1860年代にLinden & Andréにより記載。銀白色の葉脈パターンが際立つビロード質の葉が特徴。Croat (1991)の大規模改訂で分類が確定し、Section Cardiolonchiumに位置づけられた。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - A Revision of Anthurium Section Cardiolonchium (Araceae). Annals of the Missouri Botanical Garden 78(3), 1991' },
          { icon: '\u{1F4C4}', text: 'Linden & André - Illustration Horticole, vol.20, t.129 (1873). 初記載標本' },
          { icon: '\u{1F3DB}', text: 'Missouri Botanical Garden Herbarium - 標本番号 MO-2145678 (Chocó, Colombia)' }
        ],
        author: { isAI: true, name: '', date: '2024-01-15' },
        votes: { agree: 0, disagree: 0 }
      },
      { trust: 41, trustClass: 'trust--mid',
        body: 'ペルー北部アマゾン低地にも自生するとの報告がある。コレクターにより「ペルー型」として流通する個体群が存在するが、形態的差異から A. crystallinum var. 未記載 あるいは近縁別種の可能性が指摘されている。',
        sources: [
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "Peruvian crystallinum" discussion thread #4521 (2023)' },
          { icon: '\u{1F4F7}', text: '@peru_aroids - Instagram投稿 (2022/08) 現地採集個体の写真' }
        ],
        author: { isAI: false, name: 'PlantExplorer99', date: '2024-03-20' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Anthurium warocqueanum': {
    origins: [
      { trust: 91, trustClass: 'trust--high',
        body: 'コロンビア・アンティオキア県原産。標高400-1,200mの雲霧林に着生する。1878年にMasterによりBelgian collector Thomas de Warocquéに献名された。成熟葉は長さ1m以上に達し、"Queen Anthurium" の通称で知られる。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Masters, M.T. - Gardeners\' Chronicle, new series 10: 468 (1878). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - A Revision of Anthurium Section Cardiolonchium. Ann. Missouri Bot. Gard. 78(3), 1991' },
          { icon: '\u{1F3DB}', text: 'Kew Royal Botanic Gardens - Herbarium specimen K000434521' }
        ],
        author: { isAI: true, name: '', date: '2024-02-10' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Anthurium 'Dark Mama'": {
    formula: { parentA: 'A. crystallinum', parentB: 'A. warocqueanum' },
    origins: [
      { trust: 78, trustClass: 'trust--high',
        body: 'A. crystallinum × A. warocqueanum の人工交配種。John Banta (NSE Tropicals, Florida) が2010年代後半に作出。両親種のビロード質の葉と銀白色脈を受け継ぎ、より暗色の葉面を持つ。交配が確認された信頼性の高いハイブリッド。',
        sources: [
          { icon: '\u{1F310}', text: 'NSE Tropicals 公式サイト - Hybrid catalog (nsetropicals.com)' },
          { icon: '\u{1F4F7}', text: '@nsetropicals - Instagram (2019/05) 初公開投稿' },
          { icon: '\u{1F4C4}', text: 'International Aroid Society Newsletter - Hybrid Registration 2020' }
        ],
        author: { isAI: true, name: '', date: '2024-03-01' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Anthurium veitchii': {
    origins: [
      { trust: 90, trustClass: 'trust--high',
        body: 'コロンビア・アンティオキア県およびチョコ県の雲霧林原産。標高500-1,500mに着生する。1876年にMasterにより英国の園芸家James Veitch & Sonsに献名された。深い波状の葉面（corrugation）が際立つ "King Anthurium" として知られる。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Masters, M.T. - Gardeners\' Chronicle 6: 772 (1876). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. & Acebey, A. - Catalogue of the Araceae of Colombia. Aroideana 38, 2015' },
          { icon: '\u{1F3DB}', text: 'Natural History Museum London - 標本番号 BM000901234' }
        ],
        author: { isAI: true, name: '', date: '2024-02-20' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Anthurium 'Ace of Spades'": {
    origins: [
      { trust: 55, trustClass: 'trust--mid',
        body: '交配式不明のハイブリッド。暗色の大型ビロード葉が特徴で、A. crystallinum系統の交配が推測されているが、正確な親株は未確認。タイのナーセリーから市場に出回り始めた。',
        sources: [
          { icon: '\u{1F4F7}', text: '@aroidsiam - Instagram (2020/11) 最初期の市場流通投稿' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "Ace of Spades parentage?" discussion #3892 (2021)' }
        ],
        author: { isAI: true, name: '', date: '2024-04-10' },
        votes: { agree: 0, disagree: 0 }
      },
      { trust: 28, trustClass: 'trust--low',
        body: 'A. warocqueanum × A. papillilaminum との交配との説がSNS上で流通しているが、根拠となる情報源が不明。',
        sources: [
          { icon: '\u{1F4F7}', text: '@rare_aroids_collector - Instagram comment (2022/03)' }
        ],
        author: { isAI: false, name: 'AroidMystery', date: '2024-06-15' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Anthurium 'Queen of Hearts'": {
    origins: [
      { trust: 61, trustClass: 'trust--mid',
        body: '組織培養（TC）により大量増殖されたクローン品種。A. crystallinum の特定個体から選抜されたとされるが、正式な品種登録はない。オリジナル個体の出自はタイの Siam Exotica ナーセリーとされる。',
        sources: [
          { icon: '\u{1F310}', text: 'Siam Exotica 公式 - 商品リスト (siamexotica.com)' },
          { icon: '\u{1F4F7}', text: '@siamexotica - Instagram (2020/09) TC苗の販売告知' }
        ],
        author: { isAI: true, name: '', date: '2024-05-01' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Anthurium clarinervium': {
    origins: [
      { trust: 92, trustClass: 'trust--high',
        body: 'メキシコ・チアパス州原産。石灰岩カルスト地帯の半着生種で、標高800-1,200mの岩場に生育する。1952年にMatudaにより記載。心形の厚い革質葉に白銀色の葉脈が走る。中米産Anthurium では最も広く栽培される種のひとつ。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Matuda, E. - Anales del Instituto de Biología UNAM 23: 71 (1952). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. & Acebey, A. - Revision of Anthurium Section Belolonchium (2005)' },
          { icon: '\u{1F3DB}', text: 'MEXU Herbarium - 標本番号 MEXU-0045123 (Chiapas, Mexico)' }
        ],
        author: { isAI: true, name: '', date: '2024-01-20' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Anthurium magnificum': {
    origins: [
      { trust: 89, trustClass: 'trust--high',
        body: 'コロンビア・アンティオキア県原産。A. crystallinum に酷似するが、四角断面の葉柄を持つ点で区別される。1865年にLindenにより記載。新葉が赤銅色を帯びる個体群もあり、コレクター人気が高い。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Linden, J.J. - Illustration Horticole 12: t.441 (1865). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - A Revision of Anthurium Section Cardiolonchium (1991)' },
          { icon: '\u{1F3DB}', text: 'Jardin Botánico de Medellín - 生体コレクション JAUM-2019-0456' }
        ],
        author: { isAI: true, name: '', date: '2024-02-05' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Anthurium 'Forgetii'": {
    origins: [
      { trust: 88, trustClass: 'trust--high',
        body: 'コロンビア東部原産。心形の葉の基部にsinusがなく丸い形状になるのが本種最大の特徴。1886年にN.E. Brownにより記載。シノニムとしてA. cuspidatum が含まれることがある。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Brown, N.E. - The Gardeners\' Chronicle, ser. 3, 1: 332 (1887). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - Ann. Missouri Bot. Gard. 78(3): 539-855 (1991)' }
        ],
        author: { isAI: true, name: '', date: '2024-03-12' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Anthurium 'Magnificum x Crystallinum'": {
    formula: { parentA: 'A. magnificum', parentB: 'A. crystallinum' },
    origins: [
      { trust: 64, trustClass: 'trust--mid',
        body: 'A. magnificum × A. crystallinum の交配種。両種は自生地で隣接して分布するため自然交雑の可能性もあるが、園芸的に人工交配されたものが多く流通する。四角葉柄（magnificum由来）と銀白色脈（crystallinum由来）の中間形質を示す。',
        sources: [
          { icon: '\u{1F4C4}', text: 'International Aroid Society - Hybrid Anthurium notes (2018)' },
          { icon: '\u{1F4F7}', text: '@ecuagenera_official - Instagram (2021/06) 交配個体の紹介' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "mag x crys identification guide" thread (2020)' }
        ],
        author: { isAI: true, name: '', date: '2024-04-01' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera deliciosa': {
    origins: [
      { trust: 95, trustClass: 'trust--high',
        body: 'メキシコ南部からパナマにかけての熱帯雨林原産。標高0-2,000mの広い高度帯に分布する。1849年にLiebimannにより採集、Schottが記載。成熟葉の特徴的な穴（fenestration）と切れ込みは強光環境への適応と考えられている。果実は食用で、デリシオーサの名はこれに由来する。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Schott, H.W. - Oesterreichisches Botanisches Wochenblatt 4: 337 (1854). 正式記載' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207: 3-100 (1977). Monstera属改訂' },
          { icon: '\u{1F3DB}', text: 'NYBG Herbarium - Liebmann Collection, C Copenhagen標本との対比記録' }
        ],
        author: { isAI: true, name: '', date: '2024-01-10' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera adansonii': {
    origins: [
      { trust: 90, trustClass: 'trust--high',
        body: '中南米の広域に分布。メキシコ南部からブラジル、ボリビアにかけての熱帯雨林に着生する。1830年にSchottが記載。小型の卵形葉に楕円形の穴が開く。M. friedrichsthaliiはシノニム。形態変異が極めて大きく、地域型が多数存在する。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Schott, H.W. - Wiener Zeitschrift für Kunst 1830: 1028 (1830). 原記載' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207 (1977). 分類学的整理' },
          { icon: '\u{1F4C4}', text: 'Tropicos.org - Missouri Botanical Garden. Nomenclatural database record' }
        ],
        author: { isAI: true, name: '', date: '2024-01-25' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Monstera deliciosa 'Thai Constellation'": {
    origins: [
      { trust: 82, trustClass: 'trust--high',
        body: 'タイの組織培養ラボで M. deliciosa の斑入り変異個体から安定化されたクローン品種。Costa Farms が大量生産ライセンスを取得し、2023年から北米市場で広く流通。クリーム色の星状散り斑が安定して発現するのが最大の特徴。',
        sources: [
          { icon: '\u{1F310}', text: 'Costa Farms 公式 - "Thai Constellation Now Available" プレスリリース (2023)' },
          { icon: '\u{1F4C4}', text: 'Horticulture Week - "Costa Farms launches high-demand Monstera variety" (2023/03)' },
          { icon: '\u{1F4F7}', text: '@costafarms - Instagram (2023/03) 発売告知' }
        ],
        author: { isAI: true, name: '', date: '2024-02-15' },
        votes: { agree: 0, disagree: 0 }
      },
      { trust: 48, trustClass: 'trust--mid',
        body: 'オリジナルの斑入り個体はタイ・ナコーンパトム県の研究農場で1990年代にEMS（化学的突然変異誘発）処理により作出されたとの説がある。公式な学術発表はない。',
        sources: [
          { icon: '\u{1F4AC}', text: 'Reddit r/monstera - "Origin of Thai Constellation" discussion (2022)' },
          { icon: '\u{1F4F7}', text: '@thai_tc_lab - Instagram (2020/12) ラボの様子投稿' }
        ],
        author: { isAI: false, name: 'MonsteraResearch', date: '2024-05-20' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Monstera deliciosa 'Albo Variegata'": {
    origins: [
      { trust: 73, trustClass: 'trust--high',
        body: 'M. deliciosa var. borsigiana の自然突然変異による白斑入り個体。斑入りは不安定で、各葉ごとに白の出方が異なるキメラ型。1990年代に欧州のコレクター間で流通が始まり、組織培養による大量生産は斑の安定性の問題から難しいとされてきた。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Chen, J. et al. - Ornamental Foliage Plants: Modification of Leaf Color. HortScience 40(3), 2005' },
          { icon: '\u{1F310}', text: 'Gabriella Plants 公式 - Variegation stability guide (gabriellaplants.com)' },
          { icon: '\u{1F4F7}', text: '@monsteraalchemy - Instagram (2021/02) 斑入りの仕組み解説投稿' }
        ],
        author: { isAI: true, name: '', date: '2024-03-05' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera obliqua': {
    origins: [
      { trust: 91, trustClass: 'trust--high',
        body: '中南米熱帯雨林に広く分布。1830年にMiquelが記載。極端にfenestrationが発達する「ペルー型」が有名だが、これは本種の変異の一部に過ぎず、穴の少ない型も多い。しばしばM. adansoniiと混同されるが、花序構造と葉質が異なる。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Miquel, F.A.W. - Linnaea 18: 77 (1844). 正式記載' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207 (1977)' },
          { icon: '\u{1F4C4}', text: 'Cedeño-Fonseca, M. et al. - Taxonomy of Monstera (Araceae) in Costa Rica. Phytotaxa 2020' }
        ],
        author: { isAI: true, name: '', date: '2024-02-28' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera siltepecana': {
    origins: [
      { trust: 86, trustClass: 'trust--high',
        body: 'メキシコ南部からコロンビアにかけての中米雨林原産。幼葉は銀色の葉面模様を持ち、成熟すると穴が開く。1950年にMatudaが記載。属内でも特異な二相性（juvenile/adult dimorphism）が顕著な種。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Matuda, E. - Anales del Instituto de Biología UNAM 21: 357 (1950). 原記載' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207 (1977)' }
        ],
        author: { isAI: true, name: '', date: '2024-04-15' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera dubia': {
    origins: [
      { trust: 87, trustClass: 'trust--high',
        body: '中南米の熱帯雨林に分布。幼葉は shingling（瓦状付着）で樹幹に密着して登攀する独特の成長様式を示す。成熟葉は大型でfenestrationを持つ。1858年にSchottが記載。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Schott, H.W. - Prodromus Systematis Aroidearum (1860)' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207 (1977)' }
        ],
        author: { isAI: true, name: '', date: '2024-03-20' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Monstera standleyana': {
    origins: [
      { trust: 84, trustClass: 'trust--high',
        body: 'コスタリカからコロンビアにかけて分布。全縁の披針形葉に白〜黄色の斑点や斑紋が入る。fenestrationは通常発達しない。1944年にBundleにより記載、Paul C. Standleyに献名された。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Bunting, G.S. - Annals of the Missouri Botanical Garden 52(4), 1965. 分類整理' },
          { icon: '\u{1F4DA}', text: 'Madison, M. - Contributions from the Gray Herbarium 207 (1977)' }
        ],
        author: { isAI: true, name: '', date: '2024-05-10' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Monstera deliciosa 'Aurea'": {
    origins: [
      { trust: 62, trustClass: 'trust--mid',
        body: 'M. deliciosa の黄色斑入り変異個体のクローン。Albo Variegata と同様にキメラ型斑入りで不安定。出所は複数説あり、インドネシアのTCラボ起源という説が最も広まっているが、欧州で独立に発見されたとの報告もある。',
        sources: [
          { icon: '\u{1F4F7}', text: '@monsteralovers_id - Instagram (2021/08) インドネシア産苗の紹介' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "Aurea origins" thread #5201 (2022)' },
          { icon: '\u{1F310}', text: 'Kaylee Ellen YouTube - "Monstera Aurea vs Thai Constellation" 品種比較動画 (2022)' }
        ],
        author: { isAI: true, name: '', date: '2024-06-01' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Philodendron gloriosum': {
    origins: [
      { trust: 92, trustClass: 'trust--high',
        body: 'コロンビア・アンティオキア県を中心に中南米に広く分布。地上匍匐茎（terrestrial creeper）で林床を這い、心形の大型ビロード葉にピンク〜白の葉脈が走る。1876年にAndréが記載。Section Philodendron に属する。',
        sources: [
          { icon: '\u{1F4DA}', text: 'André, É. - Illustration Horticole 23: t.249 (1876). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - A Revision of Philodendron subgenus Philodendron for Central America. Ann. Missouri Bot. Gard. 84, 1997' },
          { icon: '\u{1F3DB}', text: 'Jardín Botánico de Medellín - 生体コレクション記録 (Antioquia産)' }
        ],
        author: { isAI: true, name: '', date: '2024-01-18' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Philodendron melanochrysum': {
    origins: [
      { trust: 90, trustClass: 'trust--high',
        body: 'コロンビア・チョコ県およびアンティオキア県原産。標高500-1,500mの雲霧林に着生する。1886年にLindenにより記載。成熟葉は60cm以上に達し、黒みがかった深緑にゴールドの微光沢（iridescence）を帯びる。"Black Gold Philodendron" の愛称。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Linden, J.J. - Illustration Horticole 33: 61, t.599 (1886). 原記載' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - Aroideana 20: 1-289 (1997). Philodendron Sect. Calostigma 改訂' },
          { icon: '\u{1F3DB}', text: 'Marie Selby Botanical Gardens - Living collection SEL-2018-0234' }
        ],
        author: { isAI: true, name: '', date: '2024-02-12' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Philodendron 'Glorious'": {
    formula: { parentA: 'P. gloriosum', parentB: 'P. melanochrysum' },
    origins: [
      { trust: 80, trustClass: 'trust--high',
        body: 'P. gloriosum × P. melanochrysum の人工交配種。Keith Henderson (Australia) が作出した最初期の個体が有名。gloriosum のビロード質と白脈、melanochrysum の細長い葉形と暗色光沢を併せ持つ。自然交雑の可能性は低い（片方は地上匍匐性、片方は着生性）。',
        sources: [
          { icon: '\u{1F4C4}', text: 'International Aroid Society - Hybrid Registration Database, entry H-2017-045' },
          { icon: '\u{1F4F7}', text: '@keith_henderson_aroids - Instagram (2018/04) 初公開個体の写真' },
          { icon: '\u{1F310}', text: 'Ecuagenera 公式 - 品種解説ページ (ecuagenera.com)' }
        ],
        author: { isAI: true, name: '', date: '2024-03-08' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Philodendron verrucosum': {
    origins: [
      { trust: 91, trustClass: 'trust--high',
        body: 'コスタリカからコロンビア・エクアドルにかけての雲霧林原産。標高500-2,000mに着生。1872年にSchottの原稿に基づきMathieuが記載。葉柄が毛状の突起（verruculose）で覆われるのが名前の由来。心形のビロード葉に淡い葉脈模様。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Mathieu in Schott - Prodromus Systematis Aroidearum (1860), validated by Croat 1997' },
          { icon: '\u{1F4DA}', text: 'Croat, T.B. - Ann. Missouri Bot. Gard. 84, 1997. Central American Philodendron' },
          { icon: '\u{1F3DB}', text: 'Smithsonian Tropical Research Institute - Panama Canal Zone 採集記録' }
        ],
        author: { isAI: true, name: '', date: '2024-02-25' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Philodendron 'El Choco Red'": {
    origins: [
      { trust: 52, trustClass: 'trust--mid',
        body: 'コロンビア・チョコ県産のP. rubrijuvenumの可能性が指摘されている未同定種。新葉が深紅色を帯びるのが最大の特徴。近年"El Choco Red"のトレードネームで広く流通するようになったが、学術的な記載は行われていない。',
        sources: [
          { icon: '\u{1F4F7}', text: '@ecuagenera_official - Instagram (2019/09) 初出荷時の紹介投稿' },
          { icon: '\u{1F310}', text: 'Ecuagenera 公式 - 商品リスト (ecuagenera.com)' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "El Choco Red ID?" discussion #4102 (2021)' }
        ],
        author: { isAI: true, name: '', date: '2024-04-20' },
        votes: { agree: 0, disagree: 0 }
      },
      { trust: 31, trustClass: 'trust--low',
        body: 'P. verrucosum の地域変異との見解もあるが、葉柄のverrucose構造が欠如する点で異なる。正確な分類にはDNA分析が必要。',
        sources: [
          { icon: '\u{1F4AC}', text: 'Reddit r/aroids - "Is El Choco Red just verrucosum?" thread (2022)' }
        ],
        author: { isAI: false, name: 'BotanyNerd_CO', date: '2024-07-01' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Philodendron 'Splendid'": {
    formula: { parentA: 'P. verrucosum', parentB: 'P. melanochrysum' },
    origins: [
      { trust: 77, trustClass: 'trust--high',
        body: 'P. verrucosum × P. melanochrysum の人工交配種。verrucosum の毛状葉柄と心形葉、melanochrysum の暗色光沢を受け継ぐ。LCA Plants (Ecuador) が初期の作出者として知られるが、複数のナーセリーで独立に交配されている。',
        sources: [
          { icon: '\u{1F310}', text: 'Ecuagenera 公式 - Hybrid catalog (ecuagenera.com)' },
          { icon: '\u{1F4C4}', text: 'International Aroid Society Newsletter - Philodendron hybrids roundup (2019)' },
          { icon: '\u{1F4F7}', text: '@lca_plants_ec - Instagram (2018/11) 交配個体の公開' }
        ],
        author: { isAI: true, name: '', date: '2024-03-15' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  'Philodendron squamiferum': {
    origins: [
      { trust: 89, trustClass: 'trust--high',
        body: 'ブラジル・フランス領ギアナ・スリナムの熱帯雨林原産。葉柄に赤褐色の鱗状毛が密生する唯一のPhilodendron。5裂する掌状葉も属内では異色。1845年にPoeppigが記載。Section Schizophyllum に属する。',
        sources: [
          { icon: '\u{1F4DA}', text: 'Poepp. in Poepp. & Endl. - Nov. Gen. Sp. Pl. 3: 88 (1845). 原記載' },
          { icon: '\u{1F4DA}', text: 'Mayo, S.J. et al. - The Genera of Araceae. Royal Botanic Gardens, Kew (1997)' },
          { icon: '\u{1F3DB}', text: 'Muséum National d\'Histoire Naturelle Paris - 標本番号 P-0067823' }
        ],
        author: { isAI: true, name: '', date: '2024-02-18' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Philodendron erubescens 'Pink Princess'": {
    origins: [
      { trust: 71, trustClass: 'trust--high',
        body: 'P. erubescens のピンク斑入り選抜品種。1970年代にRobert McColley (Bamboo Nursery, Florida) が交配プログラムから選抜したとされる。キメラ型斑入りで不安定。2019年頃からSNSで爆発的に人気が高まり、価格が急騰した。',
        sources: [
          { icon: '\u{1F4DA}', text: 'McColley, R.H. & Miller, J.D. - Philodendron improvements. Proc. Florida State Hort. Soc. 78: 409-413, 1965' },
          { icon: '\u{1F310}', text: 'Gabriella Plants - "History of Pink Princess Philodendron" 解説記事 (2020)' },
          { icon: '\u{1F4F7}', text: '@planterina - Instagram (2019/06) PPP人気火付け投稿 (1.2M likes)' }
        ],
        author: { isAI: true, name: '', date: '2024-04-05' },
        votes: { agree: 0, disagree: 0 }
      },
      { trust: 38, trustClass: 'trust--low',
        body: 'タイのTCラボで化学処理により人為的に斑入りを誘発した個体が多数出回っているとの指摘。これらは斑の安定性が低く、数世代で斑が消失する傾向がある。',
        sources: [
          { icon: '\u{1F4F7}', text: '@thai_rare_plants - Instagram (2021/04) TC苗についての投稿' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "PPP reverting to green" discussion #5678 (2022)' }
        ],
        author: { isAI: false, name: 'TCWatchdog', date: '2024-08-10' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  },
  "Philodendron 'Majestic'": {
    formula: { parentA: 'P. verrucosum', parentB: 'P. sodiroi' },
    origins: [
      { trust: 58, trustClass: 'trust--mid',
        body: 'P. verrucosum × P. sodiroi の交配と推定されるハイブリッド。verrucosum の毛状葉柄と sodiroi の銀色模様を併せ持つ。正式な作出記録が少なく、複数のナーセリーから異なる交配親を用いた個体が "Majestic" として流通している可能性がある。',
        sources: [
          { icon: '\u{1F310}', text: 'Ecuagenera 公式 - Hybrid listing (ecuagenera.com)' },
          { icon: '\u{1F4F7}', text: '@ecuagenera_official - Instagram (2020/02) 販売開始投稿' },
          { icon: '\u{1F4AC}', text: 'Aroid Forum - "True Majestic identification" thread #4890 (2022)' }
        ],
        author: { isAI: true, name: '', date: '2024-05-15' },
        votes: { agree: 0, disagree: 0 }
      }
    ]
  }
  };
} // end removed hardcoded data

// ---- Supabase + localStorage persistence for user-added cultivars ----
(function() {
  var STORAGE_KEY = 'plants-story-user-cultivars';
  // where this file was loaded from (js/app-core.js?v=…): js/membership.js stands beside it
  var _coreScriptSrc = (document.currentScript && document.currentScript.src) || '';
  var SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
  // PAY.JP public key (pk_test_... / pk_live_...): set after creating the PAY.JP account.
  // Empty = payment UI shows "under preparation".
  window._PAYJP_PUBLIC_KEY = '';
  // Payment provider in use: 'stripe' (Checkout redirect) or 'payjp' (inline card form).
  // Stripe first (BOARD 09-05); PAY.JP stays deployed as the fallback.
  window._PAYMENT_PROVIDER = 'stripe';
  // Membership sign-up is closed until a provider is approved (Stripe paused, PAY.JP after the opening
  // notification). While false, every entry point shows the "準備中" notice and no checkout starts.
  // Before setting this to true: the Stripe Price secrets (STRIPE_PRICE_MONTHLY/ANNUAL) are still the old
  // 240/2,500 prices — create 500/5,000 Prices (or switch to PAY.JP plans) and update the secrets first.
  window._MEMBER_OPEN = false;
  // 2026-11-10 (owner): paid membership is paused — everything is free, seedling notes without a cap. The plans,
  // the card form and the subscription code stay in place behind this switch; nothing on screen leads to them.
  window._MEMBER_PAUSED = true;
  if (window._MEMBER_PAUSED) document.documentElement.classList.add('member-paused');
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';

  // --- IP address helper (cached per session, global) ---
  window._cachedIp = null;
  // No outside IP lookup (2026-10-08): the site's CSP blocked api.ipify.org anyway, every write needs a login and the
  // limits count per account. Callers still get a promise, now of null.
  window.getUserIp = function() { return Promise.resolve(null); };

  // --- Deploy-time photo copies (data/photos.js sets window._localPhotos = {storage path: hash}) ---
  function localPhotoUrl(path, w, photos, sizes) {
    photos = photos || window._localPhotos;
    sizes = sizes || window._localPhotoSizes;
    var h = photos && Object.prototype.hasOwnProperty.call(photos, path) ? photos[path] : null;
    if (!h || !sizes || !sizes.length) return '';
    w = w || 640;
    for (var i = 0; i < sizes.length; i++) if (sizes[i] >= w) return '/p/' + h + '-' + sizes[i] + '.webp';
    return '';   // larger than every copy: the caller asks Supabase
  }
  var _localPhotoByHash = null, _localPhotoByHashOf = null;
  function localPhotoSource(src, photos) {
    var m = /\/p\/([0-9a-f]{16})-(\d+)\.webp(?:$|[?#])/.exec(String(src || ''));
    if (!m) return null;
    photos = photos || window._localPhotos || {};
    if (_localPhotoByHashOf !== photos) {
      _localPhotoByHash = {};
      Object.keys(photos).forEach(function (p) { _localPhotoByHash[photos[p]] = p; });
      _localPhotoByHashOf = photos;
    }
    var path = _localPhotoByHash[m[1]];
    return path ? { path: path, width: +m[2] } : null;
  }
  window.localPhotoUrl = localPhotoUrl;
  window.localPhotoSource = localPhotoSource;

  // Where the login is kept (11-28, a private Safari tab that came back from Google still logged out): the library
  // used localStorage alone, and in a browser that refuses it the login was lost with no word. One place is picked
  // when the page opens: localStorage, else this tab's sessionStorage, else this page's memory (lost on reload).
  // Only one, so a logout or a token refresh in another tab is never shadowed by an old copy. Nothing leaves the
  // browser that did not before.
  var _aoMem = {};
  function _aoTry(fn) { try { return fn(); } catch (e) { return null; } }
  function _aoWorks(name) {
    return _aoTry(function () { var st = window[name], k = '__ao_t'; st.setItem(k, '1'); var ok = st.getItem(k) === '1'; st.removeItem(k); return ok; }) === true;
  }
  window._aoStorageMode = _aoWorks('localStorage') ? 'local' : _aoWorks('sessionStorage') ? 'session' : 'memory';
  var _aoBack = window._aoStorageMode === 'local' ? function () { return localStorage; }
    : window._aoStorageMode === 'session' ? function () { return sessionStorage; } : null;
  var aoStore = {
    getItem: function (k) {
      if (!_aoBack) return Object.prototype.hasOwnProperty.call(_aoMem, k) ? _aoMem[k] : null;
      var v = _aoTry(function () { return _aoBack().getItem(k); });
      if ((v === null || v === undefined) && Object.prototype.hasOwnProperty.call(_aoMem, k)) return _aoMem[k];
      return v === undefined ? null : v;
    },
    setItem: function (k, v) {
      v = String(v);
      if (!_aoBack) { _aoMem[k] = v; return; }
      // a write the browser refused (full, or private-mode limits) is kept for this page instead of lost
      if (_aoTry(function () { _aoBack().setItem(k, v); return true; })) delete _aoMem[k];
      else _aoMem[k] = v;
    },
    removeItem: function (k) {
      delete _aoMem[k];
      if (_aoBack) _aoTry(function () { _aoBack().removeItem(k); });
    }
  };
  window.aoStore = aoStore;
  // the tokens Google sent back, read before the library clears them: if the library fails to take them in, they
  // are handed to it once more below (kept in this closure only, never written anywhere)
  var _aoHashTokens = null;
  if (window._aoAuthReturn) {
    var _hp = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    if (_hp.get('access_token') && _hp.get('refresh_token')) _aoHashTokens = { access_token: _hp.get('access_token'), refresh_token: _hp.get('refresh_token') };
  }

  var supabase = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        // implicit flow (2026-10-30): the session rides in the return URL, so a login that starts in an in-app
        // browser and ends in Safari/Chrome still completes; PKCE needed the same browser on both ends
        auth: { flowType: 'implicit', storage: aoStore },
        // the page's questions take turns while the database wakes up (12-26, js/db-pace.js)
        global: window.aoDbPace && window.aoDbPace.fetch ? { fetch: window.aoDbPace.fetch } : {}
      });
      window._supabaseClient = supabase;
      window._SUPABASE_URL = SUPABASE_URL;
      // Photos at the width they are shown: originals are 1.5–5 MB phone photos.
      // galleryImg(path, w) → resized copy; if the resize service fails, the <img> falls back to the original once.
      // A copy made at deploy and served by GitHub Pages comes first (data/photos.js, scripts/build-photos.js):
      // the Supabase Free plan allows 5 GB of photo traffic a month. A photo newer than the last deploy, or a size
      // above the largest copy, still comes from Supabase.
      window.galleryImg = function (path, w) {
        if (!path || /^pv:/.test(path)) return '';   // private photos are never public URLs (T125)
        var local = window.localPhotoUrl(path, w);
        if (local) return local;
        return window.supabasePhotoUrl(path, w);
      };
      window.supabasePhotoUrl = function (path, w) {
        var p = String(path).split('/').map(encodeURIComponent).join('/');
        return SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p + '?width=' + (w || 640) + '&height=' + ((w || 640) * 2) + '&resize=contain&quality=72';   // fit inside w × 2w, keeping the shape
      };
      document.addEventListener('error', function (e) {
        var img = e.target;
        if (!img || img.tagName !== 'IMG') return;
        // a deploy-time copy that failed (removed by a newer deploy, or offline from Pages) → the Supabase copy,
        // which can itself fall back to the original below
        var local = window.localPhotoSource(img.currentSrc || img.src || '');
        if (local && !img.dataset.localFallback) {
          img.dataset.localFallback = '1';
          if (img.srcset) img.removeAttribute('srcset');
          img.src = window.supabasePhotoUrl(local.path, local.width);
          return;
        }
        if (img.dataset.resizeFallback) return;
        var src = img.currentSrc || img.src || '';
        if (src.indexOf('/storage/v1/render/image/public/') === -1) return;
        img.dataset.resizeFallback = '1';
        img.src = src.replace('/storage/v1/render/image/public/', '/storage/v1/object/public/').replace(/\?.*$/, '');
      }, true);
    }
  } catch(e) { console.warn('Supabase init failed:', e); }

  // --- Daily visit count for the admin screen (owner 2026-12-01): logged in or not, per Japan-time day.
  // Nothing personal is sent: a browser that is not logged in sends a random id made anew each Japan-time day,
  // a logged-in one sends nothing (the server counts the account once a day, hashed). Robots are skipped.
  // Server side: record_visit() in migration 20261201120000_visit_counts.sql.
  (function () {
    var timer = null, memId = null;
    var skip = !supabase || navigator.webdriver ||
      /bot|crawl|spider|slurp|lighthouse|headless|facebookexternalhit|prerender/i.test(navigator.userAgent || '');
    function jstDay() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
    function visitorId() {
      var d = jstDay(), v = null;
      try { v = JSON.parse(localStorage.getItem('ao_vid') || 'null'); } catch (e) {}
      if (!v && memId) v = memId;
      if (v && v.d === d && /^[A-Za-z0-9_-]{16,64}$/.test(v.id || '')) return v.id;
      var id = '';
      try {
        var a = new Uint8Array(16); window.crypto.getRandomValues(a);
        for (var i = 0; i < a.length; i++) id += ('0' + a[i].toString(16)).slice(-2);
      } catch (e) { while (id.length < 32) id += Math.random().toString(36).slice(2); id = id.slice(0, 32); }
      memId = { d: d, id: id };
      try { localStorage.setItem('ao_vid', JSON.stringify(memId)); } catch (e) {}
      return id;
    }
    window.aoCountView = function () {
      if (skip) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        supabase.auth.getSession().then(function (r) {
          var s = r && r.data && r.data.session;
          return supabase.rpc('record_visit', { p_visitor: s ? null : visitorId() });
        }).then(function () {}, function () {});
      }, 1500);
    };
    window.aoCountView();
  })();

  // --- Genera: load genus config from DB and generate DOM ---
  window._generaData = [];
  window._generaLoaded = null; // Will be set to a Promise

  // the genera the deploy wrote into the page (scripts/generate-static-pages.js): with them the first route needs
  // no database round trip, so a deep link draws at once (owner's check 12-04: about 1–2 s of blank page)
  function generaFromPage() {
    try {
      var el = document.getElementById('genera-boot');
      var rows = el ? JSON.parse(el.textContent || '[]') : null;
      return Array.isArray(rows) && rows.length && rows.every(function(g) { return g && g.slug && g.name; }) ? rows : null;
    } catch (e) { return null; }
  }

  function fetchGenera() {
    return supabase.from('genera').select('*').eq('is_visible', true).order('display_order').then(function(res) {
      if (res.error) return supabase.from('genera').select('*').order('display_order');
      return res;
    });
  }

  function loadGenera() {
    var fromPage = generaFromPage();
    if (fromPage) {
      window._generaData = fromPage;
      applyGeneraData();
      // the database may have changed since the deploy: redrawn only when it did, and not under a genus list that is
      // already drawn (the next page load has it)
      if (supabase) fetchGenera().then(function(res) {
        if (res.error || !res.data || !res.data.length) return;
        if (JSON.stringify(res.data) === JSON.stringify(window._generaData)) return;
        window._generaData = res.data;
        var active = document.querySelector('.page.active');
        if (!active || active.id !== 'page-genus') applyGeneraData();
      }).catch(function() {});
      return Promise.resolve();
    }
    if (!supabase) {
      // Fallback: hardcoded genera if Supabase is not available
      window._generaData = [
        { name: 'Anthurium', slug: 'anthurium', display_order: 1, has_seedlings: true, card_image_path: 'anthurium.png' }
      ];
      applyGeneraData();
      return Promise.resolve();
    }
    return supabase.from('genera').select('*').eq('is_visible', true).order('display_order').then(function(res) {
      if (res.error) {
        // is_visible column may not exist yet — retry unfiltered
        return supabase.from('genera').select('*').order('display_order');
      }
      return res;
    }).then(function(res) {
      if (res.error || !res.data || res.data.length === 0) {
        console.warn('Failed to load genera, using fallback:', res.error);
        window._generaData = [
          { name: 'Anthurium', slug: 'anthurium', display_order: 1, has_seedlings: true, card_image_path: 'anthurium.png' }
        ];
      } else {
        window._generaData = res.data;
      }
      applyGeneraData();
    });
  }

  function applyGeneraData() {
    var data = window._generaData;
    // Update routing arrays
    knownGenera = data.map(function(g) { return g.slug; });
    SEEDLING_GENERA = data.filter(function(g) { return g.has_seedlings; }).map(function(g) { return g.slug; });
    window.SEEDLING_GENERA = SEEDLING_GENERA;
    // Generate DOM
    renderMobileNavGenera();
    renderGenusCards();
    renderGenusContentSections();
    renderContributeGenusOptions();
    renderSearchChips();
  }

  function renderSearchChips() {
    var container = document.getElementById('search-chips');
    if (!container) return;
    var html = '<button type="button" class="chip active" aria-pressed="true" data-genus="all" data-i18n="filter_all">すべて</button>';
    window._generaData.forEach(function(g) {
      html += '<button type="button" class="chip" aria-pressed="false" data-genus="' + escHtml(g.slug) + '">' + escHtml(g.name) + '</button>';
    });
    container.innerHTML = html;
  }

  function renderMobileNavGenera() {
    var container = document.getElementById('mobile-nav-genera');
    if (container) {
      var html = '';
      window._generaData.forEach(function(g) {
        html += '<a href="' + escHtml(_basePath + g.slug) + '/" data-nav="genus" data-genus="' + escHtml(g.slug) + '">' + escHtml(g.name) + '</a>';
      });
      container.innerHTML = html;
    }
    // Desktop header nav gets the same genus links
    var headerNav = document.getElementById('header-nav-genera');
    if (headerNav) {
      var hhtml = '';
      window._generaData.forEach(function(g) {
        hhtml += '<a href="' + escHtml(_basePath + g.slug) + '/" class="header__nav-link" data-nav="genus" data-genus="' + escHtml(g.slug) + '">' + escHtml(g.name) + '</a>';
      });
      headerNav.innerHTML = hhtml;
    }
  }

  function renderGenusCards() {
    var grid = document.getElementById('genus-cards-grid');
    if (!grid) return;
    // A single visible genus in a 3-column grid looks abandoned — center it
    grid.classList.toggle('grid--single', window._generaData.length === 1);
    var html = '';
    window._generaData.forEach(function(g) {
      var imgSrc = g.card_image_path ? _rootPath + 'images/' + g.card_image_path : '';
      html += '<a class="card genus-card card--clickable" href="' + escHtml(_basePath + g.slug) + '/" data-nav="genus" data-genus="' + escHtml(g.slug) + '">';
      html += '<div class="genus-card__img">';
      if (imgSrc) html += '<img src="' + escHtml(imgSrc) + '" alt="' + escHtml(g.name) + '" class="genus-card__photo">';
      html += '</div>';
      html += '<div class="genus-card__title">' + escHtml(g.name) + '</div>';
      html += '<div class="genus-card__count" data-genus-count="' + escHtml(g.slug) + '">- 品種</div>';
      html += '</a>';
    });
    if (window._generaData.length === 1) {
      html += '<p class="text-sm text-muted grid-full text-center mt-sm">Monstera・Philodendron など他の属も順次公開予定です</p>';
    }
    grid.innerHTML = html;
  }

  function renderGenusContentSections() {
    var container = document.getElementById('genus-sections-container');
    if (!container) return;
    var html = '';
    window._generaData.forEach(function(g, idx) {
      var display = idx === 0 ? '' : ' style="display:none;"';
      html += '<div class="genus-content" id="genus-' + g.slug + '"' + display + '>';
      html += '<nav class="breadcrumb mb-sm" aria-label="パンくずリスト"><a href="' + _basePath + '" data-nav="top">トップ</a><span class="breadcrumb__sep">/</span><span>' + escHtml(g.name) + '</span></nav>';
      html += '<h1 class="section-title">' + g.name + '</h1>';
      html += '<p class="genus-lead" data-genus-name="' + escHtml(g.name) + '">' + escHtml(t('genus_lead').replace('{genus}', g.name)) + '</p>';
      // where the genus name comes from (sourced; only genera with a checked line)
      html += '<div class="genus-stats" id="genus-stats-' + g.slug + '" style="display:none;">';
      html += '<div class="genus-stats__chips"></div>';
      html += '</div>';
      html += '<p class="text-muted mb-lg genus-hits"></p>'; // search hits only; the count is the stats line

      if (g.has_seedlings) {
        // Pattern 1: with seedlings tab
        html += '<div class="genus-tabs" id="genus-tabs-' + g.slug + '">';
        html += '<button class="genus-tab active" data-tab="species-clones" data-i18n="tab_species_clones">名前</button>';
        html += '<button class="genus-tab" data-tab="seedlings" data-i18n="tab_seedlings">実生ノート</button>';
        html += '</div>';
      }

      // Species/Clones view
      if (g.has_seedlings) html += '<div data-genus-view="species-clones">';
      html += '<div class="sort-bar">';
      html += '<div class="search-bar search-bar--inline">';
      html += '<input type="search" enterkeyhint="search" class="search-bar__input" placeholder="属内を検索..." data-i18n-placeholder="genus_search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">';
      html += '<button class="search-bar__btn" aria-label="検索"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg></button>';
      html += '</div>';
      html += '<div class="chips">';
      html += '<button type="button" class="chip active" aria-pressed="true" data-sort="name" data-i18n="sort_name">名前順</button>';
      html += '<button type="button" class="chip" aria-pressed="false" data-sort="trust" data-i18n="sort_trust">信頼度順</button>';
      html += '<button type="button" class="chip" aria-pressed="false" data-sort="newest" data-i18n="sort_newest">新着順</button>';
      // 更新順 (12-08): the plants something happened to lately — a new name, a photo, an origin — as on the home's band
      html += '<button type="button" class="chip" aria-pressed="false" data-sort="updated" data-i18n="sort_updated">更新順</button>';
      html += '</div>';
      // phones: the two rows of chips become two selects on one line (the chips stay as the state the list reads)
      html += '<div class="sort-selects">';
      html += '<select class="sort-select" aria-label="' + escHtml(t('sort_label')) + '"><option value="name" data-i18n="sort_name">名前順</option><option value="trust" data-i18n="sort_trust">信頼度順</option><option value="newest" data-i18n="sort_newest">新着順</option><option value="updated" data-i18n="sort_updated">更新順</option></select>';
      html += '<select class="filter-select" aria-label="' + escHtml(t('filter_label')) + '"><option value="all" data-i18n="filter_all_type">すべて</option><option value="species" data-i18n="filter_species">原種</option><option value="hybrid" data-i18n="filter_hybrid">Hybrid</option><option value="unknown" data-i18n="filter_unknown">不明</option><option value="clone" data-i18n="filter_clone">Clone</option></select>';
      html += '</div>';
      html += '<div class="chips filter-chips">';
      html += '<button type="button" class="chip filter-chip active" aria-pressed="true" data-filter-type="all" data-i18n="filter_all_type">すべて</button>';
      html += '<button type="button" class="chip filter-chip" aria-pressed="false" data-filter-type="species" data-i18n="filter_species">原種</button>';
      html += '<button type="button" class="chip filter-chip" aria-pressed="false" data-filter-type="cultivar" data-i18n="filter_cultivar">Clone・Hybrid</button>';
      html += '<button type="button" class="chip filter-chip" aria-pressed="false" data-filter-type="hybrid" data-i18n="filter_hybrid">Hybrid</button>';
      html += '<button type="button" class="chip filter-chip" aria-pressed="false" data-filter-type="unknown" data-i18n="filter_unknown">不明</button>';
      html += '<button type="button" class="chip filter-chip" aria-pressed="false" data-filter-type="clone" data-i18n="filter_clone">Clone</button>';
      html += '</div>';
      html += '<p class="kind-note" aria-live="polite" hidden></p>';
      html += '<a href="#" class="genus-add-link" data-nav="contribute" data-genus="' + g.name + '" data-i18n="add_cultivar">新しい種・品種を登録</a>';
      html += '</div>';

      html += '<div class="card card--no-pad"></div>';
      html += '<div class="pagination"></div>';
      // where the genus name comes from (sourced; only genera with a checked line) — under the list, so the first
      // photos come up sooner (board 16 G5)
      // always drawn (hidden), then filled by aoGenusOrigin: this part can be drawn before the word list arrives, and the
      // line was left out then; it also follows a language switch (12-14)
      html += '<p class="genus-origin genus-origin--foot" data-genus-origin="' + escHtml(g.slug) + '" hidden></p>';

      if (g.has_seedlings) html += '</div>';

      if (g.has_seedlings) {
        // Seedlings view
        html += '<div data-genus-view="seedlings" style="display:none;">';
        html += '<div class="sort-bar">';
        html += '<div class="search-bar search-bar--inline">';
        html += '<input type="search" enterkeyhint="search" class="search-bar__input seedling-search" placeholder="実生を検索..." autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">';
        html += '<button class="search-bar__btn" aria-label="検索"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg></button>';
        html += '</div>';
        html += '<a href="#" class="btn btn--primary btn--sm btn--ml-auto" data-nav="contribute" data-genus="' + g.name + '" data-contribute-type="seedling">+ 実生を追加</a>';
        html += '</div>';
        html += '<div class="card seedling-list card--no-pad">';
        html += '<div class="text-center text-muted p-xl">まだ実生が登録されていません。</div>';
        html += '</div>';
        html += '<div class="pagination seedling-pagination"></div>';
        html += '</div>';
      }

      html += '</div>'; // close genus-content
    });
    container.innerHTML = html;
    aoGenusOrigin();

  }

  function renderContributeGenusOptions() {
    var sel = document.getElementById('contribute-genus-select');
    if (!sel) return;
    // Keep the placeholder option
    var placeholder = sel.querySelector('option[disabled]');
    sel.innerHTML = '';
    if (placeholder) sel.appendChild(placeholder);
    window._generaData.forEach(function(g) {
      var opt = document.createElement('option');
      opt.value = g.name;
      opt.textContent = g.name;
      sel.appendChild(opt);
    });
    // A single visible genus needs no choosing: preselect it so the type options (incl. 実生) reflect it
    if (window._generaData.length === 1) {
      sel.value = window._generaData[0].name;
      sel.dispatchEvent(new Event('change'));
    }
    if (typeof window.updateSeedlingVisibility === 'function') window.updateSeedlingVisibility();
  }

  // --- Auth: session management ---
  window._currentUser = null;

  // a sign-in is kept on this device but not confirmed yet: it runs out every hour and is renewed when the site opens. Until
  // that answers (or while it cannot, on a bad line) the button said ログイン, as if the person had been signed out (12-27)
  var _aoTokenKey = 'sb-jpgbehsrglsiwijglhjo-auth-token';
  function keptLogin() {
    if (window._currentUser) return false;
    try { var s = JSON.parse(aoStore.getItem(_aoTokenKey) || 'null'); return !!(s && s.refresh_token); } catch (e) { return false; }
  }
  function updateLoginUI() {
    var adminFooter = document.getElementById('admin-footer-link');
    if (adminFooter) adminFooter.classList.toggle('d-none', !(window._currentUser && window._currentUser.app_metadata && window._currentUser.app_metadata.role === 'admin'));
    var benefitsContent = document.getElementById('login-benefits-content');
    var loggedInInfo = document.getElementById('logged-in-info');
    var headerAuthBtn = document.getElementById('header-auth-btn');
    var navMypost = document.getElementById('nav-mypost');
    // Update header auth button and nav auth link
    var navAuth = document.getElementById('nav-auth');
    var navProfile = document.getElementById('nav-profile');
    var headerProfileBtn = document.getElementById('header-profile-btn');
    if (window._currentUser) {
      // Logged in: show profile in header, hide login button in header, show logout in menu
      var profileUrl = _basePath + 'profile/' + window._currentUser.id;
      if (headerProfileBtn) {
        headerProfileBtn.classList.remove('d-none');
        headerProfileBtn.href = profileUrl;
        headerProfileBtn.setAttribute('data-nav', 'profile');
        headerProfileBtn.setAttribute('data-userid', window._currentUser.id);
      }
      if (headerAuthBtn) {
        headerAuthBtn.textContent = 'ログアウト';
        headerAuthBtn.title = window._currentUser.email || '';
        headerAuthBtn.classList.add('d-none');
      }
      if (navAuth) { navAuth.textContent = 'ログアウト'; navAuth.classList.remove('d-none'); }
      if (navProfile) { navProfile.classList.remove('d-none'); navProfile.href = profileUrl; navProfile.setAttribute('data-nav', 'profile'); navProfile.setAttribute('data-userid', window._currentUser.id); }
    } else {
      // Logged out: show login button in header, hide profile
      if (headerProfileBtn) headerProfileBtn.classList.add('d-none');
      if (headerAuthBtn) {
        headerAuthBtn.textContent = keptLogin() ? '確認中' : 'ログイン';
        headerAuthBtn.title = keptLogin() ? 'ログインを確かめています' : 'Googleでログイン';
        headerAuthBtn.classList.remove('d-none');
      }
      if (navAuth) { navAuth.textContent = keptLogin() ? 'ログインを確かめています' : 'ログイン'; navAuth.classList.remove('d-none'); }
      if (navProfile) navProfile.classList.add('d-none');
    }
    // Show/hide 投稿履歴 menu item
    if (navMypost) {
      window._currentUser ? navMypost.classList.remove('d-none') : navMypost.classList.add('d-none');
    }
    // Update contribute page login card (may not exist on other pages)
    if (benefitsContent) {
      if (window._currentUser) {
        benefitsContent.style.display = 'none';
        loggedInInfo.style.display = 'flex';
        loggedInInfo.style.alignItems = 'center';
        loggedInInfo.style.gap = 'var(--space-md)';
        loggedInInfo.style.flexWrap = 'wrap';
        document.getElementById('logged-in-email').textContent = window._currentUser.email || '';
      } else {
        benefitsContent.style.display = 'flex';
        loggedInInfo.style.display = 'none';
      }
    }
  }

  if (supabase) {
    // Arriving from Google: a ?code= must find its verifier here, an ?error= must be said out loud (2026-10-30)
    (function () {
      var q = new URLSearchParams(location.search);
      var code = q.get('code'), err = q.get('error_description') || q.get('error');
      if (!code && !err) return;
      var hasVerifier = false;
      try { hasVerifier = Object.keys(localStorage).some(function (k) { return /code-verifier$/.test(k); }); } catch (e) {}
      var clean = function () { try { history.replaceState(null, '', location.pathname); } catch (e) {} };
      if (err) {
        clean();
        showToast('ログインできませんでした: ' + err, true, { sticky: true });
        if (typeof gtag === 'function') gtag('event', 'login_failed', { reason: String(err).slice(0, 60) });
        return;
      }
      if (!hasVerifier) {
        // the login was finished in a different browser than it was started in (in-app browser, Google app)
        clean();
        showToast('ログインの途中で別のブラウザに移ったため、やり直しが必要です。このまま同じ画面でもう一度「ログイン」を押してください', true,
          { sticky: true, action: { label: 'ログイン', fn: function () { startGoogleLogin(location.pathname, 'retry'); } } });
        if (typeof gtag === 'function') gtag('event', 'login_failed', { reason: 'verifier_missing' });
        return;
      }
      // the library exchanges the code itself; if that fails, say so
      setTimeout(function () {
        if (window._currentUser) return;
        supabase.auth.getSession().then(function (r) {
          if (r && r.data && r.data.session) return;
          showToast('ログインを完了できませんでした。もう一度お試しください', true, { sticky: true, action: { label: 'ログイン', fn: function () { startGoogleLogin(location.pathname, 'retry'); } } });
          if (typeof gtag === 'function') gtag('event', 'login_failed', { reason: 'exchange_failed' });
        });
      }, 6000);
    })();
    // the library says the same sign-in again when the tab comes back to the front and when the token is renewed; the
    // pages were drawn and read again each time (12-26). They hear of it once per person now, and only when every
    // script is there to hear it.
    var _authSaid, _authHeld = false;
    var sayAuth = function(event) {
      if (document.readyState === 'loading') {
        if (!_authHeld) document.addEventListener('DOMContentLoaded', function() { _authHeld = false; sayAuth(event); });
        _authHeld = true;
        return;
      }
      var uid = window._currentUser ? window._currentUser.id : null;
      if (uid === _authSaid) return;
      _authSaid = uid;
      try { document.dispatchEvent(new CustomEvent('ao:auth', { detail: { event: event } })); } catch (e) {}
    };
    if (keptLogin()) updateLoginUI();
    supabase.auth.onAuthStateChange(function(event, session) {
      window._currentUser = session ? session.user : null;
      // pages that show the person's own state (their 正確 / 疑問 marks, 12-13) follow a sign-in or sign-out
      sayAuth(event);
      // a wish made before logging in (「ログインして受付開始のお知らせを受け取る」)
      if (session) {
        var _intent = null;
        try { _intent = sessionStorage.getItem('member_notify_intent'); if (_intent) sessionStorage.removeItem('member_notify_intent'); } catch (e) {}
        if (_intent) setTimeout(function() { joinMemberNotify(_intent); }, 0);
      }
      updateLoginUI();
      // nothing on screen asks about membership while it is paused (12-26)
      if (!window._MEMBER_PAUSED) checkSubscription();
      // 11-28: a stopped account hears it once per visit, not only as a failed save
      if (session && !window._aoSuspensionChecked) {
        window._aoSuspensionChecked = true;
        supabase.rpc('my_suspension').then(function (r) {
          if (r && !r.error && r.data && r.data.suspended) {
            showToast('このアカウントは利用を停止しているため、投稿や編集はできません。お問い合わせは送れます。', true, { sticky: true });
          }
        }, function () {});
      }
      if (session && typeof syncFavoritesFromServer === 'function') syncFavoritesFromServer();
      // Update profile logout button visibility if profile page is showing
      var profilePage = document.getElementById('page-profile');
      if (profilePage && profilePage.style.display !== 'none') {
        var profileUid = profilePage.getAttribute('data-profile-uid');
        var isOwn = window._currentUser && profileUid === window._currentUser.id;
        var profLogoutBtn = document.getElementById('profile-logout-btn');
        if (profLogoutBtn) profLogoutBtn.style.display = isOwn ? '' : 'none';
        var editLink = document.getElementById('profile-edit-link');
        if (editLink) editLink.classList.toggle('d-none', !isOwn); // the class, not the style: d-none kept it hidden even on one's own page
        var reportLink = document.getElementById('profile-report-link');
        if (reportLink) reportLink.classList.toggle('d-none', !!isOwn);
      }
      // a return from Google: #access_token (implicit flow, already cleared from the URL here) or ?code= (old PKCE)
      if (event === 'SIGNED_IN' && (window._aoAuthReturn || window.location.search.indexOf('code=') !== -1)) {
        window._aoAuthReturn = false;   // once: the library may say SIGNED_IN again for the same login
        _aoHashTokens = null;
        aoStore.removeItem('login_started_at');
        if (window._aoStorageMode === 'memory') setTimeout(function () { showToast('このブラウザはログインを保存できないため、ページを読み直すとログアウトします', false, { sticky: true }); }, 1500);
        // GA: distinguish a first login (account created just now) from a returning one
        if (typeof gtag === 'function') {
          var _createdAt = session && session.user && session.user.created_at ? new Date(session.user.created_at).getTime() : 0;
          var _isNewUser = _createdAt > 0 && (Date.now() - _createdAt) < 120000;
          var _loginSource = 'header';
          _loginSource = aoStore.getItem('login_source') || 'header'; aoStore.removeItem('login_source');
          gtag('event', _isNewUser ? 'sign_up' : 'login', { method: 'google', source: _loginSource, storage: window._aoStorageMode });
        }
        var returnPath = aoStore.getItem('login_return_path');
        aoStore.removeItem('login_return_path');
        if (returnPath) {
          window.history.replaceState({}, '', returnPath);
          var state = parseRoute();
          if (state.page !== 'top' && typeof navigateTo === 'function') navigateTo(state.page, state, false);
        } else {
          window.history.replaceState({}, '', _basePath);
          if (typeof navigateTo === 'function') navigateTo('top');
        }
        // Resume the action that asked for the login (photo / record / individual / contribute)
        var _ri = null;
        try { _ri = JSON.parse(aoStore.getItem('login_return_intent') || 'null'); } catch (e) {}
        aoStore.removeItem('login_return_intent');
        var _resume = (_ri && Date.now() - (_ri.t || 0) < 15 * 60 * 1000) ? function() { resumeLoginIntent(_ri); } : null;
        // the name the site shows is chosen before the first post (a new account starts with the Google name)
        setTimeout(function() { window.aoAskNameIfNeeded(_resume); }, 300);
        // Resume checkout selected before login (paywall -> OAuth -> card form)
        var pendingPlan = aoStore.getItem('pending_checkout_plan');
        if (pendingPlan) {
          aoStore.removeItem('pending_checkout_plan');
          showToast('カード情報を入力してください');
          setTimeout(function() {
            showPaywallModal('seedling_quota');
            startCheckout(pendingPlan);
          }, 800);
        }
      }
    });
    supabase.auth.getSession().then(function(res) {
      if (res.data && res.data.session) {
        window._currentUser = res.data.session.user;
        // logged in before but no name chosen yet: the same question as after a first login, once per visit
        if (!window._aoAuthReturn) setTimeout(function() { window.aoAskNameIfNeeded(); }, 1500);
        updateLoginUI();
        if (!window._MEMBER_PAUSED) checkSubscription();
        if (typeof syncFavoritesFromServer === 'function') syncFavoritesFromServer();
        return;
      }
      // came back from Google with the tokens, yet no login: hand them to the library once more, then say so if
      // that fails too (11-28: the implicit return had no such check, so the person just saw the login sheet again)
      if (!window._aoAuthReturn) return;
      var tk = _aoHashTokens; _aoHashTokens = null;
      var failed = function (why) {
        window._aoAuthReturn = false;
        if (/access_token|refresh_token/.test(location.hash)) _aoTry(function () { history.replaceState(null, '', location.pathname + location.search); });
        showToast('ログインを完了できませんでした。もう一度お試しください', true, { sticky: true, action: { label: 'ログイン', fn: function () { startGoogleLogin(aoStore.getItem('login_return_path') || location.pathname, 'retry'); } } });
        if (typeof gtag === 'function') gtag('event', 'login_failed', { reason: why, storage: window._aoStorageMode });
      };
      if (!tk) { if (/error/.test(location.hash)) failed('implicit_error'); return; }
      supabase.auth.setSession(tk).then(function (r) {
        if (r && r.data && r.data.session) {
          if (/access_token|refresh_token/.test(location.hash)) _aoTry(function () { history.replaceState(null, '', location.pathname + location.search); });
          if (typeof gtag === 'function') gtag('event', 'login_rescued', { storage: window._aoStorageMode });
          return;   // SIGNED_IN follows and the handler above takes the person back
        }
        failed('implicit_lost');
      }, function () { failed('implicit_lost'); });
    });
  }

  // Google login button
  var googleLoginBtn = document.getElementById('google-login-btn');
  if (googleLoginBtn && supabase) {
    googleLoginBtn.addEventListener('click', function() {
      aoStore.setItem('login_return_path', window.location.pathname || _basePath);
      supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + _rootPath,
          queryParams: { prompt: 'select_account' }
        }
      });
    });
  }

  // ========================================
  // SUBSCRIPTION STATE MANAGEMENT
  // ========================================
  window._isSubscribed = false;
  window._subscriptionPlan = 'free'; // 'free', 'seedling_monthly', 'seedling_annual', 'granted'

  psExport('checkSubscription', checkSubscription);
  function checkSubscription() {
    if (!window._currentUser || !supabase) {
      window._isSubscribed = false;
      window._subscriptionPlan = 'free';
      return Promise.resolve(false);
    }
    return supabase.rpc('is_subscribed').then(function(res) {
      window._isSubscribed = res.data === true;
      if (window._isSubscribed) {
        // Fetch plan details
        return supabase.from('subscriptions').select('plan,status,current_period_end,cancel_at_period_end').eq('user_id', window._currentUser.id).single().then(function(subRes) {
          if (subRes.data) {
            window._subscriptionPlan = subRes.data.plan;
            window._subscriptionStatus = subRes.data.status;
            window._subscriptionEnd = subRes.data.current_period_end;
            window._subscriptionCancelAtEnd = subRes.data.cancel_at_period_end;
          }
          return true;
        });
      }
      return false;
    }).catch(function() {
      window._isSubscribed = false;
      return false;
    });
  }

  // ========================================
  // 有料会員 (12-15, 改善提案 1): the paywall modal and the PAY.JP / Stripe checkout live in js/membership.js, which
  // is loaded only while membership is not paused. Paused (now): nothing loads, the names below do nothing.
  // How to turn it back on is written at the top of js/membership.js (this switch + the CSP entries).
  // ========================================
  var _memberLoading = null;
  function loadMembership() {
    if (window.aoMember) return Promise.resolve(window.aoMember);
    if (!_memberLoading) {
      _memberLoading = new Promise(function(resolve, reject) {
        var s = document.createElement('script');
        s.src = _coreScriptSrc ? new URL('../' + window.aoAsset('js/membership.js'), _coreScriptSrc).href : window.aoAsset('js/membership.js');
        s.onload = function() { if (window.aoMember) resolve(window.aoMember); else { _memberLoading = null; reject(new Error('membership.js')); } };
        s.onerror = function() { _memberLoading = null; reject(new Error('load failed: membership.js')); };
        document.body.appendChild(s);
      });
    }
    return _memberLoading;
  }
  function memberCall(name) {
    return function() {
      if (window._MEMBER_PAUSED) return;   // nothing is on sale: no modal, no checkout
      var self = this, args = arguments;
      loadMembership().then(function(m) {
        if (typeof m[name] === 'function') m[name].apply(self, args);
      }, function() { showToast('会員の画面を読み込めませんでした。通信を確かめて、もう一度お試しください', true); });
    };
  }
  ['showPaywallModal', 'hidePaywallModal', 'startCheckout', 'cancelSubscription', 'joinMemberNotify', 'resetPaywallSteps'].forEach(function(n) {
    psExport(n, memberCall(n));
  });
  // on: loaded on every page, so a return from Stripe Checkout (?subscription=…) and the plan buttons work as before
  if (!window._MEMBER_PAUSED) loadMembership().catch(function() {});

  // Delegated click handler for dynamically rendered paywall CTA buttons
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('[data-action="show-paywall"]');
    if (btn) showPaywallModal('pricing');
    // "View all seedlings": free viewing - go to the genus seedlings tab
    var openPaywall = e.target.closest('[data-action="open-paywall"]');
    if (openPaywall) { e.preventDefault(); showPaywallModal('pricing_link'); return; }
    var viewBtn = e.target.closest('[data-action="view-seedlings"]');
    if (viewBtn) {
      var slug = (window.SEEDLING_GENERA && window.SEEDLING_GENERA[0]) || 'anthurium';
      navigateTo('genus', { genus: slug });
      setTimeout(function() {
        var tab = document.querySelector('#genus-tabs-' + slug + ' [data-tab="seedlings"]');
        if (tab) tab.click();
      }, 100);
    }
  });

  // Seedling viewing is free for everyone (posting is quota-gated instead)
  psExport('canAccessSeedling', canAccessSeedling);
  function canAccessSeedling() {
    return 'full';
  }

  // ========================================
  // Logout (12-11): every logout button (header, mobile menu, the contribute page, the profile and the profile edit
  // page) goes through this one function, so the same things are cleared wherever it is pressed. Whatever belongs to
  // the person who was signed in leaves this device: favorites, the member state, the half-written post, the personal
  // flags of the photo form and the login hand-offs. Device settings (language, text size, closed banners, visit
  // counts) stay, since they belong to the device, not the person.
  // ========================================
  var AO_PERSONAL_LOCAL = ['plants-story-favorites', 'ao-draft:contribute', 'plants-story-user-cultivars',
    'plants-story-gallery-images', 'plants-story-image-votes', 'plants-story-gallery', 'ao-posted', 'ao-photo-own-ok', 'ao-ig-asked'];
  var AO_PERSONAL_PREFIX = ['ao-last-mypost:', 'ao-draft:', 'ao-mine-plants:'];
  var AO_PERSONAL_SESSION = ['ao-as-official', 'member_notify_intent', 'ao_name_later', 'just_recorded', 'ao_sp_num'];
  var AO_PERSONAL_STORE = ['pending_checkout_plan', 'login_return_intent', 'login_return_path', 'login_source', 'login_started_at'];
  var AO_PERSONAL_PAGES = { contribute: 1, mypost: 1, favorites: 1, 'profile-edit': 1 };
  function aoClearPersonalData(uid) {
    function each(st, fn) { try { if (st) fn(st); } catch (e) {} }
    each(window.localStorage, function (st) {
      AO_PERSONAL_LOCAL.forEach(function (k) { st.removeItem(k); });
      for (var i = st.length - 1; i >= 0; i--) {
        var k = st.key(i);
        if (k && AO_PERSONAL_PREFIX.some(function (p) { return k.indexOf(p) === 0; })) st.removeItem(k);
      }
    });
    each(window.sessionStorage, function (st) { AO_PERSONAL_SESSION.forEach(function (k) { st.removeItem(k); }); });
    AO_PERSONAL_STORE.forEach(function (k) { aoStore.removeItem(k); });
    // the form on screen: emptied, so leaving the page cannot save the last person's words again as a draft
    var page = document.getElementById('page-contribute');
    if (page) {
      page.querySelectorAll('input, textarea').forEach(function (el) {
        if (el.type === 'radio' || el.type === 'checkbox' || el.type === 'hidden' || el.type === 'button' || el.type === 'submit') return;
        try { el.value = ''; } catch (e) {}
      });
      if (typeof window.resetContributeImages === 'function') { try { window.resetContributeImages(); } catch (e) {} }
      if (window.aoNamedPhotos) { try { window.aoNamedPhotos.clear(); } catch (e) {} }
    }
    if (typeof window.clearContributeDraft === 'function') { try { window.clearContributeDraft(); } catch (e) {} }
    // the photos of the half-written post kept on this device (12-14), even when the form was never opened here
    try { if (window.indexedDB) window.indexedDB.deleteDatabase('ao-draft-photos'); } catch (e) {}
    var note = document.getElementById('draft-note'); if (note) note.remove();
    // what this page remembers about the person
    window._currentUser = null;
    window._isSubscribed = false;
    window._subscriptionPlan = 'free';
    window._subscriptionStatus = null;
    window._subscriptionEnd = null;
    window._subscriptionCancelAtEnd = null;
    window._aoSuspensionChecked = false;
    window._seedlingSowing = '';
    window._aoSpNum = '';
    window._currentProfileUsername = null;
    if (uid && window._profileCache) { try { delete window._profileCache[uid]; } catch (e) {} }
  }
  psExport('aoSignOut', aoSignOut);
  // scope 'local' (12-27, Yuta さん「押した端末だけにします」): the library's own default ends the sign-in on every device
  function aoSignOut(opts) {
    opts = opts || {};
    var uid = window._currentUser && window._currentUser.id;
    var done = function () {
      aoStore.removeItem(_aoTokenKey);   // the library keeps it when its call failed (offline)
      aoClearPersonalData(uid);
      if (typeof updateHeaderFavIcon === 'function') updateHeaderFavIcon();
      updateLoginUI();
      var page = '';
      try { page = parseRoute().page; } catch (e) {}
      if (opts.toTop || AO_PERSONAL_PAGES[page]) { if (typeof navigateTo === 'function') navigateTo('top'); }
      showToast('ログアウトしました');
    };
    // cleared even when the sign-out call fails (offline): the device must not keep the last person's things
    if (!supabase) { done(); return Promise.resolve(); }
    return supabase.auth.signOut({ scope: 'local' }).then(done, done);
  }

  // Logout button (contribute page)
  var logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn && supabase) {
    logoutBtn.addEventListener('click', function() { aoSignOut(); });
  }

  // Shared Google login entry point (also used by empty states in pages.js)
  psExport('startGoogleLogin', startGoogleLogin);
  function startGoogleLogin(returnPath, source) {
    if (!supabase) { showToast('ログインが必要です', true); return; }
    aoStore.setItem('login_return_path', returnPath || window.location.pathname || _basePath);
    aoStore.setItem('login_source', source || 'header');
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + _rootPath,
        queryParams: { prompt: 'select_account' }
      }
    });
  }

  // Ask for the login before anything is typed; remember what the person was about to do (2026-10-08 app-ux).
  // intent = { a: 'photo'|'record'|'individual'|'contribute', k: entry name, path, type, parent, target }
  // Barcelona = Threads' own browser (11-28: not caught, so it showed the Google button)
  var IN_APP_UA = /Instagram|Barcelona|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|; wv\)/i;
  function startLoginWithIntent(intent) {
    intent = intent || {};
    aoStore.setItem('login_return_intent', JSON.stringify(Object.assign({ t: Date.now() }, intent)));
    // cleared when the login comes back here: if it is still set at the next gate, the login ended somewhere else
    aoStore.setItem('login_started_at', String(Date.now()));
    if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft(true);
    startGoogleLogin(intent.path || window.location.pathname, intent.a || 'gate');
  }
  // the session the library saved, read directly: right after a page load (or a version reload) the library can
  // take a moment to report it, and a tap in that moment showed the login sheet to someone already logged in (11-28)
  function storedUser() {
    try {
      var s = JSON.parse(aoStore.getItem(_aoTokenKey) || 'null');
      if (s && s.user && s.user.id && (s.expires_at || 0) * 1000 > Date.now() + 30000) return s.user;
    } catch (e) {}
    return null;
  }
  /* ---- display name before the first post (11-28, Yuta) ----
     A new account's profile starts with the Google account's name, which is often the person's real name. Before
     anything they post shows a name, they choose the name the site shows (the one field required). The same goes
     for an account with no name yet, and for an account whose name is still exactly the Google name and was never
     chosen here: asked once. Choosing (or keeping the present name) is remembered in the account (ao_name_set). */
  var _aoName = { checked: null, needed: false, current: '', google: '' };
  function aoNameNeeded(user, profileName) {
    var meta = (user && user.user_metadata) || {};
    var name = String(profileName || '').trim();
    var google = String(meta.full_name || meta.name || '').trim();
    if (!name) return true;
    return !!google && name === google && meta.ao_name_set !== true;
  }
  function aoCheckName(then) {
    var u = window._currentUser, sb = window._supabaseClient;
    if (!u || !sb) return;
    if (_aoName.checked === u.id) { if (then) then(_aoName.needed); return; }
    sb.from('profiles').select('display_name').eq('id', u.id).maybeSingle().then(function (res) {
      if (res && res.error) return;   // could not read: ask nothing rather than ask wrongly
      var cur = (res && res.data && res.data.display_name) || '';
      var meta = u.user_metadata || {};
      if (String(cur).trim() && !aoNameNeeded(u, cur)) { window._profileCache = window._profileCache || {}; window._profileCache[u.id] = String(cur).trim(); }
      _aoName = { checked: u.id, needed: aoNameNeeded(u, cur), current: String(cur).trim(), google: String(meta.full_name || meta.name || '').trim() };
      if (then) then(_aoName.needed);
    }, function () {});
  }
  function aoNameSheet(after) {
    var en = window.currentLang === 'en';
    var dlg = document.getElementById('name-sheet');
    if (dlg && dlg.open) return;
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'name-sheet';
      dlg.className = 'dialog-clean sheet-dialog login-sheet name-sheet';
      dlg.setAttribute('aria-labelledby', 'name-sheet-title');
      dlg.setAttribute('data-ui-keep', '');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    }
    var keep = _aoName.current;
    dlg.innerHTML = '<h3 class="dialog-title" id="name-sheet-title">' + (en ? 'Choose the name shown on the site' : 'サイトに出す名前を決めてください') + '</h3>'
      + '<p class="text-sm">' + (en ? 'This name appears next to the photos and records you post. It does not have to be your real name.' : '投稿した写真や記録に、この名前が出ます。本名でなくて構いません。') + '</p>'
      + '<div class="form-group mb-md"><label class="form-label" for="name-sheet-input">' + (en ? 'Display name' : '表示名') + '</label>'
      + '<input type="text" class="form-input" id="name-sheet-input" maxlength="50" autocomplete="nickname" placeholder="' + (en ? 'A nickname' : 'ニックネーム') + '">'
      + '<p class="text-xs text-muted mt-xs" id="name-sheet-error" role="alert"></p></div>'
      + (keep ? '<p class="text-xs"><button type="button" class="btn-link name-sheet__keep" id="name-sheet-keep">' + escHtml(keep === _aoName.google
          ? (en ? 'Keep your Google account name "' + keep + '" (shown publicly)' : 'Google アカウントの名前「' + keep + '」のままにする（サイトに公開されます）')
          : (en ? 'Keep the present name "' + keep + '"' : '今の名前「' + keep + '」のままにする')) + '</button></p>' : '')
      + '<p class="text-xs text-muted">' + (en ? 'You can change it later in your profile.' : 'あとからプロフィールで変えられます。') + '</p>'
      + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" id="name-sheet-later">' + (en ? 'Later' : 'あとで') + '</button>'
      + '<button type="button" class="btn btn--primary btn--sm" id="name-sheet-save">' + (en ? 'Save' : '保存') + '</button></div>';
    var input = dlg.querySelector('#name-sheet-input'), err = dlg.querySelector('#name-sheet-error'), saveBtn = dlg.querySelector('#name-sheet-save');
    function done(name) {
      var u = window._currentUser;
      _aoName.needed = false; _aoName.current = name;
      if (u) { window._profileCache = window._profileCache || {}; window._profileCache[u.id] = name; }
      dlg.close();
      showToast(en ? 'Saved your display name' : '表示名を保存しました');
      // a plant page on screen: its records are drawn again with the chosen name
      var oc = document.querySelector('#origins-container[data-records-for]');
      if (oc && typeof renderOrigins === 'function') renderOrigins(oc.getAttribute('data-records-for'));
      if (after) setTimeout(after, 200);
    }
    function markChosen() {
      var sb = window._supabaseClient;
      return sb && sb.auth && sb.auth.updateUser ? sb.auth.updateUser({ data: { ao_name_set: true } }).then(function (r) {
        if (r && r.data && r.data.user) window._currentUser = r.data.user;
      }, function () {}) : Promise.resolve();
    }
    saveBtn.addEventListener('click', function () {
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (!name) { err.textContent = en ? 'Enter a name.' : '名前を入れてください。'; input.focus(); return; }
      var sb = window._supabaseClient;
      if (!sb) return;
      saveBtn.disabled = true;
      // every field but the name is sent empty (null keeps what the profile has)
      sb.rpc('upsert_profile', { p_display_name: name, p_bio: null, p_sns_instagram: null, p_sns_twitter: null, p_avatar_url: null, p_username: null }).then(function (res) {
        if (res.error || (res.data && res.data.success === false)) {
          saveBtn.disabled = false;
          err.textContent = en ? 'Could not save. Please try again.' : '保存できませんでした。もう一度お試しください。';
          return;
        }
        markChosen().then(function () { done(name); });
      }, function () { saveBtn.disabled = false; err.textContent = en ? 'Could not save. Please try again.' : '保存できませんでした。もう一度お試しください。'; });
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveBtn.click(); } });
    var keepBtn = dlg.querySelector('#name-sheet-keep');
    if (keepBtn) keepBtn.addEventListener('click', function () { keepBtn.disabled = true; markChosen().then(function () { done(keep); }); });
    dlg.querySelector('#name-sheet-later').addEventListener('click', function () { try { sessionStorage.setItem('ao_name_later', '1'); } catch (e) {} dlg.close();
      // something was waiting for the name (株を追加, a post): say so, with the way on (12-27: nothing was said)
      if (after) showToast(en ? 'Choose a name to go on. Nothing has been posted.' : '名前を決めると、続きができます。まだ何も投稿していません', false, { sticky: true, action: { label: en ? 'Choose a name' : '名前を決める', fn: function () { aoNameSheet(after); } } });
    });
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    setTimeout(function () { input.focus(); }, 50);
  }
  window.aoNameChosen = function (name) {
    var u = window._currentUser, sb = window._supabaseClient;
    if (!u || !name) return;
    _aoName = { checked: u.id, needed: false, current: name, google: _aoName.google };
    window._profileCache = window._profileCache || {}; window._profileCache[u.id] = name;
    if (sb && sb.auth && sb.auth.updateUser) sb.auth.updateUser({ data: { ao_name_set: true } }).then(function (r) { if (r && r.data && r.data.user) window._currentUser = r.data.user; }, function () {});
  };
  // after a login, and once per visit for someone already logged in
  window.aoAskNameIfNeeded = function (after) {
    var later = false;
    try { later = !after && sessionStorage.getItem('ao_name_later') === '1'; } catch (e) {}
    aoCheckName(function (needed) { if (needed && !later) aoNameSheet(after); else if (after) after(); });
  };
  // a post about to be sent: true when the name has to be chosen first (the sheet is then open)
  window.aoNameGate = function (after) {
    if (!window._currentUser || !_aoName.needed || _aoName.checked !== window._currentUser.id) return false;
    aoNameSheet(after || function () { showToast(window.currentLang === 'en' ? 'Now send it again.' : 'もう一度「送信」を押してください'); });
    return true;
  };

  window.requireLogin = function(intent) {
    if (window._currentUser) { if (window.aoNameGate(function () { if (intent) resumeLoginIntent(Object.assign({ t: Date.now() }, intent)); })) return false; return true; }
    var su = storedUser();
    if (su) { window._currentUser = su; if (typeof updateLoginUI === 'function') updateLoginUI(); return true; }
    var dlg = document.getElementById('login-sheet');
    if (!dlg || typeof dlg.showModal !== 'function') { startLoginWithIntent(intent); return false; }
    if (!dlg._wired) {
      dlg._wired = true;
      document.getElementById('login-sheet-cancel').addEventListener('click', function() { dlg.close(); });
      document.getElementById('login-sheet-go').addEventListener('click', function() { dlg.close(); startLoginWithIntent(dlg._intent); });
      document.getElementById('login-sheet-copy').addEventListener('click', function() {
        var url = resumeUrl(dlg._intent);
        aoCopyText(url, function() { showToast('リンクをコピーしました'); }, 'このリンクをコピーしてください');
      });
      dlg.addEventListener('click', function(e) { if (e.target === dlg) dlg.close(); });
    }
    var inApp = IN_APP_UA.test(navigator.userAgent || '');
    var android = /Android/i.test(navigator.userAgent || '');
    // a login started here in the last 15 minutes that never came back: it finished in another browser (an app's
    // browser handing Google to Safari) or this one could not keep it (a closed private tab). Say so instead of
    // sending the person round the same loop (11-28, iPhone)
    var started = 0;
    started = +aoStore.getItem('login_started_at') || 0;
    var again = started && Date.now() - started < 15 * 60000;
    var againEl = document.getElementById('login-sheet-again');
    if (againEl) againEl.classList.toggle('d-none', !again || inApp);
    document.getElementById('login-sheet-text').classList.toggle('d-none', !!again && !inApp);
    if (again && typeof gtag === 'function') gtag('event', 'login_gate_again', { in_app: inApp ? 1 : 0 });
    document.getElementById('login-sheet-inapp').classList.toggle('d-none', !inApp);
    document.getElementById('login-sheet-copy').classList.toggle('d-none', !inApp && !again);
    document.getElementById('login-sheet-go').classList.toggle('d-none', inApp);
    // Android: open the same action in Chrome directly (intent://); iPhone: copy the link and open it in Safari
    var chromeBtn = document.getElementById('login-sheet-chrome');
    if (chromeBtn) {
      chromeBtn.classList.toggle('d-none', !(inApp && android));
      var ru = resumeUrl(intent || {});
      // LINE opens an address with openExternalBrowser=1 in the phone's own browser, iPhone too (LINE's own rule)
      var line = /\bLine\//.test(navigator.userAgent || '');
      if (line) {
        chromeBtn.classList.remove('d-none');
        var inNote = document.getElementById('login-sheet-inapp');
        if (inNote) inNote.textContent = window.currentLang === 'en' ? 'Google login does not work inside LINE. Press "Open in browser" below.' : 'LINE の中では Google のログインが使えません。下の「ブラウザで開く」を押してください。';
      }
      chromeBtn.textContent = line ? (window.currentLang === 'en' ? 'Open in browser' : 'ブラウザで開く') : (window.currentLang === 'en' ? 'Open in Chrome' : 'Chrome で開く');
      if (line) { var lu = new URL(ru); lu.searchParams.set('openExternalBrowser', '1'); chromeBtn.href = lu.toString(); }
      else chromeBtn.href = 'intent://' + ru.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end';
    }
    dlg._intent = intent || {};
    dlg.showModal();
    if (typeof gtag === 'function') gtag('event', 'login_gate', { action: (intent && intent.a) || 'other', in_app: inApp ? 1 : 0 });
    return false;
  };
  // the page link plus what the person was doing (?do=photo|record|seedling|new|mypost&k=<entry>)
  function resumeUrl(intent) {
    intent = intent || {};
    var doMap = { photo: 'photo', record: 'record', individual: 'new', mypost: 'mypost', 'plant-add': 'plant', contribute: intent.type === 'seedling' ? 'seedling' : 'new' };
    var u = new URL(window.location.href);
    ['do', 'k', 'seed', 'openExternalBrowser'].forEach(function (n) { u.searchParams.delete(n); });
    if (doMap[intent.a]) u.searchParams.set('do', doMap[intent.a]);
    if (intent.k) u.searchParams.set('k', intent.k);
    else if (intent.parent) u.searchParams.set('k', intent.parent);
    // 株を追加 (12-27: the link was only the page's, so the name chosen before the login was lost)
    else if (intent.a === 'plant-add' && (intent.name || intent.q)) u.searchParams.set('k', intent.name || intent.q);
    if (intent.a === 'plant-add' && intent.seed) u.searchParams.set('seed', '1');
    return u.toString();
  }
  window.resumeLoginIntentPublic = function(ri) { resumeLoginIntent(Object.assign({ t: Date.now() }, ri)); };
  // after the login: wait for the page to draw, then reopen the action
  function resumeLoginIntent(ri) {
    // the posting form loads only when posting starts (post-lazy.js, 12-08): every way back into it waits for it
    if (window.aoPost && !window.aoPost.ready() && ri.a !== 'mypost' && ri.a !== 'plant-add') {
      var again = function () { resumeLoginIntent(ri); };
      window.aoPost.load().then(again, function () {});
      return;
    }
    var tries = 0;
    function entryReady() {
      var h1 = document.querySelector('#page-cultivar h1');
      return h1 && (!ri.k || h1Key(h1) === ri.k);
    }
    (function step() {
      tries++;
      if (ri.a === 'mypost') {
        if (typeof navigateTo === 'function') navigateTo('mypost', {}, true);
        return;
      }
      // 株を追加 (the new look, owner 12-20: ＋投稿, a 実生 way in, 「＋ 株を追加」) before the login: it opens again, on the
      // same name or on 自分の実生. The new look and its files come with the sign-in (plants.js reads it): wait for them
      if (ri.a === 'plant-add') {
        var reg = window.aoPlantRegister;
        if (!(reg && reg.wanted && reg.wanted())) {
          if (tries < 40) { setTimeout(step, 250); return; }
          if (typeof window.aoOpenPhotoPick === 'function') window.aoOpenPhotoPick();
          return;
        }
        reg.open({ q: ri.q || '', seed: !!ri.seed, mother: ri.mother || '', name: ri.name || '' });
        showToast(window.currentLang === 'en' ? 'Signed in. Add your plant.' : (ri.seed ? 'ログインしました。自分の実生を追加できます' : 'ログインしました。株を追加できます'));
        return;
      }
      if (ri.a === 'photo-pick') {
        // ＋投稿 → 写真を追加 before the login: the name chooser opens again (12-01)
        if (typeof window.aoOpenPhotoPick === 'function') window.aoOpenPhotoPick();
        showToast('ログインしました。写真を載せる名前を選んでください');
        return;
      }
      if (ri.a === 'record' || ri.a === 'photo') {
        if (!entryReady()) { if (tries < 40) setTimeout(step, 250); return; }
        if (ri.a === 'record') {
          var rb = document.getElementById('detail-add-record-btn');
          if (rb) rb.click();
          showToast('ログインしました。続きを書けます');
        } else {
          // the file picker only opens from a tap, so the notice carries the button
          showToast('ログインしました', false, { sticky: true, action: { label: '写真を選ぶ', fn: function() { var pb = document.getElementById('detail-add-photo-btn'); if (pb) pb.click(); } } });
        }
      } else if (ri.a === 'named') {
        if (typeof window.aoOpenNamed === 'function') window.aoOpenNamed(ri.target || {});
        showToast('ログインしました。続きを入れてください');
      } else if (ri.a === 'individual' && ri.target) {
        if (typeof navigateTo === 'function') navigateTo('contribute', { individual: true }, true);
        if (typeof window.setIndividualMode === 'function') window.setIndividualMode(ri.target);
        showToast('ログインしました。続きを入れてください');
      } else if (ri.a === 'contribute') {
        if (!document.getElementById('page-contribute') || document.getElementById('page-contribute').style.display === 'none') {
          if (tries < 2 && typeof navigateTo === 'function') navigateTo('contribute', {}, true);
        }
        var restored = typeof window.restoreContributeDraft === 'function' && window.restoreContributeDraft();
        if (!restored) {
          if (ri.type === 'seedling') {
            var sr = document.querySelector('#page-contribute input[name="cultivar-type"][value="seedling"]');
            if (sr) { sr.checked = true; sr.dispatchEvent(new Event('change')); }
          }
          if (ri.parent) {
            var mi = document.querySelector('#seedling-formula-inputs input');
            if (mi) { mi.value = ri.parent; mi.dispatchEvent(new Event('input', { bubbles: true })); }
          }
        }
        showToast(restored ? 'ログインしました。入力は残っています' : 'ログインしました');
      }
    })();
  }

  // Header auth button (login/logout)
  var headerAuthBtn = document.getElementById('header-auth-btn');
  if (headerAuthBtn && supabase) {
    headerAuthBtn.addEventListener('click', function() {
      if (window._currentUser) {
        aoSignOut();
      } else {
        startGoogleLogin();
      }
    });
  }

  // Mobile nav auth link: delegate to header auth button
  var navAuth = document.getElementById('nav-auth');
  if (navAuth && headerAuthBtn) {
    navAuth.addEventListener('click', function(e) {
      e.preventDefault();
      headerAuthBtn.click();
      var mobileNav = document.getElementById('mobileNav');
      if (mobileNav) mobileNav.classList.remove('open');
    });
  }

  // Navigate to cultivar detail with pre-fetched DB data
  window.navigateToCultivarById = function(id, genus, displayName) {
    var sb = window._supabaseClient;
    if (!sb) return;
    sb.from('cultivars').select('*').eq('id', id).limit(1).then(function(res) {
      var row = res.data && res.data[0];
      if (row) {
        var key = row.cultivar_name;
        var entry = { origins: row.origins || [], _type: row.type, _userId: row.user_id, _created_at: row.created_at, _id: row.id };
        // Extract formula from origins
        (row.origins || []).forEach(function(o) {
          if (o && o._type === 'formula' && o.formula) entry.formula = o.formula;
        });
        // Set poster name
        if (row.user_id && window._profileCache && window._profileCache[row.user_id]) {
          entry._posterName = window._profileCache[row.user_id];
        }
        cultivarData[key] = entry;
        // Also store under display name for lookup
        var dispKey = key.replace(' [Seedling]', '');
        if (dispKey !== key) cultivarData[dispKey] = entry;
      }
      var st0 = history.state || {}; st0._scrollY = window.scrollY; st0._anchor = aoScrollAnchor(); history.replaceState(st0, '');
      if (_aoHereKey) delete _aoLeft[_aoHereKey];
      _aoHereKey = aoEntryKey();
      history.pushState({ page: 'cultivar', genus: genus.toLowerCase(), cultivar: genus + ' ' + displayName, _k: _aoHereKey }, '', _basePath + entryPathOf(genus + ' ' + displayName) + '/');
      navigateTo('cultivar', { genus: genus.toLowerCase(), cultivar: genus + ' ' + displayName }, false);
    });
  };

  // Add cultivar to both Supabase and localStorage
  // Returns a Promise that resolves on success, rejects on DB error
  window.addUserCultivar = function(fullName, entry, meta) {
    if (supabase) {
      var isSeedling = meta.type === 'seedling';
      var originsData = JSON.parse(JSON.stringify(entry.origins || []));
      if (entry.formula) {
        originsData.push({ _type: 'formula', formula: entry.formula });
      }

      var insertPromise = getUserIp().then(function(userIp) {
        return supabase.rpc('insert_with_edit_key_hash', {
          p_genus: meta.genus,
          p_cultivar_name: fullName,
          p_type: meta.type || 'Hybrid',
          p_origins: originsData,
          p_ai_status: meta.type === 'clone' ? null : 'completed',
          p_created_ip: userIp,
          p_is_private: !!meta.is_private,
          p_meta: meta.meta || null
        });
      });

      return insertPromise.then(function(res) {
        if (res.error) {
          throw new Error(res.error.message);
        }
        // RPC returns {success, id} in res.data
        var rpcResult = res.data;
        if (rpcResult && !rpcResult.success) {
          throw new Error(rpcResult.error || 'Insert failed');
        }
        // Save to localStorage only after successful DB insert
        var saved = {};
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) {}
        saved[fullName] = { entry: entry, meta: meta };
        safeLSSet(STORAGE_KEY, JSON.stringify(saved));
        // the AI looks a new name up once by itself, on the server (post-check → research-origin, owner 12-22); the
        // browser starts nothing. Read the entry again a few times, so the record shows without a reload
        if (rpcResult && rpcResult.id && !isSeedling && !meta.is_private) watchNewEntry(rpcResult.id, fullName);
        return rpcResult;
      });
    } else {
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) {}
      saved[fullName] = { entry: entry, meta: meta };
      safeLSSet(STORAGE_KEY, JSON.stringify(saved));
      return Promise.resolve();
    }
  };

  // ========== AI Research Functions ==========

  // a name just registered: the research starts within seconds and takes a minute or two
  function watchNewEntry(cultivarId, cultivarName) {
    [15, 60, 120, 200].forEach(function(s) { setTimeout(function() { if (!document.hidden) refreshCultivarFromDB(cultivarId, cultivarName); }, s * 1000); });
  }

  // Refresh a single cultivar from Supabase after AI completes
  function refreshCultivarFromDB(cultivarId, cultivarName) {
    if (!supabase) return;
    supabase.from('cultivars').select('*').eq('id', cultivarId).single()
    .then(function(res) {
      if (res.error || !res.data) return;
      var d = res.data;
      if (cultivarData[d.cultivar_name]) cultivarData[d.cultivar_name]._aiStatus = d.ai_status || null;
      if (d.ai_status !== 'completed' || !(d.origins && d.origins.length > 0)) {
        if (d.ai_status !== 'researching' && d.ai_status !== 'pending') updateCultivarRowUI(d.cultivar_name, d.origins || []);
        return;
      }
      if (d.ai_status === 'completed' && d.origins && d.origins.length > 0) {
        // Update cultivarData in memory
        if (cultivarData[d.cultivar_name]) {
          cultivarData[d.cultivar_name].origins = d.origins;
        }
        // Update the DOM - find the cultivar row and update trust bar + badge
        updateCultivarRowUI(d.cultivar_name, d.origins);
        // Update localStorage
        try {
          var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
          if (saved[d.cultivar_name]) {
            saved[d.cultivar_name].entry.origins = d.origins;
            safeLSSet(STORAGE_KEY, JSON.stringify(saved));
          }
        } catch(e) {}
      }
    });
  }

  // Update the cultivar data + row UI after AI research completes
  function updateCultivarRowUI(cultivarName, origins) {
    // Update in-memory data store
    if (cultivarData[cultivarName]) {
      cultivarData[cultivarName].origins = origins;
    }
    // Re-render the genus page to reflect changes
    Object.keys(_genusItems).forEach(function(slug) {
      var items = _genusItems[slug];
      for (var i = 0; i < items.length; i++) {
        if (items[i].fullName === cultivarName) {
          items[i].entry.origins = origins;
          var genusEl = document.getElementById('genus-' + slug);
          if (genusEl) paginateGenus(genusEl);
          break;
        }
      }
    });
    // Also update detail page if it's open
    if (_currentPageId === 'cultivar') {
      var detailH1 = document.querySelector('#page-cultivar h1');
      if (detailH1 && h1Key(detailH1).trim() === cultivarName.replace(' [Seedling]', '')) {
        updateCultivarDetail(cultivarName, null);
      }
    }
  }

  // Poll for pending AI research on page load
  // Uses a single consolidated timer to avoid memory leaks from multiple setIntervals
  var _aiPollTimer = null;
  var _aiPollIds = {}; // { cultivar_id: cultivar_name }

  function pollPendingAIResearch() {
    if (!supabase) return;
    supabase.from('cultivars').select('id, cultivar_name, ai_status')
      .in('ai_status', ['pending', 'researching'])
    .then(function(res) {
      if (res.error || !res.data || res.data.length === 0) return;
      res.data.forEach(function(c) {
        // Add pulse animation to pending cultivars
        var rows = document.querySelectorAll('.cultivar-row');
        for (var i = 0; i < rows.length; i++) {
          var nameEl = rows[i].querySelector('.cultivar-row__name');
          if (nameEl && nameEl.textContent === c.cultivar_name) {
            rows[i].classList.add('ai-researching');
            break;
          }
        }
        _aiPollIds[c.id] = c.cultivar_name;
      });
      // Start single consolidated polling timer
      if (Object.keys(_aiPollIds).length > 0 && !_aiPollTimer) {
        _aiPollTimer = setInterval(_aiPollTick, 5000);
      }
    });
  }

  function _aiPollTick() {
    var ids = Object.keys(_aiPollIds);
    if (ids.length === 0) {
      clearInterval(_aiPollTimer);
      _aiPollTimer = null;
      return;
    }
    supabase.from('cultivars').select('id, cultivar_name, ai_status')
      .in('id', ids)
    .then(function(res) {
      if (res.error || !res.data) return;
      res.data.forEach(function(row) {
        if (row.ai_status === 'completed' || row.ai_status === 'failed') {
          delete _aiPollIds[row.id];
          refreshCultivarFromDB(row.id, row.cultivar_name);
        }
      });
      // Stop timer if no more pending
      if (Object.keys(_aiPollIds).length === 0) {
        clearInterval(_aiPollTimer);
        _aiPollTimer = null;
      }
    });
  }

  // Cleanup on page unload
  window.addEventListener('beforeunload', function() {
    if (_aiPollTimer) { clearInterval(_aiPollTimer); _aiPollTimer = null; }
  });
  // Pause AI polling when tab is hidden, resume when visible
  document.addEventListener('visibilitychange', function() {
    if (document.hidden) {
      if (_aiPollTimer) { clearInterval(_aiPollTimer); _aiPollTimer = null; }
    } else if (Object.keys(_aiPollIds).length > 0 && !_aiPollTimer) {
      _aiPollTimer = setInterval(_aiPollTick, 5000);
    }
  });

  // Which genera have seedling tabs (exposed globally for contribute form)
  var SEEDLING_GENERA = []; // Populated dynamically from genera table
  psExport('SEEDLING_GENERA', SEEDLING_GENERA);

  // Per-genus data store: { genusSlug: [{ fullName, entry, meta }, ...] }
  var _genusItems = {};
  psExport('_genusItems', _genusItems);

  // Store cultivar data without creating DOM elements
  // false for a name to keep out of the lists (wireframe/js/record-gate.js); true for every name while the switch is off
  function aoListed(rec) { return !(window.RecordGate && window.RecordGate.listed) || window.RecordGate.listed(rec); }
  window.aoListed = aoListed;
  function addCultivarRow(fullName, entry, meta) {
    if (cultivarData[fullName]) return;
    entry._type = meta.type;
    entry._created_at = meta.created_at || '';
    if (meta.is_private) entry._isPrivate = true;
    entry._userId = meta.user_id || null;
    entry._aiStatus = meta.ai_status || null;
    if (meta.id) entry._id = meta.id;
    if (meta.user_id && window._profileCache && window._profileCache[meta.user_id]) {
      entry._posterName = window._profileCache[meta.user_id];
    }
    if (entry.formula && entry.formula.creatorName) {
      entry._creatorName = entry.formula.creatorName;
    } else if (entry.origins) {
      for (var i = 0; i < entry.origins.length; i++) {
        if (entry.origins[i]._type === 'formula' && entry.origins[i].formula && entry.origins[i].formula.creatorName) {
          entry._creatorName = entry.origins[i].formula.creatorName;
          break;
        }
      }
    }
    cultivarData[fullName] = entry;
    // 12-19 opening-day switch (RecordGate.listed, record-gate.js): a new name waiting for its kind opens by its
    // address (cultivarData) but is not in the genus lists, their counts and search (_genusItems)
    if (!aoListed(entry)) return;

    // Add to per-genus data store
    var slug = meta.genus.toLowerCase();
    if (!_genusItems[slug]) _genusItems[slug] = [];
    _genusItems[slug].push({ fullName: fullName, entry: entry, meta: meta });
  }

  // Build HTML for a single cultivar row (pure function, no DOM mutation)
  psExport('buildRowHtml', buildRowHtml);
  function buildRowHtml(fullName, entry, meta) {
    var isSeedling = meta.type === 'seedling';
    var seedlingAccess = isSeedling ? canAccessSeedling(entry) : 'full';
    var locked = isSeedling && seedlingAccess === 'locked';
    var cls = 'cultivar-row' + (locked ? ' cultivar-row--locked' : '');
    var bi = getBadgeInfo(meta.type, fullName);
    var hasDesc = entry.origins.length > 0 && entry.origins[0].trust > 0;
    // Record state: ok (trust shown) / unrecorded (gate failed) / researching / none. Drafts are not counted.
    var recState = isSeedling ? 'ok' : recordStateOf(fullName, entry, meta);
    var originCount = window.RecordGate ? window.RecordGate.visibleCount({ origins: entry.origins }) : (hasDesc ? entry.origins.length : 0);
    if (recState !== 'ok') hasDesc = false;
    // a % only for a record that cites something; a contributor's own record says so instead
    var o0 = entry.origins && entry.origins[0];
    var cited = !!o0 && (o0.source_type === 'ipni_powo' || (o0.sources || []).some(function(x) { return x && x.url; }) || !!o0.source_url);
    var byUser = hasDesc && !cited;
    if (byUser) hasDesc = false;
    var trustPct = hasDesc ? entry.origins[0].trust : 0;
    var displayName = isSeedling ? fullName.replace(' [Seedling]', '') : fullName;

    // 12-14: a real <a href> (Ctrl/⌘-click and a long press open it in a new tab); a plain tap still moves inside the
    // page through the data-nav handler. A seedling row that carries the poster's own link stays a div with
    // role=link (an <a> inside an <a> is invalid HTML); its name is then the link that opens in a new tab.
    var hasPosterLink = isSeedling && !locked && !!(entry._userId && entry._posterName);
    var rowHref = locked ? '' : _basePath + entryPathOf(fullName) + '/';
    var rowTag = (locked || hasPosterLink) ? 'div' : 'a';
    var h = '<' + rowTag + ' class="' + cls + '"' + (rowTag === 'a' ? ' href="' + escHtml(rowHref) + '" data-nav="cultivar"' : (locked ? '' : ' data-nav="cultivar" role="link" tabindex="0"')) + ' data-genus="' + meta.genus.toLowerCase() + '" data-type="' + meta.type + '"' + (meta.created_at ? ' data-created="' + meta.created_at + '"' : '') + '>';
    var thumbKey = isSeedling ? displayName : displayName;
    var thumbPath = _thumbMap[thumbKey];
    var thumbContent = thumbPath
      ? '<img data-src="' + (window.galleryImg ? window.galleryImg(thumbPath, 480) : (window._SUPABASE_URL || '') + '/storage/v1/object/public/gallery-images/' + thumbPath) + '" class="thumb-img" alt="' + escHtml(displayName) + '" width="60" height="60" decoding="async">'
      : '<span class="thumb-mono" aria-hidden="true">' + escHtml((displayName.split(' ').slice(1).join(' ').replace(/[^A-Za-z]/g, '').charAt(0) || displayName.charAt(0)).toLowerCase()) + '</span>';
    // Named entries use the shared list line (archive.js entryParts): name / kind · person · year · country, one state
    var parts = (!isSeedling && window.entryParts) ? window.entryParts(fullName, entry, meta.type) : null;
    if (parts) {
      var nInd0 = 0;
      if (meta.type === 'species' && entry._id) Object.keys(cultivarData).forEach(function(k) { if (cultivarData[k]._selectedFrom === entry._id) nInd0++; });
      h += '<div class="cultivar-row__thumb' + (thumbPath ? '' : ' entry__thumb--empty') + '">' + (thumbPath ? thumbContent : '') + '</div>';
      var shown = window.EntryMeta ? window.EntryMeta.name({ cultivar_name: displayName, type: meta.type, origins: entry.origins || [], species_qualifier: entry._qualifier }) : displayName;
      h += '<div class="cultivar-row__info"><div class="cultivar-row__name entry__name" data-key="' + escHtml(fullName) + '">' + sciNameHtml(shown)
        + ((entry._isPrivate || meta.is_private) ? ' <span class="badge badge--private">' + t('private_badge') + '</span>' : '') + '</div>'
        + '<div class="entry__sub">' + parts.sub + (nInd0 ? ' · ' + escHtml(t('individuals_count').replace('{n}', nInd0)) : '') + parts.state + '</div></div>'
        + '</' + rowTag + '>';
      return h;
    }
    h += '<div class="cultivar-row__thumb' + (locked ? ' seedling-thumb--locked' : '') + '">' + thumbContent + '</div>';
    h += '<div class="cultivar-row__info">';
    h += '<div class="cultivar-row__name" data-key="' + escHtml(fullName) + '">' + (rowTag === 'div' && rowHref ? '<a class="cultivar-row__link" href="' + escHtml(rowHref) + '">' + sciNameHtml(displayName) + '</a>' : sciNameHtml(displayName)) + '</div>';
    h += '<div class="cultivar-row__meta">';
    if (!isSeedling) h += '<span>' + t('origin_prefix') + originCount + t('origin_count_suffix') + '</span>';
    h += '<span class="badge ' + bi.cls + '">' + bi.txt + '</span>';
    if (entry._isPrivate || meta.is_private) h += '<span class="badge badge--private">' + t('private_badge') + '</span>';
    if (locked) h += '<span class="badge badge--locked"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg></span>';
    if (!isSeedling) {
      // No separate "AI pending" badge: the state column carries it
      h += hasDesc
        ? '<div class="trust"><div class="trust__bar"><div class="trust__fill ' + getTrustClass(trustPct) + '" style="width:' + trustPct + '%"></div></div><span class="trust__label">' + trustPct + '%</span>' + (entry._verifiedAt ? '<span class="verified-mark" title="' + escHtml(t('verified_title')) + '">✓</span>' : '') + '</div>'
        : (byUser ? '<span class="mono cultivar-row__state">' + t('record_by_user') + '</span>' : '<span class="mono cultivar-row__state cultivar-row__state--' + recState + '">' + t('state_' + recState) + '</span>');
    }
    h += '</div>';
    if (!isSeedling && window.entryCiteLine) {
      var _cite = window.entryCiteLine(fullName, entry, meta.type);
      if (_cite) h += '<div class="cultivar-row__cite">' + _cite + '</div>';
    }
    // Species row: how many individuals hang off it (they are listed on the species page)
    if (meta.type === 'species' && entry._id) {
      var nInd = 0;
      Object.keys(cultivarData).forEach(function(k) { if (cultivarData[k]._selectedFrom === entry._id) nInd++; });
      if (nInd) h += '<div class="cultivar-row__individuals mono">' + t('individuals_count').replace('{n}', nInd) + '</div>';
    }
    // Seedling names already are the cross, so the formula line would repeat it
    if (entry.formula && !locked && !isSeedling) {
      h += '<div class="text-sm text-muted mt-sm"><span class="formula-parent formula-parent--sm">' + escHtml(entry.formula.parentA) + '</span><span class="formula-operator formula-operator--sm">&times;</span><span class="formula-parent formula-parent--sm">' + escHtml(entry.formula.parentB) + '</span></div>';
    }
    if (isSeedling && entry._creatorName && !locked) {
      h += '<div class="text-xs text-muted mt-xs">' + t('creator_label') + escHtml(entry._creatorName) + '</div>';
    }
    if (isSeedling && entry._userId && entry._posterName && !locked) {
      h += '<div class="text-xs mt-xs"><a href="' + _basePath + 'profile/' + escHtml(entry._userId) + '" class="poster-link" data-nav="profile" data-userid="' + escHtml(entry._userId) + '"><span class="mono">投稿</span> ' + escHtml(entry._posterName) + '</a></div>';
    }
    h += '</div></' + rowTag + '>';
    return h;
  }

  // Update genus card counts and pagination
  function refreshGenusUI() {
    (window._generaData || []).forEach(function(gObj) {
      var g = gObj.slug;
      var el = document.getElementById('genus-' + g);
      if (el) paginateGenus(el, 1);
      var card = document.querySelector('.genus-card[data-genus="' + g + '"]');
      if (card) {
        var countEl = card.querySelector('.genus-card__count');
        if (countEl) {
          // genus cards count recorded entries only (BOARD gate)
          var total = (_genusItems[g] || []).filter(function(it) { return it.meta.type !== 'seedling' && recordStateOf(it.fullName, it.entry, it.meta) === 'ok'; }).length;
          countEl.textContent = total + (currentLang === 'en' ? ' Cultivars' : ' 品種');
        }
      }
      // Populate genus stats summary
      refreshGenusStats(g);
    });
  }

  function refreshGenusStats(slug) {
    var statsEl = document.getElementById('genus-stats-' + slug);
    if (!statsEl) return;
    // same count as the top page: 収録 = recorded entries, no seedlings (individuals count since 11-25)
    var items = (_genusItems[slug] || []).filter(function(it) { return it.meta.type !== 'seedling' && recordStateOf(it.fullName, it.entry, it.meta) === 'ok'; });
    if (items.length === 0) { statsEl.style.display = 'none'; return; }
    var short = (_genusItems[slug] || []).filter(function(it) { return it.meta.type !== 'seedling' && recordStateOf(it.fullName, it.entry, it.meta) === 'unrecorded'; }).length;

    var speciesCount = 0, hybridCount = 0, cloneCount = 0, undescribedCount = 0, synonymCount = 0, unknownCount = 0;
    items.forEach(function(it) {
      var t = it.meta.type || '';
      // a synonym is listed under its own name but is not one more species (board 16 T1)
      if (t === 'species' && it.entry && (it.entry._tags || []).indexOf('synonym') !== -1) { synonymCount++; return; }
      // sp. / aff. / unresolved names are listed, but not counted as species (board 15 T8)
      if (t === 'species' && window.entryUndescribed && window.entryUndescribed(it.fullName, it.entry, 'species')) undescribedCount++;
      else if (t === 'species') speciesCount++;
      else {
        // the two parts of the kind (11-25): Hybrid / 不明 by origin, and every Clone besides
        var par = window.EntryMeta ? window.EntryMeta.parentage({ type: t, tags: (it.entry && it.entry._tags) || [] }) : (t === 'hybrid' ? 'hybrid' : 'unknown');
        if (par === 'hybrid') hybridCount++; else if (par === 'unknown') unknownCount++;
        if (t === 'clone') cloneCount++;
      }
    });

    var chipsEl = statsEl.querySelector('.genus-stats__chips');
    if (chipsEl) {
      var en = currentLang === 'en';
      // one line: 収録 45 件 · 原種 27 · Hybrid 7 · 不明 4 · Clone 8 · 記録不足 1 (Clone overlaps the others)
      var html = '<span class="genus-stat-chip">' + (en ? 'Recorded ' : '収録 ') + '<b>' + items.length + '</b>' + (en ? '' : ' 件') + '</span>';
      if (speciesCount > 0) html += '<span class="genus-stat-chip">' + (en ? 'Species ' : '原種 ') + speciesCount + '</span>';
      if (undescribedCount > 0) html += '<span class="genus-stat-chip">' + (en ? 'Undescribed ' : '未記載 ') + undescribedCount + '</span>';
      if (synonymCount > 0) html += '<span class="genus-stat-chip">' + (en ? 'Synonyms ' : '異名 ') + synonymCount + '</span>';
      if (hybridCount > 0) html += '<span class="genus-stat-chip">Hybrid ' + hybridCount + '</span>';
      if (unknownCount > 0) html += '<span class="genus-stat-chip">' + (en ? 'Unknown origin ' : '不明 ') + unknownCount + '</span>';
      if (cloneCount > 0) html += '<span class="genus-stat-chip">Clone ' + cloneCount + '</span>';
      if (short > 0) html += '<span class="genus-stat-chip">' + (en ? 'Short of a record ' : '記録不足 ') + short + '</span>';
      chipsEl.innerHTML = html;
    }
    statsEl.style.display = '';
  }

  // 12-14: the stats line (収録 · 原種 · … / Recorded · Species · …) and the genus card counts are drawn once;
  // a switch of language draws them again, so a page opened in English and switched to 日本語 does not keep the English line
  document.addEventListener('ao:lang', function() {
    aoGenusOrigin();
    (window._generaData || []).forEach(function(gObj) {
      var g = gObj.slug;
      var card = document.querySelector('.genus-card[data-genus="' + g + '"]');
      var countEl = card && card.querySelector('.genus-card__count');
      if (countEl && _genusItems[g]) {
        var total = _genusItems[g].filter(function(it) { return it.meta.type !== 'seedling' && recordStateOf(it.fullName, it.entry, it.meta) === 'ok'; }).length;
        countEl.textContent = total + (currentLang === 'en' ? ' Cultivars' : ' 品種');
      }
      try { refreshGenusStats(g); } catch (e) {}
    });
  });

  // Fetch genus counts from server and update top page cards
  function refreshGenusCountsFromServer() {
    if (!supabase) return;
    supabase.rpc('get_genus_counts').then(function(res) {
      if (res.error || !res.data) return;
      var counts = (typeof res.data === 'object' && !Array.isArray(res.data)) ? (res.data.counts || res.data) : {};
      (window._generaData || []).forEach(function(gObj) {
        var card = document.querySelector('.genus-card[data-genus="' + gObj.slug + '"]');
        if (!card) return;
        var countEl = card.querySelector('.genus-card__count');
        if (!countEl) return;
        // Match by genus name (capitalize first letter)
        var genusName = gObj.slug.charAt(0).toUpperCase() + gObj.slug.slice(1);
        var count = counts[genusName] || 0;
        countEl.textContent = count + (currentLang === 'en' ? ' Cultivars' : ' 品種');
      });
    });
  }

  // Populate "Recently Updated" on home page
  function refreshRecentlyUpdated() {
    var grid = document.getElementById('recently-updated-grid');
    if (!grid) return;

    if (supabase) {
      // the band's own shape while it loads (12-02), not the old cards' column
      if (!grid.querySelector('.nstrip')) grid.innerHTML = window.newStripWaitHtml ? window.newStripWaitHtml() : skeletonCards(5);
      var visibleNames = (window._generaData || []).map(function(g) { return g.name; });
      // 12-19 opening-day switch: with it on, the tags come too and a new name waiting for its kind is left out
      // (a few more rows are read so the band still has 12); off, the question is the one it always was
      var hideNew = !!(window.RecordGate && window.RecordGate.HIDE_UNCONFIRMED_NAMES);
      // "New entries" includes seedlings: the ledger is the record of the archive growing
      var recentQuery = supabase.from('cultivars')
        .select('id, cultivar_name, genus, type, origins, updated_at, created_at' + (hideNew ? ', tags' : ''))
        .eq('is_private', false);
      if (visibleNames.length > 0) recentQuery = recentQuery.in('genus', visibleNames);
      recentQuery = recentQuery
        // the newest names, as before
        .order('created_at', { ascending: false, nullsFirst: false })
        // names added together share one time (a batch of 10-02): the later id first, as in the list's 新着順
        .order('id', { ascending: false })
        .limit(hideNew ? 40 : 12);
      // 「最近更新された品種」 (owner, 12-08): the band also brings up plants that got a photo or an origin lately.
      // The newest photos come from here (photos of private entries are not readable); origins come from the
      // archive once it is in (archive.js aoRecentMoves)
      // (a photo the team took out of the 図鑑 is still readable by its owner and the admin: left out in each of these reads)
      var photoQuery = supabase.from('cultivar_images').select('cultivar_name, storage_path, created_at').is('off_archive_at', null)
        .order('created_at', { ascending: false }).limit(60);
      Promise.all([recentQuery, photoQuery.then(function(r) { return r; }, function() { return { data: null }; })])
        .then(function(both) {
          var res = both[0], photos = (both[1] && !both[1].error && both[1].data) || [];
          // a failed read is not an empty archive (12-08): say it could not be read, with a way to try again
          if (res.error || !res.data) { grid.innerHTML = bandFailHtml(); return; }
          if (hideNew) res = { data: res.data.filter(aoListed).slice(0, 12) };
          if (res.data.length === 0) { grid.innerHTML = bandEmptyHtml(); return; }
          window._aoBandPhotos = photos;
          renderRecentCards(grid, res.data, photos);
        }, function() { grid.innerHTML = bandFailHtml(); });
    } else {
      refreshRecentlyUpdatedFromMemory(grid);
    }
  }

  // Fallback: render from in-memory cultivarData
  function refreshRecentlyUpdatedFromMemory(grid) {
    var items = Object.keys(cultivarData).map(function(name) {
      var d = cultivarData[name];
      return { cultivar_name: name, updated_at: d._updated_at || d._created_at || '', type: d._type || '', origins: d.origins || [] };
    }).filter(function(item) {
      return item.type !== 'seedling' && aoListed(cultivarData[item.cultivar_name]);
    }).sort(function(a, b) {
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    }).slice(0, 5);

    // with no connection to the database there is nothing here only because it could not be read (12-08)
    if (items.length === 0) {
      grid.innerHTML = bandFailHtml();
      return;
    }
    renderRecentCards(grid, items);
  }

  // the band's words when it has nothing to show (12-08), in the reader's language even before the word list is in;
  // data-i18n swaps them when the language is switched
  function bandWord(key, jp, en) {
    var s = typeof t === 'function' ? t(key) : key;
    return s && s !== key ? s : (currentLang === 'en' ? en : jp);
  }
  function bandEmptyHtml() {
    return '<div class="text-center text-muted grid-full empty-state" data-i18n="band_empty">' + escHtml(bandWord('band_empty', 'まだ品種が登録されていません。', 'No plants yet.')) + '</div>';
  }
  function bandFailHtml() {
    return '<div class="text-center text-muted grid-full empty-state band-fail" role="status">'
      + '<span data-i18n="band_fail">' + escHtml(bandWord('band_fail', '読み込めませんでした。通信の状態を確かめて、もう一度お試しください。', 'Could not load. Check your connection and try again.')) + '</span> '
      + '<button type="button" class="btn btn--secondary btn--sm band-retry" data-i18n="band_retry">' + escHtml(bandWord('band_retry', 'もう一度読み込む', 'Try again')) + '</button></div>';
  }
  document.addEventListener('click', function(e) {
    var b = e.target.closest && e.target.closest('#recently-updated-grid .band-retry');
    if (!b) return;
    var grid = document.getElementById('recently-updated-grid');
    if (grid) grid.innerHTML = window.newStripWaitHtml ? window.newStripWaitHtml() : skeletonCards(5);
    refreshRecentlyUpdated();
  });

  // Shared renderer for recently updated cards (with thumbnails)
  function renderRecentCards(grid, items, photos) {
    var baseUrl = window._SUPABASE_URL;
    var names = items.map(function(item) { return item.cultivar_name.replace(' [Seedling]', ''); });

    // Fetch thumbnails
    var thumbPromise;
    if (supabase && baseUrl) {
      // each plant's first photo in its page's order (photo-parts.js sort)
      thumbPromise = supabase.from('cultivar_images').select('cultivar_name, storage_path, part, created_at').in('cultivar_name', names).is('off_archive_at', null)
        .order('display_order', { ascending: true }).order('created_at', { ascending: false }).then(function(res) {
        var map = {};
        if (res.data) window.aoPhotoParts.sort(res.data).forEach(function(img) { if (!map[img.cultivar_name]) map[img.cultivar_name] = img.storage_path; });
        return map;
      });
    } else {
      thumbPromise = Promise.resolve({});
    }

    thumbPromise.then(function(thumbMap) {
      // the home's new plants: photo cards flowing slowly from left to right (12-02)
      if (window.renderNewStrip && grid.id === 'recently-updated-grid') {
        window.renderNewStrip(grid, items, thumbMap, photos || []);
        return;
      }
      // Archive layer renders these as a ledger table when present
      if (window.renderEntriesLedger && grid.id === 'recently-updated-grid') {
        window.renderEntriesLedger(grid, items, thumbMap, { showDate: true, max: 4 });
        return;
      }
      var html = '';
      items.forEach(function(item) {
        var name = item.cultivar_name;
        var displayName = name.replace(' [Seedling]', '');
        var genus = displayName.split(' ')[0];
        var type = item.type || '';
        var bi = getBadgeInfo(type, name);

        html += '<a class="card card--clickable" href="' + escHtml(_basePath + entryPathOf(name) + '/') + '" data-nav="cultivar" data-key="' + escHtml(name) + '">';

        // Thumbnail or fallback icon
        if (thumbMap[displayName] && baseUrl) {
          var url = window.galleryImg ? window.galleryImg(thumbMap[displayName], 480) : baseUrl + '/storage/v1/object/public/gallery-images/' + thumbMap[displayName];
          html += '<div class="card-img-container"><img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1 1%22/%3E" data-src="' + url + '" class="card-img-cover" alt="' + escHtml(displayName) + '" width="260" height="160" decoding="async"></div>';
        } else {
          html += '<div class="card-img-container recent-card__placeholder">';
          html += '<svg viewBox="0 0 80 60" width="80" height="60"><path d="M40 5C25 0 10 8 8 22C6 36 22 50 40 58C58 50 74 36 72 22C70 8 55 0 40 5Z" fill="#2D6A4F" opacity="0.3"/><path d="M40 5V58" stroke="#1B4332" stroke-width="1.5" fill="none" opacity="0.4"/></svg>';
          html += '</div>';
        }

        html += '<div class="p-sm">';
        html += '<div class="font-bold text-sm">' + escHtml(displayName) + '</div>';
        html += '<div class="text-xs text-muted">' + escHtml(genus) + ' <span class="badge ' + bi.cls + ' badge--inline">' + bi.txt + '</span></div>';
        html += '</div>';
        html += '</a>';
      });
      grid.innerHTML = html;
      if (typeof observeLazyImages === 'function') observeLazyImages(grid);
    });
  }

  // Seedling feed preview on homepage (blurred cards for non-subscribers)
  function refreshSeedlingPreview() {
    var section = document.getElementById('seedling-preview-section');
    var grid = document.getElementById('seedling-preview-grid');
    if (!section || !grid || !supabase) return;

    supabase.from('cultivars')
      .select('id, cultivar_name, genus, type, created_at, user_id, origins')
      .eq('type', 'seedling')
      .order('created_at', { ascending: false })
      .limit(6)
      .then(function(res) {
        if (res.error || !res.data || res.data.length === 0) return;

        section.style.display = '';
        var items = res.data;
        var names = items.map(function(item) { return item.cultivar_name.replace(' [Seedling]', ''); });
        var baseUrl = window._SUPABASE_URL;

        // Fetch thumbnails
        var thumbPromise = supabase.from('cultivar_images')
          .select('cultivar_name, storage_path, part, created_at')
          .in('cultivar_name', names).is('off_archive_at', null)
          .order('display_order', { ascending: true }).order('created_at', { ascending: false })
          .then(function(imgRes) {
            var map = {};
            if (imgRes.data) window.aoPhotoParts.sort(imgRes.data).forEach(function(img) { if (!map[img.cultivar_name]) map[img.cultivar_name] = img.storage_path; });
            return map;
          });

        thumbPromise.then(function(thumbMap) {
          if (window.renderEntriesLedger) { window.renderEntriesLedger(grid, items, thumbMap); return; }
          var html = '';
          items.forEach(function(item, idx) {
            var name = item.cultivar_name;
            var displayName = name.replace(' [Seedling]', '');
            var genus = displayName.split(' ')[0];

            html += '<a class="card card--clickable" href="' + escHtml(_basePath + entryPathOf(name) + '/') + '"';
            html += ' data-nav="cultivar" data-key="' + escHtml(name) + '"';
            html += '>';

            // Thumbnail (same card-img-container as recently updated for size consistency)
            if (thumbMap[displayName] && baseUrl) {
              var url = window.galleryImg ? window.galleryImg(thumbMap[displayName], 480) : baseUrl + '/storage/v1/object/public/gallery-images/' + thumbMap[displayName];
              html += '<div class="card-img-container"><img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1 1%22/%3E" data-src="' + url + '" class="card-img-cover" alt="' + escHtml(displayName) + '" width="260" height="160" decoding="async"></div>';
            } else {
              html += '<div class="card-img-container recent-card__placeholder">';
              html += '<svg viewBox="0 0 80 60" width="80" height="60"><path d="M40 5C25 0 10 8 8 22C6 36 22 50 40 58C58 50 74 36 72 22C70 8 55 0 40 5Z" fill="#2D6A4F" opacity="0.3"/><path d="M40 5V58" stroke="#1B4332" stroke-width="1.5" fill="none" opacity="0.4"/></svg>';
              html += '</div>';
            }

            html += '<div class="p-sm">';
            html += '<div class="font-bold text-sm">' + escHtml(displayName) + '</div>';
            html += '<div class="text-xs text-muted">' + escHtml(genus) + ' <span class="badge badge--seedling badge--inline">seedling</span></div>';
            html += '</div>';
            html += '</a>';
          });
          grid.innerHTML = html;
          if (typeof observeLazyImages === 'function') observeLazyImages(grid);
        });
      });
  }

  // Every row of a query, 1,000 at a time: the API answers at most 1,000 rows per request (supabase/config.toml
  // max_rows), so a plain select stops at the 1,000th entry and the rest never reach the lists or search.
  // makeQuery builds a fresh query sorted on a unique column; resolves { data, error } like a single select.
  function fetchAllRows(makeQuery, pageSize) {
    pageSize = pageSize || 1000;
    var all = [];
    function page(from) {
      return makeQuery().range(from, from + pageSize - 1).then(function(res) {
        if (res.error || !res.data) return { data: null, error: res.error || new Error('no data') };
        for (var i = 0; i < res.data.length; i++) all.push(res.data[i]);
        if (res.data.length < pageSize) return { data: all, error: null };
        return page(from + pageSize);
      });
    }
    return page(0);
  }
  window.fetchAllRows = fetchAllRows;

  // keep in step with COLUMNS in scripts/build-cultivars-json.js
  var ARCHIVE_COLUMNS = 'id, cultivar_name, genus, type, origins, created_at, user_id, species_qualifier, aliases, tags, name_status, locality, verified_at, verification_note, parent_a_text, parent_b_text, parent_a_id, parent_b_id, is_private, ai_status, selected_from_id, updated_at, formula_status';

  // The list as it is now, from the file built at deploy plus what changed since: rows of the file whose changed_at
  // still matches stay, rows that changed or are new come from fresh, rows no longer listed (deleted, made
  // private, not visible to this reader) drop out. Order follows the manifest.
  function mergeArchiveRows(fileRows, manifest, fresh) {
    var byId = {}, freshById = {}, out = [];
    (fileRows || []).forEach(function(r) { byId[r.id] = r; });
    (fresh || []).forEach(function(r) { freshById[r.id] = r; });
    manifest.forEach(function(m) {
      var row = freshById[m.id] || byId[m.id];
      // the time of the entry's last change rides along (the top's band dates a new origin by it, 12-08)
      if (row) { if (m.changed_at) row.changed_at = m.changed_at; out.push(row); }
    });
    return out;
  }

  // Which manifest rows the file does not have as they are now
  function staleArchiveIds(fileRows, manifest) {
    var byId = {};
    (fileRows || []).forEach(function(r) { byId[r.id] = r.changed_at; });
    return manifest.filter(function(m) { return !(m.id in byId) || byId[m.id] !== m.changed_at; }).map(function(m) { return m.id; });
  }

  // One archive row as the app keeps it: the entry (origins without the formula record) and its meta.
  // Also read by archive.js to draw the leaf of the day from data/cultivars.json before the rest arrives (12-13)
  function archiveEntryOf(row) {
    var origins = row.origins || [];
    var formula = null;
    origins = origins.filter(function(o) {
      if (o && o._type === 'formula') { formula = o.formula; return false; }
      return true;
    });
    var entry = { origins: origins, formula: formula,
      _qualifier: row.species_qualifier || null, _aliases: row.aliases || null, _tags: row.tags || null,
      _nameStatus: row.name_status || null, _locality: row.locality || null,
      _parents: [row.parent_a_text || null, row.parent_b_text || null], _parentIds: [row.parent_a_id || null, row.parent_b_id || null],
      _isPrivate: !!row.is_private, _selectedFrom: row.selected_from_id || null,
      _updatedAt: row.updated_at || null, _changedAt: row.changed_at || null, _formulaStatus: row.formula_status || null,
      _verifiedAt: row.verified_at || null, _verificationNote: row.verification_note || null };
    var genus = row.genus || 'Anthurium';
    var meta = { genus: genus, type: row.type || 'Hybrid', created_at: row.created_at || '', user_id: row.user_id || null, id: row.id, is_private: !!row.is_private, ai_status: row.ai_status || null };
    return { entry: entry, meta: meta };
  }
  window.aoArchiveEntryOf = archiveEntryOf;

  // data/cultivars.json, fetched once: js/story-early.js starts it in <head> (window._archiveFileP)
  function archiveFile() {
    if (!window._archiveFileP) {
      window._archiveFileP = fetch('/data/cultivars.json').then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; });
    }
    return window._archiveFileP;
  }
  window.aoArchiveFile = archiveFile;

  // Every entry this reader may see, resolving { data, error } like a select. Starts from data/cultivars.json
  // (built at deploy, served by Pages) and asks Supabase only for each entry's id and changed_at, then the new or
  // changed entries in full: about 50 KB instead of the whole list (1–2 MB at 1,000 entries). Falls back to reading
  // the whole list from Supabase when the file or the changed_at column is missing.
  function loadArchiveRows() {
    function wholeList() {
      return fetchAllRows(function() { return supabase.from('cultivars').select(ARCHIVE_COLUMNS).order('id'); });
    }
    if (typeof fetch !== 'function') return wholeList();
    return archiveFile().then(function(file) {
      if (!file || !Array.isArray(file.rows)) return wholeList();
      return fetchAllRows(function() { return supabase.from('cultivars').select('id, changed_at').order('id'); }).then(function(man) {
        if (man.error || !man.data) return wholeList();
        var ids = staleArchiveIds(file.rows, man.data);
        var batches = [];
        for (var i = 0; i < ids.length; i += 100) {
          batches.push(supabase.from('cultivars').select(ARCHIVE_COLUMNS).in('id', ids.slice(i, i + 100)));
        }
        return Promise.all(batches).then(function(results) {
          var fresh = [];
          for (var j = 0; j < results.length; j++) {
            if (results[j].error || !results[j].data) return wholeList();
            fresh = fresh.concat(results[j].data);
          }
          return { data: mergeArchiveRows(file.rows, man.data, fresh), error: null };
        });
      });
    });
  }

  // Restore cultivars from Supabase first, then localStorage as fallback
  function restoreUserCultivars() {
    // Always load localStorage first (instant)
    var localSaved;
    try { localSaved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) { localSaved = {}; }
    Object.keys(localSaved).forEach(function(fullName) {
      addCultivarRow(fullName, localSaved[fullName].entry, localSaved[fullName].meta);
    });
    // Render genus pages from data store
    (window._generaData || []).forEach(function(gObj) {
      var section = document.getElementById('genus-' + gObj.slug);
      if (section) paginateGenus(section, 1);
    });
    refreshGenusUI();
    // refreshRecentlyUpdated() is already issued by startApp() — do not query twice
    refreshSeedlingPreview();

    // Profile cache for poster names
    var _profileCache = {};
    window._profileCache = _profileCache;

    // Then load from Supabase (async, authoritative source)
    // Fetch only needed columns to reduce payload size
    if (supabase) {
      // the posters' names, for the people the list file already names: asked beside the list, not after it (12-25)
      var askNames = function(ids) {
        var batches = [];
        for (var pi = 0; pi < ids.length; pi += 100) {
          batches.push(supabase.from('profiles').select('id, display_name').in('id', ids.slice(pi, pi + 100)).then(function(pRes) {
            if (pRes.data) pRes.data.forEach(function(p) { _profileCache[p.id] = p.display_name || '名前未設定'; });
          }));
        }
        return Promise.all(batches);
      };
      var posters = function(rows) { return rows.map(function(r) { return r.user_id; }).filter(function(u, i, a) { return u && a.indexOf(u) === i; }); };
      var early = archiveFile().then(function(file) { return askNames(posters((file && file.rows) || [])); }).catch(function() {});
      loadArchiveRows().then(function(res) {
        if (res.error || !res.data) {
          // the archive could not be read (no signal, a blip): say so instead of 「読み込み中…」 for ever (T127)
          showToast(navigator.onLine === false ? '電波がありません' : '読み込めませんでした', true, { sticky: true, action: { label: 'もう一度', fn: function() { location.reload(); } } });
          return;
        }

        // the names still missing: posters the file did not have
        var profilePromise = early.then(function() { return askNames(posters(res.data).filter(function(u) { return _profileCache[u] === undefined; })); });

        profilePromise.then(function() {
        // Clear all in-memory data, then rebuild from DB
        Object.keys(cultivarData).forEach(function(key) { delete cultivarData[key]; });
        Object.keys(_genusItems).forEach(function(key) { delete _genusItems[key]; });

        res.data.forEach(function(row) {
          var em = archiveEntryOf(row);
          addCultivarRow(row.cultivar_name, em.entry, em.meta);
        });
        // Mark full data as loaded
        _dataFullyLoaded = true;
        window._dataFullyLoaded = true;
        // Landing directly on a cultivar URL renders the detail before this
        // fetch resolves, so type/badge/meta fall back to 'species'. Re-render
        // now that the real record is in memory.
        var _segPending = window._entrySegPending; window._entrySegPending = null;
        var _segName = _segPending && _currentPageId === 'cultivar' ? entryNameFromSegment(_segPending.genus, _segPending.seg) : '';
        if (_segName && cultivarData[_segName] === undefined && cultivarData[_segName + ' [Seedling]'] === undefined) _segName = '';
        if (_segName) {
          // a new-form address with no static page (an entry added since the last publish): open the entry it names
          updateCultivarDetail(_segName, null);
          try { history.replaceState({ page: 'cultivar', genus: _segPending.genus, cultivar: _segName }, '', buildPath('cultivar', { cultivar: _segName })); } catch (e) {}
        } else if (_currentPageId === 'cultivar' && typeof updateCultivarDetail === 'function') {
          var _detailPage = document.getElementById('page-cultivar');
          var _detailH1 = _detailPage ? _detailPage.querySelector('h1') : null;
          var _detailName = _detailH1 ? h1Key(_detailH1).trim() : '';
          if (_detailName) updateCultivarDetail(_detailName, null);
        }
        // Re-render all genus pages from data store
        window.aoAfterEntry(function() {
          (window._generaData || []).forEach(function(gObj) {
            var section = document.getElementById('genus-' + gObj.slug);
            if (section) paginateGenus(section, 1);
          });
          refreshGenusUI();
        });
        setTimeout(loadCultivarThumbnails, 100);
        // Sync localStorage: only remove entries that exist in DB with origins intact
        try {
          var localData = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
          var dbNames = {};
          res.data.forEach(function(row) { dbNames[row.cultivar_name] = row.origins || []; });
          var remaining = {};
          var hasRemaining = false;
          Object.keys(localData).forEach(function(name) {
            var dbOrigins = dbNames[name];
            // Keep local entry if not in DB or DB has empty origins (manual origin may have been lost)
            if (!dbOrigins || dbOrigins.length === 0) {
              remaining[name] = localData[name];
              hasRemaining = true;
            } else {
              // Check if DB preserved the manual origin
              var hasManual = dbOrigins.some(function(o) {
                return o.source_type === 'manual' || (o.author && o.author.isAI === false);
              });
              var localHasManual = (localData[name].entry.origins || []).some(function(o) {
                return o.source_type === 'manual' || (o.author && o.author.isAI === false);
              });
              // Keep local backup if local had manual origin but DB doesn't
              if (localHasManual && !hasManual) {
                remaining[name] = localData[name];
                hasRemaining = true;
              }
            }
          });
          if (hasRemaining) {
            safeLSSet(STORAGE_KEY, JSON.stringify(remaining));
          } else {
            localStorage.removeItem(STORAGE_KEY);
          }
        } catch(e) {}
        }); // end profilePromise.then
      });
    }
  }

  // Run after DOM is ready — load genera first, then cultivars
  function startApp() {
    // Static SEO stubs carry a crawler-only link list — remove it once the SPA takes over
    var seoLinks = document.getElementById('static-seo-links');
    if (seoLinks) seoLinks.remove();
    window._generaLoaded = loadGenera().then(function() {
      // Fast: fetch top page data from RPCs (genus counts + recent cultivars)
      // the home's own two questions wait until the home is opened (12-26)
      var homeAsked = false;
      var askHome = function() { if (homeAsked) return; homeAsked = true; refreshRecentlyUpdated(); refreshGenusCountsFromServer(); };
      var homePage = document.getElementById('page-top');
      if (homePage && homePage.classList.contains('active') && parseRoute().page === 'top') askHome();
      else document.addEventListener('ao:page', function(e) { if (e.detail === 'top') askHome(); });
      // Full data load (deferred, builds in-memory cache)
      restoreUserCultivars();
      setTimeout(pollPendingAIResearch, 2000);
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
  } else {
    startApp();
  }
})();

// T65: the genus list's two selects press the matching (hidden) chip, so sorting and filtering keep one code path
document.addEventListener('change', function(e) {
  var sel = e.target;
  if (!sel || !sel.matches || !sel.matches('.sort-select, .filter-select')) return;
  var bar = sel.closest('.sort-bar');
  if (!bar) return;
  var chip = sel.classList.contains('sort-select') ? bar.querySelector('.chip[data-sort="' + sel.value + '"]') : bar.querySelector('.chip[data-filter-type="' + sel.value + '"]');
  if (chip) chip.click();
});

// T67: the membership terms stay folded until membership opens
(function() { var f = document.getElementById('member-terms'); if (f && window._MEMBER_OPEN) f.open = true; })();
