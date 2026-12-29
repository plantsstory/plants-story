/* ============================================================
   写真の部位 (2026-12-26). Yuta さん:「葉だけじゃちょっと情報量としては低いサイトになってしまうので、いろんな部位を見たい」
   Which part of the plant a photo shows: 葉・葉柄・新葉・葉の裏・花・株全体 (cultivar_images.part, plant_photos.part).
   - nothing is chosen at the start: a photo nobody labelled carries no part (「正確では無いなら記載しません」), and no part
     is ever guessed. The one time a part is set for the person is when they came by a button that names it
     (「葉柄」 in the invitation), and they can change it.
   - chooser(): the chips under a photo (株を追加・写真を追加・編集). The value sits in a hidden input, [data-ph-part].
   - picker() / bindPicker(): one set of chips for all the photos of 株を追加 and 編集, under their small tiles (owner 12-26
     「部位のボタンを小さい写真のすぐ下に」): each photo keeps its own hidden input, and a part chosen goes on to the next
     photo without one.
   - label(): a part's name on the page, in the language in use (this file changes it when the language changes).
   ============================================================ */
(function () {
  'use strict';
  var PARTS = [['leaf', '葉', 'Leaf'], ['petiole', '葉柄', 'Petiole'], ['new_leaf', '新葉', 'New leaf'],
    ['leaf_back', '葉の裏', 'Underside'], ['flower', '花', 'Flower'], ['whole', '株全体', 'Whole plant']];
  // what the invitation offers, in this order (a leaf is what people post already)
  var ASK = ['petiole', 'leaf_back', 'new_leaf', 'flower'];
  function en() { return window.currentLang === 'en' || (typeof currentLang !== 'undefined' && currentLang === 'en'); }
  function row(v) { return PARTS.filter(function (p) { return p[0] === v; })[0] || null; }
  function text(v) { var r = row(v); return r ? r[en() ? 2 : 1] : ''; }
  function label(v, cls) { return row(v) ? '<span' + (cls ? ' class="' + cls + '"' : '') + ' data-ph-l="' + v + '" data-ui-keep>' + text(v) + '</span>' : ''; }
  function chooser(v) {
    v = row(v) ? v : '';
    var e = en();
    return '<div class="ph-part"><p class="form-label ph-part__l">' + (e ? 'What the photo shows (optional)' : '写っている部位（任意）') + '</p>'
      + '<input type="hidden" data-ph-part value="' + v + '">'
      + '<div class="ph-part__row" role="group" aria-label="' + (e ? 'What the photo shows' : '写っている部位') + '">'
      + PARTS.map(function (p) { return '<button type="button" class="ph-part__b" data-ph-pick="' + p[0] + '" aria-pressed="' + (p[0] === v) + '" data-ui-keep>' + p[e ? 2 : 1] + '</button>'; }).join('')
      + '</div><p class="form-hint ph-part__h">' + (e ? 'The petiole is the stalk that joins the leaf to the stem.' : '葉柄は、葉と茎をつなぐ柄（え）の部分です。') + '</p></div>';
  }
  function hidden(v) { return '<input type="hidden" data-ph-part value="' + (row(v) ? v : '') + '">'; }
  function picker() {
    var e = en();
    return '<div class="ph-part ph-part--one" data-ph-one hidden><p class="form-label ph-part__l">' + (e ? 'What this photo shows (optional)' : 'この写真の部位（任意）') + '</p>'
      + '<div class="ph-part__row' + (e ? ' is-en' : '') + '" role="group" aria-label="' + (e ? 'What this photo shows' : 'この写真の部位') + '">'
      + PARTS.map(function (p) { return '<button type="button" class="ph-part__b" data-ph-pick="' + p[0] + '" aria-pressed="false" data-ui-keep>' + p[e ? 2 : 1] + '</button>'; }).join('')
      + '</div></div>';
  }
  // under the chips, outside what stays on screen
  function hint() { return '<p class="form-hint ph-part__h" data-ph-hint hidden>' + (en() ? 'The petiole is the stalk that joins the leaf to the stem.' : '葉柄は、葉と茎をつなぐ柄（え）の部分です。') + '</p>'; }
  // the chips say the part of the photo that is open; with none open there is nothing to choose for
  function showPicker(root, item) {
    var box = root && root.querySelector('[data-ph-one]'), h = root && root.querySelector('[data-ph-hint]');
    if (!box) return;
    box.hidden = !item; if (h) h.hidden = !item;
    var v = item ? valueIn(item) : '';
    box.querySelectorAll('[data-ph-pick]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-ph-pick') === v)); });
  }
  // the next photo without a part, after this one and then from the first
  function nextWithout(items, cur) {
    var i = items.indexOf(cur), l = items.slice(i + 1).concat(items.slice(0, Math.max(i, 0)));
    return l.filter(function (x) { return !valueIn(x); })[0] || null;
  }
  // o.items(): the photos in order (each holds a [data-ph-part]); o.open(): the open one; o.go(item): open that one
  function bindPicker(root, o) {
    var timer = 0, fresh = null;
    root.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-ph-one] [data-ph-pick]');
      if (!b) return;
      var cur = o.open(), inp = cur && cur.querySelector('[data-ph-part]');
      if (!inp) return;
      // a part put right within the moment before moving on still moves on; one changed later stays where it is
      var first = !inp.value || fresh === cur, v = b.getAttribute('data-ph-pick');
      clearTimeout(timer); fresh = null;
      inp.value = inp.value === v ? '' : v;
      showPicker(root, cur);
      inp.dispatchEvent(new CustomEvent('ao:part', { bubbles: true, detail: inp.value }));
      if (!inp.value || !first) return;
      fresh = cur;
      timer = setTimeout(function () {
        fresh = null;
        var a = document.activeElement;
        // not while its date or note is being written, or its frame moved
        if (o.open() !== cur || (a && cur.contains(a) && a.tagName === 'INPUT') || cur.classList.contains('is-tuning')) return;
        var nx = nextWithout(o.items(), cur);
        if (nx) o.go(nx);
      }, 400);
    });
  }
  // a tile to the middle of its row (the row alone moves, never the sheet)
  function centre(strip, tile) {
    if (!strip || !tile) return;
    var x = Math.max(0, tile.offsetLeft - strip.offsetLeft - (strip.clientWidth - tile.offsetWidth) / 2);
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { strip.scrollTo({ left: x, behavior: still ? 'auto' : 'smooth' }); } catch (e) { strip.scrollLeft = x; }
  }
  // a plant page's cover is the leaf or the whole plant: a close-up of another part is not, unless the owner chose it
  function closeUp(v) { return !!row(v) && v !== 'leaf' && v !== 'whole'; }
  // 図鑑 (owner 12-29 「部位ごとに写真の優先順位を」): which photos of a name come first, on its page and as its face in the
  // lists. The part decides, a photo nobody labelled last; among photos of one part the newer one first (owner: 「最下位は
  // 部位設定無し。部位が同じ場合は新着順」). The part is read each time, so labelling a photo later moves it at once. The deploy
  // scripts read this file too (one order everywhere).
  var FIRST = ['leaf', 'whole', 'new_leaf', 'petiole', 'leaf_back', 'flower', ''];
  function rank(v) { return FIRST.indexOf(row(v) ? v : ''); }
  // photos of one name sent within this time of each other were sent together: they keep the order they were picked in
  var TOGETHER = 10 * 60 * 1000;
  // rows ({ part, created_at, cultivar_name }) in the order of display_order → a new list: by part, newest first
  function sort(rows) {
    var l = (rows || []).map(function (r, i) { return { r: r, i: i, k: rank(r && r.part), t: new Date((r && r.created_at) || 0).getTime() || 0, g: 0 }; }), of = {};
    l.forEach(function (x) { var n = '$' + ((x.r && x.r.cultivar_name) || ''); (of[n] = of[n] || []).push(x); });
    Object.keys(of).forEach(function (n) {
      of[n].sort(function (a, b) { return b.t - a.t || a.i - b.i; }).forEach(function (x, j, a) { if (j) x.g = a[j - 1].g + (a[j - 1].t - x.t > TOGETHER ? 1 : 0); });
    });
    return l.sort(function (a, b) { return a.k - b.k || a.g - b.g || a.i - b.i; }).map(function (x) { return x.r; });
  }
  // may a photo just sent become the name's face, over the one there now (its part: cur)? Of photos sent together the
  // first stays (again: the face there now is one of them)
  function takesFace(v, cur, again) { var d = rank(v) - rank(cur); return again ? d < 0 : d <= 0; }
  // display_order for n photos sent together: in front of the smallest there now (null: none), in the order picked
  function orders(n, lo) { var out = []; for (var i = 0; i < n; i++) out.push((lo == null ? 0 : lo) - n + i); return out; }
  function valueIn(el) { var i = el && el.querySelector('[data-ph-part]'); return i ? i.value : ''; }
  // the invitation: the parts none of these photos is labelled with
  function missing(photos) {
    var has = {};
    (photos || []).forEach(function (p) { if (p && p.part) has[p.part] = 1; });
    return ASK.filter(function (v) { return !has[v]; });
  }
  // × puts the invitation away for that plant; after three × it does not come again on this device
  var KEY = 'ao-part-ask-off';
  function offs() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function isOff(id) { var a = offs(); return a.length >= 3 || a.indexOf(String(id)) !== -1; }
  function off(id) { var a = offs(); if (a.indexOf(String(id)) === -1) a.push(String(id)); try { localStorage.setItem(KEY, JSON.stringify(a.slice(-3))); } catch (e) { /* ignore */ } }

  if (typeof document !== 'undefined' && document.addEventListener) {
    // a chip: chosen, or taken off again when it was the one chosen
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-ph-pick]');
      if (!b) return;
      var box = b.closest('.ph-part'), inp = box && box.querySelector('[data-ph-part]');
      if (!inp) return;
      var v = b.getAttribute('data-ph-pick');
      inp.value = inp.value === v ? '' : v;
      box.querySelectorAll('[data-ph-pick]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-ph-pick') === inp.value)); });
      inp.dispatchEvent(new CustomEvent('ao:part', { bubbles: true, detail: inp.value }));
    });
    document.addEventListener('ao:lang', function () {
      document.querySelectorAll('[data-ph-l]').forEach(function (x) { x.textContent = text(x.getAttribute('data-ph-l')); });
    });
  }
  var api = { list: PARTS.map(function (p) { return p[0]; }), text: text, label: label, chooser: chooser, hidden: hidden, picker: picker, hint: hint, showPicker: showPicker, bindPicker: bindPicker, nextWithout: nextWithout, centre: centre, valueIn: valueIn, closeUp: closeUp, rank: rank, sort: sort, takesFace: takesFace, orders: orders, missing: missing, isOff: isOff, off: off };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.aoPhotoParts = api;
})();
