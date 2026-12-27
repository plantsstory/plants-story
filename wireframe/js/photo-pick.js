/* ============================================================
   写真を追加 (owner, 12-01: 「写真追加もわかりやすい動線」, 案A 名前が先).
   ＋投稿 → 写真を追加 and the home 「自分の株」 strip open this sheet: your own plants first, a search for any name
   in the archive. A tap on a name opens the photo chooser from that same tap (iPhone needs the tap), then the usual
   photo sheet (openPhotoSheet). It replaced the jump to 調べる with a band and a notice on the plant page.
   ============================================================ */
(function () {
  function $(id) { return document.getElementById(id); }
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sci(s) { return typeof italicizeSciNames === 'function' ? italicizeSciNames(esc(s)) : esc(s); }
  function data() { return (typeof cultivarData !== 'undefined' && cultivarData) || {}; }
  function shown(n) { return String(n || '').replace(' [Seedling]', ''); }
  function isIndividual(e) { return !!(e && ((e._tags || []).indexOf('individual') !== -1 || e._selectedFrom)); }
  function kindOf(e) {
    if (!e) return '';
    if (isIndividual(e)) return L('原種Clone（ネームド個体）', 'Species clone (named)');
    return ({ species: L('原種', 'Species'), hybrid: 'Hybrid', clone: 'Clone', seedling: L('実生', 'Seedling') })[e._type] || '';
  }
  // every entry once, under the name its page shows (a seedling is also kept under its ' [Seedling]' key)
  function entries() {
    var seen = [], out = [], d = data(), me = window._currentUser && window._currentUser.id;
    Object.keys(d).forEach(function (k) {
      var e = d[k];
      if (!e || seen.indexOf(e) !== -1) return;
      // another person's private seedling has no page for this reader
      if (e._isPrivate && e._userId !== me) return;
      seen.push(e); out.push({ name: shown(k), e: e });
    });
    return out;
  }
  var _myPhotoNames = [], _readFor = '';
  function mine() {
    var me = window._currentUser && window._currentUser.id;
    if (!me) return [];
    return entries().filter(function (x) { return x.e._userId === me || _myPhotoNames.indexOf(x.name) !== -1; })
      .sort(function (a, b) { return String(b.e._created_at || '').localeCompare(String(a.e._created_at || '')); });
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFKC').replace(/['"‘’“”]/g, '').replace(/\s+/g, ' ').trim(); }
  function search(q) {
    q = norm(q);
    if (!q) return [];
    var hits = entries().filter(function (x) {
      var n = norm(x.name), al = (x.e._aliases || []).map(norm).join(' ');
      return n.indexOf(q) !== -1 || al.indexOf(q) !== -1;
    });
    hits.sort(function (a, b) {
      var an = norm(a.name).replace(/^[a-z]+ /, ''), bn = norm(b.name).replace(/^[a-z]+ /, '');
      var as = an.indexOf(q) === 0 ? 0 : 1, bs = bn.indexOf(q) === 0 ? 0 : 1;
      return as - bs || an.localeCompare(bn);
    });
    return hits.slice(0, 30);
  }
  // a plant's thumbnail: the archive's own (window._thumbMap, filled once the photos list arrives, 'ao:thumbs'), else the
  // newest photo you put on it yourself, private ones included (12-02: a plant with photos showed 「写真なし」 when the
  // sheet opened before the list arrived, and your own private photos never have a public thumbnail)
  var _myThumb = {}, _pvUrl = {};
  function thumbSrc(name) {
    var p = window._thumbMap && window._thumbMap[name];
    if (p && window.galleryImg) return window.galleryImg(p, 120);
    p = _myThumb[name];
    if (!p) return '';
    if (/^pv:/.test(p)) return _pvUrl[p] || '';
    return window.galleryImg ? window.galleryImg(p, 120) : '';
  }
  function thumb(name) {
    var src = thumbSrc(name);
    var wait = !src && ((_myThumb[name] && /^pv:/.test(_myThumb[name])) || !window._thumbsReady);
    return '<span class="photo-pick__thumb">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : '<span>' + (wait ? '…' : L('写真なし', 'No photo')) + '</span>') + '</span>';
  }
  function row(x) {
    return '<li><button type="button" data-photo-pick="' + esc(x.name) + '">' + thumb(x.name)
      + '<span class="photo-pick__txt"><span class="sheet-rows__t">' + sci(x.name) + '</span><span class="sheet-rows__d">' + esc(kindOf(x.e)) + '</span></span>'
      + '<span class="photo-pick__go">' + L('写真を選ぶ', 'Choose') + '</span></button></li>';
  }
  function draw() {
    var q = $('photo-pick-q').value, box = $('photo-pick-list');
    var list = q.trim() ? search(q) : mine();
    var head = q.trim() ? (list.length ? L('図鑑の名前', 'Names in the archive') : '') : (list.length ? L('自分の株', 'My plants') : '');
    var html = head ? '<p class="photo-pick__head">' + head + '</p><ul class="sheet-rows photo-pick__rows">' + list.map(row).join('') + '</ul>' : '';
    if (q.trim() && !list.length) html = '<p class="photo-pick__none">' + L('「' + esc(q.trim()) + '」は図鑑にまだありません。', '"' + esc(q.trim()) + '" is not in the archive yet.') + '</p>';
    if (!q.trim() && !list.length) html = '<p class="photo-pick__none">' + L('名前を入れると、図鑑の名前が出ます。', 'Type a name to find it in the archive.') + '</p>';
    box.innerHTML = html;
    $('photo-pick-new').classList.toggle('d-none', !q.trim() || list.length > 3);
  }
  // draw again while the sheet is open, keeping the list where it was scrolled
  var _redrawT = 0;
  function redraw() {
    clearTimeout(_redrawT);
    _redrawT = setTimeout(function () {
      var dlg = $('photo-pick'), box = $('photo-pick-list');
      if (!dlg || !dlg.open) return;
      var y = dlg.scrollTop, by = box.scrollTop;
      draw();
      dlg.scrollTop = y; box.scrollTop = by;
    }, 30);
  }
  document.addEventListener('ao:thumbs', function () { window._thumbsReady = true; redraw(); });
  function build() {
    if ($('photo-pick')) return $('photo-pick');
    var dlg = document.createElement('dialog');
    dlg.id = 'photo-pick'; dlg.className = 'dialog-clean sheet-dialog sheet-dialog--full photo-pick';
    dlg.setAttribute('aria-labelledby', 'photo-pick-title');
    dlg.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="photo-pick-title" tabindex="-1">' + L('どの株の写真ですか', 'Which plant is it?') + '</h3>'
      + '<button type="button" class="record-sheet__close" id="photo-pick-close" aria-label="' + L('閉じる', 'Close') + '">×</button></div>'
      + '<p class="photo-pick__lead">' + L('名前を選ぶと、写真を選ぶ画面が開きます。', 'Choose the name, then the photos.') + '</p>'
      + '<input type="search" id="photo-pick-q" class="form-input" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="' + L('名前で探す（例: papil、Dark Mama）', 'Search a name (e.g. papil)') + '">'
      + '<div id="photo-pick-list" class="photo-pick__list"></div>'
      + '<p class="photo-pick__new d-none" id="photo-pick-new">' + L('図鑑にない株は、', 'A plant not in the archive: ') + '<button type="button" id="photo-pick-register">' + L('新しい種・品種として登録', 'record it as a new name') + '</button>' + L('できます。写真もそこでつけられます。', ', with its photos.') + '</p>'
      + '<input type="file" id="photo-pick-input" accept="image/jpeg,image/png,image/webp" multiple class="d-none">';
    document.body.appendChild(dlg);
    var picked = '';
    $('photo-pick-close').addEventListener('click', function () { dlg.close(); });
    $('photo-pick-q').addEventListener('input', draw);
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) { dlg.close(); return; }
      var b = e.target.closest && e.target.closest('[data-photo-pick]');
      if (b) { picked = b.getAttribute('data-photo-pick'); $('photo-pick-input').click(); return; }
      if (e.target.id === 'photo-pick-register') {
        dlg.close();
        var l = document.createElement('a');
        l.href = (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute'; l.setAttribute('data-nav', 'contribute');
        l.style.display = 'none'; document.body.appendChild(l); l.click(); l.remove();
      }
    });
    $('photo-pick-input').addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      if (!files.length || !picked) return;
      dlg.close();
      if (typeof gtag === 'function') gtag('event', 'photo_pick_choice', { mine: mine().some(function (x) { return x.name === picked; }) ? 1 : 0 });
      if (window.openPhotoSheet) window.openPhotoSheet(picked, files);
    });
    return dlg;
  }
  window.aoPost.real.aoOpenPhotoPick = function () {
    // 新しい見た目（はれだけ, 12-19）: 「自分の株を登録」 (plant-register.js), one search for your plants and the 図鑑's names
    if (window.aoPlantRegister && window.aoPlantRegister.wanted()) { window.aoPlantRegister.open(); return; }
    if (window.requireLogin && !window.requireLogin({ a: 'photo-pick', path: location.pathname })) return;
    var dlg = build();
    $('photo-pick-q').value = '';
    draw();
    if (!dlg.open) dlg.showModal();
    // the archive's thumbnails, if they have not arrived yet (the sheet draws again on 'ao:thumbs')
    if (!window._thumbsReady && typeof window.loadCultivarThumbnails === 'function') window.loadCultivarThumbnails();
    // the names you photographed count as yours too, and your newest photo on each is its thumbnail (once a visit)
    var sb = window._supabaseClient, me = window._currentUser && window._currentUser.id;
    if (sb && me && _readFor !== me) {
      _readFor = me;
      sb.from('cultivar_images').select('cultivar_name, storage_path, created_at').eq('user_id', me).is('off_archive_at', null)
        .order('created_at', { ascending: false }).limit(500).then(function (r) {
          var pv = [];
          ((r && r.data) || []).forEach(function (x) {
            var n = shown(x.cultivar_name);
            if (_myPhotoNames.indexOf(n) === -1) _myPhotoNames.push(n);
            if (!_myThumb[n] && x.storage_path) { _myThumb[n] = x.storage_path; if (/^pv:/.test(x.storage_path)) pv.push(x.storage_path); }
          });
          redraw();
          // a private photo is shown to its owner through a link that lasts an hour, as on the plant page (T125)
          pv.forEach(function (p) {
            sb.storage.from('private-images').createSignedUrl(p.slice(3), 3600).then(function (s) {
              if (s && s.data && s.data.signedUrl) { _pvUrl[p] = s.data.signedUrl; redraw(); }
            }, function () {});
          });
        }, function () { _readFor = ''; });
    }
  };
})();
