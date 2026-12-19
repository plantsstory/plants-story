/* 原種Clone（ネームド個体） inside the main form (owner 12-01: one way in, not two).
   In 「新しい種・品種を登録」, choosing 1 原種 and 2 「はい」 turns the rest of the form into what a named plant of a
   species needs, on one screen:
   3 the species (the epithet, with the species already in the archive offered as it is typed; one not in the
     archive yet is made with the name only), 4 the plant's own name ('HR1', 'Fort Sherman') with the name as it will
     be listed, 5 photos (sent after saving, through the usual photo sheet, which asks once whether they are the
     poster's own), 6 who gave the name (the logged-in person's name to start with), and the plant's origin, source
     and notes when wanted.
   A species page's 「＋ 原種Clone（ネームド個体）を追加」 opens the same form with 原種・はい and the species filled in
   (window.aoOpenNamed). The old address /named opens it too. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var en = function () { return (typeof currentLang !== 'undefined' && currentLang === 'en'); };
  var L = function (jp, e) { return en() ? e : jp; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var base = function () { return typeof _basePath !== 'undefined' ? _basePath : '/'; };
  var MAX_PHOTOS = 3;
  var state = { files: [], urls: [], busy: false, on: false, built: false };

  function store() { return window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {}); }
  function page() { return $('page-contribute'); }
  function myName() {
    var u = window._currentUser;
    return (u && window._profileCache && window._profileCache[u.id]) || '';
  }
  function cleanCode(v) { return String(v || '').replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').replace(/\s+/g, ' ').trim(); }
  function cleanEpithet(v) { return String(v || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function genus() { var s = $('contribute-genus-select'); return (s && s.value) || ''; }
  // the species already in the archive for this genus and epithet (by its name or one of its other names)
  function findSpecies(g, epithet) {
    if (!g || !epithet) return null;
    var name = g + ' ' + epithet, data = store();
    var hit = data[name] ? name : (window.findContributeDuplicate ? window.findContributeDuplicate(name, g).exact : null);
    if (!hit || !data[hit]) return null;
    var e = data[hit];
    return { name: hit, entry: e, isSpecies: e._type === 'species' };
  }
  function namedCount(entry) {
    if (!entry || !entry._id) return 0;
    var n = 0, data = store();
    Object.keys(data).forEach(function (k) {
      var e = data[k];
      if (e && e._selectedFrom === entry._id && (e._tags || []).indexOf('individual') !== -1) n++;
    });
    return n;
  }
  function suggestions(g, typed) {
    if (!g || !typed) return [];
    var data = store(), out = [], pre = g + ' ' + typed;
    Object.keys(data).forEach(function (k) {
      var e = data[k];
      if (!e || e._type !== 'species' || k.indexOf(pre) !== 0 || k === pre) return;
      // a new name waiting for its kind is not offered once the opening-day switch is on (record-gate.js)
      if (window.RecordGate && window.RecordGate.listed && !window.RecordGate.listed(e)) return;
      if (k.split(' ').length !== 2) return;
      out.push(k);
    });
    return out.sort().slice(0, 5);
  }

  // ---- the part of the form shown for 原種 + はい, under the genus (ids named-*; the draft keeps them too) ----
  function build() {
    if (state.built) return true;
    var p = page(), nb = $('name-builder');
    if (!p || !nb) return false;
    var q = function (n, jp, e, opt) {
      return '<p class="form-label type-q cnamed__q">' + n + '. ' + esc(L(jp, e)) + (opt ? ' <span class="cnamed__opt">' + esc(opt) + '</span>' : '') + '</p>';
    };
    var host = document.createElement('div');
    host.id = 'contribute-named'; host.className = 'cnamed'; host.setAttribute('data-cstep', '1');
    host.innerHTML =
      '<section class="cnamed__step">' + q(3, 'どの原種の株ですか', 'Which species is it?') +
      '<p class="named__help">' + esc(L('種小名を入れてください。図鑑にある原種が候補に出ます。', 'Type the species epithet. Species in the archive are offered as you type.')) + '</p>' +
      '<div class="cnamed__ep"><span class="cnamed__g" id="named-genus-t"></span>' +
      '<input type="text" class="form-input" id="named-epithet" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="60" placeholder="' + esc(L('例: papillilaminum', 'e.g. papillilaminum')) + '" aria-label="' + esc(L('種小名', 'Species epithet')) + '"></div>' +
      '<div class="named__sugg d-none" id="named-sugg" role="listbox"></div>' +
      '<div class="named__picked d-none" id="named-picked"></div></section>' +

      '<section class="cnamed__step">' + q(4, 'この株の名前', 'The plant\'s name') +
      '<p class="named__help">' + esc(L('番号・産地名・愛称など、この 1 株を呼ぶ名前。株分けや茎からの組織培養で増えた株は同じ名前のままです。',
        'A number, place name or nickname for this one plant. Divisions and plants tissue-cultured from its stem keep the same name.')) + '</p>' +
      '<p class="named__chips"><span>' + esc(L('番号 例: HR1', 'Number e.g. HR1')) + '</span><span>' + esc(L('産地名 例: Fort Sherman', 'Place e.g. Fort Sherman')) + '</span><span>' + esc(L('愛称 例: Dark Star', 'Nickname e.g. Dark Star')) + '</span></p>' +
      '<input type="text" class="form-input" id="named-code" autocomplete="off" maxlength="40" aria-label="' + esc(L('この株の名前', 'The plant\'s name')) + '">' +
      '<p class="named__name d-none" id="named-name"><small>' + esc(L('図鑑ではこう載ります', 'Listed as')) + '</small><span></span></p></section>' +

      '<section class="cnamed__step">' + q(5, '写真', 'Photos', L('任意・あとからでも足せます', 'optional, can be added later')) +
      '<p class="named__help">' + esc(L('この株を撮った写真を 3 枚まで。登録のあと、撮影日などを確かめる画面で送ります。', 'Up to 3 photos of this plant. They are sent after saving, from the usual photo screen.')) + '</p>' +
      '<div class="named__photos" id="named-photos"></div>' +
      '<input type="file" id="named-file" accept="image/jpeg,image/png,image/webp" multiple hidden></section>' +

      '';
    // the second step, the same as the other kinds' 「次へ」 → 由来 (owner, 12-01): who named it, when, where from, its origin
    var hostB = document.createElement('div');
    hostB.id = 'contribute-named-b'; hostB.className = 'card cnamed cnamed--b'; hostB.setAttribute('data-cstep', '2');
    hostB.innerHTML =
      '<section class="cnamed__step">' + q(6, '名前をつけた人', 'Who gave the name', L('わからなければ空欄で', 'blank if unknown')) +
      '<div class="named__row"><input type="text" class="form-input" id="named-namer" autocomplete="off" maxlength="80" aria-label="' + esc(L('名前をつけた人', 'Who gave the name')) + '">' +
      '<input type="number" class="form-input" id="named-year" min="1900" max="2100" inputmode="numeric" placeholder="' + esc(L('つけた年（任意）', 'Year (optional)')) + '" aria-label="' + esc(L('つけた年', 'Year')) + '"></div>' +
      '<p class="named__help named__help--after">' + esc(L('自分でつけた名前なら、そのままで大丈夫です。ほかの人がつけた名前なら、その人の名前に変えてください。わからなければ、名前も年も空欄で登録できます。',
        'If you named it, leave this as it is. If someone else did, put their name. If you do not know, leave the name and year blank.')) + '</p>' +
      '</section>' +

      // the plant's own origin, shown open (owner, 12-01: 「由来の欄がない」); it all goes into the poster's record
      '<section class="cnamed__step">' + q(7, 'この株の由来', 'Origin of this plant', L('任意', 'optional')) +
      '<textarea class="form-input" id="named-note" rows="4" maxlength="1500" aria-label="' + esc(L('この株の由来', 'Origin of this plant')) + '" placeholder="' + esc(L('例: 2015 年にパナマの Fort Sherman 付近で採集された株。〇〇さんが番号をつけて流通させた', 'e.g. Collected near Fort Sherman, Panama, in 2015; numbered and distributed by ...')) + '"></textarea>' +
      '<div class="named__extra" id="named-extra">' +
      '<label class="form-label" for="named-acq">' + esc(L('どこから来た株か', 'Where the plant came from')) + '</label>' +
      '<select class="form-input" id="named-acq"><option value="">' + esc(L('選んでください（任意）', 'Choose (optional)')) + '</option><option value="wild">' + esc(L('野生採集の株', 'Wild-collected plant')) + '</option><option value="seed">' + esc(L('栽培下の実生', 'Seedling raised in cultivation')) + '</option><option value="unsure">' + esc(L('わからない', 'Unknown')) + '</option></select>' +
      '<div class="d-none" id="named-region-row"><label class="form-label" for="named-region">' + esc(L('採集地（国・県まで）', 'Collecting locality (country, province)')) + '</label><input type="text" class="form-input" id="named-region" maxlength="80" autocomplete="off" placeholder="Colombia, Chocó"></div>' +
      '<label class="form-label" for="named-from">' + esc(L('入手先（任意）', 'Obtained from (optional)')) + '</label><input type="text" class="form-input" id="named-from" maxlength="80" autocomplete="off" placeholder="' + esc(L('店名・人の名前など', 'Shop or person')) + '">' +
      '</div></section>' +

      '<div class="named__sum d-none" id="named-sum"></div>' +
      // the stepped form records from its own bar; this button is for the one-page form (?preview=off)
      '<p class="cnamed__submit-row"><button type="button" class="btn btn--primary" id="named-submit">' + esc(L('登録する', 'Save')) + '</button></p>';
    nb.insertAdjacentElement('afterend', host);
    var card = nb.closest('.card');
    (card || host).insertAdjacentElement('afterend', hostB);
    var up = $('contribute-upload-area'), ic = up && up.closest('.card');
    if (ic) ic.classList.add('cnamed-imgcard');
    state.built = true;
    wire();
    drawPhotos();
    return true;
  }

  function cur() {
    var g = genus(), epithet = cleanEpithet(($('named-epithet') || {}).value), code = cleanCode(($('named-code') || {}).value);
    var sp = findSpecies(g, epithet);
    return { genus: g, epithet: epithet, code: code, sp: sp, spName: sp ? sp.name : (epithet && g ? g + ' ' + epithet : '') };
  }

  function draw() {
    if (!state.built) return;
    var c = cur();
    $('named-genus-t').innerHTML = c.genus ? '<i>' + esc(c.genus) + '</i>' : esc(L('属を選んでください', 'Choose the genus'));
    // 3: the species, found or to be made with the name only
    var picked = $('named-picked');
    // while the list of species is open and nothing matches yet, the list says enough
    var focused = document.activeElement === $('named-epithet');
    var typing = focused && !c.sp && suggestions(c.genus, c.epithet).length > 0;
    if (!c.epithet || !c.genus || typing) { picked.classList.add('d-none'); }
    else {
      picked.classList.remove('d-none');
      picked.classList.toggle('named__picked--new', !c.sp);
      picked.classList.toggle('named__picked--bad', !!(c.sp && !c.sp.isSpecies));
      if (c.sp && !c.sp.isSpecies) {
        picked.innerHTML = esc(L('「' + c.sp.name + '」は原種ではない区分で登録されています。名前を確かめてください。', '"' + c.sp.name + '" is recorded here, but not as a species. Please check the name.'));
      } else if (c.sp) {
        var n = namedCount(c.sp.entry);
        picked.innerHTML = esc(L('図鑑にあります: ', 'In the archive: ')) + '<i>' + esc(c.sp.name) + '</i>' + (n ? esc(L('（ネームド個体 ' + n + ' 件）', ' (' + n + ' named)')) : '');
      } else {
        picked.innerHTML = esc(L('「', '"')) + '<i>' + esc(c.spName) + '</i>' + esc(L('」はまだ図鑑にありません。登録すると、名前だけの原種のページも一緒に作ります（「記録が足りない名前」に並びます）。',
          '" is not in the archive yet. Saving also makes its species page with the name only (listed under names that need a record).'));
      }
    }
    // the species that start with what was typed
    var sg = $('named-sugg'), list = focused ? suggestions(c.genus, c.epithet) : [];
    sg.innerHTML = list.map(function (k) {
      var e = store()[k], n = namedCount(e);
      return '<button type="button" role="option" data-named-pick="' + esc(k.split(' ').slice(1).join(' ')) + '"><i>' + esc(k) + '</i>' + (n ? '<span>' + esc(L('ネームド個体 ' + n, n + ' named')) + '</span>' : '') + '</button>';
    }).join('');
    sg.classList.toggle('d-none', !list.length);
    // 4: the name as it will be listed
    var nm = $('named-name');
    if (c.spName && c.code) { nm.classList.remove('d-none'); nm.querySelector('span').textContent = c.spName + " '" + c.code + "'"; }
    else nm.classList.add('d-none');
    // what will be recorded, over the bar
    var sum = $('named-sum');
    if (c.spName && c.code && !(c.sp && !c.sp.isSpecies)) {
      sum.classList.remove('d-none');
      sum.innerHTML = '<b>' + esc(c.spName + " '" + c.code + "'") + '</b>' +
        esc(L('原種 ', 'Listed on the page of ')) + '<i>' + esc(c.spName) + '</i>' +
        esc(L(' のページに、原種Clone（ネームド個体）として並びます。由来・写真・名前をつけた人は、この株のページだけに入り、原種のページには入りません。',
          ' as a species clone (named). Its origin, photos and namer go on this plant\'s own page only, not on the species page.')) +
        (c.sp ? '' : '<br>' + esc(L('原種のページは名前だけで新しく作ります。', 'The species page is made new, with the name only.')));
    } else sum.classList.add('d-none');
  }

  function drawPhotos() {
    var box = $('named-photos'), html = '';
    if (!box) return;
    for (var i = 0; i < MAX_PHOTOS; i++) {
      if (state.urls[i]) html += '<div class="named__ph named__ph--has" style="background-image:url(' + state.urls[i] + ')"><button type="button" data-named-rm="' + i + '" aria-label="' + esc(L('この写真を外す', 'Remove this photo')) + '">×</button></div>';
      else if (i === state.files.length) html += '<button type="button" class="named__ph named__ph--add" id="named-add-photo">' + esc(L('＋ 写真を選ぶ', '+ Choose photos')) + '</button>';
      else html += '<div class="named__ph"></div>';
    }
    box.innerHTML = html;
  }
  function clearPhotos() {
    state.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    state.files = []; state.urls = [];
    drawPhotos();
  }
  // 12-14: the draft keeps these photos on this device (forms-post.js); it is told when they change
  function photosChanged() {
    try { (page() || document).dispatchEvent(new Event('ao:photos', { bubbles: true })); } catch (e) {}
  }
  window.aoNamedPhotos = {
    get: function () { return state.files.slice(); },
    // a draft's photos, brought back after a reload: only when none are chosen
    set: function (files) {
      if (state.files.length || !files || !files.length) return 0;
      files.slice(0, MAX_PHOTOS).forEach(function (f) { state.files.push(f); state.urls.push(URL.createObjectURL(f)); });
      drawPhotos();
      return state.files.length;
    },
    clear: clearPhotos
  };
  function fillNamer() {
    var nm = $('named-namer');
    if (nm && !nm.value && !state.namerTouched && window._currentUser) nm.value = myName();
  }

  function wire() {
    var host = $('contribute-named');
    ['named-epithet', 'named-code'].forEach(function (id) { $(id).addEventListener('input', draw); });
    $('named-epithet').addEventListener('focus', draw);
    // a namer cleared on purpose (unknown) is not filled in again (12-01)
    $('named-namer').addEventListener('input', function () { state.namerTouched = true; });
    $('named-epithet').addEventListener('blur', function () { setTimeout(draw, 150); });
    $('contribute-genus-select').addEventListener('change', draw);
    host.addEventListener('click', function (e) {
      var p = e.target.closest('[data-named-pick]');
      if (p) { $('named-epithet').value = p.getAttribute('data-named-pick'); $('named-code').focus(); draw(); return; }
      var rm = e.target.closest('[data-named-rm]');
      if (rm) {
        var i = +rm.getAttribute('data-named-rm');
        try { URL.revokeObjectURL(state.urls[i]); } catch (er) {}
        state.files.splice(i, 1); state.urls.splice(i, 1); drawPhotos(); photosChanged(); return;
      }
      if (e.target.closest('#named-add-photo')) { $('named-file').click(); return; }
    });
    $('named-file').addEventListener('change', function () {
      // the same formats as every other photo form (JPG, PNG, WebP); others (HEIC and the like) are turned away here,
      // before anything is saved, not by the photo sheet after the record is made (12-06)
      var all = [].slice.call(this.files || []);
      var fs = all.filter(function (f) { return /^image\/(jpeg|png|webp)$/.test(f.type || ''); });
      this.value = '';
      if (fs.length < all.length) showToast(L('JPG・PNG・WebP の写真だけ載せられます。ほかの形式（HEIC など）の写真は入れていません', 'Only JPG, PNG or WebP photos can be used. Photos in other formats (such as HEIC) were left out'), true);
      var room = MAX_PHOTOS - state.files.length;
      if (fs.length > room) showToast(L('写真は 3 枚までです。最初の ' + room + ' 枚を入れました', 'Up to 3 photos: the first ' + room + ' were added'), true);
      fs.slice(0, room).forEach(function (f) { state.files.push(f); state.urls.push(URL.createObjectURL(f)); });
      drawPhotos();
      photosChanged();
    });
    $('named-acq').addEventListener('change', function () { $('named-region-row').classList.toggle('d-none', this.value !== 'wild'); });
    $('named-submit').addEventListener('click', submit);
  }

  // ---- 原種 + はい: this part instead of the name, the photos and the origin steps ----
  function wanted() {
    var p = page();
    if (!p || !window.aoKindChoice) return false;
    if (typeof window.isContributeEditMode === 'function' && window.isContributeEditMode()) return false;
    if (p.classList.contains('contribute--individual')) return false;
    var c = window.aoKindChoice();
    return c.parentage === 'species' && c.clone;
  }
  function setField(el, v) { if (el && !el.value && v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } }
  function sync() {
    var p = page();
    if (!p) return;
    var want = wanted();
    if (want && !build()) return;
    if (want === state.on) { if (want) draw(); return; }
    state.on = want;
    p.classList.toggle('contribute--named', want);
    // the step line and the bar say 1 / 2 and 2 / 2 for this kind
    if (window.aoCstep) window.aoCstep.refresh();
    if (want) {
      // what was already typed in the name's fields comes along (and goes back on 「いいえ」)
      setField($('named-epithet'), cleanEpithet(($('nb-epithet') || {}).value));
      setField($('named-code'), cleanCode(($('nb-cultivar') || {}).value));
      fillNamer();
      draw();
    } else if (state.built) {
      setField($('nb-epithet'), cleanEpithet($('named-epithet').value));
      setField($('nb-cultivar'), cleanCode($('named-code').value));
    }
  }
  function later() { setTimeout(sync, 0); }
  // 12-14: a draft brought back after a reload sets 1 原種 and 2 はい, then fills this part's fields: the part is put
  // in at once, so its fields are there to be filled (they used to be added a moment later, and stayed empty)
  window.aoNamedSync = sync;
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('#page-contribute') && (t.name === 'cultivar-parentage' || t.name === 'kind-clone-yn' || t.name === 'cultivar-type' || t.id === 'kind-clone')) later();
  });
  document.addEventListener('ao:page', function (e) {
    if (e.detail !== 'contribute') return;
    setTimeout(function () {
      sync();
      if (window._openNamed) { var pre = window._openNamed; window._openNamed = null; enter(pre === true ? {} : pre); }
    }, 120);
  });
  document.addEventListener('ao:auth', function () { if (state.on) fillNamer(); });
  // a name split by the form's own tidy note (「原種Clone（ネームド個体）として登録する」) lands in the name's fields
  // just after 2 turns to はい: it is carried here too
  document.addEventListener('input', function (e) {
    if (!state.on || !e.target) return;
    if (e.target.id === 'nb-epithet') setField($('named-epithet'), cleanEpithet(e.target.value));
    else if (e.target.id === 'nb-cultivar') setField($('named-code'), cleanCode(e.target.value));
    else return;
    draw();
  });

  // 1 原種, 2 はい, and what is known filled in
  function pick(name, v) {
    var r = document.querySelector('#page-contribute input[name="' + name + '"][value="' + v + '"]');
    if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function enter(pre) {
    pre = pre || {};
    pick('cultivar-parentage', 'species');
    pick('kind-clone-yn', 'yes');
    var g = pre.genus || (pre.name ? String(pre.name).split(' ')[0] : '');
    var sel = $('contribute-genus-select');
    if (g && sel && sel.value !== g && [].some.call(sel.options, function (o) { return o.value === g; })) { sel.value = g; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    setTimeout(function () {
      sync();
      if (!state.built) return;
      var ep = pre.epithet || (pre.name ? String(pre.name).split(' ').slice(1).join(' ') : '');
      // another species than the one on screen: the plant's name typed for that one is not carried over
      if (ep && cleanEpithet($('named-epithet').value) !== cleanEpithet(ep) && !pre.code) $('named-code').value = '';
      if (ep) $('named-epithet').value = cleanEpithet(ep);
      if (pre.code) $('named-code').value = cleanCode(pre.code);
      fillNamer();
      draw();
      var host = $('contribute-named');
      // the page is put at its top once it opens; 3 and 4 are what is left to do, so they come into view after that
      if (ep && host) setTimeout(function () { window.scrollTo({ top: Math.max(0, host.getBoundingClientRect().top + window.pageYOffset - 70), behavior: 'smooth' }); }, 450);
      var focus = ep ? $('named-code') : $('named-epithet');
      if (focus && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) focus.focus();
    }, 30);
  }

  // the first step's fields: the species and the plant's name (the second step is all optional)
  function checkFirst() {
    var c = cur();
    var fail = function (el, msg) {
      // a problem on the first step, seen from the second: go back to it first
      if (window.aoCstep && window.aoCstep.now() !== 1) window.aoCstep.go(1, true);
      setTimeout(function () {
        if (el && typeof showFieldError === 'function') { if (typeof clearAllFieldErrors === 'function') clearAllFieldErrors(page()); showFieldError(el, msg); }
        else showToast(msg, true);
        if (el) { el.focus(); if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }
      }, 0);
      return false;
    };
    if (!c.genus) return fail($('contribute-genus-select'), L('属を選んでください', 'Choose the genus'));
    if (!c.epithet) return fail($('named-epithet'), L('原種の種小名を入れてください', 'Enter the species epithet'));
    if (!/^[a-z][a-z.\- ]*$/.test(c.epithet) || c.epithet.split(' ').length > 3) return fail($('named-epithet'), L('種小名は英字で入れてください（例: papillilaminum）', 'Type the epithet in Latin letters (e.g. papillilaminum)'));
    if (c.sp && !c.sp.isSpecies) return fail($('named-epithet'), L('「' + c.sp.name + '」は原種ではない区分で登録されています', '"' + c.sp.name + '" is not recorded as a species'));
    if (!c.code) return fail($('named-code'), L('この株の名前（番号・産地名など）を入れてください', 'Enter the plant\'s name or number'));
    return true;
  }
  // the stepped form's 「次へ」 / 「登録する」 while 原種 + はい is on (archive.js hands them over)
  window.aoNamedNext = function (step) {
    if (step === 1) {
      if (!checkFirst()) return;
      if (typeof clearAllFieldErrors === 'function') clearAllFieldErrors(page());
      if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft();
      draw();
      window.aoCstep.go(2, true);
      return;
    }
    submit();
  };
  function submit() {
    if (state.busy) return;
    var c = cur();
    if (!checkFirst()) return;
    var namer = $('named-namer').value.trim();
    var yp = window.aoYearProblem && window.aoYearProblem(['named-year']);
    if (yp) { if (typeof showFieldError === 'function') showFieldError(yp.el, yp.msg); showToast(yp.msg, true); yp.el.focus(); return; }
    if (!window._currentUser) {
      if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft(true);
      if (window.requireLogin) window.requireLogin({ a: 'contribute', path: base() + 'contribute' });
      return;
    }
    if (window.aoNameGate && window.aoNameGate()) return;
    var f = {
      code: c.code, namer: namer, year: parseInt($('named-year').value, 10) || null, note: $('named-note').value.trim(),
      acq: $('named-acq').value, from: $('named-from').value.trim(), region: $('named-region').value.trim()
    };
    var files = state.files.slice(), btns = [$('named-submit'), $('cstep-next')].filter(Boolean), labels = btns.map(function (b) { return b.textContent; });
    state.busy = true; btns.forEach(function (b) { b.disabled = true; b.textContent = L('登録しています…', 'Saving…'); });
    var done = function () { state.busy = false; btns.forEach(function (b, i) { b.disabled = false; b.textContent = labels[i]; }); };
    window.aoSpeciesFor(c.genus, c.epithet).then(function (sp) {
      return window.aoSaveIndividual({ id: sp.id, name: sp.name, genus: c.genus }, f);
    }).then(function (fullName) {
      done();
      if (typeof gtag === 'function') gtag('event', 'named_saved', { photos: files.length, new_species: c.sp ? 0 : 1 });
      showToast(L('原種Clone（ネームド個体）を登録しました', 'Species clone (named) recorded'));
      reset();
      navigateTo('cultivar', { cultivar: fullName });
      // the photos go up through the usual photo sheet (own photo, date, framing), on the new plant's page
      if (files.length && window.openPhotoSheet) setTimeout(function () { window.openPhotoSheet(fullName, files); }, 600);
    }).catch(function (err) {
      done();
      showToast((err && err.message) || String(err), true);
    });
  }

  // after saving, the form starts again empty, with 2 back at 「いいえ」
  function reset() {
    state.namerTouched = false;
    ['named-epithet', 'named-code', 'named-year', 'named-note', 'named-from', 'named-region', 'named-namer', 'nb-epithet', 'nb-cultivar'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    $('named-acq').value = ''; $('named-region-row').classList.add('d-none');
    clearPhotos();
    if (typeof window.clearContributeDraft === 'function') window.clearContributeDraft();
    pick('kind-clone-yn', 'no');
  }

  // every way in: a species page (species filled in), the main form's own link, the login coming back, /named.
  // pre: { id, name, genus } of a species, or { genus, epithet, code }
  window.aoPost.real.aoOpenNamed = function (pre) {
    pre = pre || {};
    if (!window._currentUser && window._supabaseClient && typeof window.requireLogin === 'function') {
      window.requireLogin({ a: 'named', target: pre, path: base() + 'contribute' });
      return;
    }
    var act = document.querySelector('.page.active');
    if (act && act.id === 'page-contribute') { enter(pre); return; }
    // the same way in as the header's link (resets an edit, picks the genus), then 原種・はい
    window._openNamed = pre;
    var l = document.createElement('a');
    l.href = base() + 'contribute'; l.setAttribute('data-nav', 'contribute');
    var g = pre.genus || (pre.name ? String(pre.name).split(' ')[0] : '');
    if (g) l.setAttribute('data-genus', g);
    l.style.display = 'none'; document.body.appendChild(l); l.click(); l.remove();
  };
  // inside the form: 「原種Clone（ネームド個体）として登録」 sets 1 and 2 where the person is
  window.aoNamedHere = function () { enter({}); };
})();
