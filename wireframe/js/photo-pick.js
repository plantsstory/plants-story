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
  var _myPhotoNames = [];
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
  function thumb(name) {
    var p = window._thumbMap && window._thumbMap[name];
    var src = p && window.galleryImg ? window.galleryImg(p, 120) : '';
    return '<span class="photo-pick__thumb">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : '<span>' + L('写真なし', 'No photo') + '</span>') + '</span>';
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
  function build() {
    if ($('photo-pick')) return $('photo-pick');
    var dlg = document.createElement('dialog');
    dlg.id = 'photo-pick'; dlg.className = 'dialog-clean sheet-dialog sheet-dialog--full photo-pick';
    dlg.setAttribute('aria-labelledby', 'photo-pick-title');
    dlg.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="photo-pick-title" tabindex="-1">' + L('どの株の写真ですか', 'Which plant is it?') + '</h3>'
      + '<button type="button" class="record-sheet__close" id="photo-pick-close" aria-label="' + L('閉じる', 'Close') + '">×</button></div>'
      + '<p class="photo-pick__lead">' + L('名前を選ぶと、写真を選ぶ画面が開きます。', 'Choose the name, then the photos.') + '</p>'
      + '<input type="search" id="photo-pick-q" class="form-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + L('名前で探す（例: papil、Dark Mama）', 'Search a name (e.g. papil)') + '">'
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
  window.aoOpenPhotoPick = function () {
    if (window.requireLogin && !window.requireLogin({ a: 'photo-pick', path: location.pathname })) return;
    var dlg = build();
    $('photo-pick-q').value = '';
    draw();
    if (!dlg.open) dlg.showModal();
    // the names you photographed count as yours too (only the names, once a visit)
    var sb = window._supabaseClient, me = window._currentUser && window._currentUser.id;
    if (sb && me && !_myPhotoNames._read) {
      _myPhotoNames._read = true;
      sb.from('cultivar_images').select('cultivar_name').eq('user_id', me).limit(500).then(function (r) {
        if (r && r.data) r.data.forEach(function (x) { if (_myPhotoNames.indexOf(x.cultivar_name) === -1) _myPhotoNames.push(x.cultivar_name); });
        if (dlg.open && !$('photo-pick-q').value.trim()) draw();
      }, function () {});
    }
  };
})();
