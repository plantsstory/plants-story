/* 原種Clone（ネームド個体）を登録 (/named, owner 12-01).
   One page for one plant of a species that carries its own number or name ('HR1', 'Fort Sherman'):
   1 the species (genus + epithet; a species not in the archive yet is made with the name only),
   2 the plant's name, with the name as it will be listed, 3 photos (sent after saving, through the usual photo
   sheet, which asks once whether they are the poster's own), 4 who gave the name (the logged-in person's name to
   start with), and the plant's origin, source and notes when wanted.
   Opened from 「＋投稿」 and from a species page (species already filled in). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var en = function () { return (typeof currentLang !== 'undefined' && currentLang === 'en'); };
  var L = function (jp, e) { return en() ? e : jp; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var base = function () { return typeof _basePath !== 'undefined' ? _basePath : '/'; };
  var TERM = function () { return L('原種Clone（ネームド個体）', 'species clone (named)'); };
  var MAX_PHOTOS = 3;
  var state = { files: [], urls: [], busy: false, prefill: null };

  function store() { return window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {}); }
  function myName() {
    var u = window._currentUser;
    return (u && window._profileCache && window._profileCache[u.id]) || '';
  }
  function cleanCode(v) { return String(v || '').replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').replace(/\s+/g, ' ').trim(); }
  function cleanEpithet(v) { return String(v || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function genusOptions() {
    var sel = $('contribute-genus-select'), out = [];
    if (sel) [].forEach.call(sel.options, function (o) { if (o.value) out.push(o.value); });
    if (!out.length) (window._generaData || []).forEach(function (g) { if (g && g.name) out.push(g.name); });
    if (!out.length) out.push('Anthurium');
    return out;
  }
  // the species already in the archive for this genus and epithet (by its name or one of its other names)
  function findSpecies(genus, epithet) {
    if (!genus || !epithet) return null;
    var name = genus + ' ' + epithet, data = store();
    var hit = data[name] ? name : (window.findContributeDuplicate ? window.findContributeDuplicate(name, genus).exact : null);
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
  function suggestions(genus, typed) {
    if (!typed) return [];
    var data = store(), out = [], pre = genus + ' ' + typed;
    Object.keys(data).forEach(function (k) {
      var e = data[k];
      if (!e || e._type !== 'species' || k.indexOf(pre) !== 0 || k === pre) return;
      if (k.split(' ').length !== 2) return;
      out.push(k);
    });
    return out.sort().slice(0, 5);
  }

  function build() {
    var page = $('page-named');
    if (!page || page._built) return;
    page._built = true;
    var gOpts = genusOptions().map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('');
    page.innerHTML =
      '<div class="container container--narrow named">' +
      '<h1 class="section-title">' + (en() ? 'Record a species clone (named)' : '原種Clone<wbr><span class="named__nw">（ネームド個体）を登録</span>') + '</h1>' +
      '<p class="named__lead">' + esc(L('原種の 1 株につけた番号や産地名などを記録します。登録すると、その原種のページに原種Clone（ネームド個体）として並びます。',
        'Record a number or place name given to one plant of a species. It is listed on that species page as a species clone (named).')) + '</p>' +
      '<div class="named__login d-none" id="named-login"><p>' + esc(L('登録には Google のログインが要ります。', 'Saving needs a Google login.')) + '</p>' +
      '<button type="button" class="btn btn--primary btn--sm" id="named-login-go">' + esc(L('ログインする', 'Log in')) + '</button></div>' +

      '<section class="named__step"><h2><span class="n">1</span>' + esc(L('どの原種の株ですか', 'Which species is it?')) + '</h2>' +
      '<p class="named__help">' + esc(L('属を選んで、種小名を入れてください。候補から選べます。', 'Choose the genus and type the species epithet. You can pick from the list.')) + '</p>' +
      '<div class="named__row"><select class="form-input" id="named-genus" aria-label="' + esc(L('属', 'Genus')) + '">' + gOpts + '</select>' +
      '<input type="text" class="form-input" id="named-epithet" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" placeholder="' + esc(L('種小名 例: papillilaminum', 'epithet, e.g. papillilaminum')) + '" aria-label="' + esc(L('種小名', 'Species epithet')) + '"></div>' +
      '<div class="named__sugg" id="named-sugg" role="listbox"></div>' +
      '<div class="named__picked d-none" id="named-picked"></div></section>' +

      '<section class="named__step"><h2><span class="n">2</span>' + esc(L('この株の名前', 'The plant\'s name')) + '</h2>' +
      '<p class="named__help">' + esc(L('番号・産地名・愛称など、この 1 株を呼ぶ名前。株分けや組織培養で増えた株は同じ名前のままです。',
        'A number, place name or nickname for this one plant. Divisions and tissue-cultured plants keep the same name.')) + '</p>' +
      '<p class="named__chips"><span>' + esc(L('番号 例: HR1', 'Number e.g. HR1')) + '</span><span>' + esc(L('産地名 例: Fort Sherman', 'Place e.g. Fort Sherman')) + '</span><span>' + esc(L('愛称 例: Dark Star', 'Nickname e.g. Dark Star')) + '</span></p>' +
      '<input type="text" class="form-input" id="named-code" autocomplete="off" maxlength="40" aria-label="' + esc(L('この株の名前', 'The plant\'s name')) + '">' +
      '<p class="named__name d-none" id="named-name"><small>' + esc(L('図鑑ではこう載ります', 'Listed as')) + '</small><span></span></p></section>' +

      '<section class="named__step"><h2><span class="n">3</span>' + esc(L('写真', 'Photos')) + ' <span class="opt">' + esc(L('任意・あとからでも足せます', 'optional, can be added later')) + '</span></h2>' +
      '<p class="named__help">' + esc(L('この株を撮った写真を 3 枚まで。登録のあと、撮影日などを確かめる画面で送ります。', 'Up to 3 photos of this plant. They are sent after saving, from the usual photo screen.')) + '</p>' +
      '<div class="named__photos" id="named-photos"></div>' +
      '<input type="file" id="named-file" accept="image/*" multiple hidden></section>' +

      '<section class="named__step"><h2><span class="n">4</span>' + esc(L('名前をつけた人', 'Who gave the name')) + '</h2>' +
      '<div class="named__row"><input type="text" class="form-input" id="named-namer" autocomplete="off" maxlength="80" aria-label="' + esc(L('名前をつけた人', 'Who gave the name')) + '">' +
      '<input type="number" class="form-input" id="named-year" min="1900" max="2100" inputmode="numeric" placeholder="' + esc(L('つけた年（任意）', 'Year (optional)')) + '" aria-label="' + esc(L('つけた年', 'Year')) + '"></div>' +
      '<p class="named__help named__help--after">' + esc(L('自分でつけた名前なら、そのままで大丈夫です。ほかの人がつけた名前なら、その人の名前に変えてください。',
        'If you named it, leave this as it is. If someone else did, put their name.')) + '</p>' +
      '<button type="button" class="named__more" id="named-more" aria-expanded="false">' + esc(L('＋ 株の由来・入手先・説明を書く（任意）', '+ Origin, source and notes (optional)')) + '</button>' +
      '<div class="named__extra d-none" id="named-extra">' +
      '<label class="form-label" for="named-acq">' + esc(L('株の由来', 'Origin of the plant')) + '</label>' +
      '<select class="form-input" id="named-acq"><option value="">' + esc(L('選んでください（任意）', 'Choose (optional)')) + '</option><option value="wild">' + esc(L('野生採集の株', 'Wild-collected plant')) + '</option><option value="seed">' + esc(L('栽培下の実生', 'Seedling raised in cultivation')) + '</option><option value="unsure">' + esc(L('わからない', 'Unknown')) + '</option></select>' +
      '<div class="d-none" id="named-region-row"><label class="form-label" for="named-region">' + esc(L('採集地（国・県まで）', 'Collecting locality (country, province)')) + '</label><input type="text" class="form-input" id="named-region" maxlength="80" autocomplete="off" placeholder="Colombia, Chocó"></div>' +
      '<label class="form-label" for="named-from">' + esc(L('入手先（任意）', 'Obtained from (optional)')) + '</label><input type="text" class="form-input" id="named-from" maxlength="80" autocomplete="off" placeholder="' + esc(L('店名・人の名前など', 'Shop or person')) + '">' +
      '<label class="form-label" for="named-note">' + esc(L('説明（任意）', 'Notes (optional)')) + '</label><textarea class="form-input" id="named-note" rows="4" maxlength="1500" placeholder="' + esc(L('選抜の経緯、親株との関係など', 'How it was selected, its parent plant, etc.')) + '"></textarea>' +
      '</div></section>' +

      '<div class="named__sum d-none" id="named-sum"></div>' +
      '<div class="named__bar"><button type="button" class="btn btn--secondary" id="named-cancel">' + esc(L('やめる', 'Cancel')) + '</button>' +
      '<button type="button" class="btn btn--primary" id="named-submit">' + esc(L('登録する', 'Save')) + '</button></div>' +
      '</div>';
    wire();
  }

  function cur() {
    var genus = $('named-genus').value, epithet = cleanEpithet($('named-epithet').value), code = cleanCode($('named-code').value);
    var sp = findSpecies(genus, epithet);
    return { genus: genus, epithet: epithet, code: code, sp: sp, spName: sp ? sp.name : (epithet ? genus + ' ' + epithet : '') };
  }

  function draw() {
    var c = cur();
    // 1: the species, found or to be made with the name only
    var picked = $('named-picked');
    // while the list of species is open and nothing matches yet, the list says enough
    var typing = document.activeElement === $('named-epithet') && !c.sp && suggestions(c.genus, c.epithet).length > 0;
    if (!c.epithet || typing) { picked.classList.add('d-none'); }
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
    // the list of species that start with what was typed
    var sg = $('named-sugg'), list = document.activeElement === $('named-epithet') ? suggestions(c.genus, c.epithet) : [];
    sg.innerHTML = list.map(function (k) {
      var e = store()[k], n = namedCount(e);
      return '<button type="button" role="option" data-named-pick="' + esc(k.split(' ').slice(1).join(' ')) + '"><i>' + esc(k) + '</i>' + (n ? '<span>' + esc(L('ネームド個体 ' + n, n + ' named')) + '</span>' : '') + '</button>';
    }).join('');
    sg.classList.toggle('d-none', !list.length);
    // 2: the name as it will be listed
    var nm = $('named-name');
    if (c.spName && c.code) { nm.classList.remove('d-none'); nm.querySelector('span').textContent = c.spName + " '" + c.code + "'"; }
    else nm.classList.add('d-none');
    // the summary under the form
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
  }

  function loginState() {
    var box = $('named-login');
    if (box) box.classList.toggle('d-none', !!window._currentUser);
    var nm = $('named-namer');
    if (nm && !nm.value && window._currentUser) nm.value = myName();
  }

  function target() {
    var c = cur();
    return { id: c.sp && c.sp.entry ? c.sp.entry._id : null, name: c.spName, genus: c.genus };
  }

  function wire() {
    var page = $('page-named');
    ['named-epithet', 'named-code'].forEach(function (id) { $(id).addEventListener('input', draw); });
    $('named-epithet').addEventListener('focus', draw);
    $('named-epithet').addEventListener('blur', function () { setTimeout(draw, 150); });
    $('named-genus').addEventListener('change', draw);
    page.addEventListener('click', function (e) {
      var p = e.target.closest('[data-named-pick]');
      if (p) { $('named-epithet').value = p.getAttribute('data-named-pick'); $('named-code').focus(); draw(); return; }
      var rm = e.target.closest('[data-named-rm]');
      if (rm) {
        var i = +rm.getAttribute('data-named-rm');
        try { URL.revokeObjectURL(state.urls[i]); } catch (er) {}
        state.files.splice(i, 1); state.urls.splice(i, 1); drawPhotos(); return;
      }
      if (e.target.closest('#named-add-photo')) { $('named-file').click(); return; }
    });
    $('named-file').addEventListener('change', function () {
      var fs = [].slice.call(this.files || []).filter(function (f) { return /^image\//.test(f.type || ''); });
      this.value = '';
      var room = MAX_PHOTOS - state.files.length;
      if (fs.length > room) showToast(L('写真は 3 枚までです。最初の ' + room + ' 枚を入れました', 'Up to 3 photos: the first ' + room + ' were added'), true);
      fs.slice(0, room).forEach(function (f) { state.files.push(f); state.urls.push(URL.createObjectURL(f)); });
      drawPhotos();
    });
    $('named-more').addEventListener('click', function () {
      var x = $('named-extra'), open = x.classList.contains('d-none');
      x.classList.toggle('d-none', !open); this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('named-acq').addEventListener('change', function () { $('named-region-row').classList.toggle('d-none', this.value !== 'wild'); });
    $('named-login-go').addEventListener('click', function () {
      if (window.requireLogin) window.requireLogin({ a: 'named', target: target(), path: base() + 'named' });
    });
    $('named-cancel').addEventListener('click', function () {
      var c = cur();
      if (c.sp && c.sp.isSpecies && state.prefill && state.prefill.name) navigateTo('cultivar', { cultivar: c.sp.name });
      else if (history.length > 1) history.back();
      else navigateTo('top');
    });
    $('named-submit').addEventListener('click', submit);
    document.addEventListener('ao:auth', loginState);
    document.addEventListener('ao:page', function (e) { if (e.detail === 'named') loginState(); });
  }

  function submit() {
    if (state.busy) return;
    var c = cur();
    if (!c.epithet) { showToast(L('原種の種小名を入れてください', 'Enter the species epithet'), true); $('named-epithet').focus(); return; }
    if (!/^[a-z][a-z.\- ]*$/.test(c.epithet) || c.epithet.split(' ').length > 3) { showToast(L('種小名は英字で入れてください（例: papillilaminum）', 'Type the epithet in Latin letters (e.g. papillilaminum)'), true); $('named-epithet').focus(); return; }
    if (c.sp && !c.sp.isSpecies) { showToast(L('「' + c.sp.name + '」は原種ではない区分で登録されています', '"' + c.sp.name + '" is not recorded as a species'), true); return; }
    if (!c.code) { showToast(L('この株の名前（番号・産地名など）を入れてください', 'Enter the plant\'s name or number'), true); $('named-code').focus(); return; }
    var namer = $('named-namer').value.trim();
    if (!namer) { showToast(L('名前をつけた人を入れてください', 'Enter who gave the name'), true); $('named-namer').focus(); return; }
    if (!window._currentUser) { if (window.requireLogin) window.requireLogin({ a: 'named', target: target(), path: base() + 'named' }); return; }
    if (window.aoNameGate && window.aoNameGate()) return;
    var f = {
      code: c.code, namer: namer, year: parseInt($('named-year').value, 10) || null, note: $('named-note').value.trim(),
      acq: $('named-acq').value, from: $('named-from').value.trim(), region: $('named-region').value.trim()
    };
    var btn = $('named-submit'), files = state.files.slice();
    state.busy = true; btn.disabled = true; btn.textContent = L('登録しています…', 'Saving…');
    var done = function () { state.busy = false; btn.disabled = false; btn.textContent = L('登録する', 'Save'); };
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

  function reset() {
    ['named-epithet', 'named-code', 'named-year', 'named-note', 'named-from', 'named-region'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    $('named-acq').value = ''; $('named-region-row').classList.add('d-none');
    $('named-extra').classList.add('d-none'); $('named-more').setAttribute('aria-expanded', 'false');
    $('named-namer').value = '';
    clearPhotos();
  }

  // pre: { id, name, genus } of a species (from its page), or { genus, epithet, code } typed in the main form
  window.renderNamedPage = function (pre) {
    build();
    state.prefill = pre || null;
    if (pre && (pre.name || pre.epithet)) {
      reset();
      var genus = pre.genus || (pre.name ? String(pre.name).split(' ')[0] : '');
      var ep = pre.epithet || (pre.name ? String(pre.name).split(' ').slice(1).join(' ') : '');
      var gs = $('named-genus');
      if (genus && ![].some.call(gs.options, function (o) { return o.value === genus; })) gs.insertAdjacentHTML('beforeend', '<option value="' + esc(genus) + '">' + esc(genus) + '</option>');
      if (genus) gs.value = genus;
      $('named-epithet').value = ep;
      if (pre.code) $('named-code').value = cleanCode(pre.code);
    }
    loginState();
    drawPhotos();
    draw();
    setTimeout(function () {
      var focus = pre && (pre.name || pre.epithet) ? $('named-code') : $('named-epithet');
      if (focus && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) focus.focus();
    }, 80);
  };
  // every way in: 「＋投稿」, a species page, the main form, the login coming back
  window.aoOpenNamed = function (pre) {
    if (typeof navigateTo === 'function') navigateTo('named', { named: pre || {} });
  };
})();
