/* ============================================================
   写真の部位 (2026-12-26). Yuta さん:「葉だけじゃちょっと情報量としては低いサイトになってしまうので、いろんな部位を見たい」
   Which part of the plant a photo shows: 葉・葉柄・新葉・葉の裏・花・株全体 (cultivar_images.part, plant_photos.part).
   - nothing is chosen at the start: a photo nobody labelled carries no part (「正確では無いなら記載しません」), and no part
     is ever guessed. The one time a part is set for the person is when they came by a button that names it
     (「葉柄」 in the invitation), and they can change it.
   - chooser(): the chips under a photo (株を追加・写真を追加・編集). The value sits in a hidden input, [data-ph-part].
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
  // the photo a list shows for the plant is the leaf or the whole plant: a close-up of another part goes after the photos
  // already there (and is not the cover unless the owner chose it)
  function closeUp(v) { return !!row(v) && v !== 'leaf' && v !== 'whole'; }
  // display_order for photos sent together (parts in their order): lo / hi are the smallest and the largest there now
  // (null: none). Leaves go in front, as before (12-02), close-ups to the end
  function orders(parts, lo, hi) {
    var none = lo == null || hi == null, front = parts.filter(function (v) { return !closeUp(v); }).length, f = 0, e = 0;
    return parts.map(function (v) { return closeUp(v) ? (none ? 0 : hi + 1) + e++ : (none ? 0 : lo) - front + f++; });
  }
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
  window.aoPhotoParts = { list: PARTS.map(function (p) { return p[0]; }), text: text, label: label, chooser: chooser, valueIn: valueIn, closeUp: closeUp, orders: orders, missing: missing, isOff: isOff, off: off };
})();
