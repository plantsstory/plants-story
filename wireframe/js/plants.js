/* ============================================================
   個人の株ページ（第1段階, owner 12-19 「その形で作り始めて」）
   One plant someone owns = one page at /plant/<id>/, tied to their profile. The species page (図鑑) stays as it is.
   Open to everyone since 12-21 (the database's own switch: plants_open()).

   Pieces:
   - photo sheet (forms.js openPhotoSheet): 「株のページ」 rows (登録済みの株 / 新しい株として記録する / 入れない)
     and a 「図鑑にも載せる」 box under each photo (default on)
   - 編集: the same photo sheet in its form mode (plant-register.js open({ edit }), prepareEdit below)
   - #page-plant: the plant page
   - 「みんなの株」 on the species page and 「株」 on the profile
   - 「図鑑に載せた写真から選ぶ」: the owner's existing species-page photos into a plant
   ============================================================ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sci(s) { return typeof italicizeSciNames === 'function' ? italicizeSciNames(esc(s)) : esc(s); }
  function sb() { return window._supabaseClient || null; }
  function me() { return window._currentUser || null; }
  // a short note replaces the one before it (保存しました then 出来事を記録しました stacked two boxes): this file's last
  // one and any plain success note still showing; notes that stay (sending…, a retry) and errors from elsewhere are
  // left to their own code
  var _lastToast = null;
  function toast(m, err, o) {
    if (typeof showToast !== 'function') return;
    var plain = !(o && (o.sticky || o.action));
    if (plain) {
      if (_lastToast && _lastToast.isConnected) _lastToast.remove();
      // a plain 「…しました」 still on screen (from here or the photo sheet) gives way too
      document.querySelectorAll('#toast-container .toast-notification:not(.toast--actionable):not(.toast-error)').forEach(function (n) { n.remove(); });
    }
    var t = showToast(m, err, o);
    _lastToast = plain ? t : _lastToast;
    return t;
  }
  function base() { return typeof _basePath === 'string' ? _basePath : '/'; }
  function shown(n) { return String(n || '').replace(' [Seedling]', ''); }

  // ---------- who, and whether the plant parts are on (off in 運営として投稿, which posts for the site) ----------
  function isAdmin(u) { return !!(u && u.app_metadata && u.app_metadata.role === 'admin'); }
  function on() { return !(window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()); }
  window.aoPlantsOn = function () { return !!me(); };
  // the sign-in is known: the session is read once (it may still be on its way when a /plant/ address opens)
  function whenAuth() {
    if (me()) return Promise.resolve(me());
    var c = sb();
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') return Promise.resolve(null);
    return c.auth.getSession().then(function (r) { return (r && r.data && r.data.session && r.data.session.user) || me(); }, function () { return me(); });
  }
  // the table is not there yet (before tonight's SQL): the plant parts stay hidden and say so to the admin once
  var _missing = false;
  function isMissing(err) { return !!(err && (err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202' || /does not exist|Could not find/i.test(err.message || ''))); }
  // silent: the photo sheet and the lists just stay as they are; the plant page says it (renderPlantPage)
  function noteMissing(err) {
    if (!isMissing(err)) return false;
    _missing = true;
    return true;
  }

  // ---------- small shared bits ----------
  var CUR_YEAR = new Date().getFullYear(), CUR_MONTH = new Date().getMonth() + 1;
  function ymText(ym) {
    if (!ym) return '';
    var m = String(ym).match(/^(\d{4})(?:-(\d{2}))?$/);
    if (!m) return '';
    if (en()) return m[2] ? MON_EN[+m[2]] + ' ' + m[1] : m[1];
    return m[1] + '年' + (m[2] ? (+m[2]) + '月' : '');
  }
  function propText(p) {
    if (p === 'seed') return L('実生（種から）', 'Seedling (from seed)');
    if (p === 'clone') return L('Clone（株分け・挿し木など）', 'Clone (division, cutting, etc.)');
    return '';
  }
  var MON_EN = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // a day for reading: 2026.6.3 in Japanese, Jun 3, 2026 in English (a dotted date reads as Japanese on the English pages)
  function dateShort(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return !m ? '' : en() ? MON_EN[+m[2]] + ' ' + (+m[3]) + ', ' + m[1] : m[1] + '.' + (+m[2]) + '.' + (+m[3]); }
  // the same, zero-padded in Japanese as the photo captions always were (2025.06.03)
  function dayText(d) { d = String(d || '').slice(0, 10); return en() ? (dateShort(d) || d) : d.replace(/-/g, '.'); }
  // a photo's address: species-page photos from the public copies; plant-only photos (pv:) by a signed address
  var _signed = {};
  function photoSrc(path, w) {
    if (!path) return Promise.resolve('');
    if (!/^pv:/.test(path)) return Promise.resolve(window.galleryImg ? window.galleryImg(path, w || 800) : '');
    if (_signed[path] && _signed[path].t > Date.now() - 50 * 60 * 1000) return Promise.resolve(_signed[path].u);
    var c = sb();
    if (!c) return Promise.resolve('');
    return c.storage.from('private-images').createSignedUrl(path.slice(3), 3600).then(function (r) {
      var u = (r && r.data && r.data.signedUrl) || '';
      if (u) _signed[path] = { u: u, t: Date.now() };
      return u;
    }, function () { return ''; });
  }
  function fillImg(img, path, w) {
    if (!img._aoErr) { img._aoErr = true; img.addEventListener('error', function () { if (img.getAttribute('src')) { img.removeAttribute('src'); var b = img.closest('.pl-ph'); if (b) b.classList.add('pl-ph--none'); } }); }
    photoSrc(path, w).then(function (u) { if (u) img.src = u; else img.closest('.pl-ph') && img.closest('.pl-ph').classList.add('pl-ph--none'); });
  }
  function avatarHtml(url, uid, cls) {
    var u = (window.usableAvatarUrl && window.usableAvatarUrl(url)) || (window.defaultAvatarUrl ? window.defaultAvatarUrl(uid) : '');
    return '<span class="' + (cls || 'pl-av') + '"><img alt="" src="' + esc(u) + '" data-fallback="' + esc(window.defaultAvatarUrl ? window.defaultAvatarUrl(uid) : '') + '"></span>';
  }
  // an icon that fails to load shows the person's leaf (no inline handlers: the page's rules forbid them)
  function wireAvatars(root) {
    root.querySelectorAll('img[data-fallback]').forEach(function (img) {
      img.addEventListener('error', function () { var f = img.getAttribute('data-fallback'); if (f && img.getAttribute('src') !== f) img.src = f; });
    });
  }
  function entryOf(name) {
    var d = (typeof cultivarData !== 'undefined' && cultivarData) || {};
    return d[name] || d[shown(name)] || d[shown(name) + ' [Seedling]'] || null;
  }
  function profileHref(o, uid) { return o && o.username ? base() + 'profile/@' + encodeURIComponent(o.username) : base() + 'profile/' + uid; }

  // ---------- data ----------
  function myPlantsOf(cultivarId) {
    var c = sb(), u = me();
    if (!c || !u || !cultivarId) return Promise.resolve([]);
    return c.from('plants').select('id,nickname,propagation,seed_mark,acquired_ym,cover_photo_id,created_at').eq('user_id', u.id).eq('cultivar_id', cultivarId)
      .order('created_at', { ascending: false }).limit(50).then(function (r) {
        if (r.error) { noteMissing(r.error); return null; }
        return r.data || [];
      }, function () { return null; });
  }
  // ブロック (12-22, blocks.js): a person hidden from me (I blocked them, or they blocked me)
  function hid(uid) { return !!(window.aoBlocks && uid && window.aoBlocks.hides(uid)); }
  var PLANT_WAIT = 20000;
  function getPlant(id) {
    var c = sb();
    if (!c) return Promise.resolve(null);
    // 12-29: a database that never answers left the page on 「読み込み中…」 for good. A slow start takes up to 8 seconds (db-pace.js), so 20
    var timer, late = new Promise(function (_, rej) { timer = setTimeout(function () { rej(new Error('get_plant: no answer')); }, PLANT_WAIT); });
    return Promise.race([c.rpc('get_plant', { p_id: id }), late]).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; }).then(function (r) {
      if (r.error) { noteMissing(r.error); throw r.error; }
      var p = r.data || null;
      return p && hid(p.user_id) ? null : p;
    });
  }
  function genusShown(name) { var g = String(name || '').split(' ')[0], gs = window._generaData || []; return gs.length ? gs.some(function (x) { return x.name === g; }) : g === 'Anthurium'; }
  function listPlants(opts) {
    var c = sb();
    if (!c) return Promise.resolve([]);
    var q = { p_cultivar_id: opts.cultivarId || null, p_user_id: opts.userId || null, p_limit: opts.limit || 60 };
    return window.aoShare('plants:' + JSON.stringify(q), function () { return c.rpc('list_plants', q).then(function (r) { return r; }); }).then(function (r) {
      if (r.error) { return noteMissing(r.error) ? null : false; }
      // owner 12-20: only the genera the site shows (genera.is_visible; Anthurium for now), as the profile's posts do
      return Array.isArray(r.data) ? r.data.filter(function (p) { return genusShown(p.cultivar_name) && !hid(p.user_id); }) : [];
    }, function () { return false; });   // false = could not load (not "no plants")
  }
  // the covers of a list of plants, for the photo sheet rows
  function coversOf(ids) {
    var c = sb();
    if (!c || !ids.length) return Promise.resolve({});
    return c.from('plant_photos').select('id,plant_id,storage_path,image_id,sort_order,cultivar_images(storage_path)').in('plant_id', ids)
      .order('sort_order', { ascending: true }).order('id', { ascending: true }).then(function (r) {
        var out = {};
        (r.data || []).forEach(function (p) {
          var path = p.storage_path || (p.cultivar_images && p.cultivar_images.storage_path) || '';
          (out[p.plant_id] = out[p.plant_id] || []).push({ id: p.id, path: path });
        });
        return out;
      }, function () { return {}; });
  }

  // ======================================================================
  // 1. Photo sheet: which plant the photos are of
  // ======================================================================
  var _pick = null;   // { name, cultivarId, plants, pub: [], value, ready }
  function sheetBlock() {
    var b = $('photo-sheet-plant');
    if (b) return b;
    var plates = $('photo-sheet-plates');
    if (!plates) return null;
    b = document.createElement('fieldset');
    b.className = 'form-group pl-pick d-none';
    b.id = 'photo-sheet-plant';
    b.innerHTML = '<legend class="form-label">' + L('どの株の写真ですか', 'Which plant is this?') + '</legend><div class="pl-pick__rows" id="photo-sheet-plant-rows"></div><span id="pl-pick-anchor" hidden></span><p class="form-hint" id="photo-sheet-plant-hint"></p>';
    var after = $('photo-sheet-add') || plates;
    after.parentNode.insertBefore(b, after.nextSibling);
    // (on the rows themselves: in the one form they sit in the 名札, out of this fieldset)
    $('photo-sheet-plant-rows').addEventListener('change', function (ev) {
      if (!(ev.target && ev.target.name === 'photo-sheet-plant' && _pick)) return;
      _pick.value = ev.target.value;
      // something written for a new plant is not used when the photos go to a plant already made: say so (owner 12-21)
      if (_pick.value !== 'new' && composing() && wroteForNew()) toast(L('書いた個体名・ルーツなどは使いません。この株には写真だけを足します', 'What you wrote (plant name, roots …) is not used. Only the photos are added to this plant.'));
      syncSheet();
    });
    b.addEventListener('click', function (ev) {
      var v = ev.target.closest('[data-pl-qvis]'); if (!v || !_pick || v.disabled) return;
      _pick.qvis = v.getAttribute('data-pl-qvis'); drawQuick();
    });
    // 12-19 Yuta: only a 実生 can be 自分だけ, so the switch follows the sheet's 「写っている株」 answer
    document.addEventListener('change', function (ev) { if (ev.target && ev.target.name === 'photo-sheet-kind' && _pick) drawQuick(); });
    return b;
  }
  // 12-19 Yuta 「現状は実生だけを非表示にできる形で他は全て表示にしましょう」: the new plant is a 実生 when its entry is a
  // seedling record, or when the sheet's 「写っている株」 says 実生 (the same answer quickCreate turns into 増え方)
  function quickProp() {
    if (!_pick) return null;
    if (_pick.seedEntry) return 'seed';
    if (markWanted()) return _pick.kabu === 'clone' || _pick.kabu === 'seed' ? _pick.kabu : null;   // not answered, or わからない (owner 12-27)
    var k = document.querySelector('#photo-sheet-kind:not(.d-none) input:checked');
    return k ? ({ original: 'clone', f_seedling: 'seed' })[k.value] || null : null;
  }
  // 公開 / 自分だけ as the plant will be made: a private record's plant is 自分だけ, a 実生 is the person's choice, the rest 公開
  function quickVis() { return _pick.isPrivate ? 'private' : quickProp() === 'seed' ? (_pick.qvis || 'public') : 'public'; }
  // 12-19 (roles' talk, admin-only new look): 「新しい株のページを作る」 asks the nickname and 公開/自分だけ right here, and
  // 株のページを作る makes the page at once; the rest of 入手の記録 is asked on the new page (the second sheet is gone)
  // the one form (owner 12-19): 個体名 right under the name (before the photos), この株のルーツ at the top of ③. Both stay
  // while the name is changed (「変える」), and only show for a new plant page.
  function ensureIndiv() {
    if ($('pl-indiv')) return;
    var sec = $('photo-sheet-sec'); if (!sec) return;
    var d = document.createElement('div');
    d.id = 'pl-indiv'; d.className = 'pl-indiv d-none';
    // SPEC 3-7: a row of the 名札 (plant-register.js drawChip; mountTag moves it in), no （任意） — the pale No.1 says it
    d.innerHTML = '<label class="form-label" for="pl-quick-nick">' + L('個体名・番号（任意）', 'Plant name or number (optional)') + '</label>'
      + '<div class="pl-indiv__q"><span aria-hidden="true">\'</span><input type="text" class="form-input" id="pl-quick-nick" maxlength="40" autocomplete="off" placeholder="No.1"><span aria-hidden="true">\'</span></div>';
    var tr = $('preg-tag-rows');
    if (tr) tr.appendChild(d); else sec.parentNode.insertBefore(d, sec);
    var inp = $('pl-quick-nick');
    inp.addEventListener('change', function () { inp.value = bareName(inp.value); });
    inp.addEventListener('input', function () {
      if (/^\s*['‘’＇"“”]/.test(inp.value)) inp.value = inp.value.replace(/^\s*['‘’＇"“”]+/, '');
      // a 原種 with a 個体名 has a ' ' part now: 「この株は」 comes (or goes when it is emptied)
      if (_pick && (markLive() !== !!_pick.markShown || (_pick.markShown && _pick.ask === 'nick'))) drawQuick(); else syncPreview();
    });
  }
  // 「この株は？」 (owner 12-27, 「selfなどなら表示しない。分からない時は表示する」): its buttons are under the name (drawKabuRow),
  // only when the name typed does not say it; nothing to type there. What is typed in the name box is read there (plant-register.js typedOf): self, S2
  // or a cross = 実生; other words (NSE, SKG) are kept as they are and nothing is decided by them. Without an answer the new
  // plant's page asks once (kabuAskHtml); 編集 has the whole of it
  function markLive() {
    if (!(_pick && composing() && _pick.value === 'new' && !_pick.seedEntry && !_pick.isPrivate)) return false;
    return _pick.markPreset != null || _pick.ask !== 'never';
  }
  // Clone is a choice for a name that points to one plant or a group of them; for a plain 原種 only with a 個体名
  function cloneOk(ask, nick) { return ask === 'always' || !!bareName(nick || ''); }
  function kabuChips(name) {
    return '<div class="photo-sheet__chips pl-mark__chips">' + [['clone', 'Clone'], ['seed', L('実生', 'Seedling')], ['none', L('わからない', 'Not sure')]].map(function (o) {
      return '<label class="photo-sheet__chip"><input type="radio" name="' + name + '" value="' + o[0] + '"> <span>' + o[1] + '</span></label>';
    }).join('') + '</div>';
  }
  function kabuCloneChip(box, on) {
    var i = box && box.querySelector('input[value="clone"]'), c = i && i.closest('.photo-sheet__chip');
    if (c) c.classList.toggle('d-none', !on);
    if (box) box.classList.toggle('is-two', !on);
  }
  // owner 12-20: a 図鑑 name but a plain 原種 (and 実生) that already carries ' ' takes no 個体名・番号
  function namedCloneOf(e, name) { return !!(e && e._type !== 'seedling' && (e._type !== 'species' || (e._tags || []).indexOf('individual') !== -1 || e._selectedFrom) && /['‘’]/.test(shown(name))); }
  function askOf(e, pendingKind) { var r = window.aoPlantRegister; return r && r.kabuAsk ? r.kabuAsk(e, pendingKind) : 'never'; }
  function markWanted() { return !!(_pick && _pick.markShown && _pick.value === 'new'); }
  // the mark as it is kept: width, quote marks and spaces put right, nothing that reads as markup, 40 letters at most;
  // S1 is self (owner 12-20 「Self でいい」). Empty = no mark (still a 実生)
  function cleanMark(v) {
    var s = String(v == null ? '' : v);
    try { s = s.normalize('NFKC'); } catch (e) { /* old browser */ }
    s = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[<>\[\]{}\\]|[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    s = s.replace(/(\S) [xX](?= \S)/g, '$1 ×').slice(0, 40).trim();   // Tezula x RA10 → Tezula × RA10
    return /^(?:s1|self)$/i.test(s) ? 'self' : s;
  }
  function markText() {
    return markWanted() ? cleanMark(_pick.markPreset || '') : '';
  }
  // the name of a plant: Anthurium papillilaminum 'Ralph Lynam'
  function plantName(name, nick, mark) { var b = bareName(nick); return shown(name) + (b ? ' \'' + b + '\'' : '') + (mark ? ' ' + mark : ''); }
  // owner 12-27 (B): how the plant was multiplied and what was written about it (plants.seed_mark) are a line of their own
  // under the name — 「実生・self」「実生・self・'Tezula' × 'RA10'」「Clone・SKG」— never part of it. Kept as the chosen one of
  // the four, then 「・」, then the free words
  var WAY_Q = ['self', 'sib', 'S2', 'F2'];
  function splitWay(m) {
    var x = /^(self|sib|S2|F2)(?:・(.+))?$/i.exec(m || '');
    return x ? { q: WAY_Q.filter(function (w) { return w.toLowerCase() === x[1].toLowerCase(); })[0], t: x[2] || '' } : { q: '', t: m || '' };
  }
  // only these words say 「from seed」; a seller's letters typed after the name (NSE, SKG) do not (owner 12-27)
  // (a cross does: 'Tezula' × 'RA10')
  function seedyMark(m) { return /\S × \S/.test(m || '') || /^(?:self(?:ing|ed)?|sibs?|sibling|[sf]\d{1,2})(?=$|[^a-z0-9])/i.test(m || ''); }
  function wayOf(prop, mark) {
    var w = prop !== 'seed' ? { q: '', t: mark || '' } : splitWay(mark);
    return [prop === 'clone' ? 'Clone' : prop === 'seed' ? L('実生', 'Seedling') : '', w.q, w.t].filter(Boolean).join(L('・', ' · '));
  }
  function wayText(p) { return p ? wayOf(p.propagation, p.seed_mark) : ''; }
  // in plain text (a page's title, a shared title): the name, then the line in brackets; a bare 「Clone」 is not said
  function fullName(p) { var w = p.propagation === 'clone' && !p.seed_mark ? '' : wayText(p); return plantName(p.cultivar_name, p.nickname, '') + (w ? L('（' + w + '）', ' (' + w + ')') : ''); }
  // in a cross made of two plants the self / S2 of a parent does go with its name: ('Ace of Spades' self) × …
  function crossMark(c) {
    if (c.propagation === 'clone' || !c.seed_mark) return '';
    return splitWay(c.seed_mark).q || (/^F\d{1,2}$/i.test(c.seed_mark) ? c.seed_mark : '');
  }
  function KABU_Q() { return L('この株は？', 'Is this plant a …?'); }
  function cloneNote() { return L('Clone は、株分けや組織培養で増えた株です。オリジナルの株でなくても選べます。', 'A clone is a plant multiplied by division or tissue culture. It does not have to be the original.'); }
  // under the buttons of 「この株は？」; c: Clone is one of them
  function kabuNote(c) { return (c ? cloneNote() + L('', ' ') : '') + L('実生は、種から育てた株です。', 'A seedling is a plant raised from seed.'); }
  function wayBtns() { return WAY_Q.map(function (w) { return '<button type="button" class="ph-part__b" data-way-q="' + w + '" aria-pressed="false">' + w + '</button>'; }).join(''); }
  // the four and the free words, in 編集 only: one box, id = the free field
  function wayFields(id) {
    return '<p class="form-hint pl-way__clone" data-way-clone hidden>' + cloneNote() + '</p>'
      + '<div class="pl-way__seed" data-way-seed hidden><span class="form-label" id="' + id + '-l">' + L('self や sib など（任意）', 'self, sib and so on (optional)') + '</span>'
      +   '<div class="pl-way__row" role="group" aria-labelledby="' + id + '-l">' + wayBtns() + '</div></div>'
      + '<label class="form-label" for="' + id + '">' + L('その他（短い言葉で自由に・任意）', 'Other (a few words, optional)') + '</label>'
      + '<input type="text" class="form-input pl-mark__other" id="' + id + '" maxlength="35" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">';
  }
  function showWay(box, prop) {
    if (!box) return;
    box.querySelector('[data-way-clone]').hidden = prop !== 'clone';
    box.querySelector('[data-way-seed]').hidden = prop !== 'seed';
    box.querySelector('input').placeholder = prop === 'seed' ? L('例: 親の名前', 'e.g. its parents') : L('例: SKG', 'e.g. SKG');
  }
  function fillWay(box, prop, mark) {
    if (!box) return;
    var w = prop !== 'seed' ? { q: '', t: mark || '' } : splitWay(mark);
    box.querySelectorAll('[data-way-q]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-way-q') === w.q)); });
    box.querySelector('input').value = w.t;
  }
  function readWay(box, prop) {
    if (!box) return '';
    var b = prop === 'seed' ? box.querySelector('[data-way-q][aria-pressed="true"]') : null, q = b ? b.getAttribute('data-way-q') : '', t = cleanMark(box.querySelector('input').value);
    if (t && splitWay(t).q === q) t = splitWay(t).t;   // self pressed and written: once
    return cleanMark([q, t].filter(Boolean).join('・'));
  }
  // one of the four pressed again is taken back
  function wireWay(box) {
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-way-q]'); if (!b) return;
      var on = b.getAttribute('aria-pressed') !== 'true';
      box.querySelectorAll('[data-way-q]').forEach(function (x) { x.setAttribute('aria-pressed', String(on && x === b)); });
    });
    var i = box.querySelector('input');
    i.addEventListener('change', function () { i.value = cleanMark(i.value); });
  }
  // 「この株は？」 at the foot of the 名札, not there when 'Galaxy' self or a cross was typed. The answer is kept in _pick (kabu, and self・sib・S2・F2 at the
  // head of markPreset), so the row can be made again whenever the 名札 is drawn
  function kabuFormMark(q) { return cleanMark([q, splitWay(cleanMark(_pick.markPreset || '')).t].filter(Boolean).join('・')); }
  function drawKabuRow() {
    var hem = newSlot() || $('preg-tag-hem'), box = $('pl-kabu-row');
    if (_pick && _pick.kabuTyped == null) _pick.kabuTyped = !!_pick.kabu;   // the name typed said 実生
    if (!markWanted() || !hem || _pick.kabuTyped) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'pl-kabu-row'; box.className = 'pl-kabu-row';
      var b = function (v, t) { return '<button type="button" class="ph-part__b" data-kabu-f="' + v + '" aria-pressed="false">' + t + '</button>'; };
      box.innerHTML = '<div class="pl-kabu-ask__line"><span class="form-label" id="pl-kabu-row-l">' + KABU_Q() + L('（任意）', ' (optional)') + '</span><div class="pl-kabu-ask__row" role="group" aria-labelledby="pl-kabu-row-l">' + b('clone', 'Clone') + b('seed', L('実生', 'Seedling')) + b('none', L('わからない', 'Not sure')) + '</div></div>'
        + '<p class="form-hint" data-kabu-note></p>'
        + '<div class="pl-kabu-ask__line" data-kabu-seed><span class="form-label" id="pl-kabu-row-s">' + L('self や sib など（任意）', 'self, sib and so on (optional)') + '</span><div class="pl-kabu-ask__row" role="group" aria-labelledby="pl-kabu-row-s">' + wayBtns() + '</div></div>';
      // pressed again = taken back
      box.addEventListener('click', function (ev) {
        var k = ev.target.closest('[data-kabu-f]'), q = ev.target.closest('[data-way-q]');
        if (!_pick || !(k || q)) return;
        if (k) { _pick.kabu = _pick.kabu === k.getAttribute('data-kabu-f') ? '' : k.getAttribute('data-kabu-f'); if (_pick.kabu !== 'seed') _pick.markPreset = kabuFormMark(''); }
        else { var w = q.getAttribute('data-way-q'); _pick.markPreset = kabuFormMark(splitWay(cleanMark(_pick.markPreset || '')).q === w ? '' : w); }
        drawQuick();
      });
    }
    if (box.parentNode !== hem) hem.appendChild(box);
    var nick = $('pl-quick-nick'), way = splitWay(cleanMark(_pick.markPreset || '')), c = cloneOk(_pick.ask, nick && nick.value) || !!way.t;
    if (!c && _pick.kabu === 'clone') _pick.kabu = '';   // the 個体名 was taken out again
    var seed = _pick.kabu === 'seed';
    box.querySelectorAll('[data-kabu-f]').forEach(function (n) { var v = n.getAttribute('data-kabu-f'); n.setAttribute('aria-pressed', String(v === _pick.kabu)); n.classList.toggle('d-none', v === 'clone' && !c); });
    box.querySelectorAll('[data-way-q]').forEach(function (n) { n.setAttribute('aria-pressed', String(seed && n.getAttribute('data-way-q') === way.q)); });
    var note = box.querySelector('[data-kabu-note]'); note.hidden = seed; note.textContent = kabuNote(c);
    box.querySelector('[data-kabu-seed]').hidden = !seed;
  }
  // the 名札 (plant-register.js drawChip): 個体名・番号 as its row. It lives by the
  // photos' heading otherwise, so what was typed in them is kept while the 名札 is drawn again (parkTag)
  function mountTag() { mountTag0(); mountPick(); syncPreview(); }
  // the place right under 「株を追加」 in 「どの株に入れますか」, for what belongs to the new plant: its 個体名 and 「この株は？」
  // (owner 12-28 「株を追加の下に個体名を入れる項目も引っつけて」); null when there is no list to choose from
  function newSlot() { var n = $('pl-new-slot'), r = $('photo-sheet-plant-rows'); return n && r && composing() && !r.classList.contains('d-none') ? n : null; }
  // 個体名 out of the list before the list is written again (what was typed stays in it)
  function nickHome() {
    var a = $('pl-indiv'), n = $('pl-new-slot'), sec = $('photo-sheet-sec');
    if (a && n && sec && n.contains(a)) sec.parentNode.insertBefore(a, sec);
  }
  // the rows back in their fieldset (before the 名札 is drawn again, or when the sheet is not the one form)
  function parkPick() {
    nickHome();
    var r = $('photo-sheet-plant-rows'), a = $('pl-pick-anchor'), n = $('pl-pick-note');
    if (r && a && r.nextSibling !== a) a.parentNode.insertBefore(r, a);
    if (n && n.parentNode) n.parentNode.removeChild(n);
    var lg = document.querySelector('#photo-sheet-plant > legend'); if (lg) lg.classList.remove('d-none');
  }
  // the one form: 「どの株に入れますか」 first, in the 名札 right under the name (before 個体名), with one line when a
  // plant already made is chosen
  function mountPick() {
    var r = $('photo-sheet-plant-rows'), tr = $('preg-tag-rows');
    if (!r || !composing() || !tr || !(_pick && !_pick.edit)) { parkPick(); return; }
    if (r.nextSibling !== tr || r.parentNode !== tr.parentNode) tr.parentNode.insertBefore(r, tr);
    var n = $('pl-pick-note');
    if (!n) { n = document.createElement('p'); n.id = 'pl-pick-note'; n.className = 'form-hint pl-pick__note'; }
    if (n.previousSibling !== r) r.parentNode.insertBefore(n, r.nextSibling);
    var other = !!(_pick && _pick.value && _pick.value !== 'new' && _pick.value !== 'none' && !r.classList.contains('d-none'));
    n.textContent = other ? L('この株に写真を足します。個体名やルーツを変えるときは、その株の「編集」から', 'The photos are added to this plant. To change its plant name or roots, use "Edit" on that plant.') : '';
    n.hidden = !other;
    // nothing of ③ is asked for a plant already made: its heading goes too
    var lg = document.querySelector('#photo-sheet-plant > legend'); if (lg) lg.classList.toggle('d-none', other);
  }
  function wroteForNew() {
    return ['pl-quick-nick', 'pl-quick-roots', 'pl-quick-year', 'pl-quick-month', 'pl-quick-link', 'pl-quick-origin-body', 'pl-quick-origin-src'].some(function (id) { var el = $(id); return !!(el && String(el.value || '').trim()); });
  }
  function parkTag() {
    parkPick();
    var sec = $('photo-sheet-sec');
    if (!sec) return;
    var el = $('pl-indiv'); if (el && el.closest('#preg-chip')) sec.parentNode.insertBefore(el, sec);
    parkEdit();
  }
  // 「こう登録します：」 (plan B, owner 12-20): the whole name the new plant will have, in the footer above the button,
  // with 直す back to where the name was made (plant-register.js). Only while a new plant is made in the one form
  function ensureFinal() {
    var p = $('pl-final'); if (p) return p;
    var dlg = $('photo-sheet'), acts = dlg && dlg.querySelector('.dialog-actions'); if (!acts) return null;
    p = document.createElement('div'); p.id = 'pl-final'; p.className = 'pl-final'; p.hidden = true; p.setAttribute('aria-live', 'polite');
    acts.insertBefore(p, acts.firstChild);
    p.addEventListener('click', function (ev) { if (ev.target.closest('[data-pl-fix]') && window.aoPlantRegister && window.aoPlantRegister.fix) window.aoPlantRegister.fix(); });
    return p;
  }
  function syncPreview() {
    drawKabuRow();
    var inp = $('pl-quick-nick'), a = $('pl-indiv');
    var nick = inp && a && a.contains(inp) && !a.classList.contains('d-none') ? bareName(inp.value) : '';
    var want = !!(_pick && composing() && _pick.value === 'new');
    var p = want ? ensureFinal() : $('pl-final');
    if (!p) return;
    p.hidden = !want;
    if (!want) { p.innerHTML = ''; return; }
    var way = markWanted() ? wayOf(quickProp(), markText()) : '';
    // SPEC 3-10: the name only (Clone / 種から, the parents and 図鑑に載るか are said in the 名札 and the 実生 card)
    p.innerHTML = '<span class="pl-final__lab">' + L('こう登録します', 'Saved as') + '</span><b class="pl-final__name">' + sci(plantName(_pick.name, nick, '')) + (way ? '<span class="pl-final__way">' + esc(way) + '</span>' : '') + '</b>'
      + '<button type="button" class="preg-link pl-final__fix" data-pl-fix>' + L('直す', 'Fix') + '</button>'
      + (originHasText('pl-quick') ? '<span class="pl-final__more">' + L('図鑑に由来の説も載せます', 'An origin account goes in the archive too') + '</span>' : '');
    // the 名札's name follows the 個体名 as it is typed (SPEC 3-7)
    var tn = $('preg-tag-name');
    if (tn && !_pick.loose) tn.innerHTML = sci(plantName(_pick.name, nick, ''));
  }
  // ---------- 自分の実生's 母・父 (owner 12-20 「自分の実生のメリットは親を紐付け出来ること」): optional, chosen with the
  // edit sheet's picker (your plants, or another's by its address, which waits for its owner's OK), linked with
  // set_plant_links right after the plant is made ----------
  var _sdl = { mother: null, father: null }, _sdlWay = '', _sdlOwnP = null, _sdlBox = null, _sdlOn = null;
  function seedParentsReset() { _sdl = { mother: null, father: null }; _sdlWay = ''; _sdlOwnP = null; _sdlBox = null; _sdlOn = null; }
  // a parent's name as its card shows it, without 「Anthurium 」; a cross in brackets when it is one side of another
  function sdlBare(n) { return shown(n || '').replace(/^Anthurium\s+/, ''); }
  function sdlPar(n) { return /[×✕]/.test(n) ? '(' + n + ')' : n; }
  function sdlName(x) {
    var c = (x && x.card) || {};
    return sdlPar(sdlBare(plantName(c.cultivar_name || '', c.nickname || '', crossMark(c))));
  }
  function sdlSameName(m, fa) {
    var a = m.card || {}, b = fa.card || {};
    return !!((a.cultivar_id && a.cultivar_id === b.cultivar_id) || (a.cultivar_name && shown(a.cultivar_name) === shown(b.cultivar_name)));
  }
  // a parent that is a cross with nothing after it (no 個体名, no mark): 「A × B」, for 「A × B F2」
  function sdlBareCross(x) {
    var c = (x && x.card) || {}, n = sdlBare(c.cultivar_name);
    return !c.nickname && !crossMark(c) && /[×✕]/.test(n) ? n : '';
  }
  // the ways the parents write the name, the first the one used unless another is chosen (owner 12-20 「F1表記の優先度は
  // 低めです。実際は〇〇×△△がいい。そのまたselfは (〇〇×△△)×self もしくは〇〇×△△ F2。sibだと(〇〇×△△)×sib」):
  //   the same plant: 「X self」; a cross → 「(A × B) × self」, or 「A × B F2」
  //   two plants of one cross name: 「(A × B) × sib」, or 母 × 父
  //   two plants of one other name: 母 × 父 (each with its 個体名), or 「X F1」
  //   two names: 母 × 父; one parent only: nothing (the person writes it)
  // → [{ k: 'self' | 'f2' | 'sib' | 'cross' | 'f1', name }] or []
  function sdlWays() {
    var m = _sdl.mother, fa = _sdl.father;
    if (!m || !fa || !sdlName(m) || !sdlName(fa)) return [];
    var cross = { k: 'cross', name: sdlName(m) + ' × ' + sdlName(fa) };
    if (m.id === fa.id) {
      if (!/[×✕]/.test(sdlName(m))) return [{ k: 'self', name: sdlName(m) + ' self' }];
      var bc = sdlBareCross(m);
      return [{ k: 'self', name: sdlName(m) + ' × self' }].concat(bc ? [{ k: 'f2', name: bc + ' F2' }] : []);
    }
    if (!sdlSameName(m, fa)) return [cross];
    var base = sdlPar(sdlBare((m.card || {}).cultivar_name));
    if (/[×✕]/.test(base)) return [{ k: 'sib', name: base + ' × sib' }, cross];
    return [cross, { k: 'f1', name: (sdlName(m) === sdlName(fa) ? sdlName(m) : base) + ' F1' }];
  }
  function sdlWayOf(ws) { return ws.filter(function (w) { return w.k === _sdlWay; })[0] || ws[0] || null; }
  function seedFormula() { var w = sdlWayOf(sdlWays()); return w ? w.name : ''; }
  // the way the name is written now and the other one, for the two buttons under the field; null when there is one way
  function seedWays() {
    var ws = sdlWays(), on = sdlWayOf(ws);
    return ws.length > 1 ? { on: on.k, ways: ws.map(function (w) { return { k: w.k, name: w.name }; }) } : null;
  }
  function seedSetWay(k) { _sdlWay = k || ''; }
  // the other way to write it ('cross' / 'f1' / 'f2' / 'sib' / 'self'), '' when there is one
  function seedFormulaAlt() { var w = seedWays(); return w ? w.ways.filter(function (x) { return x.k !== w.on; })[0].k : ''; }
  function seedToggleF1() { var w = seedWays(); if (w) _sdlWay = seedFormulaAlt(); }
  // the person's plants of a 図鑑 name (「母に自分の 'Galaxy' を選びますか？」), read once per form
  function seedOwnOf(name) {
    if (!me() || !sb()) return Promise.resolve([]);
    _sdlOwnP = _sdlOwnP || ownPlants();
    return _sdlOwnP.then(function (list) { return list.filter(function (q) { return shown(q.cultivar_name) === shown(name); }); });
  }
  function seedHasMother() { return !!_sdl.mother; }
  function seedHas(role) { return !!_sdl[role]; }
  // [選ぶ]: one plant of that name is the 母 (or 父, SPEC2 4-C) at once; several open the picker with only them
  function seedPickMother(name) { seedPickParent('mother', name); }
  function seedPickParent(role, name) {
    var changed = function () { if (_sdlBox) sdlDraw(_sdlBox, _sdlOn); if (_sdlOn) _sdlOn(); syncPreview(); };
    seedOwnOf(name).then(function (list) {
      if (!list.length) return;
      if (list.length > 1) { openLinkPicker(role, { lin: _sdl, name: L('自分の実生', 'My seedling'), only: name, done: changed }); return; }
      var q = list[0];
      coversOf([q.id]).then(function (cv) {
        var l = cv[q.id] || [], ch = l.filter(function (z) { return z.id === q.cover_photo_id; })[0];
        q.cover_path = ch ? ch.path : (l.length ? l[l.length - 1].path : '');
        _sdl[role] = { id: q.id, card: q, state: 'ok' };
        changed();
      });
    });
  }
  // one row: 母／種子親 or 父／花粉親 at the left; ＋ 選ぶ, or the plant (photo, name, whose, ×). 父 can be 母's plant (self)
  function sdlRowHtml(role) {
    var x = _sdl[role], m = _sdl.mother, lab = role === 'mother' ? [L('母', 'Mother'), L('種子親', 'seed parent')] : [L('父', 'Father'), L('花粉親', 'pollen parent')];
    var v;
    if (!x) {
      v = '<div class="pl-sdl__pick"><button type="button" class="pl-sdl__add" data-lin-slot="' + role + '" data-lin-pick="' + role + '">' + L('＋ 選ぶ', '+ Choose') + '</button>'
        + (role === 'father' && m && !m.hidden ? '<button type="button" class="pl-sdl__self" data-sdl-self>' + L('母と同じ株（self）', 'The mother\'s plant (self)') + '</button>' : '') + '</div>';
    } else if (x.hidden) {
      v = '<div class="pl-sdl__val pl-sdl__val--x"><span class="pl-sdl__t"><small>' + L('今は見られない株です（自分だけになったか、消えました）', 'This plant can\'t be seen now (set to only me, or deleted).') + '</small></span>'
        + '<button type="button" class="pl-sdl__x" data-lin-x="' + role + '" aria-label="' + L('外す', 'Remove') + '">✕</button></div>';
    } else {
      var c = x.card || {}, other = me() && c.user_id && c.user_id !== me().id;
      var sub = role === 'father' && m && m.id === x.id ? L('母と同じ株', 'The mother\'s plant') : ownerLine(c) + (nickMark(c) ? L('・', ' · ') + nickMark(c) : '');
      v = '<div class="pl-sdl__val"><span class="pl-sdl__img pl-ph"><img alt="" data-src-path="' + esc(c.cover_path || '') + '"></span>'
        + '<span class="pl-sdl__t"><b>' + sci(c.cultivar_name || '') + '</b><small>' + sub + (other && x.state === 'pending' ? L('・相手の確認待ち', ' · waiting for the owner\'s OK') : '') + '</small></span>'
        + '<button type="button" class="pl-sdl__x" data-lin-x="' + role + '" aria-label="' + L('外す', 'Remove') + '">✕</button></div>'
        + (other ? '<p class="pl-lin__warn">' + linWarn() + '</p>' : '');
    }
    return '<div class="pl-sdl__row" data-sdl-row="' + role + '"><span class="pl-sdl__lab">' + lab[0] + '<small>' + lab[1] + '</small></span>' + v + '</div>';
  }
  function sdlDraw(box, onChange) {
    box.innerHTML = '<p class="pl-sdl__cap">' + L('親株（任意）', 'Parents (optional)') + '</p><div class="pl-sdl">' + sdlRowHtml('mother') + '<div data-sdl-hint></div>' + sdlRowHtml('father') + '<div data-sdl-hint-f></div></div>';
    box.querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
    box.onclick = function (ev) {
      var changed = function () { sdlDraw(box, onChange); if (onChange) onChange(); syncPreview(); };
      var lp = ev.target.closest('[data-lin-pick]');
      if (lp) { openLinkPicker(lp.getAttribute('data-lin-pick'), { lin: _sdl, name: L('自分の実生', 'My seedling'), done: changed }); return; }
      var lx = ev.target.closest('[data-lin-x]');
      if (lx) { _sdl[lx.getAttribute('data-lin-x')] = null; changed(); return; }
      if (ev.target.closest('[data-sdl-self]') && _sdl.mother) { _sdl.father = _sdl.mother; changed(); }
    };
  }
  function mountSeedParents(box, onChange) { if (box && on()) { _sdlBox = box; _sdlOn = onChange; sdlDraw(box, onChange); } }
  function linkSeedParents(id, par) {
    var c = sb();
    if (!c || !par || (!par.from && !par.mother && !par.father)) return;
    var bad = function () {
      toast(L('株は追加しました。親株とのつながりは保存できませんでした。株のページの「編集」からもう一度選べます', 'The plant was added, but its parents were not linked. Choose them again in Edit on the plant page.'), true,
        { sticky: true, action: { label: L('株のページ', 'Plant page'), fn: function () { openPlant(id); } } });
    };
    c.rpc('set_plant_links', { p_plant_id: id, p_from: par.from || null, p_mother: par.mother || null, p_father: par.father || null }).then(function (r) {
      if (r.error || (r.data && r.data.success === false)) { bad(); return; }
      refreshIfShown(id);
    }, bad);
  }
  // ---------- one plant form (owner 12-21 「株を追加と編集は同じフォーム」): 入手日 (or 播種日), あなたの株のルーツ, 関連リンク —
  // the same block, the same words and the same checks in ＋投稿's form and in 編集 ----------
  // --- plant fields (pure)
  // year + month as kept in plants.acquired_ym ('2024' / '2024-05'): null when both are empty
  function ymOf(y, m, nowY, nowM) {
    y = String(y == null ? '' : y).trim(); m = String(m == null ? '' : m).trim();
    if (!y && !m) return null;
    if (m && !y) return { error: 'month_only' };
    if (+y > nowY || (m && +y === nowY && +m > nowM)) return { error: 'future' };
    return { ym: m ? y + '-' + (m.length < 2 ? '0' + m : m) : y };
  }
  // a plant the person sowed (自分の実生: no 図鑑 name, from seed): its date is 播種日
  function isSown(p) { return !!(p && !p.cultivar_id && p.propagation === 'seed'); }
  function dateLabel(p) { return isSown(p) ? L('播種日', 'Sown') : L('入手日', 'Acquired'); }
  // the 由来 block (owner 12-21): only for a Clone / Hybrid name (不明 is a Clone), a new 交配種 name, never a 原種, a
  // 自分の実生, a private record or a seedling record. pick: { pending, loose, isPrivate, entry }
  function originWanted(pick) {
    if (!pick || pick.loose) return false;
    if (pick.pending) return pick.pending.kind === 'other';
    var e = pick.entry;
    if (!e || e._isPrivate || pick.isPrivate) return false;
    return e._type === 'clone' || e._type === 'hybrid';
  }
  // --- end plant fields
  function ymOptions() {
    var years = '<option value="">' + L('年', 'Year') + '</option>';
    for (var y = CUR_YEAR; y >= 1980; y--) years += '<option value="' + y + '">' + L(y + '年', String(y)) + '</option>';
    var months = '<option value="">' + L('月', 'Month') + '</option>';
    for (var m = 1; m <= 12; m++) months += '<option value="' + (m < 10 ? '0' : '') + m + '">' + L(m + '月', MON_EN[m]) + '</option>';
    return { years: years, months: months };
  }
  function rootsPh(seed) { return seed ? '' : L('入手元や、それより前のルーツ', 'Where you got it, and where it came from before'); }
  // ids: pfx-year, pfx-month, pfx-roots, pfx-link (and pfx-link-g, the link's group, shown once plants.link_url is known)
  function plantFieldsHtml(pfx, o) {
    o = o || {};
    var yo = ymOptions();
    return '<div class="form-group pl-fields__g"><span class="form-label" id="' + pfx + '-when-l">' + (o.seed ? L('播種日（任意）', 'Date sown (optional)') : L('入手日（任意）', 'Date acquired (optional)')) + '</span>'
      + '<div class="pl-ym" role="group" aria-labelledby="' + pfx + '-when-l"><select class="form-select" id="' + pfx + '-year" aria-label="' + L('年', 'Year') + '">' + yo.years + '</select>'
      + '<select class="form-select" id="' + pfx + '-month" aria-label="' + L('月', 'Month') + '">' + yo.months + '</select></div></div>'
      + '<div class="form-group pl-fields__g"><label class="form-label" for="' + pfx + '-roots">' + L('あなたの株のルーツ（任意）', 'Your plant\'s roots (optional)') + '</label>'
      + '<textarea class="form-textarea form-input" id="' + pfx + '-roots" rows="3" maxlength="2000" placeholder="' + esc(rootsPh(o.seed)) + '"></textarea></div>'
      + '<div class="form-group pl-fields__g d-none" id="' + pfx + '-link-g"><label class="form-label" for="' + pfx + '-link">' + L('関連リンク（任意）', 'Link (optional)') + '</label>'
      + '<input type="url" class="form-input" id="' + pfx + '-link" maxlength="500" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://"></div>';
  }
  // the date's label and the roots' example follow whether the plant is one the person sowed
  function setFieldsSeed(pfx, seed) {
    var l = $(pfx + '-when-l'); if (l) l.textContent = seed ? L('播種日（任意）', 'Date sown (optional)') : L('入手日（任意）', 'Date acquired (optional)');
    var r = $(pfx + '-roots'); if (r) r.placeholder = rootsPh(seed);
  }
  function wireLinkField(pfx) { linkCol().then(function (ok) { var g = $(pfx + '-link-g'); if (g) g.classList.toggle('d-none', !ok); }); }
  // v: { acquired_ym, memo, link_url } (a plant, or a draft)
  function fillPlantFields(pfx, v) {
    v = v || {};
    var ym = String(v.acquired_ym || '').split('-');
    var put = function (id, x) { var el = $(pfx + '-' + id); if (el) el.value = x || ''; };
    put('year', ym[0]); put('month', ym[1]); put('roots', v.memo); put('link', v.link_url);
  }
  // → { acquired_ym, memo, link_url? } or null (said and focused). Fields not shown are not read
  function readPlantFields(pfx, o) {
    o = o || {};
    var y = $(pfx + '-year'), m = $(pfx + '-month'), r = $(pfx + '-roots'), lk = $(pfx + '-link'), lg = $(pfx + '-link-g');
    var out = { acquired_ym: null, memo: null };
    if (!y || !r) return out;
    var ym = ymOf(y.value, m ? m.value : '', CUR_YEAR, CUR_MONTH);
    if (ym && ym.error === 'month_only') return bad(y, L('月を選ぶときは年も選んでください', 'Choose a year with the month.'));
    if (ym && ym.error === 'future') return bad(m && m.value ? m : y, o.seed ? L('播種日が先の日付になっています', 'The date is in the future.') : L('入手日が先の日付になっています', 'The date is in the future.'));
    out.acquired_ym = ym ? ym.ym : null;
    var memo = r.value.trim();
    if (memo.length > 2000) return bad(r, L('ルーツは 2000 文字までです', 'Roots: up to 2000 characters'));
    out.memo = memo || null;
    if (lk && lg && !lg.classList.contains('d-none') && _linkColOk) {
      var w = webLink(lk.value);
      if (w === null) return bad(lk, L('関連リンクは https:// で始まるアドレスを入れてください', 'The link must be a web address (https://…).'));
      out.link_url = w || null;
    }
    return out;
  }
  function ensureRoots() {
    if ($('pl-roots')) return;
    var b = $('photo-sheet-plant'), rows = $('pl-pick-anchor'); if (!b || !rows) return;
    var d = document.createElement('div');
    d.id = 'pl-roots'; d.className = 'pl-roots pl-fields d-none';
    d.innerHTML = plantFieldsHtml('pl-quick', { seed: !!(_pick && _pick.loose) });
    b.insertBefore(d, rows);
    wireLinkField('pl-quick');
  }
  // ---------- 〈名前〉の由来 (owner 12-21): what is known about the name itself, a 由来の説 in the 図鑑 — a thing apart from
  // this plant's roots (its own ground, a green rule, 「図鑑に載ります」). Sent only when written, after the plant ----------
  function originCount(name) {
    var e = entryOf(name);
    return e && Array.isArray(e.origins) ? e.origins.filter(function (o) { return o && o._type !== 'formula'; }).length : 0;
  }
  function bareNameHtml(name) { return sci(shown(name)).replace(/^<i>Anthurium ([^<]*)<\/i>/, '<i>$1</i>').replace(/^Anthurium /, ''); }
  function originHeadHtml(pfx, name) {
    var n = originCount(name), href = typeof entryPathOf === 'function' ? base() + entryPathOf(shown(name)) + '/#origins-container' : '';
    return '<label class="form-label pl-origin__h" for="' + pfx + '-origin-body">' + L(bareNameHtml(name) + ' の由来（任意）', 'Origin of ' + bareNameHtml(name) + ' (optional)') + '</label>'
      + '<span class="pl-origin__tag">' + L('図鑑に載ります', 'Goes in the archive') + '</span>'
      + (n > 0 && href ? '<a class="pl-origin__more" href="' + esc(href) + '" target="_blank" rel="noopener">' + L('いまの説 ' + n + ' 件を見る ›', 'Read the ' + n + (n === 1 ? ' account' : ' accounts') + ' so far ›') + '</a>' : '');
  }
  function originBlockHtml(pfx, name) {
    return '<div class="pl-origin__head" id="' + pfx + '-origin-head">' + originHeadHtml(pfx, name) + '</div>'
      + '<textarea class="form-textarea form-input" id="' + pfx + '-origin-body" rows="3" maxlength="2000" placeholder="' + L('誰が・いつ・どこで。分かっていることだけ', 'Who, when, where. Only what is known') + '"></textarea>'
      + '<label class="form-label" for="' + pfx + '-origin-src">' + L('出典（任意）', 'Source (optional)') + '</label>'
      + '<input type="url" class="form-input" id="' + pfx + '-origin-src" maxlength="500" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://">';
  }
  // draw (or hide) the block in place; its words stay while the name changes, the heading follows the name
  function drawOrigin(pfx, at, name, want) {
    var box = $(pfx + '-origin');
    if (!want) { if (box) box.classList.add('d-none'); return; }
    if (!box) {
      if (!at || !at.parentNode) return;
      box = document.createElement('div');
      box.id = pfx + '-origin'; box.className = 'pl-origin';
      box.innerHTML = originBlockHtml(pfx, name);
      at.parentNode.insertBefore(box, at.nextSibling);
      box.dataset.name = name;
      var b = $(pfx + '-origin-body'); if (b) b.addEventListener('input', function () { syncPreview(); });
    } else if (box.dataset.name !== name) { $(pfx + '-origin-head').innerHTML = originHeadHtml(pfx, name); box.dataset.name = name; }
    box.classList.remove('d-none');
  }
  // → { body, source } (body '' = nothing to send) or null (a source that is not a web address: said and focused)
  function readOriginBlock(pfx) {
    var box = $(pfx + '-origin'), b = $(pfx + '-origin-body'), sr = $(pfx + '-origin-src');
    if (!box || box.classList.contains('d-none') || !b) return { body: '', source: '' };
    var body = b.value.trim(), src = sr ? webLink(sr.value) : '';
    if (!body) return { body: '', source: '' };
    if (src === null) return bad(sr, L('出典は https:// で始まるアドレスを入れてください', 'The source must be a web address (https://…).'));
    return { body: body.slice(0, 2000), source: src || '' };
  }
  function originHasText(pfx) { var box = $(pfx + '-origin'), b = $(pfx + '-origin-body'); return !!(box && !box.classList.contains('d-none') && b && b.value.trim()); }
  // the 図鑑 form's own gates, before anything is written: the display name, then the 15 s limit
  function originGate() {
    if (window.aoNameGate && window.aoNameGate()) return false;
    if (typeof rateLimit === 'function' && !rateLimit('add_origin', 15000)) { toast(L('しばらくお待ちください', 'Please wait a moment'), true); return false; }
    return true;
  }
  var _originSent = {};   // plant id → the name a 由来の説 went to in this visit (the one line on the plant page)
  function saveOriginFor(name, o, plantId) {
    var e = entryOf(name);
    var structured = { origin_type: (e && e._type) || 'clone', notes: o.body };
    if (o.source) structured.citation_links = [{ url: o.source }];
    var ready = window.aoSaveOrigin ? Promise.resolve() : (window.aoPost && window.aoPost.load ? window.aoPost.load() : Promise.reject(new Error('no post bundle')));
    ready.then(function () {
      if (!window.aoSaveOrigin) throw new Error('no aoSaveOrigin');
      return window.aoSaveOrigin(shown(name), { body: o.body, bodyGenerated: false, structured: structured, sources: o.source ? [o.source] : [] });
    }).then(function () {
      _originSent[plantId] = shown(name);
      refreshIfShown(plantId);
    }).catch(function (err) {
      console.warn('origin from the plant form failed', err);
      toast(L('由来の説を載せられませんでした。図鑑のページから書けます', 'The origin account could not be saved. You can write it on the archive page.'), true,
        { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { saveOriginFor(name, o, plantId); } } });
    });
  }
  // ---------- 親株・元の株 in the add form (owner 12-21, the design shown): a named plant, once Clone or 種から is
  // chosen — 元の株 for Clone (the same name only), 母・父 for 種から; the edit sheet's slots and picker; linked with
  // set_plant_links right after the plant is made (as 自分の実生's 母・父). 自分の実生 keeps its own rows ----------
  function addLinProp() {
    if (!_pick || !composing() || _pick.value !== 'new' || _pick.loose) return '';
    var p = quickProp();
    if (p === 'clone') return _pick.cultivarId ? 'clone' : '';   // a name not made yet has no other plant of its name
    return p === 'seed' ? 'seed' : '';
  }
  function drawAddLin() {
    var prop = addLinProp(), box = $('pl-lin');
    if (!prop) { if (box) box.classList.add('d-none'); return; }
    if (!box) {
      var r = $('pl-roots'); if (!r || !r.parentNode) return;
      box = document.createElement('div');
      box.id = 'pl-lin'; box.className = 'form-group pl-add-lin';
      r.parentNode.insertBefore(box, r.nextSibling);
      box.addEventListener('click', function (ev) {
        if (!_pick) return;
        var lp = ev.target.closest('[data-lin-pick]');
        if (lp) { openLinkPicker(lp.getAttribute('data-lin-pick'), { lin: _pick.lin, name: _pick.name, cultivarId: _pick.cultivarId, done: drawAddLin }); return; }
        var lx = ev.target.closest('[data-lin-x]');
        if (lx) { _pick.lin[lx.getAttribute('data-lin-x')] = null; drawAddLin(); }
      });
    }
    if (!_pick.lin) _pick.lin = { from: null, mother: null, father: null };
    var lin = _pick.lin, hb = $('pl-quick-lin-hidden'), keep = !!(hb && hb.checked), h;
    if (prop === 'seed') h = '<span class="form-label">' + L('親株（任意）', 'Parents (optional)') + '</span><div class="pl-lin pl-lin--pair">' + linSlotHtml('mother', lin) + '<span class="pl-lin__x-sign" aria-hidden="true">×</span>' + linSlotHtml('father', lin) + '</div>';
    else h = '<span class="form-label">' + L('元の株（任意）', 'Source plant (optional)') + '</span><div class="pl-lin">' + linSlotHtml('from', lin) + '</div>'
      + '<p class="form-hint">' + L('株分け・挿し木・茎からの組織培養で増やしたときの、元の株です。同じ名前の株だけ選べます', 'The plant this was divided, cut or stem-cultured from. Only plants of the same name.') + '</p>';
    var any = prop === 'seed' ? !!(lin.mother || lin.father) : !!lin.from;
    // 12-21 (Yuta さん): no 「つないだ株は自分だけに表示する」 — only a 実生's 公開／自分だけ, everything else is public
    box.innerHTML = h;
    box.classList.remove('d-none');
    box.querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
  }
  // → { from, mother, father } (ids that fit what was chosen) or null
  function addLinIds() {
    // read as the form is sent (forms.js reads it once the sheet is closed: the box is still drawn, composing() no longer)
    var box = $('pl-lin'), lin = _pick && _pick.lin;
    if (!box || box.classList.contains('d-none') || !lin || _pick.loose || _pick.value !== 'new') return null;
    var prop = quickProp() === 'seed' ? 'seed' : quickProp() === 'clone' && _pick.cultivarId ? 'clone' : '';
    if (!prop) return null;
    var o = prop === 'seed' ? { from: null, mother: lin.mother && !lin.mother.hidden ? lin.mother.id : null, father: lin.father && !lin.father.hidden ? lin.father.id : null }
      : { from: lin.from && !lin.from.hidden ? lin.from.id : null, mother: null, father: null };
    return o.from || o.mother || o.father ? o : null;
  }
  function pickOriginWanted() {
    return !!(_pick && composing() && _pick.value === 'new' && originWanted({ pending: _pick.pending, loose: _pick.loose, isPrivate: _pick.isPrivate, entry: _pick.pending ? null : entryOf(_pick.name) }));
  }
  function syncIndiv() {
    var show = !!(_pick && _pick.value === 'new' && composing());
    if (show) { ensureIndiv(); ensureRoots(); setFieldsSeed('pl-quick', !!_pick.loose); }
    // 「papillilaminum 'Ralph Lynam' S2」 from the 実生 entrance: the 個体名 comes with it (plant-register.js)
    if (show && _pick.nickPreset) { var np = $('pl-quick-nick'); if (np) np.value = _pick.nickPreset; _pick.nickPreset = ''; }
    if (_pick) _pick.markShown = markLive();
    if (markWanted()) seedCol();   // whether the words can be kept (asked once)
    if (show) mountTag0();
    // a name with its own ' ' ('Dark Mama') has no second one, also as 実生: the mark carries a number (self #3). A
    // 原種 + 個体名 + 実生 keeps the 個体名 (the parent's name). A plant from the 実生 entrance has its one free name
    var a = $('pl-indiv'), r = $('pl-roots'), noNick = !!(_pick && (_pick.namedClone || _pick.loose));
    if (a) a.classList.toggle('d-none', !show || noNick);
    if (noNick) { var nk = $('pl-quick-nick'); if (nk && nk.value) nk.value = ''; }
    if (r) r.classList.toggle('d-none', !show);
    drawAddLin();
    syncPreview();
  }
  // (also as the form is drawn: 個体名 is made after the 名札)
  function mountTag0() {
    var rows = newSlot() || $('preg-tag-rows'), a = $('pl-indiv');
    if (!rows || !a || a.parentNode === rows) return;
    var inp = $('pl-quick-nick'), typing = !!inp && document.activeElement === inp;
    rows.insertBefore(a, rows.firstChild);
    if (typing) inp.focus({ preventScroll: true });
  }
  // 12-21 (owner: one form): a sheet opened with photos (写真を追加 elsewhere) where 株を追加 is chosen goes on in the
  // form, with this name and these photos, so a new plant always gets the same fields
  var _handing = false;
  function handOver() {
    if (_handing || !_pick) return;
    _handing = true;
    var name = _pick.name, files = window.aoPhotoSheet && window.aoPhotoSheet.files ? window.aoPhotoSheet.files() : [];
    setTimeout(function () {
      _handing = false;
      var d = $('photo-sheet'); if (d && d.open) d.close();
      window.aoPlantRegister.open({ name: name, files: files });
    }, 0);
  }
  function drawQuick() {
    var box = $('pl-quick');
    if (_pick && !composing() && _pick.value === 'new' && !_pick.seedEntry && !_pick.isPrivate && !_pick.loose && _pick.cultivarId
        && !(window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on())
        && window.aoPlantRegister && window.aoPlantRegister.wanted() && window.aoPhotoSheet && window.aoPhotoSheet.files) { handOver(); return; }
    syncIndiv();
    if (!_pick || _pick.value !== 'new') { if (box) box.classList.add('d-none'); drawOrigin('pl-quick', null, '', false); return; }
    var rows = $('pl-pick-anchor');
    if (!box) {
      box = document.createElement('div');
      box.id = 'pl-quick'; box.className = 'pl-quick';
      // the one form has its 個体名 under the name (ensureIndiv)
      box.innerHTML = (composing() ? '' : '<label class="form-label" for="pl-quick-nick">' + L('個体名・番号（任意）', 'Plant name or number (optional)') + '</label>'
        + '<input type="text" class="form-input" id="pl-quick-nick" maxlength="40" autocomplete="off" placeholder="' + L('例: ○○の子、1号', 'e.g. Big leaf, No. 1') + '">')
        + '<div id="pl-quick-kind" class="pl-quick__kind"></div>'
        + '<p class="form-label pl-quick__l">' + L('見られる人', 'Who can see it') + '</p>'
        + '<div class="pv-switch pl-quick__vis" id="pl-quick-vis" role="group" aria-label="' + L('公開の設定', 'Who can see it') + '">'
        + '<button type="button" data-pl-qvis="public" aria-pressed="true"><span class="pv-switch__dot" aria-hidden="true"></span><span>' + L('公開', 'Public') + '</span></button>'
        + '<button type="button" data-pl-qvis="private" aria-pressed="false">' + LOCK + '<span>' + L('自分だけ', 'Only me') + '</span></button></div>'
        + '<p class="form-hint" id="pl-quick-vis-note"></p>';
      if (rows && rows.parentNode) rows.parentNode.insertBefore(box, rows.nextSibling);
    }
    if (!$('pl-quick-nick')) return;
    var comp = composing();
    var ql = box.querySelector('.pl-quick__l'); if (ql) ql.textContent = comp ? L('見せる相手', 'Who sees it') : L('見られる人', 'Who can see it');
    // the one form does without the old 「写っている株」 radio (owner 12-20)
    if (comp) { var kb = $('photo-sheet-kind'); if (kb) kb.classList.add('d-none'); }
    if (_pick.draft && !_pick.qdrawn) { $('pl-quick-nick').value = _pick.draft.nickname || ''; if (_pick.draft.vis) _pick.qvis = _pick.draft.vis; }
    _pick.qdrawn = true;
    var vis = quickVis(), seedOnly = !_pick.isPrivate && quickProp() !== 'seed';
    // not a 実生: no switch, always 公開
    $('pl-quick-vis').classList.toggle('d-none', seedOnly);
    var ql = box.querySelector('.pl-quick__l'); if (ql) ql.classList.remove('d-none');   // 見せる相手, then the switch or 「● 公開されます」 (12-21)
    box.querySelectorAll('[data-pl-qvis]').forEach(function (n) { n.setAttribute('aria-pressed', String(n.getAttribute('data-pl-qvis') === vis)); n.disabled = !!_pick.isPrivate; });
    $('pl-quick-vis-note').textContent = _pick.isPrivate ? L('自分だけの記録の株なので、この株も自分だけになります', 'This plant belongs to an only-me record, so only you can see it.')
      : seedOnly ? L('公開されます。だれでも見られ、プロフィールと図鑑の「みんなの株」に並びます。自分だけにできるのは、種から育てた株（実生）だけです', 'Public: anyone can see it, and it is listed on your profile and under "Everyone\'s plants". Only plants grown from seed (seedlings) can be made private.')
      : vis === 'public' ? L('だれでも見られます。プロフィールと図鑑の「みんなの株」に並びます', 'Anyone can see it. It is listed on your profile and under "Everyone\'s plants".')
      : composing() ? L('この株のページは、あなただけが見られます。「図鑑の写真にも使う」にチェックした写真は、図鑑ではだれでも見られます', 'Only you can see this plant page. Photos ticked "Also use in the archive photos" can be seen by anyone there.')
      : L('あなただけが見られます', 'Only you can see it.');
    // the one form: no choice, so one plain line instead of a paragraph (Fable 12-19)
    drawOrigin('pl-quick', $('photo-sheet-plant'), _pick.name, pickOriginWanted());
    var quiet = comp && seedOnly && !_pick.isPrivate;   // only public is possible: no 見せる相手 at all (owner 12-21)
    if (ql) ql.classList.toggle('d-none', quiet);
    var pf = $('photo-sheet-plant'); if (pf) pf.classList.toggle('is-asked', !quiet);   // 見せる相手 is not folded away (forms.js is-brief)
    $('pl-quick-vis-note').classList.toggle('d-none', quiet);
    box.classList.remove('d-none');
    privateTicks();
  }
  // the one form (「自分の株を記録」, forms.js register mode)
  function composing() { return !!(window.aoPhotoSheet && window.aoPhotoSheet.composing && window.aoPhotoSheet.composing()); }
  // Fable 12-19: in the one form this block is 「③ この株について」 (which plant, 呼び名, 増え方, 公開 in one card)
  function setLegend() {
    var lg = document.querySelector('#photo-sheet-plant > legend'); if (!lg) return;
    lg.textContent = composing() ? L('③ この株について', '3. About this plant') : L('どの株の写真ですか', 'Which plant is this?');
  }
  // 「写っている株」 moves into the card as 「この株は」 (it decides whether 公開/自分だけ is asked), and back after
  function kindHome() {
    var kb = $('photo-sheet-kind'), cap = $('photo-sheet-caption'), grp = cap && cap.closest('.form-group');
    if (!kb || !grp || kb.nextElementSibling === grp) return;
    grp.parentNode.insertBefore(kb, grp);
    var lg = kb.querySelector('legend'); if (lg && lg.dataset.plText) { lg.textContent = lg.dataset.plText; delete lg.dataset.plText; }
  }
  // 個体名 is typed between ' ' shown by the form: quotes typed at either end are not kept
  function bareName(v) {
    var s = String(v || '').trim(), Q = '[\'‘’＇"“”]';
    s = s.replace(new RegExp('^' + Q + '+'), '');
    if (!new RegExp(Q).test(s.slice(0, -1))) s = s.replace(new RegExp(Q + '+$'), '');
    return s.trim();
  }
  function sendBtn(disabled) {
    // the one form (「自分の株を記録」) also waits for a name and a photo: forms.js keeps the reasons together
    if (window.aoPhotoSheet && window.aoPhotoSheet.hold) { window.aoPhotoSheet.hold('plants', !!disabled); return; }
    var send = $('photo-sheet-send');
    if (send) send.disabled = !!disabled;
  }
  function clearSheet() {
    parkPick();
    kindHome();
    // 編集's parts stay in the sheet, hidden, while it adds a plant (or shows photos)
    parkEdit();
    ['pl-edit-body', 'pl-edit-photos-wrap'].forEach(function (id) { var n = $(id); if (n) n.classList.add('d-none'); });
    _form = null;
    ['pl-indiv', 'pl-roots', 'pl-quick-origin', 'pl-lin'].forEach(function (id) { var n = $(id); if (n) n.classList.add('d-none'); });
    var pf = $('pl-final'); if (pf) { pf.hidden = true; pf.innerHTML = ''; }
    var ph = $('pl-pub-hint'); if (ph) ph.remove();
    var b = $('photo-sheet-plant');
    if (b) { b.classList.add('d-none'); $('photo-sheet-plant-rows').innerHTML = ''; }
    document.querySelectorAll('#photo-sheet-plates .pl-pub').forEach(function (n) { n.remove(); });
    var qb = $('pl-quick'); if (qb) qb.remove();
    var send = $('photo-sheet-send');
    if (send && send.dataset.plLabel) { send.textContent = send.dataset.plLabel; delete send.dataset.plLabel; }
    var ttl = $('photo-sheet-title');
    if (ttl && ttl.dataset.plTitle) { ttl.textContent = ttl.dataset.plTitle; delete ttl.dataset.plTitle; }
    if (_pick && !_pick.ready) sendBtn(false);
    _pick = null;
  }
  function syncSheet() {
    if (!_pick) return;
    drawQuick();
    mountPick();
    var toPlant = _pick.value !== 'none';
    // a plant with no 図鑑 name: its photos stay on the plant page (prepareLoose)
    document.querySelectorAll('#photo-sheet-plates .pl-pub').forEach(function (n) { n.classList.toggle('d-none', !toPlant || !!_pick.loose); });
    var hint = $('photo-sheet-plant-hint');
    var pubHint = $('pl-pub-hint');
    if (composing()) {
      if (!pubHint) { pubHint = document.createElement('p'); pubHint.id = 'pl-pub-hint'; pubHint.className = 'form-hint pl-pub-hint'; var at = $('photo-sheet-add') || $('photo-sheet-plates'); if (at) at.parentNode.insertBefore(pubHint, at.nextSibling); }
      pubHint.textContent = L('チェックした写真は図鑑のこの名前のページにも載ります（あなたの名前が出ます）。外すと株のページだけに載ります。', 'Ticked photos also appear on this name\'s archive page (with your name). Untick to keep a photo on your plant page only.');
      pubHint.classList.toggle('d-none', !toPlant || !!_pick.loose || !document.querySelector('#photo-sheet-plates figure'));
      if (hint) hint.textContent = '';
    } else if (hint) hint.textContent = _pick.loose ? '' : toPlant ? L('写真の下の「図鑑の写真にも使う」のチェックを外すと、その写真は株のページだけに載ります。', 'Untick "Also use in the archive photos" under a photo to keep it on your plant page only.') : '';
    var send = $('photo-sheet-send');
    if (send) {
      if (!send.dataset.plLabel) send.dataset.plLabel = send.textContent;
      var inForm = composing();
      send.textContent = _pick.value === 'new' ? L('この内容で追加', 'Add with these details') : inForm ? L('写真を追加する', 'Add the photos') : send.dataset.plLabel;
    }
    // the sheet's title says what it does (通し確認 12-19: 「株を追加」 led to a sheet titled 写真を追加)
    var ttl = $('photo-sheet-title');
    if (ttl) {
      if (!ttl.dataset.plTitle) ttl.dataset.plTitle = ttl.textContent;
      ttl.textContent = _pick.value === 'new' ? L('株を追加', 'Add a plant') : ttl.dataset.plTitle;
    }
  }
  // a plant in a list: its 個体名 in ' ' (owner 12-19 夜 3: 図鑑 → その名前の株の一覧 → 個人の株)
  function nickQ(n) { var b = bareName(n); return b ? '\'' + esc(b) + '\'' : ''; }
  // 'nickname' and the mark (self / S2 …) together, as a list shows them under the name (owner 12-20)
  // beside a name in a list: 'RA10'・実生・self
  function nickMark(p) { var m = wayText(p); return [nickOwn(p) ? nickQ(p.nickname) : '', m ? esc(m) : ''].filter(Boolean).join(L('・', ' · ')); }
  // the 個体名 unless the name already carries it in ' ' (a plant moved to its own 図鑑 name, 12-21)
  function nickOwn(p) {
    var b = bareName((p && p.nickname) || '');
    if (!b) return '';
    // the name it was moved to may write it a little differently ('Ree Gardens' under 'Ree garden\'s')
    var m = /'(.+)'/.exec(String((p && p.cultivar_name) || '').replace(/[‘’]/g, "'"));
    return m && nickLoose(m[1]) && nickLoose(m[1]) === nickLoose(b) ? '' : b;
  }
  // where one of your own plants is chosen: 'RA10'・実生・self, and 実生・self alone without a 個体名, so two plants of one
  // name can be told apart (owner 12-28)
  function plantRowTitle(p) { return nickMark(p) || L('個体名なし', 'No plant name'); }
  // forms.js calls this as the sheet opens (files already placed in #photo-sheet-plates).
  // opts.plantId: from a plant page's 写真を追加 (opts.cultivarId / opts.isPrivate come with it)
  function prepareSheet(cultivarName, files, opts) {
    // 自分の実生's name typed on (plant-register.js liveSeed): the same new plant, its name only — what was chosen below
    // (見られる人, the photos' boxes) stays
    if (opts && opts.seedling && opts.rename && _pick && _pick.loose && _pick.seedEntry) { _pick.name = shown(cultivarName); syncPreview(); return; }
    clearSheet();
    // 「自分の株を記録する」 (the post sheet, the ＋ tile) started this pick: it ends on the plant page
    var ii = window._aoPlantIntent && Date.now() - window._aoPlantIntent.at < 180000 ? window._aoPlantIntent : null;
    window._aoPlantIntent = null;
    var intent = !!ii;
    if (!on()) return;
    opts = opts || {};
    // 「自分の株を登録」 (plant-register.js) with a name the 図鑑 does not have yet: nothing is written until
    // 株のページを作る, then the name and the plant are made in one step (register_plant, quickCreate)
    if (opts.pending) { preparePending(cultivarName, files, opts.pending, opts.mark, opts.nick); return; }
    // the 実生 entrance (no 図鑑 name), or more photos for a plant that has none: the plant page only
    if (opts.seedling) { prepareLoose(cultivarName, files, null); return; }
    var e = entryOf(cultivarName);
    var cid = (e && e._id) || opts.cultivarId;
    if (!cid) { if (opts.plantId) prepareLoose(cultivarName, files, opts.plantId); return; }
    // another person's private seedling has no plant for this reader
    if (e && e._isPrivate && e._userId !== (me() && me().id)) return;
    var b = sheetBlock();
    if (!b) return;
    _pick = { name: shown(cultivarName), cultivarId: cid, isPrivate: !!((e && e._isPrivate) || opts.isPrivate), seedEntry: !!(e && e._type === 'seedling'),
      // owner 12-20: a Clone whose name already carries ' ' (Anthurium 'King of Spades') is one plant's name: no 個体名・番号
      // (a second ' ' would sit beside it)
      // owner 12-20: any 図鑑 name but a plain 原種 (and 実生) whose name carries ' ' has no 個体名・番号 either
      namedClone: namedCloneOf(e, cultivarName), plants: [], pub: files.map(function () { return true; }),
              value: opts.plantId ? String(opts.plantId) : 'none', ready: false, specimen: '',
              // 「'Angels dream' self」 typed in 株を追加: the 図鑑 name, with 「この株は」 on self (plant-register.js)
              kabu: seedyMark(opts.mark) ? 'seed' : '', markPreset: opts.mark != null ? String(opts.mark) : null, nickPreset: opts.nick || '', ask: askOf(e) };
    _pick.intent = intent;
    _pick.startPath = location.pathname;
    var mine = _pick;
    pubBoxes(mine);
    setLegend();
    $('photo-sheet-plant-rows').classList.remove('d-none');
    // the place is kept while the plants load, and the button waits, so nothing moves under a finger
    $('photo-sheet-plant-rows').innerHTML = '<p class="text-muted pl-pick__loading">' + L('読み込み中…', 'Loading…') + '</p>';
    b.classList.remove('d-none');
    sendBtn(true);
    var safety = setTimeout(function () {
      if (_pick !== mine || mine.ready) return;
      mine.ready = true; mine.late = true;
      // there is no 「入れない」: a slow list still ends on a plant page (a new one), never on no plant
      if (mine.value === 'none') { mine.value = 'new'; syncSheet(); }
      sendBtn(false);
    }, 6000);
    myPlantsOf(cid).then(function (plants) {
      if (_pick !== mine) return;   // the sheet moved on
      clearTimeout(safety);
      mine.ready = true;
      sendBtn(false);
      if (plants === null) { b.classList.add('d-none'); mine.value = 'none'; return; }   // the table is not there yet
      mine.plants = plants;
      // 「株を追加」 first, with its 個体名 under it, then their plants of this name (owner 12-28)
      var rows = [row('new', '', L('株を追加', 'Add a plant'), L('この写真で、新しく株を追加します', 'Adds a new plant with these photos')), '<div class="pl-new-slot" id="pl-new-slot"></div>'];
      plants.forEach(function (p) {
        var desc = [p.acquired_ym ? L('入手 ', 'Acquired ') + ymText(p.acquired_ym) : '', p.created_at ? L('作成 ', 'Made ') + dateShort(p.created_at) : ''].filter(Boolean).join(L('・', ' · '));
        rows.push(row(String(p.id), '<span class="pl-pick__thumb pl-ph"><img alt="" data-plant-cover="' + p.id + '"></span>', plantRowTitle(p), esc(desc)));
      });
      // Yuta 12-19 「全て自分の株として登録」: every photo goes to one of the person's plants
      // the one form: 「どの株に入れますか」 only when there is a choice (one of their plants of this name)
      var comp = composing();
      $('photo-sheet-plant-rows').innerHTML = (comp && plants.length && !opts.plantId ? '<p class="pl-pick__q">' + L('どの株に入れますか', 'Which plant do they go to?') + '</p>' : '') + rows.join('');
      $('photo-sheet-plant-rows').classList.toggle('d-none', comp && (!plants.length || !!opts.plantId));
      // the first choice: the plant asked for, else the newest plant of this name, else a new one
      var asked = opts.plantId && plants.some(function (p) { return p.id === opts.plantId; });
      // a list that came after the wait keeps what the button would send now (nothing changes under a finger)
      // 「自分の株を記録する」 starts a new plant page (the person's own plants are still listed to pick)
      var want = (mine.late && mine.value !== 'none') ? mine.value : asked ? String(opts.plantId) : mine.intent ? 'new' : plants.length ? String(plants[0].id) : 'new';
      mine.value = want;
      var inp = $('photo-sheet-plant-rows').querySelector('input[value="' + want + '"]');
      if (inp) inp.checked = true;
      syncSheet();
      coversOf(plants.map(function (p) { return p.id; })).then(function (cv) {
        plants.forEach(function (p) {
          var list = cv[p.id] || [], pick = list.filter(function (x) { return x.id === p.cover_photo_id; })[0] || list[0];
          var img = $('photo-sheet-plant-rows').querySelector('img[data-plant-cover="' + p.id + '"]');
          if (img && pick) fillImg(img, pick.path, 160);
        });
      });
    });
  }
  // the 「図鑑にも載せる」 box under each photo. Photos can be added and taken off in the one form (12-19), so a
  // figure gets its box once, the tick is kept on the figure (a name changed meanwhile keeps it), and sheetChoice
  // reads the ticks in the photos' order
  function pubBoxes() {
    document.querySelectorAll('#photo-sheet-plates figure').forEach(function (fig) {
      if (fig.querySelector('.pl-pub')) return;
      var lab = document.createElement('label');
      lab.className = 'pl-pub d-none';
      lab.innerHTML = '<input type="checkbox" data-pl-pub> <span>' + (composing() ? L('図鑑の写真にも使う', 'Also use in the archive photos') : L('図鑑の写真にも使う（あなたの名前が出ます）', 'Also use in the archive photos (your name shows)')) + '</span>';
      var box = lab.querySelector('input');
      box.checked = fig.dataset.plPub !== '0';
      box.addEventListener('change', function (ev) { fig.dataset.plPub = ev.target.checked ? '1' : '0'; delete fig.dataset.plPubAuto; });
      fig.appendChild(lab);
    });
    privateTicks();
  }
  // 自分だけ takes the 図鑑 ticks off (Yuta さん 12-22), so a photo of an only-me plant is not public by default; each can
  // be ticked again by hand. Back to 公開, the ticks taken off here come back; the ones the person took off stay off
  function privateTicks() {
    var only = editing() ? visVal() === 'private' : !!(_pick && _pick.value === 'new' && !_pick.loose && quickVis() === 'private');
    if (_privOn === only && !only) return;
    var turned = _privOn !== only;
    _privOn = only;
    document.querySelectorAll('#photo-sheet-plates figure').forEach(function (fig) {
      var c = fig.querySelector('[data-pl-pub]');
      if (!c) return;
      if (only && c.checked && (turned || !fig.dataset.plPubSeen)) { c.checked = false; fig.dataset.plPub = '0'; fig.dataset.plPubAuto = '1'; }
      else if (!only && fig.dataset.plPubAuto) { c.checked = true; fig.dataset.plPub = '1'; delete fig.dataset.plPubAuto; }
      if (only) fig.dataset.plPubSeen = '1'; else delete fig.dataset.plPubSeen;
    });
  }
  var _privOn = false;
  function pubTicks() {
    return Array.prototype.map.call(document.querySelectorAll('#photo-sheet-plates figure'), function (fig) {
      var c = fig.querySelector('[data-pl-pub]');
      return c ? c.checked : true;
    });
  }
  // forms.js, after photos were added to the one form: their boxes, shown as the plant choice says
  function sheetPhotos() { if (editing()) { editPhotoBoxes(); return; } if (!_pick) return; pubBoxes(); syncSheet(); }
  // a new name (not in the 図鑑 yet): only 「新しい株のページを作る」; for それ以外 the sheet's 「写っている株」 is asked, so a
  // 実生 can still be 自分だけ (Yuta 12-19); a 原種 name is asked nothing more, like an existing species' sheet
  function preparePending(cultivarName, files, pending, mark, nick) {
    var b = sheetBlock();
    if (!b) return;
    _pick = { name: shown(pending.name || cultivarName), cultivarId: null, pending: { name: pending.name || cultivarName, kind: pending.kind === 'species' ? 'species' : 'other', key: pending.key || reqKey() },
              // owner 12-20: a new それ以外 name already in ' ' takes no 個体名・番号 (as a 図鑑 name that is not a 原種)
              namedClone: pending.kind !== 'species' && /['‘’]/.test(pending.name || cultivarName),
              isPrivate: false, seedEntry: false, plants: [], pub: files.map(function () { return true; }), value: 'new', ready: true, specimen: '', intent: true, startPath: location.pathname,
              // fix A: a new 原種 is asked once its 個体名 is typed, a new 交配種 not (the team decides its kind); a mark typed
              // with the name ('Ralph Lynam' self, plant-register.js fix B) comes as 種から + the mark
              // SPEC2 3-7: a 原種 only in the species list comes with its 個体名 too (rugulosum 'Big' S2)
              ask: askOf(null, pending.kind === 'species' ? 'species' : 'other'), kabu: seedyMark(mark) ? 'seed' : '', markPreset: mark != null ? String(mark) : null, nickPreset: nick || '' };
    pubBoxes(_pick);
    setLegend();
    // the old 「写っている株」 radio stays out of the one form
    var kb = $('photo-sheet-kind');
    if (kb) kb.classList.toggle('d-none', composing() || _pick.pending.kind !== 'other');
    // the one form explains a new name once, under its chip (plant-register.js); here only the one row (hidden there)
    $('photo-sheet-plant-rows').innerHTML = (composing() ? '' : '<p class="form-hint pl-pick__newname">' + L('図鑑にまだない名前です。株を追加すると、図鑑にこの名前が載ります。区分と由来は運営が確かめて整えます。', 'This name is not in the archive yet. When you add the plant, the name is added to the archive; the team checks its kind and origin later.') + '</p>')
      + row('new', '', L('株を追加', 'Add a plant'), L('この写真で、新しく株を追加します', 'Adds a new plant with these photos'));
    var inp = $('photo-sheet-plant-rows').querySelector('input[value="new"]');
    if (inp) inp.checked = true;
    $('photo-sheet-plant-rows').classList.toggle('d-none', composing());
    b.classList.remove('d-none');
    sendBtn(false);
    syncSheet();
  }
  // a plant with no 図鑑 name (owner 12-20 「実生は図鑑（名前の一覧）に載せない」): from the 実生 entrance (a new 実生, 公開 or
  // 自分だけ), or more photos for such a plant (plantId). Its photos go to the plant page only: there is no 図鑑 page to
  // show them on, so 「図鑑の写真にも使う」 is not offered
  function prepareLoose(cultivarName, files, plantId) {
    var b = sheetBlock();
    if (!b) return;
    _pick = { name: shown(cultivarName), cultivarId: null, loose: true, isPrivate: false, seedEntry: !plantId, namedClone: false, plants: [], pub: files.map(function () { return false; }),
              value: plantId ? String(plantId) : 'new', ready: true, specimen: '', intent: !plantId, startPath: location.pathname };
    pubBoxes(_pick);
    setLegend();
    var kb = $('photo-sheet-kind'); if (kb) kb.classList.add('d-none');
    $('photo-sheet-plant-rows').innerHTML = row(_pick.value, '', plantId ? L('この株', 'This plant') : L('株を追加', 'Add a plant'), L('株のページだけに載せます（図鑑には載りません）', 'On the plant page only (not in the archive)'));
    var inp = $('photo-sheet-plant-rows').querySelector('input[value="' + _pick.value + '"]');
    if (inp) inp.checked = true;
    $('photo-sheet-plant-rows').classList.toggle('d-none', composing());
    b.classList.remove('d-none');
    sendBtn(false);
    syncSheet();
  }
  function row(value, thumb, title, desc) {
    return '<label class="pl-pick__row"><input type="radio" name="photo-sheet-plant" value="' + esc(value) + '">' + thumb
      + '<span class="pl-pick__text"><b>' + title + '</b>' + (desc ? '<small>' + desc + '</small>' : '') + '</span></label>';
  }
  // forms.js asks this as 追加する / 次へ is pressed: null = the usual way (図鑑 only)
  function sheetChoice() {
    if (!_pick || !on() || !_pick.ready || _pick.value === 'none') return null;
    var qn = $('pl-quick-nick');
    var quick = null;
    if (_pick.value === 'new' && qn) {
      // the fields block (入手日・ルーツ・関連リンク), checked; a bad value is said there and the send stops
      var rb = $('pl-roots'), pf = rb && !rb.classList.contains('d-none') ? readPlantFields('pl-quick', { seed: !!_pick.loose }) : { acquired_ym: null, memo: null };
      if (!pf) return { invalid: true };
      var og = readOriginBlock('pl-quick');
      if (!og) return { invalid: true };
      var lk = addLinIds(), lh = $('pl-quick-lin-hidden');
      quick = { nickname: _pick.namedClone || _pick.loose ? '' : bareName(qn.value).slice(0, 40), vis: quickVis(), prop: quickProp(), memo: pf.memo || '', link: pf.link_url || '', acquired_ym: pf.acquired_ym || '', origin: og.body ? og : null,
                links: lk, linHidden: !!(lk && lh && lh.checked) };
    }
    // 「この株は」: what was chosen, its mark (self / S2 …), and whether the old radio would have been asked (a Clone /
    // Hybrid name, or a new それ以外 name): only then does it go on to the 図鑑 photos as 写っている株, as the radio did
    if (quick && markWanted()) {
      var e0 = entryOf(_pick.name);
      quick.kabu = _pick.kabu || 'none';
      quick.answered = !!_pick.kabu;   // the plant page does not ask again
      quick.mark = markText();
      quick.radioKind = _pick.pending ? _pick.pending.kind === 'other' : !!(e0 && (e0._type === 'clone' || e0._type === 'hybrid'));
    }
    return { value: _pick.value, plantId: _pick.value === 'new' ? null : +_pick.value, cultivarId: _pick.cultivarId, name: _pick.name, isPrivate: _pick.isPrivate, seedEntry: !!_pick.seedEntry, loose: !!_pick.loose,
             pub: _pick.loose ? pubTicks().map(function () { return false; }) : pubTicks(), intent: !!_pick.intent, startPath: _pick.startPath, quick: quick, pending: _pick.pending || null,
             // 自分の実生's 母・父 (linked once the plant is made)
             parents: _pick.loose && _pick.seedEntry && (_sdl.mother || _sdl.father) ? { mother: _sdl.mother ? _sdl.mother.id : null, father: _sdl.father ? _sdl.father.id : null } : null };
  }

  // ---------- sending photos into a plant ----------
  function randName() { return Date.now() + '_' + Math.random().toString(36).slice(2, 8); }
  // plants.link_url (one link per plant, owner 12-19 夜 3) comes with the SQL 20261219970000 (waits for Yuta): asked once;
  // the boxes for it show only when it is there, so nothing typed is lost
  var _linkCol = null, _linkColOk = false;
  function linkCol() {
    if (_linkCol) return _linkCol;
    var c = sb();
    _linkCol = c ? Promise.resolve(c.from('plants').select('link_url').limit(1)).then(function (r) { _linkColOk = !!(r && !r.error); return _linkColOk; }, function () { return false; }) : Promise.resolve(false);
    return _linkCol;
  }
  // plants.seed_mark (「この株は」 self / S2 …) and plants with no 図鑑 name (the 実生 entrance) come with the SQL
  // 20261220120000 (waits for the owner): asked once. Without it the mark is left out of the save (the plant is still
  // a 実生) and plant-register.js does not offer the 実生 entrance
  var _seedCol = null, _seedColOk = false;
  function seedCol() {
    if (_seedCol) return _seedCol;
    var c = sb();
    // gap review 12-20 (9): a check that failed is asked again next time (株を追加's 「もう一度」), not kept as 'no'
    var mine = _seedCol = c ? Promise.resolve(c.from('plants').select('seed_mark').limit(1)).then(function (r) { _seedColOk = !!(r && !r.error); if (!_seedColOk && _seedCol === mine) _seedCol = null; return _seedColOk; }, function () { if (_seedCol === mine) _seedCol = null; return false; }) : Promise.resolve(false);
    return mine;
  }
  // '' when empty, the address when it is a web address, null when it is not one (forms.js photoLink, the same rule)
  function webLink(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[\/?#]|$)/i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    return v.length <= 500 && /^https?:\/\/[^\s<>"]+$/i.test(v) ? v : null;
  }
  function linkHost(u) { var m = /^https?:\/\/(?:www\.)?([^\/?#]+)/i.exec(u || ''); return m ? m[1] : u; }
  function uploadPlantOnly(file, plantId, takenOn, note, order, part) {
    var c = sb(), u = me();
    if (!c || !u) return Promise.reject(new Error('not signed in'));
    return window.compressImage(file).then(function (comp) {
      var kind = window.photoKind ? window.photoKind(comp) : { ext: 'jpg', type: 'image/jpeg' };
      var path = u.id + '/plants/' + plantId + '/' + randName() + '.' + kind.ext;
      return c.storage.from('private-images').upload(path, comp, { contentType: kind.type, upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        var rowIn = { plant_id: plantId, storage_path: 'pv:' + path, sort_order: order };
        if (takenOn) rowIn.taken_on = takenOn;
        if (note) rowIn.caption = note.slice(0, 300);
        if (part) rowIn.part = part;   // 写真の部位 (photo-parts.js); a photo also in the 図鑑 keeps it on the 図鑑 photo
        return c.from('plant_photos').insert(rowIn).select('id').single().then(function (ins) {
          if (ins.error) { c.storage.from('private-images').remove([path]); throw ins.error; }
          return ins.data;
        });
      });
    });
  }
  function linkArchivePhoto(plantId, imageId, takenOn, order) {
    var rowIn = { plant_id: plantId, image_id: imageId, sort_order: order };
    if (takenOn) rowIn.taken_on = takenOn;
    // already linked (an earlier try did arrive): that is done, not a failure
    return sb().from('plant_photos').insert(rowIn).select('id').single().then(function (r) { if (r.error && r.error.code !== '23505') throw r.error; return r.data; });
  }
  function nextOrder(plantId) {
    return sb().from('plant_photos').select('sort_order').eq('plant_id', plantId).order('sort_order', { ascending: false }).limit(1)
      .then(function (r) { var m = r && r.data && r.data[0] ? Number(r.data[0].sort_order) : -1; return isFinite(m) ? m + 1 : 0; }, function () { return 0; });
  }
  // job: { files, captions, dates, note, link, extra, choice, imageIds? }; plantId known.
  // imageIds[i]: a 図鑑 photo already uploaded on an earlier try (a retry only links it, never uploads it twice)
  // the plant pages are open to everyone (plants_open() and aoPlantsOn, 12-21): a public plant's page shows 共有 (its
  // address) to anyone, and 「画像で共有」 puts the plant page's address on the picture (Yuta さん 12-21 「出す」)
  var PLANTS_PUBLIC = true;
  var _partAsk = 0;        // the plant that has just got photos (partAskHtml)
  var _sendingTo = null;   // the plant whose photos are on their way (its empty cover says so)
  function sendToPlant(plantId, job, made) {
    var total = job.files.length, done = 0, archived = 0;
    _sendingTo = plantId;
    var sending = toast(L('写真を送っています… 0 / ', 'Sending photos… 0 / ') + total, false, { sticky: true });
    var msg = sending && sending.querySelector && sending.querySelector('.toast__msg');
    var files = job.files.slice(), caps = job.captions.slice(), dates = job.dates.slice(), pub = job.choice.pub.slice();
    // the one form (12-19): each photo its own 一言; the usual sheet: one note for all
    var notes = (job.notes || job.files.map(function () { return job.note; })).slice();
    var ids = (job.imageIds || []).slice(), parts = (job.parts || []).slice();
    // the 図鑑 photos go in front of the name's photos in the order they were picked, as forms.js sendPhotos does
    var nPub = pub.filter(function (x, i) { return x && !ids[i]; }).length, arcPos = null, arcDone = 0;
    var arcOrder = nPub ? window.aoPhotoOrders(job.choice.name, nPub).then(function (l) { arcPos = l; }) : Promise.resolve();
    Promise.all([nextOrder(plantId), arcOrder]).then(function (rs) {
      var order = rs[0];
      (function next() {
        if (!files.length) {
          if (_sendingTo === plantId) _sendingTo = null;
          _partAsk = plantId;   // 「葉柄や花の写真もいかがですか？」 on this plant's page, until the visit ends or ×
          if (sending && sending.remove) sending.remove();
          if (archived) {
            if (typeof renderGalleryForCultivar === 'function') renderGalleryForCultivar(job.choice.name);
            if (typeof loadCultivarThumbnails === 'function') loadCultivarThumbnails();
            document.dispatchEvent(new CustomEvent('ao:photo-sent', { detail: job.choice.name }));
          }
          try { localStorage.setItem('ao-posted', '1'); } catch (e) {}
          clearRegDraft();
          var go = { label: L('見る', 'View'), fn: function () { openPlant(plantId); } };
          // 「自分の株を記録する」 ends on the plant page
          // only when the person is still where the upload started (it can take a while)
          var toPage = !!(job.choice.intent && !isShown(plantId) && job.choice.startPath === location.pathname);
          var undated = made ? 0 : (job.dates || []).filter(function (x) { return !x; }).length;   // a page just made: no reminder yet
          // the page says it itself (the arrival panel, redrawn with its final words)
          if (made) syncSpecimen(plantId, true);
          if (made && isShown(plantId)) { refreshIfShown(plantId); refreshEntry(); return; }
          toast(L('株のページに写真を ' + total + ' 枚追加しました', 'Added ' + total + (total === 1 ? ' photo' : ' photos') + ' to the plant page')
            + (undated ? L('。日付のない写真が ' + undated + ' 枚あります。編集で入れられます', '. ' + undated + (undated === 1 ? ' photo has' : ' photos have') + ' no date; you can add it in Edit.') : ''), false, (isShown(plantId) || toPage) ? null : { action: go });
          if (toPage) { openPlant(plantId); return; }
          refreshIfShown(plantId);
          refreshEntry();
          return;
        }
        if (msg) msg.textContent = L('写真を送っています… ', 'Sending photos… ') + (done + 1) + ' / ' + total;
        var f = files[0], d = dates[0] || null, p;
        if (pub[0]) {
          var up = ids[0] ? Promise.resolve({ id: ids[0] }) : window.uploadGalleryImage(f, job.choice.name, caps[0] || '', job.link, arcPos ? arcPos[arcDone++] : undefined, Object.assign({}, job.extra || {}, { part: parts[0] || '' }));
          p = up.then(function (row) {
            ids[0] = row.id;
            archived++;
            return linkArchivePhoto(plantId, row.id, d, order + done);
          });
        } else {
          p = uploadPlantOnly(f, plantId, d, notes[0], order + done, parts[0]);
        }
        p.then(function () {
          files.shift(); caps.shift(); dates.shift(); pub.shift(); ids.shift(); notes.shift(); parts.shift(); done++;
          next();
        }).catch(function (err) {
          if (_sendingTo === plantId) _sendingTo = null;
          refreshIfShown(plantId);
          if (sending && sending.remove) sending.remove();
          console.warn('Plant photo failed:', err);
          var rest = { files: files, captions: caps, dates: dates, parts: parts, notes: notes, note: job.note, link: job.link, extra: job.extra, choice: Object.assign({}, job.choice, { pub: pub }), imageIds: ids };
          toast(en() ? (done ? done + (done === 1 ? ' photo was' : ' photos were') + ' sent. The other ' + files.length + ' could not be sent.' : 'The photos could not be sent.')
            : (done ? done + ' 枚は載りました。残りの ' + files.length + ' 枚を' : '写真を') + '送れませんでした', true,
            { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { sendToPlant(plantId, rest, made); } } });
        });
      })();
    });
  }
  // forms.js hands the sheet's photos here when a plant (or a new one) is chosen
  function takeSheet(job) {
    // back from the form and 次へ again: what was typed comes back (forms.js makes a new job each time)
    if (_pick && _pick.draft && _pick.cultivarId === job.choice.cultivarId) job.draft = _pick.draft;
    // 「この株は」 in place of the old radio: the 図鑑 photos of a 実生 say so where the radio asked it (a Clone is
    // not called オリジナル: it may be another plant's clone, owner 12-27)
    var qk = job.choice.quick;
    if (qk && qk.kabu) {
      var sk = qk.radioKind && qk.kabu === 'seed' ? 'f_seedling' : 'unknown';
      job.extra = Object.assign({}, job.extra || {}, { specimen_kind: sk });
    }
    if (job.choice.value === 'new' && (job.choice.quick || job.choice.pending)) { quickCreate(job); return; }
    // one sheet (12-21): the plant is made at once,
    // its 増え方 from the sheet's 「写っている株」, and the rest is written in 編集
    if (job.choice.value === 'new') { job.choice = Object.assign({}, job.choice, { quick: { nickname: '', vis: 'public', prop: null } }); quickCreate(job); return; }
    sendToPlant(job.choice.plantId, job, false);
  }
  function quickCreate(job) {
    var c = sb(), q = job.choice.quick;
    if (!c) return failQuick(job);
    if (job.choice.pending) return registerCreate(job);
    var prop = job.choice.seedEntry ? 'seed' : propOf(job);
    // only a 実生 may be 自分だけ (the database turns any other 'private' into 'public' too)
    var v = { cultivar_id: job.choice.cultivarId, cultivar_name: job.choice.name, nickname: q.nickname || null, visibility: job.choice.isPrivate ? 'private' : prop === 'seed' ? q.vis : 'public', source_hidden: true, propagation: prop };
    if (q.memo) v.memo = q.memo;   // あなたの株のルーツ (owner 12-19, 12-21), in the plant's memo
    if (q.acquired_ym) v.acquired_ym = q.acquired_ym;   // 入手日 or 播種日 (owner 12-21)
    if (q.link && _linkColOk) v.link_url = q.link;
    if (q.mark && _seedColOk) v.seed_mark = q.mark;   // 「この株は」 self / S2 … (SQL 20261220120000)
    var making = toast(L('株を追加しています…', 'Adding the plant…'), false, { sticky: true });
    c.from('plants').insert(v).select('id').single().then(function (r) {
      if (making && making.remove) making.remove();
      if (r.error) { noteMissing(r.error); console.warn(r.error); return failQuick(job, r.error); }
      _sendingTo = r.data.id;
      clearRegDraft();
      if (job.choice.parents) { linkSeedParents(r.data.id, job.choice.parents); seedParentsReset(); }
      if (q.origin) saveOriginFor(job.choice.name, q.origin, r.data.id);   // the 由来 block: a second write, the plant stays
      if (q.links) linkSeedParents(r.data.id, q.links);   // 親株・元の株 (owner 12-21)
      try { sessionStorage.setItem('ao-pl-ask-acq', String(r.data.id)); } catch (e) { /* ignore */ }
      kabuStart(r.data.id, job);
      openPlant(r.data.id);
      sendToPlant(r.data.id, job, true);
      wishAfterRecord(job.choice.cultivarId);
    }, function () { if (making && making.remove) making.remove(); failQuick(job); });
  }
  // 「自分の株を登録」 with a new name: the name and the plant in one step (register_plant, SQL 20261219800000). Before
  // that file is in, the name is made first (insert_with_edit_key_hash, as quick posts are; no AI research) and the
  // plant the usual way; a retry finds the name made by the earlier try, so it is never made twice.
  var _regMissing = false;
  function propOf(job) {
    var q = job.choice.quick || {};
    if (q.kabu) return q.prop || null;   // 「この株は」 (owner 12-20): Clone → clone, self / その他 → seed
    return job.extra ? ({ original: 'clone', f_seedling: 'seed' }[job.extra.specimen_kind] || null) : (q.prop || null);
  }
  // one key per 「自分の株を登録」 sheet: a retry after a lost answer sends the same key, and register_plant answers with
  // the plant the first try made instead of making a second one (QA 12-19)
  function reqKey() {
    var c = window.crypto;
    try { if (c && typeof c.randomUUID === 'function') return c.randomUUID(); } catch (e) { /* not a secure page */ }
    var b = [];
    try { if (c && c.getRandomValues) { var a = new Uint8Array(16); c.getRandomValues(a); b = Array.prototype.slice.call(a); } } catch (e) { b = []; }
    for (var i = b.length; i < 16; i++) b.push(Math.floor(Math.random() * 256));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = b.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  // the name typed in 「自分の株を登録」 is kept a few minutes in case the sheet is closed; registered, it goes
  function clearRegDraft() { if (window.aoPlantRegister && window.aoPlantRegister.clearDraft) window.aoPlantRegister.clearDraft(); }
  function nameTags(kind) { return kind === 'species' ? ['from_plant', 'quick_post', 'needs_kind'] : ['parentage:unknown', 'from_plant', 'quick_post', 'needs_kind']; }
  // the new name in this page's own list, as a quick post's is (forms-post.js aoSpeciesFor)
  function addLocalEntry(name, id, kind) {
    if (typeof cultivarData === 'undefined' || !cultivarData || cultivarData[name]) return;
    var entry = { origins: [], _type: kind === 'species' ? 'species' : 'clone', _tags: nameTags(kind), _id: id, _userId: me() ? me().id : null, _created_at: new Date().toISOString() };
    cultivarData[name] = entry;
    // with the opening-day switch on, a name waiting for its kind opens by its address only (record-gate.js)
    if (window.aoListed && !window.aoListed(entry)) return;
    if (typeof _genusItems !== 'undefined' && _genusItems) {
      if (!_genusItems.anthurium) _genusItems.anthurium = [];
      _genusItems.anthurium.push({ fullName: name, entry: entry, meta: { genus: 'Anthurium', type: entry._type, created_at: entry._created_at, user_id: entry._userId, id: id } });
    }
  }
  function regErrorText(code) {
    return ({ name: L('この名前は登録できません。アルファベットで入れてください', 'This name can\'t be added. Please write it in the Latin alphabet.'),
              species_name: L('\' \' の付いた名前は「交配種（名前あり）」で登録します', 'A name in quotes goes under "Hybrid (named)".'),
              too_many: L('今日はこれ以上新しい名前を登録できません。明日またお試しください', 'You can\'t add more new names today. Please try again tomorrow.'),
              name_taken: L('この名前は登録できません。名前を確かめてください', 'This name can\'t be added. Please check it.'),
              suspended: L('このアカウントは利用を停止しているため、投稿や編集はできません。', 'This account is suspended.') })[code] || '';
  }
  // row: { memo, link_url, seed_mark, acquired_ym } — only what was written (register_plant takes none of them)
  function saveRoots(plantId, row) {
    var c = sb(); if (!c) return;
    var failText = L('ルーツを保存できませんでした。株のページの「編集」から書けます', 'The roots could not be saved. You can write them in Edit on the plant page.');
    c.from('plants').update(row).eq('id', plantId).then(function (r) {
      if (r && !r.error) { refreshIfShown(plantId); return; }
      toast(failText, true, { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { saveRoots(plantId, row); } } });
    }, function () { toast(failText, true, { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { saveRoots(plantId, row); } } }); });
  }
  function registerCreate(job) {
    var c = sb(), q = job.choice.quick || {}, pd = job.choice.pending;
    var prop = propOf(job);
    var vis = prop === 'seed' ? (q.vis || 'public') : 'public';
    var making = toast(L('株を追加しています…', 'Adding the plant…'), false, { sticky: true });
    function done(d) {
      if (making && making.remove) making.remove();
      if (d.created_name) addLocalEntry(d.cultivar_name, d.cultivar_id, pd.kind);
      clearRegDraft();
      job.choice = Object.assign({}, job.choice, { cultivarId: d.cultivar_id, name: d.cultivar_name, pending: null });
      _sendingTo = d.plant_id;
      // この株のルーツ, the link and 「この株は」's mark: register_plant does not take them, so they are written to the new plant right after
      var mk = q.mark && _seedColOk ? q.mark : '';
      var after = {};
      if (q.memo) after.memo = q.memo;
      if (q.link && _linkColOk) after.link_url = q.link;
      if (mk) after.seed_mark = mk;
      if (q.acquired_ym) after.acquired_ym = q.acquired_ym;
      if (Object.keys(after).length) saveRoots(d.plant_id, after);
      if (q.links) linkSeedParents(d.plant_id, q.links);   // 親株 of a new name's plant (元の株 cannot be: no other plant has it)
      // a new 交配種 name's 由来: published at once, while the name waits for the team (owner 12-21)
      if (q.origin) saveOriginFor(d.cultivar_name, q.origin, d.plant_id);
      try { sessionStorage.setItem('ao-pl-ask-acq', String(d.plant_id)); } catch (e) { /* ignore */ }
      kabuStart(d.plant_id, job);
      openPlant(d.plant_id);
      sendToPlant(d.plant_id, job, true);
      wishAfterRecord(d.cultivar_id);
    }
    function refused(code, err) {
      if (making && making.remove) making.remove();
      var t = regErrorText(code);
      if (t) { toast(t, true, { sticky: true }); return; }
      failQuick(job, err);
    }
    function legacy() {
      if (making && making.remove) making.remove();
      var genus = 'Anthurium', type = pd.kind === 'species' ? 'species' : 'clone';
      c.from('cultivars').select('id, cultivar_name').eq('genus', genus).ilike('cultivar_name', pd.name.replace(/[\\%_]/g, '\\$&')).limit(1).then(function (r) {
        // a failed look-up is not "no such name": making it again could make it twice, so this try ends (もう一度 asks again)
        if (!r || r.error) throw (r && r.error) || new Error('look-up failed');
        var row = (r.data || []).filter(function (x) { return String(x.cultivar_name).toLowerCase() === pd.name.toLowerCase(); })[0];
        if (row) return { id: row.id, name: row.cultivar_name, created: false };
        return c.rpc('insert_with_edit_key_hash', { p_genus: genus, p_cultivar_name: pd.name, p_type: type, p_origins: [], p_ai_status: type === 'species' ? 'completed' : null,
          p_created_ip: null, p_is_private: false, p_meta: { tags: nameTags(pd.kind) } }).then(function (res) {
          if (res.error || !res.data || res.data.success === false || !res.data.id) throw (res.error || new Error((res.data && res.data.error) || 'insert failed'));
          return { id: res.data.id, name: pd.name, created: true };
        });
      }).then(function (n) {
        if (n.created) addLocalEntry(n.name, n.id, pd.kind);
        job.choice = Object.assign({}, job.choice, { cultivarId: n.id, name: shown(n.name), pending: null,
          quick: Object.assign({ nickname: '', vis: 'public', prop: null }, job.choice.quick || {}) });
        quickCreate(job);
      }, function (err) { console.warn(err); failQuick(job); });
    }
    if (_regMissing) return legacy();
    if (!pd.key) pd.key = reqKey();   // kept on the job: もう一度 sends the same key
    c.rpc('register_plant', { p_name: pd.name, p_kind: pd.kind, p_nickname: q.nickname || null, p_visibility: vis, p_propagation: prop, p_genus: 'Anthurium', p_request_key: pd.key }).then(function (r) {
      if (r.error) {
        if (isMissing(r.error)) { _regMissing = true; return legacy(); }
        console.warn(r.error); return refused('', r.error);
      }
      if (!r.data || !r.data.success) return refused(r.data && r.data.error);
      done(r.data);
    }, function () { refused(''); });
  }
  // 50 plants a day a person (SQL 20261229210000): the reason instead of もう一度, which cannot work today. '' = another error
  function dayLimitText(err) {
    return err && err.hint === 'plants_day' ? L('株の追加は 1 日 50 株までです。明日またお試しください', 'You can add up to 50 plants a day. Please try again tomorrow.') : '';
  }
  // the sheet closed when 株のページを作る was pressed: nothing typed or chosen is lost, and one tap tries again
  function failQuick(job, err) {
    var t = dayLimitText(err);
    if (t) { toast(t, true, { sticky: true }); return; }
    toast(L('株を追加できませんでした', 'Couldn\'t add the plant'), true, { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { quickCreate(job); } } });
  }

  // ======================================================================
  // 2. 編集: the same sheet as 株を追加 (#photo-sheet in its form mode; Yuta さん 12-21 「株を追加と編集は同じフォーム」).
  //    The 名札 is fixed (no 変える), ② has this plant's photos (撮影日・一言, 表紙・外す・消す) above ＋ 写真を追加, ③ the
  //    same fields, the parents, 見せる相手 and 〈名前〉の由来, then what only a plant that is there has (いまの株, 鉢の数,
  //    この株のページを消す). The parts are made once and stay in the sheet, hidden while it adds a plant (clearSheet)
  // ======================================================================
  var _form = null;
  var LOCK = '<svg class="pv-switch__lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  function editing() { return !!(_form && window.aoPhotoSheet && window.aoPhotoSheet.editing && window.aoPhotoSheet.editing()); }
  function editParts() {
    if ($('pl-edit-body')) return true;
    var sec = $('photo-sheet-sec'), add = $('photo-sheet-add');
    if (!sec || !add) return false;
    // ② this plant's photos, above the ones added now
    var ph = document.createElement('div');
    ph.id = 'pl-edit-photos-wrap'; ph.className = 'pl-edit-photos-wrap d-none';
    ph.innerHTML = '<p class="form-hint">' + L('左右に動かすと全部見られます。写真を押すと大きく出て、部位・撮影日・一言を入れたり、表紙にしたり外したりできます（部位・撮影日・一言は「保存する」で保存）。', 'Swipe to see them all. Tap a photo to see it large and set what it shows, its date or note, make it the cover or remove it (the part, date and note are saved with "Save").') + '</p>'
      + '<p class="form-hint d-none" id="pl-edit-arc-hint">' + L('「図鑑」の印の写真は図鑑にも載っています。ここで撮影日や一言を変えても、図鑑の表示は変わりません。部位は図鑑にも出ます。', 'Photos marked "Archive" are also in the archive. Changing their date or note here does not change the archive. What the photo shows appears there too.') + '</p>'
      + '<div class="pl-edit-photos" id="pl-edit-photos"></div>';
    sec.parentNode.insertBefore(ph, sec.nextSibling);
    if (window.aoPhotoParts) window.aoPhotoParts.bindPicker(ph, {
      items: function () { return Array.prototype.slice.call(ph.querySelectorAll('[data-pl-row]')); },
      open: function () { return ph.querySelector('[data-pl-row]:not(.d-none)'); },
      go: function (r) { showPhotoRow(r.getAttribute('data-pl-row'), true); window.aoPhotoParts.centre(ph.querySelector('.pl-edit-strip'), ph.querySelector('.pl-edit-tile.is-on')); }
    });
    ph.addEventListener('ao:part', function (ev) {
      var r = ev.target.closest('[data-pl-row]'), t = r && ph.querySelector('[data-pl-tile="' + r.getAttribute('data-pl-row') + '"] [data-pl-part]');
      if (t) t.textContent = partText(ev.detail);
    });
    ph.addEventListener('click', function (ev) {
      if (!_form) return;
      var tl = ev.target.closest('[data-pl-tile]');
      if (tl) { var tid = tl.getAttribute('data-pl-tile'); if ($('pl-edit-photos').getAttribute('data-open') !== tid) showPhotoRow(tid); return; }
      var nv = ev.target.closest('[data-pl-nav]');
      if (nv) { showPhotoRow(nv.getAttribute('data-pl-nav')); return; }
      var a = ev.target.closest('[data-pl-act]');
      if (a) {
        var act = a.getAttribute('data-pl-act');
        if (act === 'close') { showPhotoRow(''); return; }
        var row = a.closest('[data-pl-row]'), pb = row && row.querySelector('[data-pl-ph]');
        if (!pb) return;
        if (act === 'cover') photoMenu(pb, 'cover'); else photoMenu(pb);
      }
    });
    // ③ and what follows, where 株を追加 has its ③
    var b = document.createElement('div');
    b.id = 'pl-edit-body'; b.className = 'pl-edit d-none';
    b.innerHTML = '<p class="photo-sheet__sec" id="pl-edit-sec3"></p>'
      + '<div class="pl-fields" id="pl-edit-fields">' + plantFieldsHtml('pl-edit', {}) + '</div>'
      + '<div class="form-group d-none" id="pl-edit-lineage"></div>'
      // 見せる相手: the switch for a 実生 only, else 「● 公開されます」 (as 株を追加)
      + '<div class="pl-quick" id="pl-edit-vis-g"><p class="form-label pl-quick__l">' + L('見せる相手', 'Who sees it') + '</p>'
      +   '<div class="pv-switch pl-quick__vis" id="pl-edit-vis" role="group" aria-label="' + L('見せる相手', 'Who sees it') + '">'
      +     '<button type="button" data-pl-qvis="public" aria-pressed="true"><span class="pv-switch__dot" aria-hidden="true"></span><span>' + L('公開', 'Public') + '</span></button>'
      +     '<button type="button" data-pl-qvis="private" aria-pressed="false">' + LOCK + '<span>' + L('自分だけ', 'Only me') + '</span></button></div>'
      +   '<p class="form-hint" id="pl-edit-vis-note"></p>'
      +   '<p class="form-hint pl-vis__opened d-none" id="pl-edit-vis-opened">' + L('いまは自分だけの株です。増え方が実生ではなくなるので、保存すると公開になります。', 'This plant is private now. It is no longer a seedling, so it becomes public when you save.') + '</p></div>'
      + '<div class="form-group d-none" id="pl-edit-state"><span class="form-label" id="pl-edit-state-l">' + L('いまの株', 'This plant now') + '</span>'
      +   '<div class="pv-switch pl-state-switch" role="group" aria-labelledby="pl-edit-state-l"><button type="button" data-pl-st="growing" aria-pressed="true">' + L('育てている', 'Growing') + '</button><button type="button" data-pl-st="gone" aria-pressed="false">' + L('手放した', 'No longer kept') + '</button></div>'
      +   '<p class="form-hint">' + L('売った・譲った・枯れた株も「手放した」で残せます。理由は書きません', 'Sold, given away or lost: keep the page as "No longer kept". No reason is asked.') + '</p>'
      +   '<label class="form-label" for="pl-edit-count">' + L('鉢の数', 'Pots') + '</label><input type="number" class="form-input pl-count-input" id="pl-edit-count" min="1" max="999" step="1" inputmode="numeric">'
      +   '<p class="form-hint">' + L('株分けして同じページで育てているときに', 'When you keep divisions under this one page') + '</p></div>'
      + '<p class="pl-danger"><button type="button" class="btn btn--sm text-danger-border" data-pl="delete">' + L('この株のページを消す', 'Delete this plant page') + '</button></p>'
      // ① 個体名・番号 and 「この株は？」 wait here; mountEdit puts them in the 名札, as 株を追加 does
      + '<div id="pl-edit-park" hidden>'
      +   '<div class="pl-indiv d-none" id="pl-edit-nick-g"><label class="form-label" for="pl-edit-nick">' + L('個体名・番号（任意）', 'Plant name or number (optional)') + '</label>'
      +     '<div class="pl-indiv__q"><span aria-hidden="true">\'</span><input type="text" class="form-input" id="pl-edit-nick" maxlength="40" autocomplete="off" placeholder="No.1"><span aria-hidden="true">\'</span></div></div>'
      +   '<fieldset class="pl-mark d-none" id="pl-edit-kabu"><legend class="form-label">' + KABU_Q() + '</legend>' + kabuChips('pl-edit-kabu')
      +     '<div class="pl-mark__m d-none" id="pl-edit-mark-m">' + wayFields('pl-edit-mark') + '</div></fieldset>'
      + '</div>';
    add.parentNode.insertBefore(b, add.nextSibling);
    wireLinkField('pl-edit');
    var nk = $('pl-edit-nick'), kb = $('pl-edit-kabu');
    wireWay($('pl-edit-mark-m'));
    // a 原種 asks 「この株は？」 once its 個体名 is written (as 株を追加 does); the 名札 follows what is typed
    nk.addEventListener('input', function () {
      if (/^\s*['‘’＇"“”]/.test(nk.value)) nk.value = nk.value.replace(/^\s*['‘’＇"“”]+/, '');
      if (_form) drawKabu();
    });
    nk.addEventListener('change', function () { nk.value = bareName(nk.value); syncEditTag(); });
    kb.addEventListener('change', function (ev) {
      var r = ev.target;
      if (r && r.name === 'pl-edit-kabu' && _form) setProp(r.value === 'none' ? null : r.value);
    });
    b.addEventListener('click', function (ev) {
      if (!_form) return;
      var lp = ev.target.closest('[data-lin-pick]');
      if (lp) { openLinkPicker(lp.getAttribute('data-lin-pick')); return; }
      var lx = ev.target.closest('[data-lin-x]');
      if (lx) { if (_form.lin) { _form.lin[lx.getAttribute('data-lin-x')] = null; drawLinSlots(); } return; }
      var st = ev.target.closest('[data-pl-st]');
      if (st) { _form.st = st.getAttribute('data-pl-st'); drawState(); return; }
      var v = ev.target.closest('[data-pl-qvis]');
      if (v) { if (!v.disabled) setVis(v.getAttribute('data-pl-qvis')); return; }
      if (ev.target.closest('[data-pl="delete"]')) deletePlant();
    });
    return true;
  }
  // ① 個体名・番号 as the 名札's row, 「この株は？」 as its hem (plant-register.js drawChip), as in 株を追加;
  // parked again before the 名札 is drawn anew (parkTag) or the sheet adds a plant (clearSheet)
  function mountEdit() {
    var rows = $('preg-tag-rows'), hem = $('preg-tag-hem'), a = $('pl-edit-nick-g'), k = $('pl-edit-kabu');
    if (rows && a && a.parentNode !== rows) rows.appendChild(a);
    if (hem && k && k.parentNode !== hem) hem.appendChild(k);
  }
  function parkEdit() {
    var park = $('pl-edit-park'); if (!park) return;
    ['pl-edit-nick-g', 'pl-edit-kabu'].forEach(function (id) { var el = $(id); if (el && el.parentNode !== park) park.appendChild(el); });
  }
  // the 名札's name as it will be saved: Anthurium papillilaminum 'Ralph Lynam'
  function syncEditTag() {
    var tn = $('preg-tag-name'); if (!tn || !editing()) return;
    var ng = $('pl-edit-nick-g'), ni = $('pl-edit-nick');
    var nick = ng && !ng.classList.contains('d-none') && ni ? bareName(ni.value) : '';
    tn.innerHTML = sci(plantName(_form.name, nick, ''));
  }
  // 12-19 phase 3 (SQL prepared, not applied): 育てている/手放した and the pot count, only when the plant carries status
  function drawState() {
    var w = $('pl-edit-state'); if (!w) return;
    var on3 = !!(_form && _form.plant && 'status' in _form.plant);
    w.classList.toggle('d-none', !on3);
    if (!on3) return;
    w.querySelectorAll('[data-pl-st]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-pl-st') === _form.st)); });
  }
  // 「この株は？」 in 編集 (owner 12-21, 12-27): for a name that is asked it (kabuAsk), or a plant that already has
  // one; never for a plant with no 図鑑 name (自分の実生 stays 種から)
  function kabuShown() {
    if (!_form) return false;
    var p = _form.plant || {};
    if (!p.cultivar_id) return false;
    if (p.propagation) return true;
    return askOf(entryOf(_form.name)) !== 'never';
  }
  function drawKabu() {
    var k = $('pl-edit-kabu'); if (!k || !_form) return;
    var on = kabuShown();
    k.classList.toggle('d-none', !on);
    var nk = $('pl-edit-nick');
    kabuCloneChip(k, _form.prop === 'clone' || cloneOk(askOf(entryOf(_form.name)), nk && nk.value) || !!$('pl-edit-mark').value);
    var mm = $('pl-edit-mark-m'); if (mm) { mm.classList.toggle('d-none', !(on && _seedColOk)); showWay(mm, _form.prop); }
    syncEditTag();
  }
  // Back (the phone's) closed the sheet while it edits: 「続ける」 opens it again with what was typed (app-core.js)
  window.aoPlantSheetClosedText = function () { return L('編集を閉じました', 'Closed the edit'); };
  window.aoReopenPlantSheet = function () { if (_form && window.aoReopenPhotoSheet) window.aoReopenPhotoSheet(); };
  // _form.vis is the person's choice on the switch; what is saved (visVal) also follows the rules: a private record's
  // plant is 自分だけ, a 実生 is the choice, every other plant is 公開 (12-19 Yuta; the database enforces the same)
  function visVal() { return !_form ? 'public' : _form.isPrivate ? 'private' : _form.prop === 'seed' ? _form.vis : 'public'; }
  function setVis(v) {
    if (!_form) return;
    _form.vis = v === 'private' ? 'private' : 'public';
    drawVis();
  }
  function drawVis() {
    if (!_form) return;
    var v = visVal(), seedOnly = !_form.isPrivate && _form.prop !== 'seed';
    var sw = $('pl-edit-vis'), note = $('pl-edit-vis-note');
    if (!sw || !note) return;
    sw.classList.toggle('d-none', seedOnly);
    sw.querySelectorAll('[data-pl-qvis]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-pl-qvis') === v)); b.disabled = !!_form.isPrivate; });
    if (_form.isPrivate) note.textContent = L('自分だけの記録の株なので、この株も自分だけになります', 'This plant belongs to an only-me record, so only you can see it.');
    else if (seedOnly) note.textContent = '';
    else note.textContent = v === 'public' ? L('だれでも見られます。プロフィールと図鑑の「みんなの株」に並びます', 'Anyone can see it. It is listed on your profile and under "Everyone\'s plants".')
      : L('この株のページは、あなただけが見られます。「図鑑の写真にも使う」にチェックした写真は、図鑑ではだれでも見られます', 'Only you can see this plant page. Photos ticked "Also use in the archive photos" can be seen by anyone there.');
    // the page was 自分だけ and is no longer a 実生: saving opens it (not when the admin keeps it hidden)
    var was = seedOnly && _form.plant && _form.plant.visibility === 'private' && !$('pl-adm-hidden');
    $('pl-edit-vis-opened').classList.toggle('d-none', !was);
    // only public is possible: no 見せる相手 at all, unless saving opens a private page (owner 12-21)
    var g = $('pl-edit-vis-g'); if (g) g.classList.toggle('d-none', seedOnly && !_form.isPrivate && !was);
    note.classList.toggle('d-none', !note.textContent);
    privateTicks();
  }
  function setProp(v) {
    if (!_form) return;
    _form.prop = v;
    document.querySelectorAll('#pl-edit-kabu input[name="pl-edit-kabu"]').forEach(function (r) { r.checked = r.value === (v || 'none'); });
    drawVis();
    drawKabu();
    if (_form.linOn) drawLinSlots();
  }
  // the sheet's own button (forms.js): 保存する, and 保存しています… while it saves
  function saveLabel(busy) {
    var b = $('photo-sheet-send');
    if (!b || !_form) return;
    if (window.aoPhotoSheet && window.aoPhotoSheet.hold) window.aoPhotoSheet.hold('edit', !!busy); else b.disabled = !!busy;
    b.textContent = busy ? L('保存しています…', 'Saving…') : L('保存する', 'Save');
  }
  function closeEdit() {
    if (window.aoPhotoSheet && window.aoPhotoSheet.finish) window.aoPhotoSheet.finish();
    else { var d = $('photo-sheet'); if (d && d.open) d.close(); }
  }
  // the plant page's 編集 (owner 12-21): the same sheet as 株を追加; plant-register.js opens it with the 名札 fixed, then
  // prepareEdit fills it from this plant
  function openEdit(p) {
    if (!p) return;
    if (!window.aoPlantRegister || !window.aoPlantRegister.open) { toast(L('編集を開けませんでした。ページを読み込み直してください', 'Couldn\'t open the editor. Please reload the page.'), true); return; }
    window.aoPlantRegister.open({ edit: p });
  }
  function prepareEdit(p) {
    if (!p || !editParts()) return;
    var e = entryOf(p.cultivar_name);
    _form = { mode: 'edit', cultivarId: p.cultivar_id, name: p.cultivar_name, isPrivate: !!(e && e._isPrivate), plant: p, prop: null, vis: 'public', busy: false };
    // 系統 (phase 2): only when the database already knows the links (get_plant returns parents)
    _form.linOn = Array.isArray(p.parents);
    _form.lin = { from: null, mother: null, father: null };
    if (_form.linOn) (p.parents || []).forEach(function (x) { if (x && x.role) _form.lin[x.role] = { id: x.card ? x.card.id : (x.parent_id || null), card: x.card || null, state: x.state, hidden: !!x.hidden, linkId: x.link_id }; });
    _form.linOrig = linIds(_form.lin);
    var lg = $('pl-edit-lineage'); lg.classList.toggle('d-none', !_form.linOn); lg.innerHTML = '';   // drawn by setProp below
    ['pl-edit-body', 'pl-edit-photos-wrap'].forEach(function (id) { $(id).classList.remove('d-none'); });
    mountEdit();
    var sown = isSown(p);
    $('pl-edit-sec3').textContent = sown ? L('③ この実生について', '3. About this seedling') : L('③ この株について', '3. About this plant');
    $('pl-edit-nick').value = p.nickname || '';
    setFieldsSeed('pl-edit', sown);
    fillPlantFields('pl-edit', p);
    fillWay($('pl-edit-mark-m'), p.propagation, p.seed_mark || '');
    // no 個体名 for a name that already carries ' ', nor for 自分の実生 — unless the plant has one already
    var noNick = !_form.cultivarId || namedCloneOf(e, _form.name);
    $('pl-edit-nick-g').classList.toggle('d-none', noNick && !$('pl-edit-nick').value);
    seedCol().then(function () { if (_form && _form.plant === p) { drawKabu(); _form.snap = editSnap(); } });
    _form.vis = p.visibility === 'private' ? 'private' : 'public';
    setProp(p.propagation || null);
    // 〈名前〉の由来: the same rule as 株を追加; empty each time (writing adds one more 説)
    drawOrigin('pl-edit', $('pl-edit-vis-g'), _form.name, originWanted({ entry: e, loose: !_form.cultivarId, isPrivate: _form.isPrivate }));
    ['pl-edit-origin-body', 'pl-edit-origin-src'].forEach(function (id) { var x = $(id); if (x) x.value = ''; });
    drawEditPhotos(p);
    _form.st = p.status === 'gone' ? 'gone' : 'growing';
    var cn = $('pl-edit-count'); if (cn) cn.value = String(Number(p.count) || 1);
    drawState();
    saveLabel(false);
    syncEditTag();
    _form.snap = editSnap();
  }
  // what is in the form, to tell whether anything was changed (やめる then asks first, as 株を追加 does)
  function editSnap() {
    if (!_form) return '';
    var out = [];
    document.querySelectorAll('#pl-edit-body input, #pl-edit-body textarea, #pl-edit-body select, #pl-edit-photos input, #pl-edit-nick-g input, #pl-edit-kabu input').forEach(function (x) {
      out.push(x.type === 'radio' || x.type === 'checkbox' ? (x.checked ? '1' : '0') : x.value);
    });
    return out.concat([_form.prop, _form.vis, _form.st, JSON.stringify(linIds(_form.lin))]).join('\u0001');
  }
  function editDirty() { return !!(editing() && _form.snap != null && editSnap() !== _form.snap); }
  // the photos added in ② go to the 図鑑 as well (ticked, as 株を追加), except for a plant with no 図鑑 name
  function editPhotoBoxes() {
    if (!editing()) return;
    pubBoxes();
    var loose = !_form.cultivarId;
    document.querySelectorAll('#photo-sheet-plates .pl-pub').forEach(function (n) {
      n.classList.toggle('d-none', loose);
      if (loose) { var c = n.querySelector('input'); if (c) c.checked = false; }
    });
  }
  // the form's values, checked; null (with a toast) when something is off
  function bad(el, msg) {
    toast(msg, true);
    if (el && window.aoPhotoSheet && window.aoPhotoSheet.detail) window.aoPhotoSheet.detail(true);
    if (el) { try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); } }
    return null;
  }
  // what 保存する writes to the plant (pure: tests). o: { nick, fields: readPlantFields(), prop, vis, kabu (the chips shown),
  // mark, markOk (plants.seed_mark is there), state: { st, count } or null }. 入手元 (source, source_hidden) is never
  // sent: old values stay as they are (owner 12-21, the field is gone)
  function editRow(o) {
    var f = o.fields || {};
    var out = { nickname: o.nick || null, memo: f.memo || null, acquired_ym: f.acquired_ym || null, propagation: o.prop || null, visibility: o.vis };
    if ('link_url' in f) out.link_url = f.link_url || null;
    if (o.kabu && o.markOk) out.seed_mark = cleanMark(o.mark) || null;
    if (o.state) { out.status = o.state.st === 'gone' ? 'gone' : 'growing'; out.count = o.state.count; }
    return out;
  }
  function readForm() {
    var nick = bareName($('pl-edit-nick').value);
    if (nick.length > 40) { return bad($('pl-edit-nick'), L('個体名は 40 文字までです', 'Plant name: up to 40 characters')); }
    var fields = readPlantFields('pl-edit', { seed: isSown(_form.plant) });
    if (!fields) return null;
    var state = null, sw = $('pl-edit-state');
    if (sw && !sw.classList.contains('d-none')) {
      var cnt = parseInt($('pl-edit-count').value, 10);
      if (!(cnt >= 1 && cnt <= 999)) return bad($('pl-edit-count'), L('鉢の数は 1〜999 で入れてください', 'Pots: 1 to 999'));
      state = { st: _form.st, count: cnt };
    }
    var kb = $('pl-edit-kabu');
    return editRow({ nick: nick, fields: fields, prop: _form.prop, vis: visVal(), kabu: !!(kb && !kb.classList.contains('d-none')), mark: readWay($('pl-edit-mark-m'), _form.prop), markOk: _seedColOk, state: state });
  }
  // 保存する (forms.js, while the sheet edits): the plant, its photos' rows, the links, then the 由来. photos (or null): the
  // photos added in ②, framed, with their dates and 一言 — they go to the plant once it is saved (sendToPlant)
  function saveForm(photos) {
    if (!_form || _form.busy) return;
    var v = readForm();
    if (!v) return;
    var og = readOriginBlock('pl-edit');
    if (!og) return;
    var ch = photoChanges(_form.plant);
    if (ch === null) return;
    if (og.body && !originGate()) return;
    var c = sb(), f = _form;
    if (!c) return;
    // the new photos' 「図鑑の写真にも使う」 ticks, as they are now (a plant with no 図鑑 name keeps them on its page)
    var pub = pubTicks().map(function (x) { return !!(x && f.cultivarId); });
    f.busy = true; saveLabel(true);
    var failSave = function () { f.busy = false; saveLabel(false); toast(L('保存できませんでした。もう一度お試しください', 'Couldn\'t save. Please try again.'), true); };
    if (f.linOn) v.lineage_hidden = false;   // 12-21 (Yuta さん): the links are always public
    c.from('plants').update(v).eq('id', f.plant.id).then(function (r) {
      if (r.error) { console.warn(r.error); failSave(); return; }
      var ok = function (pr) { if (pr.error) throw pr.error; };
      return Promise.all(ch.map(function (x) {
        return Promise.all([Object.keys(x.row).length ? c.from('plant_photos').update(x.row).eq('id', x.id).eq('plant_id', f.plant.id).then(ok) : null,
          x.arc ? c.from('cultivar_images').update({ part: x.arc.part }).eq('id', x.arc.image).then(ok) : null]);
      })).then(function () {
        return saveLinks(f, v.propagation).then(function (res) {
          f.busy = false;
          if (res && res.error) {
            saveLabel(false);
            toast(linError(res, f), true);
            var bad = res.role && document.querySelector('#pl-edit-lineage [data-lin-slot="' + res.role + '"]');
            if (bad) { bad.classList.add('is-bad'); bad.scrollIntoView({ block: 'center' }); }
            return;
          }
          saveLabel(false);
          closeEdit();
          toast(L('保存しました', 'Saved'));
          if (og.body) saveOriginFor(f.name, og, f.plant.id);
          if (!photos) { refreshIfShown(f.plant.id); return; }
          // 写っている株 for the 図鑑 photos, from 「この株は？」 where the name is a Clone / Hybrid
          var e = entryOf(f.name), radioKind = !!(e && (e._type === 'clone' || e._type === 'hybrid'));
          var sk = radioKind && v.propagation === 'seed' ? 'f_seedling' : 'unknown';
          if ((f.plant.propagation || null) !== (v.propagation || null)) syncSpecimen(f.plant.id);
          photos().then(function (job) {
            if (!job || !job.files || !job.files.length) { refreshIfShown(f.plant.id); return; }
            job.extra = Object.assign({}, job.extra || {}, { specimen_kind: sk });
            job.choice = { value: String(f.plant.id), plantId: f.plant.id, cultivarId: f.cultivarId, name: shown(f.name), isPrivate: f.isPrivate, loose: !f.cultivarId, pub: pub, intent: false, startPath: location.pathname };
            sendToPlant(f.plant.id, job, false);
          }, function (err) { console.warn(err); refreshIfShown(f.plant.id); });
        });
      }, function (err) {
        console.warn(err);
        f.busy = false; saveLabel(false);
        // the plant saved: the sheet stays with the photo rows as typed
        getPlant(f.plant.id).then(function (np) { if (np) { var keep = readPhotoInputs(); f.plant = np; drawEditPhotos(np, keep); } refreshIfShown(f.plant.id); }).catch(function () {});
        toast(L('株の内容は保存しました。写真の部位・日付・一言は保存できませんでした。もう一度「保存する」を押してください', 'The plant was saved, but the photo parts, dates and notes were not. Please press "Save" again.'), true);
      });
    }, failSave);
  }
  // the edit sheet's photos: one row each, with its date and one-line note (成長記録), in the record's order when
  // the sheet opens (never re-sorted while it is open)
  function photoDay(ph) { var m = String((ph && ph.taken_on) || '').match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ''; }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function partIn(r) { return window.aoPhotoParts ? window.aoPhotoParts.valueIn(r) : ''; }
  function readPhotoInputs() {
    var out = {};
    document.querySelectorAll('#pl-edit-photos [data-pl-row]').forEach(function (r) {
      out[r.getAttribute('data-pl-row')] = { day: r.querySelector('input[type="date"]').value, note: r.querySelector('input[type="text"]').value, part: partIn(r) };
    });
    return out;
  }
  function partText(v) { return window.aoPhotoParts ? window.aoPhotoParts.text(v) : ''; }
  function drawEditPhotos(p, keep) {
    var box = $('pl-edit-photos');
    var photos = (p.photos || []).slice();
    var hint = $('pl-edit-arc-hint');
    if (hint) hint.classList.toggle('d-none', !photos.some(function (x) { return x.on_archive && !x.off_archive; }));
    if (!photos.length) { box.removeAttribute('data-open'); box.innerHTML = '<p class="text-xs text-muted">' + L('写真はまだありません', 'No photos yet') + '</p>'; return; }
    photos.sort(function (a, b) { var x = photoDay(a), y = photoDay(b); if (x && y && x !== y) return x < y ? -1 : 1; if (!x !== !y) return x ? -1 : 1; return (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id; });
    var coverPh = coverOf(p, p.photos || []), max = todayIso(), n = photos.length;
    var open = box.getAttribute('data-open') || '';
    if (open && !photos.some(function (x) { return String(x.id) === open; })) open = '';
    var tags = function (ph, cover) { return (cover ? '<span class="pl-tag">' + L('表紙', 'Cover') + '</span>' : '') + (ph.off_archive ? '<span class="pl-tag">' + L('株だけ', 'This page only') + '</span>' : ph.on_archive ? '<span class="pl-tag pl-tag--arc">' + L('図鑑', 'Archive') + '</span>' : ''); };
    var strip = '<div class="ph-pin' + (n < 2 ? ' is-one' : '') + '"><div class="pl-edit-strip">' + photos.map(function (ph, i) {
      var cover = coverPh && ph.id === coverPh.id;
      return '<button type="button" class="pl-ph pl-edit-tile' + (cover ? ' is-cover' : '') + (String(ph.id) === open ? ' is-on' : '') + '" data-pl-tile="' + ph.id + '" aria-pressed="' + (String(ph.id) === open) + '" aria-label="' + esc(L('写真 ' + (i + 1) + '／' + n, 'Photo ' + (i + 1) + ' of ' + n)) + '">'
        + '<span class="photo-sheet__tile-ph"><img alt="" data-src-path="' + esc(ph.storage_path) + '">' + tags(ph, cover) + '<span class="pl-edit-tile__n">' + (i + 1) + '/' + n + '</span></span>'
        + '<span class="photo-sheet__tile-part" data-pl-part>' + partText(keep && keep[ph.id] ? keep[ph.id].part : ph.part) + '</span></button>';
    }).join('') + '</div>' + (window.aoPhotoParts ? window.aoPhotoParts.picker() + '</div>' + window.aoPhotoParts.hint() : '</div>');
    var rows = photos.map(function (ph, i) {
      var cover = coverPh && ph.id === coverPh.id, k = keep && keep[ph.id];
      var day = k ? k.day : photoDay(ph), note = k ? k.note : noteOf(ph);
      var arcDay = String(ph.archive_taken_on || '').slice(0, 10), own = String(ph.own_taken_on || '').slice(0, 10);
      var prev = photos[i - 1], next = photos[i + 1];
      return '<div class="pl-edit-row' + (String(ph.id) === open ? '' : ' d-none') + '" data-pl-row="' + ph.id + '">'
        + '<div class="pl-edit-big"><div class="pl-ph pl-edit-big__ph' + (cover ? ' is-cover' : '') + '" data-pl-ph="' + ph.id + '"><img alt="" data-src-path="' + esc(ph.storage_path) + '">' + tags(ph, cover) + '</div>'
        +   '<span class="pl-edit-big__n">' + (i + 1) + ' / ' + n + '</span>'
        +   (prev ? '<button type="button" class="pl-edit-big__nav pl-edit-big__nav--prev" data-pl-nav="' + prev.id + '" aria-label="' + L('前の写真', 'Previous photo') + '">‹</button>' : '')
        +   (next ? '<button type="button" class="pl-edit-big__nav pl-edit-big__nav--next" data-pl-nav="' + next.id + '" aria-label="' + L('次の写真', 'Next photo') + '">›</button>' : '')
        + '</div>'
        + '<div class="pl-edit-row__f">'
        +   (window.aoPhotoParts ? window.aoPhotoParts.hidden(k ? k.part : ph.part) : '')
        +   '<label><span>' + L('撮影日', 'Date') + '</span><input type="date" class="form-input" min="1980-01-01" max="' + max + '" value="' + esc(day) + '"></label>'
        +   '<label><span>' + L('一言', 'Note') + '</span><input type="text" class="form-input" maxlength="80" value="' + esc(note) + '" placeholder="' + L('例: 新しい葉が開いた', 'e.g. a new leaf opened') + '"></label>'
        +   (ph.on_archive && own && arcDay && own !== arcDay ? '<small class="text-muted">' + L('図鑑の日付: ', 'Archive date: ') + esc(dayText(arcDay)) + '</small>' : '')
        + '</div>'
        + '<div class="pl-edit-row__act">'
        +   (cover ? '<span class="pl-edit-row__is">' + L('表紙の写真です', 'This is the cover') + '</span>' : '<button type="button" class="btn btn--secondary btn--sm" data-pl-act="cover">' + L('表紙にする', 'Make cover') + '</button>')
        +   '<button type="button" class="btn btn--secondary btn--sm" data-pl-act="menu">' + L('外す・消す', 'Remove') + '</button>'
        + '</div>'
        + '<p class="pl-edit-row__close"><button type="button" class="btn-link" data-pl-act="close">' + L('閉じる', 'Close') + '</button></p>'
        + '</div>';
    }).join('');
    box.innerHTML = strip + rows;
    box.querySelectorAll('.pl-edit-tile img[data-src-path]').forEach(function (img) { fillImg(img, img.getAttribute('data-src-path'), 240); });
    box.querySelectorAll('.pl-edit-big img[data-src-path]').forEach(function (img) { img.setAttribute('data-big', '1'); });
    if (open) showPhotoRow(open, true);
  }
  // one photo large under the strip ('' closes it); its big image loads when first shown
  function showPhotoRow(id, quiet) {
    var box = $('pl-edit-photos'); if (!box) return;
    id = id ? String(id) : '';
    var old = document.querySelector('.pl-menu'); if (old) old.remove();
    if (id) box.setAttribute('data-open', id); else box.removeAttribute('data-open');
    box.querySelectorAll('[data-pl-row]').forEach(function (r) { r.classList.toggle('d-none', r.getAttribute('data-pl-row') !== id); });
    box.querySelectorAll('[data-pl-tile]').forEach(function (t) { var on = t.getAttribute('data-pl-tile') === id; t.classList.toggle('is-on', on); t.setAttribute('aria-pressed', String(on)); });
    if (window.aoPhotoParts) window.aoPhotoParts.showPicker(box, id ? box.querySelector('[data-pl-row="' + id + '"]') : null);
    if (!id) return;
    var row = box.querySelector('[data-pl-row="' + id + '"]'), img = row && row.querySelector('img[data-big]');
    if (img) { img.removeAttribute('data-big'); fillImg(img, img.getAttribute('data-src-path'), 900); }
    if (quiet) return;
    // the tile into view inside the strip only (scrollLeft: never the sheet sideways), the panel into view in the sheet
    var strip = box.querySelector('.pl-edit-strip'), tile = box.querySelector('[data-pl-tile="' + id + '"]');
    if (strip && tile) { var l = tile.offsetLeft - strip.offsetLeft, w = strip.clientWidth; if (l < strip.scrollLeft || l + tile.offsetWidth > strip.scrollLeft + w) strip.scrollLeft = Math.max(0, l - (w - tile.offsetWidth) / 2); }
    if (row) { try { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { row.scrollIntoView(false); } }
  }
  // what 保存する writes for the photos: only the rows that changed. Returns null when a date is wrong (said, focused).
  function photoChanges(p) {
    var out = [], bad = null, today = todayIso();
    document.querySelectorAll('#pl-edit-photos [data-pl-row]').forEach(function (r) {
      if (bad) return;
      var id = +r.getAttribute('data-pl-row'), ph = (p.photos || []).filter(function (x) { return x.id === id; })[0];
      if (!ph) return;
      var di = r.querySelector('input[type="date"]'), ni = r.querySelector('input[type="text"]');
      var day = di.value || '', note = ni.value.trim();
      if (day && day > today) { bad = [di, L('撮影日が先の日付になっています', 'The date is in the future.')]; return; }
      if (day && day < '1980-01-01') { bad = [di, L('撮影日を確かめてください', 'Please check the date.')]; return; }
      var row = {};
      if (day !== photoDay(ph)) {
        // a 図鑑 photo: the 図鑑's own date needs no copy here; an empty date shows the 図鑑's again
        if (ph.on_archive && !ph.own_taken_on && day === String(ph.archive_taken_on || '').slice(0, 10)) {}
        else row.taken_on = day || null;
      }
      if (note !== noteOf(ph)) row.caption = note || (ph.on_archive ? '' : null);   // '' hides a 図鑑 caption on this page only
      // 部位: a 図鑑 photo keeps it on the 図鑑 photo (one value for both pages), a photo of this page here
      var part = partIn(r), was = String(ph.part || ''), arc = null;
      if (part !== was) { if (ph.on_archive && ph.image_id) arc = { image: ph.image_id, part: part || null }; else row.part = part || null; }
      if (Object.keys(row).length || arc) out.push({ id: id, row: row, arc: arc });
    });
    if (bad) { toast(bad[1], true); var br = bad[0].closest('[data-pl-row]'); if (br) showPhotoRow(br.getAttribute('data-pl-row'), true); bad[0].focus(); return null; }
    return out;
  }
  // ---------- 系統 (phase 2): 元の株・親株 in the edit sheet ----------
  function linIds(lin) { return { from: lin.from && lin.from.id || null, mother: lin.mother && lin.mother.id || null, father: lin.father && lin.father.id || null }; }
  var LIN_LABEL = { mother: ['母（種子親）', 'Mother (seed parent)'], father: ['父（花粉親）', 'Father (pollen parent)'], from: ['元の株', 'Source plant'] };
  function linLabel(r) { return L(LIN_LABEL[r][0], LIN_LABEL[r][1]); }
  function ownerLine(card) {
    if (!card) return '';
    return (me() && card.user_id === me().id) ? L('自分の株', 'Your plant') : L(esc(card.display_name || '名前のない人') + ' さんの株', esc(card.display_name || 'Someone') + '\'s plant');
  }
  function linWarn() { return L('この株のページを見た人には、つないだ株の持ち主がわかります。入手元を隠していても、ここからわかります', 'Visitors will see who owns the linked plant, even if you hide where you got it.'); }
  function linSlotHtml(role, lin) {
    var x = (lin || _form.lin)[role];
    if (!x) return '<div class="pl-lin__cell"><span class="pl-lin__lab">' + linLabel(role) + '</span><button type="button" class="pl-lin__slot pl-lin__slot--empty" data-lin-slot="' + role + '" data-lin-pick="' + role + '">' + L('＋ 選ぶ', '+ Choose') + '</button></div>';
    if (x.hidden) return '<div class="pl-lin__cell"><span class="pl-lin__lab">' + linLabel(role) + '</span><div class="pl-lin__slot pl-lin__slot--hidden" data-lin-slot="' + role + '"><span class="pl-lin__t"><small>' + L('今は見られない株です（自分だけになったか、消えました）', 'This plant can\'t be seen now (set to only me, or deleted).') + '</small></span><button type="button" class="pl-lin__x" data-lin-x="' + role + '" aria-label="' + L('外す', 'Remove') + '">✕</button></div></div>';
    var c = x.card || {}, other = me() && c.user_id && c.user_id !== me().id;
    return '<div class="pl-lin__cell"><span class="pl-lin__lab">' + linLabel(role) + '</span><div class="pl-lin__slot" data-lin-slot="' + role + '">'
      + '<span class="pl-lin__img pl-ph"><img alt="" data-src-path="' + esc(c.cover_path || '') + '"></span>'
      + '<span class="pl-lin__t"><b>' + sci(c.cultivar_name || '') + '</b><small>' + ownerLine(c) + (nickMark(c) ? L('・', ' · ') + nickMark(c) : '') + '</small>'
      + (other && x.state === 'pending' ? '<small class="pl-lin__wait">' + L('相手の確認待ち', 'Waiting for the owner\'s OK') + '</small>' : '') + '</span>'
      + '<button type="button" class="pl-lin__x" data-lin-x="' + role + '" aria-label="' + L('外す', 'Remove') + '">✕</button></div>'
      + (other ? '<p class="pl-lin__warn">' + linWarn() + '</p>' : '') + '</div>';
  }
  function drawLinSlots() {
    var box = $('pl-edit-lineage');
    if (!box || !_form || !_form.linOn) return;
    var prop = _form.prop, lin = _form.lin, h = '';
    if (prop === 'seed') {
      h = '<span class="form-label">' + L('親株（任意）', 'Parents (optional)') + '</span><div class="pl-lin pl-lin--pair">' + linSlotHtml('mother') + '<span class="pl-lin__x-sign" aria-hidden="true">×</span>' + linSlotHtml('father') + '</div>';
    } else if (prop === 'clone') {
      h = '<span class="form-label">' + L('元の株（任意）', 'Source plant (optional)') + '</span><div class="pl-lin">' + linSlotHtml('from') + '</div>'
        + '<p class="form-hint">' + L('株分け・挿し木・茎からの組織培養で増やしたときの、元の株です。同じ名前の株だけ選べます', 'The plant this was divided, cut or stem-cultured from. Only plants of the same name.') + '</p>';
    }
    // nothing chosen: no row (owner 12-21; it shows once Clone / 種から is chosen)
    var off = [];
    if (prop !== 'clone' && lin.from) off.push(linLabel('from'));
    if (prop !== 'seed' && lin.mother) off.push(linLabel('mother'));
    if (prop !== 'seed' && lin.father) off.push(linLabel('father'));
    if (off.length) h += '<p class="form-hint pl-lin__off">' + L('保存すると、いまの増え方に合わないつながり（' + off.join('・') + '）は外れます', 'On save, links that don\'t fit the chosen propagation (' + off.join(', ') + ') are removed.') + '</p>';
    var any = (prop === 'seed' && (lin.mother || lin.father)) || (prop === 'clone' && lin.from);
    box.innerHTML = h;
    box.classList.toggle('d-none', !prop && !off.length);
    box.querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
  }
  // the links are written with one call after the plant itself (the server drops links that no longer fit 増え方)
  function saveLinks(f, prop) {
    if (!f.linOn) return Promise.resolve(null);
    var ids = linIds(f.lin), o = f.linOrig || {};
    var want = { from: prop === 'clone' ? ids.from : null, mother: prop === 'seed' ? ids.mother : null, father: prop === 'seed' ? ids.father : null };
    var origFit = { from: prop === 'clone' ? o.from : null, mother: prop === 'seed' ? o.mother : null, father: prop === 'seed' ? o.father : null };
    if (want.from === origFit.from && want.mother === origFit.mother && want.father === origFit.father) return Promise.resolve(null);
    return sb().rpc('set_plant_links', { p_plant_id: f.plant.id, p_from: want.from, p_mother: want.mother, p_father: want.father }).then(function (r) {
      if (r.error) return { error: 'failed' };
      var d = r.data || {};
      if (d.success === false) return { error: d.error || 'failed', role: d.role || null };
      return null;
    }, function () { return { error: 'failed' }; });
  }
  function linError(res, f) {
    switch (res.error) {
      case 'self': return L('株の内容は保存しました。この株自身は選べません', 'You can\'t choose this plant itself.');
      case 'other_name': return L('株の内容は保存しました。Clone の元の株は、同じ名前の株だけ選べます（この株: ' + shown(f.name) + '）', 'A clone\'s source must be the same name (this plant: ' + shown(f.name) + ').');
      case 'loop': return L('株の内容は保存しました。この株から増えた株は、親には選べません', 'A plant grown from this one can\'t be its parent.');
      case 'not_found': return L('株の内容は保存しました。その株のページは見つかりません（自分だけの株は、持ち主にしか見えません）', 'No plant page found (private plants are visible only to their owner).');
      default: return L('株の内容は保存しました。元の株・親株のつながりは保存できませんでした。もう一度お試しください', 'The plant was saved, but the links were not. Please try again.');
    }
  }
  // the picker: a plant by its address or number, or one of the person's own plants (no browsing of others' plants)
  function parsePlantRef(t) {
    t = String(t || '').trim();
    var m = t.match(/\/plant\/(\d{1,15})/) || t.match(/^(?:No\.?|＃|#)?\s*(\d{1,15})$/i);
    return m ? +m[1] : 0;
  }
  var _ownPlants = null;
  function ownPlants() {
    var c = sb(), u = me();
    return c.from('plants').select('id,nickname,propagation,seed_mark,cultivar_id,cultivar_name,acquired_ym,user_id,visibility,cover_photo_id').eq('user_id', u.id).order('created_at', { ascending: false }).limit(200)
      .then(function (r) { return r.error ? [] : (r.data || []).filter(function (p) { return genusShown(p.cultivar_name); }); }, function () { return []; });
  }
  // ctx (自分の実生, plan B): { lin, name, done } for a plant that is not made yet
  function openLinkPicker(role, ctx) {
    var f = ctx || _form;
    if (!f || !(ctx || f.plant)) return;
    var selfId = f.plant ? f.plant.id : 0, selfCid = f.plant ? f.plant.cultivar_id : (ctx && ctx.cultivarId != null ? ctx.cultivarId : null), done = ctx ? ctx.done : drawLinSlots;
    var d = $('plant-link-picker');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'plant-link-picker';
      d.className = 'dialog-clean sheet-dialog sheet-dialog--full pl-sheet';
      d.setAttribute('aria-labelledby', 'plant-lk-title'); d.setAttribute('aria-modal', 'true');
      document.body.appendChild(d);
    }
    var title = { mother: L('母（種子親）を選ぶ', 'Choose the mother'), father: L('父（花粉親）を選ぶ', 'Choose the father'), from: L('元の株を選ぶ', 'Choose the source plant') }[role];
    d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="plant-lk-title" tabindex="-1">' + title + '</h3><button type="button" class="record-sheet__close" data-lk="close" aria-label="' + L('閉じる', 'Close') + '">&times;</button></div>'
      + '<p class="sheet-dialog__kind">' + sci(f.name) + '</p>'
      + '<div class="form-group"><label class="form-label" for="plant-lk-ref">' + L('株のページのアドレスか番号', 'Plant page address or number') + '</label>'
      +   '<div class="pl-lk__row"><input type="text" class="form-input" id="plant-lk-ref" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + L('例: aroidorigins.com/plant/○○/、または ○○', 'e.g. aroidorigins.com/plant/123/ or 123') + '">'
      +   '<button type="button" class="btn btn--secondary btn--sm" data-lk="find">' + L('調べる', 'Look up') + '</button></div>'
      +   '<p class="form-hint pl-lk__err d-none" id="plant-lk-err"></p><div id="plant-lk-prev"></div></div>'
      + '<p class="form-label">' + L('あなたの株から選ぶ', 'Choose from your plants') + '</p><div id="plant-lk-own"><p class="text-muted">' + L('読み込み中…', 'Loading…') + '</p></div>';
    var err = function (t) { var e = $('plant-lk-err'); e.textContent = t || ''; e.classList.toggle('d-none', !t); };
    var pick = function (card, state) {
      f.lin[role] = { id: card.id, card: card, state: state || ((me() && card.user_id === me().id) ? 'ok' : 'pending') };
      d.close();
      done();
    };
    var cardOf = function (pp) { return { id: pp.id, cultivar_name: pp.cultivar_name, nickname: pp.nickname, user_id: pp.user_id, display_name: pp.owner ? pp.owner.display_name : '', username: pp.owner ? pp.owner.username : '', avatar_url: pp.owner ? pp.owner.avatar_url : '', cover_path: pp.cover_path || (function () { var cv = coverOf(pp, pp.photos || []); return cv ? cv.storage_path : ''; })(), visibility: pp.visibility }; };
    var find = function () {
      err('');
      var n = parsePlantRef($('plant-lk-ref').value);
      if (!n) { err(L('株のページのアドレスか、No. の数字を入れてください', 'Enter a plant page address or its number.')); return; }
      if (selfId && n === selfId) { err(L('この株自身は選べません', 'You can\'t choose this plant itself.')); return; }
      getPlant(n).then(function (pp) {
        if (!pp) { err(L('その番号の株のページは見つかりません（自分だけの株は、持ち主にしか見えません）', 'No plant page with that number (private plants are visible only to their owner).')); return; }
        if (role === 'from' && pp.cultivar_id !== selfCid) { err(L('Clone の元の株は、同じ名前の株だけ選べます（この株: ' + shown(f.name) + '）', 'A clone\'s source must be the same name (this plant: ' + shown(f.name) + ').')); return; }
        var card = cardOf(pp);
        $('plant-lk-prev').innerHTML = '<div class="pl-lk__prev"><span class="pl-lin__img pl-ph"><img alt="" data-src-path="' + esc(card.cover_path || '') + '"></span>'
          + '<span class="pl-lin__t"><b>' + sci(card.cultivar_name) + '</b><small>' + ownerLine(card) + (nickMark(card) ? L('・', ' · ') + nickMark(card) : '') + '</small></span></div>'
          + '<p class="pl-lk__acts"><button type="button" class="btn btn--secondary btn--sm" data-lk="clear">' + L('やめる', 'Cancel') + '</button><button type="button" class="btn btn--primary btn--sm" data-lk="use">' + L('この株にする', 'Use this plant') + '</button></p>';
        $('plant-lk-prev').querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); });
        d._card = card;
      }, function () { err(L('読み込めませんでした。もう一度お試しください', 'Couldn\'t load it. Please try again.')); });
    };
    d.onclick = function (ev) {
      if (ev.target === d) { d.close(); return; }
      var b = ev.target.closest('[data-lk],[data-lk-own]');
      if (!b) return;
      if (b.hasAttribute('data-lk-own')) { var id = +b.getAttribute('data-lk-own'); var x = (d._own || []).filter(function (q) { return q.id === id; })[0]; if (x) pick(x, 'ok'); return; }
      var a = b.getAttribute('data-lk');
      if (a === 'close') d.close();
      else if (a === 'find') find();
      else if (a === 'clear') { $('plant-lk-prev').innerHTML = ''; d._card = null; }
      else if (a === 'use' && d._card) pick(d._card);
      else if (a === 'self' && f.lin.mother) pick(f.lin.mother.card || { id: f.lin.mother.id }, f.lin.mother.state);
    };
    $('plant-lk-ref').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); find(); } });
    ownPlants().then(function (list) {
      var own = list.filter(function (q) { return q.id !== selfId && (role !== 'from' || q.cultivar_id === selfCid) && (!f.only || shown(q.cultivar_name) === shown(f.only)); });
      return coversOf(own.map(function (q) { return q.id; })).then(function (cv) {
        own.forEach(function (q) { var l = cv[q.id] || [], ch = l.filter(function (z) { return z.id === q.cover_photo_id; })[0]; q.cover_path = ch ? ch.path : (l.length ? l[l.length - 1].path : ''); q.display_name = me() && (me().user_metadata || {}).full_name || ''; });
        d._own = own;
        var self = role === 'father' && f.lin.mother && f.lin.mother.id && !f.lin.mother.hidden ? '<button type="button" class="pl-pick__row pl-lk__self" data-lk="self"><span class="pl-pick__t"><b>' + L('母と同じ株（自家受粉）', 'Same plant as the mother (selfed)') + '</b><small>' + L('例: 同じ株の花粉をつけた（× self）', 'e.g. pollinated with its own pollen (× self)') + '</small></span></button>' : '';
        $('plant-lk-own').innerHTML = self + (own.length ? own.map(function (q) {
          return '<button type="button" class="pl-pick__row" data-lk-own="' + q.id + '"><span class="pl-pick__thumb pl-ph"><img alt="" data-src-path="' + esc(q.cover_path || '') + '"></span><span class="pl-pick__t"><b>' + sci(q.cultivar_name) + '</b><small>' + [nickMark(q), q.acquired_ym ? L('入手 ', 'Acquired ') + esc(ymText(q.acquired_ym)) : ''].filter(Boolean).join(L('・', ' · ')) + '</small></span></button>';
        }).join('') : '<p class="text-muted">' + (role === 'from' ? L('同じ名前のあなたの株がありません', 'You have no other plants of this name') : L('選べる株がありません', 'No plants to choose')) + '</p>');
        $('plant-lk-own').querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
      });
    });
    if (!d.open) d.showModal();
    d.querySelector('.dialog-title').focus();
  }
  // one photo's menu in the edit sheet: 表紙にする / この株から外す / 削除 (plant-only photos)
  function photoMenu(btn, only) {
    var f = _form;
    if (!f || !f.plant) return;
    var id = +btn.getAttribute('data-pl-ph');
    var ph = (f.plant.photos || []).filter(function (x) { return x.id === id; })[0];
    if (!ph) return;
    var old = document.querySelector('.pl-menu');
    document.querySelectorAll('.pl-edit-ph.is-picked').forEach(function (b) { b.classList.remove('is-picked'); b.setAttribute('aria-expanded', 'false'); });
    if (old) { var same = old.getAttribute('data-for') === String(id); old.remove(); if (same) return; }
    var isCover = true;   // 表紙 has its own button on the row (12-21)
    btn.classList.add('is-picked'); btn.setAttribute('aria-expanded', 'true');
    var menu = document.createElement('div');
    menu.className = 'pl-menu';
    menu.setAttribute('data-for', String(id));
    if (only === 'cover') {
      var c0 = sb(); if (!c0) return;
      var keep0 = readPhotoInputs(), clean0 = !editDirty();
      c0.from('plants').update({ cover_photo_id: id }).eq('id', f.plant.id).then(function (r) {
        if (r.error) { toast(L('変えられませんでした', 'Could not change it'), true); return; }
        toast(L('表紙にしました', 'Set as the cover'));
        getPlant(f.plant.id).then(function (np) { if (np) { f.plant = np; drawEditPhotos(np, keep0); if (clean0 && _form === f) f.snap = editSnap(); } refreshIfShown(f.plant.id); }).catch(function () {});
      });
      btn.classList.remove('is-picked'); btn.setAttribute('aria-expanded', 'false');
      return;
    }
    menu.innerHTML = (isCover ? '' : '<button type="button" data-m="cover">' + L('表紙にする', 'Use as cover') + '</button>')
      + (ph.off_archive ? '<button type="button" data-m="delete-all" class="text-danger">' + L('この写真を消す', 'Delete this photo') + '</button>'
        : ph.on_archive ? '<button type="button" data-m="unlink">' + L('この株から外す（図鑑には残ります）', 'Remove from this plant (stays in the archive)') + '</button>'
                       + '<button type="button" data-m="delete-all" class="text-danger">' + L('写真を消す（図鑑からも消えます）', 'Delete the photo (from the archive too)') + '</button>'
                       : '<button type="button" data-m="delete" class="text-danger">' + L('この写真を消す', 'Delete this photo') + '</button>');
    // under the photos, so nothing in the grid moves under the finger
    btn.closest('[data-pl-row]').appendChild(menu);
    var first = menu.querySelector('button'); if (first) first.focus();
    menu.addEventListener('click', function (ev) {
      var m = ev.target.getAttribute('data-m');
      if (!m) return;
      menu.remove(); btn.classList.remove('is-picked'); btn.setAttribute('aria-expanded', 'false'); btn.focus();
      // (done at once: what was typed elsewhere in the form still counts as changed, the photos' own change does not)
      var c = sb(), done = function () { var keep = readPhotoInputs(), clean = !editDirty(); getPlant(f.plant.id).then(function (np) { if (np) { f.plant = np; drawEditPhotos(np, keep); if (clean && _form === f) f.snap = editSnap(); } refreshIfShown(f.plant.id); }).catch(function () {}); };
      if (m === 'cover') { c.from('plants').update({ cover_photo_id: id }).eq('id', f.plant.id).then(function (r) { if (r.error) toast(L('変えられませんでした', 'Could not change it'), true); else { toast(L('表紙にしました', 'Set as the cover')); done(); } }); return; }
      var go = function () {
        c.from('plant_photos').delete().eq('id', id).then(function (r) {
          if (r.error) { toast(L('できませんでした。もう一度お試しください', 'That did not work. Please try again.'), true); return; }
          if (m === 'delete' && /^pv:/.test(ph.storage_path || '')) c.storage.from('private-images').remove([ph.storage_path.slice(3)]);
          done();
        });
      };
      if (m === 'delete-all') {
        deletePlantPhoto(ph).then(done, function () { toast(L('消せませんでした。もう一度お試しください', 'Could not delete it. Please try again.'), true); });
        return;
      }
      if (m === 'delete') { window.aoConfirm({ title: L('この写真を消しますか？', 'Delete this photo?'), text: L('元には戻せません。', 'This cannot be undone.'), ok: L('消す', 'Delete') }).then(function (yes) { if (yes) go(); }); return; }
      go();
    });
  }
  // owner 12-20: the 図鑑 entry that adding this plant made goes with it when nothing else is on it (SQL
  // 20261220110000_delete_plant_entry.sql, delete_plant). Before that SQL the plain delete runs and the entry stays.
  var _delRpcMissing = false;
  function delRpc(id, dry) {
    var c = sb();
    if (_delRpcMissing || !c) return Promise.resolve(null);
    return c.rpc('delete_plant', { p_id: id, p_dry_run: !!dry }).then(function (r) {
      if (r.error) { if (isMissing(r.error)) { _delRpcMissing = true; return null; } throw r.error; }
      if (!r.data || !r.data.ok) throw new Error((r.data && r.data.error) || 'delete_plant');
      return r.data;
    });
  }
  // files by bucket: pv:<path> lives in private-images, everything else in gallery-images (as admin-entry.js)
  function removeStored(paths) {
    var c = sb(), pub = [], priv = [];
    if (!c) return;
    (paths || []).forEach(function (p) { if (!p) return; if (/^pv:/.test(p)) priv.push(p.slice(3)); else pub.push(p); });
    if (pub.length) c.storage.from('gallery-images').remove(pub).then(null, function () {});
    if (priv.length) c.storage.from('private-images').remove(priv).then(null, function () {});
  }
  // a deleted entry leaves this page's own lists (the archive, the genus lists and their rows)
  function dropLocalEntry(id, name) {
    var d = (typeof cultivarData !== 'undefined' && cultivarData) || null, keys = [];
    if (d) Object.keys(d).forEach(function (k) {
      var e = d[k];
      if (e && ((id && String(e._id) === String(id)) || (name && (k === name || shown(k) === name)))) keys.push(k);
    });
    keys.forEach(function (k) { delete d[k]; });
    if (typeof _genusItems !== 'undefined' && _genusItems) Object.keys(_genusItems).forEach(function (g) {
      var a = _genusItems[g];
      if (!Array.isArray(a)) return;
      for (var i = a.length - 1; i >= 0; i--) {
        if (keys.indexOf(a[i].fullName) !== -1 || (id && a[i].meta && String(a[i].meta.id) === String(id))) a.splice(i, 1);
      }
    });
    document.querySelectorAll('.cultivar-row__name[data-key]').forEach(function (n) {
      if (keys.indexOf(n.getAttribute('data-key')) === -1) return;
      var row = n.closest('.cultivar-row');
      if (row) row.remove();
    });
    return keys;
  }
  function deletePlant() {
    var f = _form;
    if (!f || !f.plant) return;
    var p = f.plant;
    var text = L('図鑑に載せた写真は図鑑に残ります。株のページだけの写真は消えます。元には戻せません。', 'Photos in the archive stay there; photos only on this page are deleted. This cannot be undone.');
    var failed = function () { toast(L('消せませんでした。もう一度お試しください', 'Could not delete it. Please try again.'), true); };
    var go = function () {
      var c = sb(), own = (p.photos || []).filter(function (x) { return !x.on_archive && /^pv:/.test(x.storage_path || ''); }).map(function (x) { return x.storage_path.slice(3); });
      var done = function (res) {
        var gone = !!(res && res.entry_deleted), nm = gone ? shown(res.entry_name) : '';
        if (own.length) c.storage.from('private-images').remove(own);
        if (gone) removeStored(res.archive_paths);
        if (editing()) closeEdit();
        var keys = gone ? dropLocalEntry(res.entry_id, res.entry_name) : [];
        toast(gone ? L('株のページと図鑑の『' + nm + '』を消しました', 'Deleted the plant page and the archive entry "' + nm + '"') : L('株のページを消しました', 'Plant page deleted'));
        // the page of the entry that went is not stayed on (nor drawn again)
        var cp = $('page-cultivar'), onGone = gone && !!(cp && cp.classList.contains('active')) && !!_entryName
          && (keys.indexOf(_entryName) !== -1 || shown(_entryName) === nm);
        if ((isShown(p.id) || onGone) && typeof navigateTo === 'function') { if (onGone) _entryName = ''; navigateTo('profile', { userId: me() ? me().id : p.user_id }); }
        else refreshEntry();
      };
      delRpc(p.id, false).then(function (res) {
        if (res) return res;
        // before the SQL: the plain delete, as it was
        return c.from('plants').delete().eq('id', p.id).then(function (r) { if (r.error) throw r.error; return null; });
      }).then(done, failed);
    };
    // ask the database first what would go, so the question says it when the 図鑑 entry goes too
    delRpc(p.id, true).then(function (dry) {
      var gone = !!(dry && dry.entry_deleted), nm = gone ? shown(dry.entry_name) : '';
      var t = text + (gone ? '\n' + L('図鑑の『' + nm + '』も消えます（ほかに株や記録がないため）', 'The archive entry "' + nm + '" goes too (nothing else is on it).') : '');
      window.aoConfirm({ title: L('株のページを消しますか？', 'Delete this plant page?'), text: t, ok: L('消す', 'Delete') }).then(function (yes) { if (yes) go(); });
    }, function () { toast(L('読み込めませんでした。もう一度お試しください', 'Couldn\'t load. Please try again.'), true); });
  }

  // ======================================================================
  // 3. The plant page /plant/<id>/
  // ======================================================================
  var _current = null;
  function pageEl() {
    var s = $('page-plant');
    if (s) return s;
    s = document.createElement('section');
    s.id = 'page-plant'; s.className = 'page';
    var main = document.querySelector('.page') && document.querySelector('.page').parentNode;
    (main || document.body).appendChild(s);
    return s;
  }
  // someone else's plant page goes on to their other plants, not only to the 図鑑 (12-19 設計役・利用者役)
  function othersOf(p) {
    var sec = $('pl-others'); if (!sec) return;
    listPlants({ userId: p.user_id, limit: 12 }).then(function (list) {
      if (!document.body.contains(sec) || !list || !list.length) return;   // the page moved on
      var rest = list.filter(function (q) { return q.id !== p.id; }).slice(0, 6);
      if (!rest.length) return;
      var grid = sec.querySelector('.pl-grid');
      grid.innerHTML = appCardsHtml(rest, false);
      wireCards(grid); wireAvatars(grid);
      sec.classList.remove('d-none');
    });
  }
  // a plant whose newest dated photo is two months old or more: one line asking for today's look (owner only)
  // someone else's plant: when you grow this name too, the line under it leads to your own plant (通し確認 12-19:
  // 「この品種を育てていますか？」 asked people who already had it)
  function growToo(p) {
    if (!p.cultivar_id || !me()) return;
    listPlants({ cultivarId: p.cultivar_id, userId: me().id, limit: 5 }).then(function (list) {
      var box = $('pl-grow-too');
      var mine = (list || []).filter(function (q) { return q.status !== 'gone' && q.user_id === me().id; });
      if (!box || !mine.length || !isShown(p.id)) return;
      var q = mine[0];
      box.innerHTML = '<span>' + L('あなたもこの名前の株を育てています', 'You grow this one too') + '</span>'
        + '<a href="' + base() + 'plant/' + q.id + '/" data-pl-own="' + q.id + '">' + (q.nickname ? L('自分の ' + nickQ(q.nickname) + ' を見る <span aria-hidden="true">→</span>', 'See your ' + nickQ(q.nickname) + ' <span aria-hidden="true">→</span>') : L('自分の株を見る <span aria-hidden="true">→</span>', 'See your plant <span aria-hidden="true">→</span>')) + '</a>';
      box.querySelector('[data-pl-own]').addEventListener('click', function (ev) { if (ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); openPlant(q.id); });
    });
  }
  function nudgeHtml(p, photos) {
    if (!p.mine || p.status === 'gone' || !p.cultivar_id || _sendingTo === p.id) return '';
    // a page made this week: its photos were just added, even when they were taken long ago (通し確認 12-19)
    var made = Date.parse(p.created_at || '');
    if (made && Date.now() - made < 7 * 864e5) return '';
    // a photo with no date may be today's: no nudge then (get_plant gives no upload day)
    if (photos.some(function (x) { return !/^\d{4}-\d{2}-\d{2}/.test(String(x.taken_on || '')); })) return '';
    var last = photos.map(function (x) { return String(x.taken_on || '').slice(0, 10); }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort().pop();
    if (!last) return '';
    var now = new Date(), d = last.split('-');
    var months = (now.getFullYear() - +d[0]) * 12 + (now.getMonth() + 1 - +d[1]) - (now.getDate() < +d[2] ? 1 : 0);
    if (months < 2) return '';
    var span = months < 12 ? L(months + 'か月', months + ' months') : L(Math.floor(months / 12) + '年' + (months % 12 ? (months % 12) + 'か月' : ''), Math.floor(months / 12) + (months < 24 ? ' year' : ' years') + (months % 12 ? ' ' + (months % 12) + (months % 12 === 1 ? ' month' : ' months') : ''));
    return '<p class="pl-nudge"><span>' + L('最後の写真から' + span + 'たちました。いまの姿を足すと、成長記録が続きます', span + ' since the last photo. Add how it looks now to keep the growth record going.') + '</span>'
      + '<button type="button" class="btn btn--secondary btn--sm" data-pl-go="add">' + L('いまの写真を追加', 'Add a photo now') + '</button></p>';
  }
  // 自分の株 tab: 「株のページへ」 on a posted name opens the person's plant of it, or makes one and offers the
  // photos they already put on that name (12-19 設計役: opening day must not show 「記録した株 0」 to people with photos)
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-pl-mk]');
    if (!b || !on() || b.disabled) return;
    var cid = +b.getAttribute('data-pl-mk'), key = b.getAttribute('data-key') || '', c = sb(), u = me();
    if (!cid || !c || !u) return;
    b.disabled = true;
    c.from('plants').select('id').eq('user_id', u.id).eq('cultivar_id', cid).order('created_at', { ascending: false }).limit(1).then(function (r) {
      if (r.error) { b.disabled = false; if (noteMissing(r.error)) toast(L('株のページはまだ使えません', 'Plant pages are not available yet'), true); else toast(L('読み込めませんでした。もう一度お試しください', 'Couldn\'t load. Please try again.'), true); return; }
      if (r.data && r.data[0]) { b.disabled = false; openPlant(r.data[0].id); return; }
      var e = entryOf(key);
      var priv = !!(e && e._isPrivate), seed = !!(e && e._type === 'seedling');
      // only a 実生 may be 自分だけ (12-19 Yuta): a private record's plant is one
      return c.from('plants').insert({ cultivar_id: cid, cultivar_name: shown(key), visibility: priv && seed ? 'private' : 'public', source_hidden: true, propagation: seed ? 'seed' : null }).select('id').single().then(function (r2) {
        b.disabled = false;
        if (r2.error) { noteMissing(r2.error); toast(dayLimitText(r2.error) || L('株を追加できませんでした', 'Couldn\'t add the plant'), true); return; }
        try { sessionStorage.setItem('ao-pl-fa', String(r2.data.id)); sessionStorage.setItem('ao-pl-ask-acq', String(r2.data.id)); } catch (er) { /* ignore */ }
        toast(L('株を追加しました', 'Plant added'));
        openPlant(r2.data.id);
        wishAfterRecord(cid);
      });
    }, function () { b.disabled = false; }).then(null, function () { b.disabled = false; });
  });
  // the admin hid this page (SQL 20261219400000: plants.hidden_by_admin): its owner is told, and why 公開 won't stay on.
  // Before that SQL the column is not there and nothing is shown.
  function adminHiddenNote(id, s) {
    var c = sb(); if (!c) return;
    c.from('plants').select('hidden_by_admin').eq('id', id).maybeSingle().then(function (r) {
      if (r.error || !r.data || !r.data.hidden_by_admin || !document.body.contains(s) || $('pl-adm-hidden')) return;
      var n = document.createElement('p');
      n.id = 'pl-adm-hidden'; n.className = 'pl-adm-hidden';
      n.innerHTML = L('運営がこの株のページを非表示にしています。いまはあなただけが見られ、公開には戻せません。理由は' + contactLink('お問い合わせ') + 'から聞けます。', 'The site team has hidden this plant page. Only you can see it, and it can\'t be made public. You can ask why through the ' + contactLink('contact form') + '.');
      var ow = s.querySelector('.pl-owner');
      (ow || s.firstElementChild || s).insertAdjacentElement('afterend', n);
    }, function () {});
  }
  function contactLink(words) { return '<a href="' + esc(base()) + 'contact/" data-nav="contact">' + words + '</a>'; }   // 12-29: the notes name the form, so they open it
  // 「図鑑から外す」 (12-27, SQL 20261227200000): the team leaves this plant, or some of its photos, out of the 図鑑. Only
  // the owner is told, on their own page; it says what is so and not that the name is wrong
  function offArchiveNote(p, s) {
    var n = (p.photos || []).filter(function (x) { return x.off_archive; }).length;
    if ((!p.off_archive && !n) || s.querySelector('.pl-off-arc')) return;
    var el = document.createElement('p');
    el.className = 'pl-adm-hidden pl-off-arc';
    el.innerHTML = (p.off_archive ? L('この株は、運営が図鑑には出していません。', 'The site team is leaving this plant out of the archive. ')
        : L('写真 ' + n + ' 枚は、運営が図鑑には出していません。', 'The site team is leaving ' + n + (n === 1 ? ' photo' : ' photos') + ' out of the archive. '))
      + L('この株のページは、これまでどおり見られます。くわしくは' + contactLink('お問い合わせ') + 'から聞けます。', 'This page stays as it is. You can ask about it through the ' + contactLink('contact form') + '.');
    var ow = s.querySelector('.pl-owner');
    (ow || s.firstElementChild || s).insertAdjacentElement('afterend', el);
  }
  // 運営だけ (owner 12-21): a 原種's plant with a 個体名 → 「図鑑に上げる」: the name 〈原種〉 '〈個体名〉' goes in the 図鑑 as
  // 原種Clone（ネームド個体） (the same entry 「原種Clone（ネームド個体）を追加」 makes, forms-post.js aoSaveIndividual), then
  // the plant moves to it (admin_relink_plant). The plant's own 個体名 stays as its owner wrote it; it is not shown twice
  // the 個体名 compared: the same letters (case, curly quotes, spaces aside); loosely, letters and digits only
  // (「Ree Gardens」 and 「Ree garden's」). Only shown to the admin to decide; nothing is joined by it on its own
  function nickSame(s) { return String(s || '').replace(/[‘’]/g, "'").replace(/^['"\s]+|['"\s]+$/g, '').replace(/\s+/g, ' ').toLowerCase(); }
  function nickLoose(s) { return nickSame(s).replace(/[^\p{L}\p{N}]/gu, ''); }
  function nearIndividual(sp, code) {
    var d = (typeof cultivarData !== 'undefined' && cultivarData) || {}, spId = sp && sp._id;
    if (!spId) return null;
    var same = null, loose = null;
    Object.keys(d).forEach(function (k) {
      var x = d[k];
      if (!x || String(x._selectedFrom || '') !== String(spId)) return;
      var m = /'(.+)'/.exec(String(k).replace(/[‘’]/g, "'")); if (!m) return;
      if (nickSame(m[1]) === nickSame(code)) same = same || { name: k, id: x._id, same: true };
      else if (nickLoose(m[1]) && nickLoose(m[1]) === nickLoose(code)) loose = loose || { name: k, id: x._id, same: false };
    });
    return same || loose;
  }
  function promoteBox(p, s) {
    if (!isAdmin(me()) || !p || !p.cultivar_id) return;
    var code = bareName(p.nickname || ''), e = entryOf(p.cultivar_name);
    if (!code || !e || e._type !== 'species' || (e._tags || []).indexOf('individual') !== -1 || e._selectedFrom) return;
    var info = s.querySelector('.pl-info'); if (!info) return;
    var full = shown(p.cultivar_name) + " '" + code + "'";
    // a 原種Clone of this 原種 with the same 個体名 is there already (or one written a little differently): the plant
    // moves to it, and no second entry is made. Nearly the same is the admin's call (another person's same number
    // can be another plant, 11-03), so it says so
    var near = nearIndividual(e, code);
    var box = document.createElement('section');
    box.className = 'pl-admin pl-promote';
    box.innerHTML = '<p class="pl-admin__h">' + L('運営だけに見えています', 'Only the admin sees this') + '</p>'
      + (near
        ? '<p class="pl-admin__d">' + L('図鑑に ' + sci(near.name) + ' があります。この株をその名前に移します。', sci(near.name) + ' is in the archive. This plant moves to it.')
          + (near.same ? '' : '<br>' + L('名前の書き方が少し違います。同じ個体か、持ち主のルーツで確かめてから。', 'The name is written a little differently: check it is the same plant first.'))
          + (near.same ? '' : '<br>' + L('同じ番号でも、別の人がつけた別の株のことがあります。', 'The same number from another person can be another plant.')) + '</p>'
        : '<p class="pl-admin__d">' + L(sci(full) + ' を図鑑に原種Clone（ネームド個体）として載せ、この株をその名前に移します。', 'Adds ' + sci(full) + ' to the archive as a named species clone and moves this plant to it.') + '</p>')
      + '<div class="pl-promote__f" hidden><label class="form-label" for="pl-promote-namer">' + L('つけた人（わかれば）', 'Who named it (if known)') + '</label>'
      +   '<input type="text" class="form-input" id="pl-promote-namer" maxlength="60" autocomplete="off">'
      +   '<p class="form-hint">' + L('わからなければ空のままで。「つけた人はわかっていない」と載ります。', 'Leave it empty if not known.') + '</p></div>'
      + '<p class="pl-admin__acts"><button type="button" class="btn btn--secondary btn--sm" data-promote="open">' + (near ? L('この名前に移す', 'Move to this name') : L('図鑑に上げる', 'Add to the archive')) + '</button></p>';
    info.appendChild(box);
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-promote]'); if (!b || b.disabled) return;
      var fm = box.querySelector('.pl-promote__f');
      if (b.getAttribute('data-promote') === 'open') {
        fm.hidden = !!near;
        box.querySelector('.pl-admin__acts').innerHTML = '<button type="button" class="btn btn--primary btn--sm" data-promote="go">' + (near ? L('移す', 'Move') : L('この内容で図鑑に上げる', 'Add it')) + '</button><button type="button" class="btn btn--secondary btn--sm" data-promote="no">' + L('やめる', 'Cancel') + '</button>';
        return;
      }
      if (b.getAttribute('data-promote') === 'no') {
        fm.hidden = true;
        box.querySelector('.pl-admin__acts').innerHTML = '<button type="button" class="btn btn--secondary btn--sm" data-promote="open">' + (near ? L('この名前に移す', 'Move to this name') : L('図鑑に上げる', 'Add to the archive')) + '</button>';
        return;
      }
      b.disabled = true; b.textContent = near ? L('移しています…', 'Moving…') : L('上げています…', 'Adding…');
      var namer = ($('pl-promote-namer').value || '').trim();
      var c = sb();
      var fail = function (msg) { b.disabled = false; b.textContent = near ? L('移す', 'Move') : L('この内容で図鑑に上げる', 'Add it'); toast(msg || L('図鑑に上げられませんでした', 'Could not add it'), true); };
      var sp = entryOf(p.cultivar_name) || {};
      var ready = window.aoSaveIndividual ? Promise.resolve() : (window.aoPost && window.aoPost.load ? window.aoPost.load() : Promise.reject(new Error('no form')));
      ready.then(function () {
        if (!window.aoSaveIndividual) throw new Error('no form');
        var have = entryOf(full);
        // the name is in the 図鑑 already (made before): the plant only moves to it
        if (near && near.id) return { name: near.name, id: near.id };
        if (have && have._id) return { name: full, id: have._id };
        return window.aoSaveIndividual({ id: sp._id || p.cultivar_id, name: shown(p.cultivar_name), genus: sp._genus || 'Anthurium' }, { code: code, namer: namer })
          .then(function (nm) { var ne = entryOf(nm) || (window.cultivarData && window.cultivarData[nm]) || {}; return { name: nm, id: ne._id }; });
      }).then(function (r) {
        if (!r || !r.id) throw new Error(L('図鑑の名前は作れましたが、番号がわかりませんでした。管理画面から株を移してください', 'The name was made, but the plant could not be moved. Please move it in the admin page.'));
        return c.rpc('admin_relink_plant', { p_plant_id: p.id, p_cultivar_id: r.id }).then(function (x) {
          if (x.error || (x.data && x.data.success === false)) throw new Error(L('図鑑には上げましたが、株を移せませんでした。管理画面から移してください', 'Added to the archive, but the plant could not be moved. Please move it in the admin page.'));
          toast(near ? L('この株を ' + shown(r.name) + ' に移しました', 'Moved this plant to ' + shown(r.name)) : L('図鑑に上げて、この株を ' + shown(r.name) + ' に移しました', 'Added to the archive and moved this plant to ' + shown(r.name)));
          refreshIfShown(p.id);
        });
      }).catch(function (err) { console.warn(err); fail(err && err.message); });
    });
  }
  // the page just made shows its arrival panel once (owner 12-21: it no longer asks for 入手の記録; the form has it)
  function askAcq(p) {
    if (!p || !p.mine) return false;
    try { return sessionStorage.getItem('ao-pl-ask-acq') === String(p.id); } catch (e) { return false; }
  }
  function askOff(id) { try { if (sessionStorage.getItem('ao-pl-ask-acq') === String(id)) sessionStorage.removeItem('ao-pl-ask-acq'); } catch (e) { /* ignore */ } }
  function openPlant(id) { if (typeof navigateTo === 'function') navigateTo('plant', { plantId: id }); }
  // the plant page is the one on screen (a redraw never touches another page's title or address)
  function isShown(id) { var s = $('page-plant'); return _current === id && !!s && s.classList.contains('active'); }
  function refreshIfShown(id) {
    if (!isShown(id)) return;
    // the label's line is being written: the page is drawn again once it is left (the keyboard stays)
    var k = $('pl-kabu-text');
    if (k && document.activeElement === k) { k.addEventListener('blur', function () { setTimeout(function () { refreshIfShown(id); }, 0); }, { once: true }); return; }
    renderPlantPage(id);
  }
  // the species page on screen draws its 「みんなの株」 again
  function refreshEntry() { var cp = $('page-cultivar'); if (_entryName && cp && cp.classList.contains('active')) drawEntrySection(_entryName); }
  window.aoOpenPlant = openPlant;
  function notFound() {
    _current = null;
    if (typeof navigateTo === 'function') navigateTo('notfound', {}, false);
  }
  var _plantSeen = {};   // plants read in this visit, by id (Back to a plant page draws at once)
  function renderPlantPage(id) {
    var s = pageEl();
    _current = id;
    if (!id) { notFound(); return; }
    var seen = _plantSeen[id], seenJson = seen ? JSON.stringify(seen) : '';
    if (seen && hid(seen.user_id)) { delete _plantSeen[id]; seen = null; }
    if (seen) drawPlant(s, seen);
    else { seen = null; s.innerHTML = '<div class="container container--narrow pl-page"><p class="text-muted">' + L('読み込み中…', 'Loading…') + '</p></div>'; }
    whenAuth().then(function (u) {
      if (_current !== id) return;
      return getPlant(id).then(function (p) {
        if (_current !== id) return;
        if (!p) { delete _plantSeen[id]; notFound(); return; }
        if (_kabuSent[id]) Object.assign(p, _kabuSent[id]);
        _plantSeen[id] = p;
        if (!seen || JSON.stringify(p) !== seenJson) drawPlant(s, p);
      }, function () {
        if (_current !== id) return;
        if (seen) return;   // the page drawn from this visit stays; a dropped connection does not take it away
        if (_missing) { s.innerHTML = '<div class="container container--narrow pl-page"><p class="text-muted">' + L('株のページの表がまだデータベースにありません。表を足すと、ここに株のページが出ます（運営だけに出ている表示です）。', 'The plant tables are not in the database yet (shown to the admin only).') + '</p></div>'; return; }
        // a dropped connection is not a missing page: say so and offer another try
        s.innerHTML = '<div class="container container--narrow pl-page pl-load-err"><p>' + L('株のページを読み込めませんでした。電波のよい所で、もう一度お試しください。', 'Couldn\'t load the plant page. Please try again.') + '</p>'
          + '<p><button type="button" class="btn btn--primary btn--sm" data-pl-retry="1">' + L('もう一度読み込む', 'Try again') + '</button></p></div>';
        var rb = s.querySelector('[data-pl-retry]');
        if (rb) rb.addEventListener('click', function () { renderPlantPage(id); });
      });
    });
  }
  window.renderPlantPage = renderPlantPage;
  // ---------- 成長記録 (phase 2, owner 12-19): the plant's photos by date ----------
  function noteOf(ph) {
    var c = String((ph && ph.caption) || '');
    return c.replace(/^撮影 [\d.]+( · )?/, '').trim();
  }
  // the cover: the one chosen, else the newest dated photo, else the last added (the big photo = the plant now)
  function coverOf(p, photos) {
    var chosen = photos.filter(function (x) { return x.id === p.cover_photo_id; })[0];
    if (chosen) return chosen;
    // a close-up of another part is the cover only when there is nothing else (12-26; the lists' SQL does the same)
    var P = window.aoPhotoParts, whole = P ? photos.filter(function (x) { return !P.closeUp(x.part); }) : photos;
    if (whole.length) photos = whole;
    var dated = photos.filter(function (x) { return /^\d{4}-\d{2}-\d{2}/.test(x.taken_on || ''); });
    if (dated.length) return dated.slice().sort(function (a, b) { return a.taken_on < b.taken_on ? 1 : a.taken_on > b.taken_on ? -1 : (b.sort_order || 0) - (a.sort_order || 0); })[0];
    return photos.length ? photos[photos.length - 1] : null;
  }
  // 「入手から…」 (「播種から…」 for a plant the person sowed): only with a month on both sides (no guessing)
  function sinceText(acq, day, sown) {
    var a = String(acq || '').match(/^(\d{4})-(\d{2})$/), d = String(day || '').match(/^(\d{4})-(\d{2})/);
    if (!a || !d) return '';
    var n = (+d[1] - +a[1]) * 12 + (+d[2] - +a[2]);
    if (sown) {
      if (n < 0) return L('播種前', 'Before sowing');
      if (n === 0) return L('播種', 'Sown');
      if (n < 12) return L('播種から' + n + 'か月', n + (n === 1 ? ' month' : ' months') + ' after sowing');
      var ys = Math.floor(n / 12), ms = n % 12;
      return L('播種から' + ys + '年' + (ms ? ms + 'か月' : ''), ys + (ys === 1 ? ' year' : ' years') + (ms ? ' ' + ms + (ms === 1 ? ' month' : ' months') : '') + ' after sowing');
    }
    if (n < 0) return L('入手前', 'Before you got it');
    if (n === 0) return L('入手', 'Acquired');
    if (n < 12) return L('入手から' + n + 'か月', n + (n === 1 ? ' month' : ' months') + ' after getting it');
    var y = Math.floor(n / 12), m = n % 12;
    return L('入手から' + y + '年' + (m ? m + 'か月' : ''), y + (y === 1 ? ' year' : ' years') + (m ? ' ' + m + (m === 1 ? ' month' : ' months') : '') + ' after getting it');
  }
  // ---------- 成長記録の出来事 (12-19): 植え替え・新しい葉・開花・株分け・その他 ----------
  // One dated line each, in the record between the photos (table plant_events, 20261219600000_plant_events.sql).
  // Read straight from the table: whoever may see the page may see them; only the owner adds, fixes or deletes.
  // Before that SQL is in, the read fails (42P01 / PGRST205) and nothing of this shows. New look only.
  var EV_KINDS = [
    { v: 'repot', ja: '植え替え', en: 'Repotted', ph: ['例: ひと回り大きい鉢へ、用土を変えた', 'e.g. one size up, new mix'] },
    { v: 'leaf', ja: '新しい葉', en: 'New leaf', ph: ['例: 7枚目、前の葉より大きい', 'e.g. leaf no. 7, bigger than the last'] },
    { v: 'flower', ja: '開花', en: 'Flowered', ph: ['例: 2つ目の花', 'e.g. the second spathe'] },
    { v: 'division', ja: '株分け', en: 'Divided', ph: ['例: 子株を2つ外した', 'e.g. took off two offsets'] },
    { v: 'other', ja: 'その他', en: 'Other', ph: ['例: 置き場所を変えた、肥料を変えた', 'e.g. moved it, changed the fertiliser'] }
  ];
  var EV_COLS = 'id,plant_id,kind,on_date,note,created_at';
  var _ev = {};   // plant id → { ok: read fine (once), list: events oldest first, failed: the last reading did not come through }
  function evKindOf(v) { return EV_KINDS.filter(function (k) { return k.v === v; })[0] || EV_KINDS[EV_KINDS.length - 1]; }
  function evList(id) { return _ev[id] ? _ev[id].list : []; }
  function evReady(id) { return !!(_ev[id] && _ev[id].ok); }
  function evFailed(id) { return !!(_ev[id] && _ev[id].failed); }
  function evSort(list) { return list.sort(function (a, b) { return a.on_date < b.on_date ? -1 : a.on_date > b.on_date ? 1 : a.id - b.id; }); }
  function loadEvents(id) {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return c.from('plant_events').select(EV_COLS).eq('plant_id', id).order('on_date', { ascending: true }).order('id', { ascending: true }).limit(500)
      .then(function (r) { return r.error ? null : (r.data || []); }, function () { return null; });
  }
  function evAddBtn() { return '<button type="button" class="pl-ev-add" data-pl-go="ev-add"><span aria-hidden="true">＋</span>' + L('出来事を追加', 'Add an event') + '</button>'; }
  function evLineHtml(e, mine) {
    var k = evKindOf(e.kind), other = e.kind === 'other';
    var inner = '<span class="pl-ev__dot pl-ev__dot--' + esc(k.v) + '" aria-hidden="true"></span>'
      + '<span class="pl-ev__t"><b>' + (other ? esc(e.note || L(k.ja, k.en)) : esc(L(k.ja, k.en))) + '</b>'
      + (!other && e.note ? '<span class="pl-ev__note">' + esc(e.note) + '</span>' : '') + '</span>';
    return mine ? '<button type="button" class="pl-ev" data-pl-ev="' + esc(e.id) + '">' + inner + '<span class="pl-ev__edit">' + L('直す', 'Edit') + '</span></button>'
                : '<p class="pl-ev">' + inner + '</p>';
  }
  // the add / fix sheet: kind (one tap), the day (today unless changed), an optional line
  function evSheetEl() {
    var d = $('plant-ev-sheet');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'plant-ev-sheet';
    d.className = 'dialog-clean sheet-dialog pl-sheet pl-ev-sheet';
    d.setAttribute('aria-labelledby', 'plant-ev-title'); d.setAttribute('aria-modal', 'true');
    document.body.appendChild(d);
    return d;
  }
  function evErrText(err) {
    var t = (err && (err.hint || '') + ' ' + (err.message || '')) || '';
    if (/account_suspended|利用を停止/.test(t)) return L('このアカウントは利用を停止しているため、記録できません', 'This account is suspended, so it can\'t record this.');
    if (/event_future/.test(t)) return L('先の日付は選べません', 'The date can\'t be in the future.');
    if (/event_limit/.test(t)) return L('1つの株に記録できる出来事は500件までです', 'A plant can have up to 500 events.');
    return L('保存できませんでした。もう一度お試しください', 'Couldn\'t save. Please try again.');
  }
  function openEventSheet(p, evId) {
    if (!p || !p.mine || !evReady(p.id)) return;
    var cur = evId ? evList(p.id).filter(function (x) { return x.id === evId; })[0] : null;
    if (evId && !cur) return;
    var d = evSheetEl(), today = todayIso(), f = { kind: cur ? cur.kind : '', busy: false };
    d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="plant-ev-title" tabindex="-1">' + (cur ? L('出来事を直す', 'Edit the event') : L('出来事を追加', 'Add an event')) + '</h3>'
      +   '<button type="button" class="record-sheet__close" data-ev="close" aria-label="' + L('閉じる', 'Close') + '">&times;</button></div>'
      + '<p class="sheet-dialog__kind">' + sci(p.cultivar_name) + (nickOwn(p) ? ' ' : nickMark(p) ? L('・', ' · ') : '') + nickMark(p) + '</p>'
      + '<div class="form-group"><span class="form-label" id="plant-ev-kind-l">' + L('なにがありましたか', 'What happened?') + '</span>'
      +   '<div class="pl-ev-kinds" role="group" aria-labelledby="plant-ev-kind-l">' + EV_KINDS.map(function (k) {
            return '<button type="button" class="pl-ev-kind" data-ev-kind="' + k.v + '" aria-pressed="false"><span class="pl-ev__dot pl-ev__dot--' + k.v + '" aria-hidden="true"></span>' + esc(L(k.ja, k.en)) + '</button>';
          }).join('') + '</div></div>'
      + '<div class="form-group"><label class="form-label" for="plant-ev-date">' + L('日付', 'Date') + '</label>'
      +   '<input type="date" class="form-input pl-ev-date" id="plant-ev-date" min="1950-01-01" max="' + today + '" value="' + esc(cur ? String(cur.on_date).slice(0, 10) : today) + '"></div>'
      + '<div class="form-group"><label class="form-label" for="plant-ev-note" id="plant-ev-note-l"></label>'
      +   '<input type="text" class="form-input" id="plant-ev-note" maxlength="200" autocomplete="off" value="' + esc(cur && cur.note ? cur.note : '') + '"></div>'
      + '<p class="form-hint pl-ev-err d-none" id="plant-ev-err" role="alert"></p>'
      + (cur ? '<p class="pl-danger pl-ev-del"><button type="button" class="btn btn--sm text-danger-border" data-ev="delete">' + L('この出来事を消す', 'Delete this event') + '</button></p>' : '')
      + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" data-ev="close">' + L('やめる', 'Cancel') + '</button>'
      +   '<button type="button" class="btn btn--primary btn--sm" data-ev="save">' + L('保存する', 'Save') + '</button>'
      +   '<div class="photo-sheet__ask" id="plant-ev-ask" role="group" aria-labelledby="plant-ev-ask-t" hidden><p id="plant-ev-ask-t">' + (cur ? L('変えた内容を保存せずに閉じますか？', 'Close without saving the changes?') : L('書いた内容を保存せずに閉じますか？', 'Close without saving what you wrote?')) + '</p>'
      +     '<div class="photo-sheet__askrow"><button type="button" class="btn btn--primary btn--sm" data-ev="ask-no">' + L('続ける', 'Keep writing') + '</button><button type="button" class="btn btn--secondary btn--sm" data-ev="ask-yes">' + L('閉じる', 'Close') + '</button></div></div></div>';
    // 12-25 (Yuta さん「全部進めて」): closing it with something written asks first, as 株を追加 does. Every way out comes
    // through hold(): やめる・×・a tap outside・Esc here, the pull downwards (moves.js) and Back (app-core.js) by d._aoHold
    var was = { kind: f.kind, day: $('plant-ev-date').value, note: $('plant-ev-note').value };
    var dirty = function () { return $('plant-ev-note').value.trim() !== was.note.trim() || $('plant-ev-date').value !== was.day || (!!cur && f.kind !== was.kind); };
    var ask = function (on) {
      $('plant-ev-ask').hidden = !on; d.classList.toggle('is-asking', on);
      if (!on) return;
      var b = d.querySelector('[data-ev="ask-no"]');
      b.focus({ preventScroll: true }); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
    };
    var hold = function () { if (!dirty()) return false; ask(true); return true; };
    var leave = function () { if (!hold()) d.close(); };
    d.classList.remove('is-asking');
    d._aoHold = hold;
    d.oncancel = function (ev) { if (ev.target === d && hold()) ev.preventDefault(); };
    var err = function (t) { var e = $('plant-ev-err'); e.textContent = t || ''; e.classList.toggle('d-none', !t); };
    var drawKind = function () {
      d.querySelectorAll('[data-ev-kind]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ev-kind') === f.kind)); });
      var k = f.kind ? evKindOf(f.kind) : null, other = f.kind === 'other';
      $('plant-ev-note-l').textContent = other ? L('なにがありましたか（必須）', 'What happened? (required)') : L('一言（任意）', 'A note (optional)');
      $('plant-ev-note').placeholder = k ? L(k.ph[0], k.ph[1]) : L('例: 用土を変えた', 'e.g. new mix');
    };
    var busy = function (on) { f.busy = on; d.querySelectorAll('[data-ev="save"],[data-ev="delete"]').forEach(function (b) { b.disabled = on; }); };
    var after = function (msg) {
      evSort(_ev[p.id].list);
      d.close();
      toast(msg);
      var pg = pageEl();
      if (isShown(p.id)) redrawTl(pg, pg._plant && pg._plant.id === p.id ? pg._plant : p);
    };
    var save = function () {
      if (f.busy) return;
      err('');
      var day = $('plant-ev-date').value, note = $('plant-ev-note').value.trim();
      if (!f.kind) { err(L('どの出来事かを選んでください', 'Choose what happened.')); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1950-01-01') { err(L('日付を入れてください', 'Enter the date.')); $('plant-ev-date').focus(); return; }
      if (day > todayIso()) { err(L('先の日付は選べません', 'The date can\'t be in the future.')); $('plant-ev-date').focus(); return; }
      if (f.kind === 'other' && !note) { err(L('「その他」のときは、なにがあったかを書いてください', 'For "Other", say what happened.')); $('plant-ev-note').focus(); return; }
      var row = { kind: f.kind, on_date: day, note: note || null }, c = sb();
      if (!c) return;
      busy(true);
      var q = cur ? c.from('plant_events').update(row).eq('id', cur.id).eq('plant_id', p.id)
                  : c.from('plant_events').insert({ plant_id: p.id, kind: row.kind, on_date: row.on_date, note: row.note });
      q.select(EV_COLS).single().then(function (r) {
        busy(false);
        if (r.error || !r.data) { err(evErrText(r.error)); return; }
        var list = _ev[p.id].list;
        if (cur) { for (var i = 0; i < list.length; i++) if (list[i].id === cur.id) list[i] = r.data; } else list.push(r.data);
        after(cur ? L('出来事を直しました', 'Event updated') : L('出来事を追加しました', 'Event added'));
      }, function () { busy(false); err(evErrText(null)); });
    };
    var del = function () {
      if (f.busy || !cur) return;
      window.aoConfirm({ title: L('この出来事を消しますか？', 'Delete this event?'), text: L('元には戻せません。', 'This cannot be undone.'), ok: L('消す', 'Delete') }).then(function (yes) { if (yes && !f.busy) delGo(); });
    };
    var delGo = function () {
      busy(true);
      sb().from('plant_events').delete().eq('id', cur.id).eq('plant_id', p.id).then(function (r) {
        busy(false);
        if (r.error) { err(L('消せませんでした。もう一度お試しください', 'Couldn\'t delete it. Please try again.')); return; }
        _ev[p.id].list = _ev[p.id].list.filter(function (x) { return x.id !== cur.id; });
        after(L('出来事を消しました', 'Event deleted'));
      }, function () { busy(false); err(L('消せませんでした。もう一度お試しください', 'Couldn\'t delete it. Please try again.')); });
    };
    d.onclick = function (ev) {
      if (ev.target === d) {
        // the sheet's own blank edge is not a tap outside it
        var r = d.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) leave();
        return;
      }
      var k = ev.target.closest('[data-ev-kind]');
      if (k) { ask(false); f.kind = k.getAttribute('data-ev-kind'); err(''); drawKind(); if (f.kind === 'other' && !$('plant-ev-note').value.trim()) $('plant-ev-note').focus(); return; }
      var b = ev.target.closest('[data-ev]');
      if (!b) return;
      var a = b.getAttribute('data-ev');
      if (a === 'close') leave();
      else if (a === 'ask-no') { ask(false); d.querySelector('.dialog-actions [data-ev="close"]').focus({ preventScroll: true }); }
      else if (a === 'ask-yes') d.close();
      else if (a === 'save') save();
      else if (a === 'delete') del();
    };
    $('plant-ev-note').onkeydown = function (ev) { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); save(); } };
    // writing on is an answer too
    $('plant-ev-note').oninput = $('plant-ev-date').oninput = function () { ask(false); };
    drawKind();
    if (!d.open) d.showModal();
    d.querySelector('.dialog-title').focus();
  }
  // the 成長記録 part of the page (the events; its stand-in when there are none), redrawn on its own when the events come in or change
  function tlPartHtml(p) {
    var evs = evList(p.id);
    return evs.length || (p.mine && evReady(p.id)) || evFailed(p.id) ? timelineHtml(p, evs) : '<span class="d-none" id="pl-tl"></span>';
  }
  // この名前の説を足す (12-24, Yuta さん「説を足すボタンがあればいい」): the 図鑑's own form for one more 説, opened on the name's page
  // (signed out, that button asks for the login and comes back to the form)
  function addRecordTo(p) {
    if (typeof navigateTo !== 'function') return;
    navigateTo('cultivar', { genus: p.cultivar_name.split(' ')[0].toLowerCase(), cultivar: p.cultivar_name });
    var n = 0;
    (function step() {
      var page = $('page-cultivar'), h = page && page.querySelector('h1'), rb = $('detail-add-record-btn');
      var on = !!page && page.classList.contains('active');
      if (on && rb && h && typeof h1Key === 'function' && h1Key(h).trim() === p.cultivar_name) { rb.click(); return; }
      if (++n < 40 && (on || n < 8)) setTimeout(step, 250);   // the reader went somewhere else: nothing opens
    })();
  }
  // ふるさと (12-24): what the 図鑑 knows of the name, put in by archive.js (aoPlantHome) once the 図鑑 is in
  function fillHome(p, n) {
    var slot = $('pl-home-slot');
    if (!slot || !window.aoPlantHome || _current !== p.id) return;
    var done = window.aoPlantHome(p.cultivar_name, p.cultivar_id, function (html) {
      var now = $('pl-home-slot');
      if (now === slot && _current === p.id) slot.outerHTML = html;
    });
    if (!done && n < 60) setTimeout(function () { if ($('pl-home-slot') === slot) fillHome(p, n + 1); }, 500);
  }
  // ---------- the photos on the plant page: side by side (Yuta さん 12-27 「複数枚あるときスライドに戻して欲しい」) ----------
  // They used to stand under each other in the 成長記録, one day to a row. Now, as on a 図鑑 page: one large photo that a
  // sideways finger turns, and the small ones in a row under it, each with its day.
  // The order: the cover, then from the newest to the oldest, then the ones without a date
  function slideOrder(cover, photos) {
    var day = function (x) { var m = String(x.taken_on || '').match(/^\d{4}-\d{2}-\d{2}/); return m ? m[0] : ''; };
    return photos.slice().sort(function (a, b) {
      if (cover && (a.id === cover.id) !== (b.id === cover.id)) return a.id === cover.id ? -1 : 1;
      var x = day(a), y = day(b);
      if (x !== y) return !x ? 1 : !y ? -1 : x < y ? 1 : -1;
      return (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id;
    });
  } // end slideOrder
  function photoCap(p, ph) {
    var since = ph.taken_on ? sinceText(p.acquired_ym, ph.taken_on, isSown(p)) : '';
    if (since === L('入手', 'Acquired') || since === L('播種', 'Sown')) since = '';
    return [partText(ph.part), ph.taken_on ? L('撮影 ', 'Taken ') + dayText(ph.taken_on) : '', since, noteOf(ph)].filter(Boolean).join(' · ');
  }
  function slidesHtml(p, list) {
    var n = list.length;
    var one = function (ph) {
      return '<figure class="pl-cover pl-ph" data-pl-slide="' + ph.id + '"><button type="button" class="pl-cover__btn" data-pl-zoom="' + ph.id + '" aria-label="' + esc(zoomLabel(p, ph)) + '"><img alt="" data-path="' + esc(ph.storage_path) + '"></button>'
        + '<figcaption>' + esc(photoCap(p, ph)) + '</figcaption></figure>';
    };
    if (n < 2) return one(list[0]);
    var dated = list.some(function (ph) { return ph.taken_on; });
    return '<div class="pl-slides" role="group" aria-label="' + L('写真', 'Photos') + '"><div class="pl-slides__row">' + list.map(one).join('') + '</div>'
      + '<div class="gallery-nav pl-slides__nav"><button type="button" class="gallery-nav__btn gallery-nav__btn--prev" data-pl-step="-1" aria-label="' + L('前の写真', 'Previous photo') + '" hidden>‹</button>'
      +   '<button type="button" class="gallery-nav__btn gallery-nav__btn--next" data-pl-step="1" aria-label="' + L('次の写真', 'Next photo') + '">›</button>'
      +   '<span class="gallery-nav__count num" aria-live="polite">1 / ' + n + '</span></div></div>'
      + '<div class="gallery-thumbs pl-thumbs' + (n > 5 ? ' is-many' : '') + '">' + list.map(function (ph, i) {
          var d = ph.taken_on ? dayText(ph.taken_on) : '';
          return '<button type="button" data-pl-thumb="' + i + '" aria-pressed="' + (i === 0) + '" aria-label="' + esc(L('写真 ', 'Photo ') + (i + 1) + (d ? ' ' + d : '')) + '"><span class="pl-thumbs__ph pl-ph"><img alt="" data-path="' + esc(ph.storage_path) + '"></span>'
            + (dated ? '<span class="pl-thumbs__d num">' + esc(d ? (en() ? d : d.slice(2)) : '') + '</span>' : '') + '</button>';
        }).join('') + '</div>';
  }
  // s: the page; returns { at(id, quiet), img(id) }: the enlarged photo turns the row behind it with these
  function wireSlides(s, list) {
    var row = s.querySelector('.pl-slides__row'), figs = [].slice.call(s.querySelectorAll('[data-pl-slide]')), at = 0, timer = null;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // the large picture of the one in view and its neighbours, not all of them at once
    function load(from, to) {
      figs.slice(Math.max(0, from), to + 1).forEach(function (f) { var im = f.querySelector('img[data-path]'); if (im) { fillImg(im, im.getAttribute('data-path'), 960); im.removeAttribute('data-path'); } });
    }
    // the row is as high as the photo in view with its words: one long 一言 leaves no gap under the others
    function fit() { var h = figs[at].offsetHeight; if (h) row.style.height = h + 'px'; }
    function mark(i) {
      load(Math.min(at, i) - 1, Math.max(at, i) + 1);
      at = i; fit();
      s.querySelector('.gallery-nav__count').textContent = (i + 1) + ' / ' + figs.length;
      s.querySelector('[data-pl-step="-1"]').hidden = i <= 0; s.querySelector('[data-pl-step="1"]').hidden = i >= figs.length - 1;
      var strip = s.querySelector('.pl-thumbs');
      strip.querySelectorAll('[data-pl-thumb]').forEach(function (b, k) {
        b.setAttribute('aria-pressed', String(k === i));
        if (k !== i) return;
        var x = b.offsetLeft - strip.offsetLeft;
        if (x < strip.scrollLeft || x + b.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = x - (strip.clientWidth - b.offsetWidth) / 2;
      });
    }
    function go(i, quiet) {
      if (!row || i < 0 || i >= figs.length) return;
      mark(i);
      if (!quiet && !still && row.scrollTo) row.scrollTo({ left: i * row.clientWidth, behavior: 'smooth' }); else row.scrollLeft = i * row.clientWidth;
    }
    load(0, 1);
    var out = {
      at: function (id, quiet) { figs.forEach(function (f, i) { if (+f.getAttribute('data-pl-slide') === id && i !== at) go(i, quiet); }); },
      img: function (id) { var f = figs.filter(function (x) { return +x.getAttribute('data-pl-slide') === id; })[0]; return f ? f.querySelector('img') : null; }
    };
    if (!row) return out;
    s.querySelectorAll('.pl-thumbs img[data-path]').forEach(function (im) { fillImg(im, im.getAttribute('data-path'), 240); im.removeAttribute('data-path'); });
    row.addEventListener('scroll', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var w = row.clientWidth, i = w ? Math.max(0, Math.min(figs.length - 1, Math.round(row.scrollLeft / w))) : at;
        if (i !== at) mark(i);
      }, 60);
    }, { passive: true });
    if (window.aoRowSwipe) window.aoRowSwipe(row, function () { return true; }, function () { return figs.length; });
    s.querySelector('.pl-thumbs').addEventListener('click', function (e) { var b = e.target.closest('[data-pl-thumb]'); if (b) go(+b.getAttribute('data-pl-thumb')); });
    s.querySelector('.pl-slides__nav').addEventListener('click', function (e) { var b = e.target.closest('[data-pl-step]'); if (b) go(at + +b.getAttribute('data-pl-step')); });
    s.querySelector('.pl-slides').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); go(at + (e.key === 'ArrowLeft' ? -1 : 1));
    });
    // a phone turned, a window resized: stay on the same photo
    if (window.ResizeObserver) new ResizeObserver(function () { fit(); if (row.clientWidth && Math.abs(row.scrollLeft - at * row.clientWidth) > row.clientWidth / 2) row.scrollLeft = at * row.clientWidth; }).observe(s.querySelector('.pl-slides'));
    fit();
    return out;
  }
  function redrawTl(s, p) {
    var old = s.querySelector('#pl-tl');
    if (!old) return;
    s._tl = tlPartHtml(p);
    old.insertAdjacentHTML('afterend', s._tl);
    old.remove();
    wireTimeline(s, p);
  }
  // after the page is drawn: read the events; draw again only when they differ from what is shown
  // 12-29: a reading that fails keeps what was read before and says so with 「もう一度」. It used to count as "no events", and
  // the whole 成長記録 went away without a word, 「出来事を追加」 too
  function syncEvents(s, p, again) {
    loadEvents(p.id).then(function (list) {
      _ev[p.id] = list === null ? { ok: evReady(p.id), list: evList(p.id), failed: true } : { ok: true, list: evSort(list) };
      if (!isShown(p.id) || pageEl() !== s || s._plant !== p) return;   // the page was drawn again since: that draw reads them itself
      // what is on the page, not what the list said before: with the page drawn twice, the first answer had already filled
      // the list, and the events were left out (12-27)
      if (again || tlPartHtml(p) !== s._tl) redrawTl(s, p);
    });
  }
  // 成長記録: the days of 植え替え, 開花 … (the photos are in the row at the top since 12-27), oldest first
  var TL_FIRST = 20;
  function tlRows(events) {
    var of = {}, days = [];
    (events || []).forEach(function (e) {
      var m = String(e.on_date || '').match(/^(\d{4}-\d{2}-\d{2})/);
      if (!m) return;
      if (!of[m[1]]) { of[m[1]] = []; days.push(m[1]); }
      of[m[1]].push(e);
    });
    return days.sort().map(function (d, i) { return { day: d, first: !i, events: of[d].sort(function (a, b) { return a.id - b.id; }) }; });
  }
  function tlRowsHtml(p, rows, lastYear) {
    var h = '', y = lastYear || '';
    rows.forEach(function (r) {
      var m = r.day.split('-'), since = sinceText(p.acquired_ym, r.day, isSown(p));
      // 「入手前」 says itself once, on the first row
      if (!r.first && (since === L('入手前', 'Before you got it') || since === L('播種前', 'Before sowing'))) since = '';
      if (m[0] !== y) { y = m[0]; h += '<h3 class="pl-tl__year mono">' + esc(y) + '</h3>'; }
      h += '<div class="pl-tl__row"><div class="pl-tl__when"><b>' + L((+m[1]) + '月' + (+m[2]) + '日', MON_EN[+m[1]] + ' ' + (+m[2])) + '</b>'
        + (since ? '<small>' + esc(since).replace(/^(入手から|播種から)(.+)$/, '<span>$1</span><span>$2</span>') + '</small>' : '') + '</div>'
        + '<div class="pl-tl__evs">' + r.events.map(function (e) { return evLineHtml(e, p.mine); }).join('') + '</div></div>';
    });
    return h;
  }
  function timelineHtml(p, events) {
    var rows = tlRows(events), n = events.length, canAdd = p.mine && evReady(p.id), rest = rows.length - TL_FIRST;
    var title = '<h2 class="section-title" id="pl-tl-h">' + L('成長記録', 'Growth record') + (n ? ' <span class="mono pl-count">' + L('出来事 ' + n, n + (n === 1 ? ' event' : ' events')) + '</span>' : '') + '</h2>';
    return '<section class="pl-tl" id="pl-tl" aria-labelledby="pl-tl-h">'
      + (canAdd ? '<div class="pl-tl__head">' + title + evAddBtn() + '</div>' : title)
      + (evFailed(p.id) ? '<p class="pl-tl__fail" role="status"><span>' + (evReady(p.id) ? L('いまの内容を確かめられませんでした。', 'Couldn\'t check for changes.') : L('成長記録を読み込めませんでした。', 'Couldn\'t load the growth record.')) + '</span> <button type="button" class="btn btn--secondary btn--sm" data-pl-tl-again>' + L('もう一度', 'Try again') + '</button></p>' : '')
      + (canAdd && !n && !evFailed(p.id) ? '<p class="text-muted pl-empty-note">' + L('植え替えや開花などの日を記録できます。', 'Note days like repotting or flowering.') + '</p>' : '')
      + '<div class="pl-tl__list">' + tlRowsHtml(p, rows.slice(0, TL_FIRST)) + '</div>'
      + (rest > 0 ? '<p class="pl-more"><button type="button" class="btn btn--secondary btn--sm" data-pl-tl-more="1">' + L('続きを見る（あと' + rest + '日分）', 'Show more (' + rest + (rest === 1 ? ' day' : ' days') + ')') + '</button></p>' : '')
      + '</section>';
  }
  function wireTimeline(s, p) {
    var again = s.querySelector('[data-pl-tl-again]');
    if (again) again.addEventListener('click', function (ev) { ev.stopPropagation(); again.disabled = true; again.textContent = L('読み込み中…', 'Loading…'); syncEvents(s, p, true); });
    var more = s.querySelector('[data-pl-tl-more]');
    if (!more) return;
    more.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var rows = tlRows(evList(p.id));
      s.querySelector('.pl-tl__list').insertAdjacentHTML('beforeend', tlRowsHtml(p, rows.slice(TL_FIRST), rows[TL_FIRST - 1] ? rows[TL_FIRST - 1].day.slice(0, 4) : ''));
      more.parentNode.remove();
    });
  }
  // the photo whole, on black, with its date and note; any tap puts it away (the species page's zoom look)
  function zoomLabel(p, ph) {
    var nm = fullName(p), day = ph && ph.taken_on ? dayText(ph.taken_on) : '';
    return L(nm + ' の写真を大きく見る' + (day ? '（' + day + '）' : ''), 'View larger photo of ' + nm + (day ? ', ' + day : ''));
  }
  // one photo of one's own plant, asked once: a photo also in the 図鑑 goes from there too (its row; the plant's
  // row follows by cascade), a photo only on the plant page goes with its file. Resolves when it is gone,
  // rejects on failure, resolves to false when the person said no.
  function deletePlantPhoto(ph) {
    var c = sb();
    var text = ph.on_archive && !ph.off_archive ? L('図鑑にも載っている写真なので、図鑑からも消えます。元には戻せません。', 'It is in the archive too, so it goes from there as well. This cannot be undone.')
      : L('元には戻せません。', 'This cannot be undone.');
    return window.aoConfirm({ title: L('この写真を消しますか？', 'Delete this photo?'), text: text, ok: L('消す', 'Delete') }).then(function (yes) { return yes ? deletePlantPhotoNow(ph, c) : false; });
  }
  function deletePlantPhotoNow(ph, c) {
    if (ph.on_archive && ph.image_id && window.aoDeleteMyPhoto) return window.aoDeleteMyPhoto(ph.image_id, ph.storage_path).then(function () { return true; });
    return c.from('plant_photos').delete().eq('id', ph.id).select('id').then(function (r) {
      if (r.error || !r.data || !r.data.length) throw r.error || new Error('not allowed');
      if (/^pv:/.test(ph.storage_path || '')) c.storage.from('private-images').remove([ph.storage_path.slice(3)]);
      return true;
    });
  }
  var _zoom = null, _zoomFor = null, _zoomPinch = null, _zoomMove = null;
  // list: the plant's photos in the order of the page's row; row: that row (wireSlides). The large photo opens out of its
  // place in the row and goes back into it (js/moves.js); a sideways finger, ‹ › or ← → turns to the next one (12-27)
  function zoomPhoto(ph, p, list, row) {
    if (!_zoom) {
      _zoom = document.createElement('dialog'); _zoom.className = 'photo-zoom pl-zoom'; _zoom.setAttribute('aria-modal', 'true');
      _zoom.innerHTML = '<img alt=""><p class="pl-zoom__cap"></p><button type="button" class="photo-zoom__nav photo-zoom__nav--prev" data-step="-1">‹</button><button type="button" class="photo-zoom__nav photo-zoom__nav--next" data-step="1">›</button>'
        + '<span class="photo-zoom__count num pl-zoom__n" aria-live="polite"></span><button type="button" class="pl-zoom__close"></button><button type="button" class="pl-zoom__del"></button>';
      document.body.appendChild(_zoom);
      // 12-22 (Yuta: the page does not zoom, the photo does): two fingers or a double tap zoom the photo, so a tap no
      // longer closes it; 閉じる, Esc and Back do (the same as the 図鑑 photos)
      if (window.aoPinch) _zoomPinch = window.aoPinch(_zoom, function () { return _zoom.querySelector('img'); });
      if (window.aoPhotoMove) _zoomMove = window.aoPhotoMove(_zoom, function () { return _zoom.querySelector('img'); }, function () { var im = zoomSmall(); return im && im.isConnected && im.naturalWidth ? im : null; }, function () { return !_zoom.classList.contains('is-pz-zoomed'); });
      _zoom.addEventListener('close', function () { if (_zoomPinch) _zoomPinch.reset(); });
      _zoom.querySelector('img').addEventListener('load', zoomRoom);
      window.addEventListener('resize', zoomRoom);
      zoomTurn(_zoom);
      _zoom.addEventListener('click', function (ev) {
        var st = ev.target.closest && ev.target.closest('[data-step]');
        if (st) { zoomStep(+st.getAttribute('data-step')); return; }
        if (ev.target.closest && ev.target.closest('.pl-zoom__close')) { if (_zoomMove) _zoomMove.close(); else _zoom.close(); return; }
        if (!(ev.target.closest && ev.target.closest('.pl-zoom__del'))) return;
        ev.stopPropagation();
        var z = _zoomFor; if (!z) return;
        deletePlantPhoto(z.ph).then(function (gone) {
          if (!gone) return;
          _zoom.close();
          toast(L('写真を消しました', 'Photo deleted'));
          if (_plantSeen) delete _plantSeen[z.p.id];
          refreshIfShown(z.p.id);
        }, function () { toast(L('消せませんでした。もう一度お試しください', 'Could not delete it. Please try again.'), true); });
      });
    }
    _zoomFor = { ph: ph, p: p, list: list || [ph], row: row || null };
    if (typeof _zoom.showModal !== 'function') return;
    var del = _zoom.querySelector('.pl-zoom__del');
    del.hidden = !p.mine; del.textContent = L('この写真を消す', 'Delete this photo');
    var btn = _zoom.querySelector('.pl-zoom__close'); btn.textContent = L('閉じる', 'Close'); btn.setAttribute('aria-label', btn.textContent);
    _zoom.querySelector('[data-step="-1"]').setAttribute('aria-label', L('前の写真', 'Previous photo'));
    _zoom.querySelector('[data-step="1"]').setAttribute('aria-label', L('次の写真', 'Next photo'));
    _zoom.setAttribute('aria-label', L('写真（拡大）', 'Photo, full size'));
    zoomFill();
    _zoom.showModal();
    zoomRoom();
    if (_zoomMove) _zoomMove.opened();
  }
  // the same photo in the page's row, or null
  function zoomSmall() { return _zoomFor && _zoomFor.row ? _zoomFor.row.img(_zoomFor.ph.id) : null; }
  function zoomFill() {
    var z = _zoomFor, ph = z.ph, p = z.p, i = z.list.indexOf(ph), n = z.list.length, img = _zoom.querySelector('img'), from = zoomSmall();
    var near = from && from.naturalWidth ? (from.currentSrc || from.getAttribute('src')) : '';
    if (near) img.src = near; else img.removeAttribute('src');   // the one on the page at once, the large one when it has come
    img.setAttribute('alt', L(shown(p.cultivar_name) + ' の写真（拡大）', 'Photo of ' + shown(p.cultivar_name) + ', full size'));
    var full = new Image();
    full.onload = function () { if (_zoomFor === z && z.ph === ph) img.src = full.src; };
    fillImg(full, ph.storage_path, 1600);
    if (_zoomPinch) _zoomPinch.reset();
    _zoom.querySelector('.pl-zoom__cap').textContent = photoCap(p, ph);
    var c = _zoom.querySelector('.pl-zoom__n'); c.hidden = n < 2; c.textContent = (i + 1) + ' / ' + n;
    _zoom.querySelector('[data-step="-1"]').hidden = i <= 0; _zoom.querySelector('[data-step="1"]').hidden = i >= n - 1;
  }
  function zoomNext(dir) { var z = _zoomFor; return z ? z.list[z.list.indexOf(z.ph) + dir] || null : null; }
  // the next photo (dir 1) or the one before (-1). x: how far a finger has already moved it
  function zoomStep(dir, x) {
    var z = _zoomFor, to = zoomNext(dir), img = _zoom.querySelector('img');
    if (!to) return false;
    var turn = function () { z.ph = to; if (z.row) z.row.at(to.id, true); zoomFill(); zoomRoom(); };
    var w = _zoom.clientWidth, still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    img.style.transition = ''; img.style.transform = '';
    if (still || !img.animate) { turn(); return true; }
    var done = false, go = function () {
      if (done) return; done = true;
      turn();
      img.animate([{ transform: 'translateX(' + (dir * w * 0.5) + 'px)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: 'ease-out' });
    };
    img.animate([{ transform: 'translateX(' + (x || 0) + 'px)', opacity: 1 }, { transform: 'translateX(' + (-dir * w * 0.6) + 'px)', opacity: 0.2 }], { duration: 110, easing: 'ease-in' }).onfinish = go;
    setTimeout(go, 200);
    return true;
  }
  function zoomTurn(d) {
    var g = null, img = function () { return d.querySelector('img'); };
    function back() { var im = img(); im.style.transition = 'transform .2s ease'; im.style.transform = 'translate(0px, 0px)'; setTimeout(function () { if (!g && !d.classList.contains('is-pz-zoomed')) { im.style.transition = ''; im.style.transform = ''; } }, 220); }
    d.addEventListener('touchstart', function (e) {
      if (g && g.on) back();
      g = e.touches.length === 1 && _zoomFor && _zoomFor.list.length > 1 && !d.classList.contains('is-pz-zoomed') && !(e.target.closest && e.target.closest('button')) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), dx: 0, on: false } : null;
    }, { passive: true });
    d.addEventListener('touchmove', function (e) {
      if (!g) return;
      if (e.touches.length !== 1) { if (g.on) back(); g = null; return; }
      var dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy) * 0.8) { g = null; return; }   // down or up closes it (moves.js)
        g.on = true;
      }
      if (e.cancelable) e.preventDefault();
      g.dx = dx;
      var im = img(); im.style.transition = '';
      im.style.transform = 'translateX(' + (zoomNext(dx < 0 ? 1 : -1) ? dx : dx * 0.25).toFixed(1) + 'px)';   // no more that way: it holds back
    }, { passive: false });
    d.addEventListener('touchend', function () {
      var was = g; g = null;
      if (!was || !was.on) return;
      var far = Math.abs(was.dx), quick = far > 24 && far / Math.max(1, Date.now() - was.at) > 0.3;
      if ((far > d.clientWidth * 0.22 || quick) && zoomStep(was.dx < 0 ? 1 : -1, was.dx)) return;
      back();
    });
    d.addEventListener('touchcancel', function () { if (g && g.on) back(); g = null; });
    d.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); zoomStep(e.key === 'ArrowLeft' ? -1 : 1); } });
  }
  function zoomRoom() { if (_zoom && _zoom.open && window.aoCapRoom) window.aoCapRoom(_zoom, _zoom.querySelector('img'), _zoom.querySelector('.pl-zoom__cap')); }
  // ---------- 系統 on the plant page (phase 2): one generation up and one down ----------
  var KIN_TAG = { from: ['この株から Clone', 'Clone of this plant', 'この株から株分け・挿し木など', 'Divided or cut from this plant'], mother: ['この株が母', 'This plant is the mother', 'この株の種から', 'From this plant\'s seed'], father: ['この株が父', 'This plant is the father', 'この株の花粉から', 'From this plant\'s pollen'] };
  function kinCard(x, p) {
    var c = x.card || {};
    var who = (c.user_id === p.user_id) ? '' : (x.state === 'ok' ? (me() && c.user_id === me().id ? L('自分が確認ずみ', 'Confirmed by you') : L(esc(c.display_name || '') + ' さんが確認ずみ', 'Confirmed by ' + esc(c.display_name || ''))) : L('この株の持ち主の記録です', 'Recorded by this plant\'s owner'));
    return '<a class="pl-kin" href="' + base() + 'plant/' + c.id + '/" data-pl-card="' + c.id + '">'
      + '<span class="pl-kin__img pl-ph"><img alt="" data-src-path="' + esc(c.cover_path || '') + '"></span>'
      + '<span class="pl-kin__t"><span class="pl-kin__lab">' + linLabel(x.role) + '</span><b>' + sci(c.cultivar_name || '') + '</b>'
      + '<span class="pl-kin__who">' + avatarHtml(c.avatar_url, c.user_id, 'pl-av pl-av--xs') + '<span>' + (me() && c.user_id === me().id ? L('自分の株', 'My plant') : L(esc(c.display_name || '名前のない人') + ' さんの株', esc(c.display_name || 'Someone') + '\'s plant')) + '</span></span>'
      + (nickMark(c) ? '<span class="pl-kin__nick">' + nickMark(c) + '</span>' : '') + (who ? '<span class="pl-kin__note">' + who + '</span>' : '') + '</span></a>';
  }
  function kinHidden(x) { return '<div class="pl-kin pl-kin--none"><span class="pl-kin__t"><span class="pl-kin__lab">' + linLabel(x.role) + '</span><small>' + L('今は見られない株です（自分だけになったか、消えました）', 'This plant can\'t be seen now (set to only me, or deleted).') + '</small></span></div>'; }
  // another person's 自分だけ plant (the database never sends one; kept as a guard): the name as text, nothing else
  function othersPrivate(c) { return !!(c && c.visibility === 'private' && !(me() && c.user_id === me().id)); }
  function kinPrivate(x) { return '<div class="pl-kin pl-kin--none"><span class="pl-kin__t"><span class="pl-kin__lab">' + linLabel(x.role) + '</span><b>' + sci((x.card && x.card.cultivar_name) || '') + '</b><small>' + L('自分だけの株', 'Only-me plant') + '</small></span></div>'; }
  function kinEmpty(role) { return '<div class="pl-kin pl-kin--none"><span class="pl-kin__t"><span class="pl-kin__lab">' + linLabel(role) + '</span><small>' + L('記録なし', 'Not recorded') + '</small></span></div>'; }
  function kinHtml(p) {
    if (!Array.isArray(p.parents)) return '';   // the database has no links yet (before the phase-2 SQL)
    // 「この株から増えた株」 lists and counts no one else's 自分だけ (実生) plant
    var notOthersPrivate = function (x) { return x && !othersPrivate(x.card) && !(x.card && hid(x.card.user_id)); };
    var parents = p.parents || [], kids = (p.children || []).filter(notOthersPrivate), pend = p.mine ? (p.pending_children || []).filter(notOthersPrivate) : [];
    var by = {}; parents.forEach(function (x) { if (x && x.role) by[x.role] = x; });
    var one = function (x) { return x.hidden || (x.card && hid(x.card.user_id)) ? kinHidden(x) : othersPrivate(x.card) ? kinPrivate(x) : kinCard(x, p); };
    var up = '';
    if (by.from) up = '<div class="pl-kin-one">' + one(by.from) + '</div>';
    else if (by.mother || by.father) {
      var selfed = by.mother && by.father && by.mother.card && by.father.card && by.mother.card.id === by.father.card.id;
      up = selfed ? '<div class="pl-kin-one">' + one(by.mother) + '<p class="pl-kin__self">' + L('× self（同じ株の花粉）', '× self (its own pollen)') + '</p></div>'
                  : '<div class="pl-kin-pair">' + (by.mother ? one(by.mother) : kinEmpty('mother')) + '<span class="pl-kin__x" aria-hidden="true">×</span>' + (by.father ? one(by.father) : kinEmpty('father')) + '</div>';
    }
    var down = '';
    if (kids.length) {
      down = '<p class="pl-kin__h">' + L('この株から増えた株', 'Plants grown from this one') + ' <span class="mono pl-count">' + kids.length + '</span></p><div class="pl-row pl-kin__kids">' + kids.slice(0, 12).map(function (x) {
        var c = x.card || {}, t = KIN_TAG[x.role] || KIN_TAG.from;
        return '<a class="pl-mini" href="' + base() + 'plant/' + c.id + '/" data-pl-card="' + c.id + '"><span class="pl-mini__img pl-ph"><img alt="" data-src-path="' + esc(c.cover_path || '') + '"></span>'
          + '<span class="pl-mini__who">' + avatarHtml(c.avatar_url, c.user_id, 'pl-av pl-av--xs') + '<span>' + esc(c.display_name || '') + '</span></span>'
          + '<span class="pl-kin__tag" title="' + L(t[2], t[3]) + '">' + L(t[0], t[1]) + '</span></a>';
      }).join('') + '</div>' + (kids.length > 12 ? '<p class="text-muted pl-kin__more">' + L('ほかに ' + (kids.length - 12) + ' 株', (kids.length - 12) + ' more') + '</p>' : '');
    }
    var conf = pend.length ? '<div class="pl-confirm"><p class="pl-kin__h">' + L('つながりの確認 ' + pend.length + '件', pend.length + (pend.length === 1 ? ' link to confirm' : ' links to confirm')) + '</p>' + pend.map(function (x) {
        var c = x.card || {};
        return '<div class="pl-confirm__row" data-link="' + x.link_id + '"><p>' + L(esc(c.display_name || '名前のない人') + ' さんが、この株から増えた株として記録しています。', esc(c.display_name || 'Someone') + ' recorded their plant as grown from this one.') + '<br><a href="' + base() + 'plant/' + c.id + '/" data-pl-card="' + c.id + '">' + L('その株を見る <span aria-hidden="true">›</span>', 'See it <span aria-hidden="true">›</span>') + '</a></p>'
          + '<p class="pl-confirm__acts"><button type="button" class="btn btn--secondary btn--sm" data-pl-ans="' + x.link_id + '" data-ok="0">' + L('載せない', 'Don\'t show') + '</button><button type="button" class="btn btn--primary btn--sm" data-pl-ans="' + x.link_id + '" data-ok="1">' + L('認める', 'Confirm') + '</button></p></div>';
      }).join('') + '</div>' : '';
    if (!up && !down && !conf) {
      if (p.mine && p.propagation) return '<section class="pl-kin-wrap pl-kin-wrap--empty"><p class="text-muted">' + L('元の株や親株をつなげると、ここに系統が出ます', 'Link the parent plants and the lineage shows here.') + ' <button type="button" class="pl-linkbtn" data-pl-go="edit">' + L('編集', 'Edit') + '</button></p></section>';
      return '';
    }
    var mid = up && down ? '<p class="pl-kin__me"><span>' + L('この株', 'This plant') + '</span></p>' : '';
    return '<section class="pl-kin-wrap" aria-labelledby="pl-kin-h"><h2 class="section-title" id="pl-kin-h">' + L('系統', 'Lineage') + '</h2>'
      + (p.mine && p.lineage_hidden ? '<p class="text-muted pl-kin__note">' + L('系統は自分だけに表示しています', 'Lineage is shown only to you.') + '</p>' : '')
      + up + mid + down + conf + '</section>';
  }
  function answerLink(linkId, ok, plantId, btn) {
    var c = sb(); if (!c || !linkId) return;
    var row = btn.closest('.pl-confirm__row');
    row.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    c.rpc('answer_plant_link', { p_link_id: linkId, p_ok: ok }).then(function (r) {
      if (r.error || (r.data && r.data.success === false)) { row.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); toast(L('できませんでした。もう一度お試しください', 'That did not work. Please try again.'), true); return; }
      toast(ok ? L('載せました', 'Shown') : L('載せないことにしました', 'Won\'t be shown'));
      refreshIfShown(plantId);
    }, function () { row.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); toast(L('できませんでした。もう一度お試しください', 'That did not work. Please try again.'), true); });
  }
  // ---------- 「この株は？」 on the page just made (owner 12-27): Clone / 実生 / わからない, then self・sib・S2・F2 for a 実生.
  // Buttons only, nothing to type (what the label says was typed with the name). Not answered = nothing is decided ----------
  var KABU_KEY = 'ao-pl-ask-kabu', _kabuSent = {};
  function kabuStart(id, job) {
    var q = job.choice.quick || {};
    try { if (q.answered || job.choice.loose || job.choice.seedEntry || job.choice.isPrivate) sessionStorage.removeItem(KABU_KEY); else sessionStorage.setItem(KABU_KEY, String(id)); } catch (e) { /* ignore */ }
  }
  function kabuOpen(p) {
    try { if (sessionStorage.getItem(KABU_KEY) !== String(p.id)) return false; } catch (e) { return false; }
    return !!(p.mine && p.cultivar_id && _seedColOk && askOf(entryOf(p.cultivar_name)) !== 'never');
  }
  function kabuAskHtml(p) {
    if (!kabuOpen(p)) return '';
    var c = cloneOk(askOf(entryOf(p.cultivar_name)), p.nickname) || !!p.seed_mark, seed = p.propagation === 'seed';
    var ways = (c ? [['clone', 'Clone']] : []).concat([['seed', L('実生', 'Seedling')], ['none', L('わからない', 'Not sure')]]);
    return '<div class="pl-kabu-ask" id="pl-kabu"><p class="pl-kabu-ask__q" id="pl-kabu-q"><b>' + KABU_Q() + '</b></p>'
      + '<div class="pl-kabu-ask__row" role="group" aria-labelledby="pl-kabu-q">' + ways.map(function (w) { return '<button type="button" class="ph-part__b" data-pl-go="kabu" data-kabu="' + w[0] + '" aria-pressed="' + (p.propagation === w[0]) + '">' + w[1] + '</button>'; }).join('') + '</div>'
      + (seed ? '<div class="pl-kabu-ask__line"><span class="form-label" id="pl-kabu-l">' + L('self や sib など', 'self, sib and so on') + '</span>'
          + '<div class="pl-kabu-ask__row" role="group" aria-labelledby="pl-kabu-l">' + wayBtns().replace(/data-way-q/g, 'data-pl-go="kabu-way" data-way-q') + '</div>'
          + '<p class="form-hint">' + L('わからなければ、このまま閉じてください。', 'If you are not sure, just close this.') + '</p></div>'
        : '<p class="form-hint">' + kabuNote(c) + '</p>') + '</div>';
  }
  function kabuSave(p, row) {
    var c = sb(); if (!c) return;
    var was = { propagation: p.propagation || null, seed_mark: p.seed_mark || null };
    Object.assign(p, row);
    var sent = _kabuSent[p.id] = Object.assign({}, _kabuSent[p.id], row);   // a read that left before this write does not bring the old answer back
    var settle = function () { setTimeout(function () { if (_kabuSent[p.id] === sent) delete _kabuSent[p.id]; }, 4000); };
    c.from('plants').update(row).eq('id', p.id).then(function (r) {
      if (r && r.error) throw r.error;
      settle();
      if (_plantSeen[p.id]) Object.assign(_plantSeen[p.id], row);
      if ('propagation' in row) syncSpecimen(p.id);
    }).catch(function (err) {
      console.warn('kabu not saved', err);
      delete _kabuSent[p.id];
      Object.assign(p, was);
      toast(L('保存できませんでした。もう一度お試しください', 'Couldn\'t save. Please try again.'), true, { sticky: true, action: { label: L('もう一度', 'Retry'), fn: function () { kabuSave(p, row); redrawKabu(p); } } });
      redrawKabu(p);
    });
  }
  function redrawKabu(p) { var s = $('page-plant'); if (s && isShown(p.id)) { _plantSeen[p.id] = p; drawPlant(s, p); } }
  // the words typed with the name stay with every answer, わからない too (owner 12-27 「NSE」)
  function kabuAnswer(p, v) {
    var prop = v === 'none' ? null : v;
    if ((p.propagation || null) !== prop) kabuSave(p, { propagation: prop });
    if (prop !== 'seed') { kabuDone(p); return; }
    redrawKabu(p);
    var b = document.querySelector('#pl-kabu [data-kabu="seed"]'); if (b) b.focus({ preventScroll: true });
  }
  function kabuWay(p, w) {
    kabuSave(p, { seed_mark: cleanMark([w, splitWay(p.seed_mark).t].filter(Boolean).join('・')) });
    kabuDone(p);
  }
  function kabuDone(p) {
    try { sessionStorage.removeItem(KABU_KEY); } catch (e) { /* ignore */ }
    if (!partAskHtml(p, true) && _sendingTo !== p.id) askOff(p.id);   // nothing more to ask: the card goes too
    redrawKabu(p);
  }
  // the plant's photos in the 図鑑 say 実生 when it is one (写っている株), on a Clone / Hybrid name only. A photo the team marked
  // オリジナル由来 is left alone unless the owner says 実生. Waits for the photos still being sent (sendToPlant calls it)
  function syncSpecimen(id, made) {
    if (_sendingTo === id) return;
    var c = sb(); if (!c) return;
    getPlant(id).then(function (p) {
      var e = p && entryOf(p.cultivar_name);
      if (!p || !p.mine || !e || (e._type !== 'clone' && e._type !== 'hybrid')) return;
      if (made && p.propagation !== 'seed') return;   // photos just sent carry no mark to take off
      var ids = (p.photos || []).filter(function (x) { return x.on_archive && x.image_id; }).map(function (x) { return x.image_id; });
      if (!ids.length) return;
      var q = c.from('cultivar_images');
      return p.propagation === 'seed' ? q.update({ specimen_kind: 'f_seedling' }).in('id', ids) : q.update({ specimen_kind: null }).in('id', ids).eq('specimen_kind', 'f_seedling');
    }).then(function (r) { if (r && r.error) console.warn('specimen_kind not saved', r.error); }, function () { /* the plant itself is saved */ });
  }
  // after photos were added (Yuta さん 12-26 「葉柄や花の写真の追加もいかがでしょうかみたいなのがあると面白い」): the parts this
  // plant has no photo labelled with, one button each; the photo picker opens with that part chosen. Only the owner of a
  // public plant with a 図鑑 name sees it, only in the visit in which photos were added; × puts it away (photo-parts.js)
  function partAskHtml(p, inPanel) {
    var A = window.aoPhotoParts;
    if (!A || _partAsk !== p.id || _sendingTo === p.id || !p.mine || !p.cultivar_id || p.visibility !== 'public' || p.status === 'gone' || A.isOff(p.id)) return '';
    if (!(p.photos || []).length) return '';
    var m = A.missing(p.photos);
    if (!m.length) return '';
    var a = partText(m[0]), b = m.length > 1 ? partText(m[m.length - 1]) : '';
    return '<div class="pl-more-ph' + (inPanel ? ' pl-more-ph--in' : '') + '" id="pl-more-ph"><p class="pl-more-ph__t"><b>' + L(a + (b ? 'や' + b : '') + 'の写真もいかがですか？', 'Have a photo of the ' + a.toLowerCase() + (b ? ' or ' + b.toLowerCase() : '') + ' too?') + '</b>'
      + '<span>' + L('図鑑で、葉だけではわからない違いを見比べられるようになります。あとからでも足せます。', 'It helps people compare what the leaves alone don\'t show. You can add it any time.') + '</span></p>'
      + '<div class="pl-more-ph__row">' + m.map(function (v) { return '<button type="button" class="ph-part__b" data-pl-go="add-part" data-part="' + v + '"><span aria-hidden="true">＋</span>' + partText(v) + '</button>'; }).join('') + '</div>'
      + (inPanel ? '' : '<button type="button" class="pl-ask__x" data-pl-go="parts-off" aria-label="' + L('閉じる', 'Close') + '">✕</button>') + '</div>';
  }
  function drawPlant(s, p) {
    var o = p.owner || {}, name = o.display_name || L('名前のない人', 'Someone');
    var photos = p.photos || [];
    var cover = coverOf(p, photos), slides = slideOrder(cover, photos);
    var facts = [];
    var entryHref = typeof entryPathOf === 'function' ? base() + entryPathOf(p.cultivar_name) + '/' : '#';
    if (p.acquired_ym) facts.push([dateLabel(p), esc(ymText(p.acquired_ym))]);
    // 入手元 is no longer asked (owner 12-21); a value written before still shows, as it was
    if (p.source) facts.push([L('入手元', 'Source'), esc(p.source) + (p.mine && p.source_hidden ? ' <span class="pl-lock">' + L('自分だけに表示', 'Only you see this') + '</span>' : '')]);
    if (p.propagation) facts.push([L('増え方', 'Propagation'), esc(propText(p.propagation))]);
    if (p.status === 'gone') facts.push([L('いまの株', 'Now'), L('手放した', 'No longer kept') + (p.status_changed_on ? L('（', ' (') + esc(dayText(p.status_changed_on)) + L('）', ')') : '')]);
    if (Number(p.count) > 1) facts.push([L('鉢の数', 'Pots'), esc(String(p.count)) + L(' 鉢', '')]);
    var pLink = p.link_url ? webLink(p.link_url) : '';
    if (pLink) facts.push([L('関連リンク', 'Link'), '<a href="' + esc(pLink) + '" target="_blank" rel="nofollow noopener ugc">' + esc(linkHost(pLink)) + ' <span aria-hidden="true">↗</span></a>']);
    var memo = p.memo ? String(p.memo).split(/\n{2,}/).map(function (para) { return '<p>' + esc(para).replace(/\n/g, '<br>') + '</p>'; }).join('') : '';
    // Fable 12-19: a name from a person's record that the team has not sorted yet says so on the plant page too
    var ent = entryOf(p.cultivar_name), waiting = !!(ent && (ent._tags || []).indexOf('needs_kind') !== -1);
    var askHtml = !askAcq(p) ? '' : '<div class="pl-ask pl-ask--made" id="pl-ask-acq"><p><b>' + (_sendingTo === p.id ? L('株を追加しました。写真を送っています…', 'Plant added. Sending the photos…') : L('株を追加しました', 'Plant added')) + '</b>'
        + '<span>' + (waiting ? L(sci(p.cultivar_name) + ' は新しい名前として図鑑に載りました。区分と由来は運営が確かめます（それまで「区分の確認待ち」）。', sci(p.cultivar_name) + ' was added to the archive as a new name. The team checks its kind and origin (until then it shows "Kind not checked yet").')
            : p.visibility === 'private' ? L('あなただけに見えています。', 'Only you can see it.')
            : !p.cultivar_id ? L('図鑑には載らず、あなたの株として記録しました。', 'Recorded as your plant; it is not added to the archive.')
            : L('図鑑の ' + sci(p.cultivar_name) + ' の「みんなの株」にも並びました。', 'It is also listed under "Everyone\'s plants" on ' + sci(p.cultivar_name) + ' in the archive.')) + '</span>'
        + '</p>' + (kabuAskHtml(p) || partAskHtml(p, true))
        + '<button type="button" class="pl-ask__x" data-pl-go="ask-off" aria-label="' + L('閉じる', 'Close') + '">✕</button></div>';
    var kicker = '<span class="pl-kabu">' + (isSeedPlant(p) ? L('実生', 'Seedling') : L('株', 'Plant')) + '</span>' + (p.mine ? '' : '<span class="pl-kicker__who">' + (p.status === 'gone' ? L(esc(name) + ' さんが育てていた株', 'Once grown by ' + esc(name)) : L(esc(name) + ' さんが育てている株', 'Grown by ' + esc(name))) + '</span>');
    var crumb = '<nav class="pl-crumb" aria-label="' + L('いる場所', 'You are here') + '"><a href="' + esc(profileHref(o, p.user_id)) + '" data-pl-go="owner">' + (p.mine ? L('自分の株', 'My plants') : L(esc(name) + ' さんの株', esc(name) + '\'s plants')) + '</a><span aria-hidden="true">›</span>'
        + '<span aria-current="page">' + esc(shown(p.cultivar_name).replace(/^\S+\s/, '')) + (nickOwn(p) ? ' ' + nickQ(p.nickname) : '') + '</span></nav>';
    var h = '<div class="container container--narrow pl-page">'
      + crumb
      + '<div class="pl-owner"><a class="pl-owner__who" href="' + esc(profileHref(o, p.user_id)) + '" data-pl-go="owner">' + avatarHtml(o.avatar_url, p.user_id)
      +   '<span class="pl-owner__text"><span class="pl-owner__name">' + (p.mine ? L('自分の株', 'My plant') : L(esc(name) + ' さんの株', esc(name) + '\'s plant')) + '</span><span class="pl-owner__sub">' + (p.mine ? L('ほかの株を見る <span aria-hidden="true">›</span>', 'See my other plants <span aria-hidden="true">›</span>') : L('ほかの株を見る <span aria-hidden="true">›</span>', 'See their other plants <span aria-hidden="true">›</span>')) + '</span></span></a>'
      + (p.mine ? '<span class="pl-owner__acts"><span class="pl-state pl-state--' + esc(p.visibility) + '">' + (p.visibility === 'private' ? L('自分だけ', 'Only me') : L('公開', 'Public')) + '</span>'
                + '<button type="button" class="btn btn--secondary btn--sm" data-pl-go="edit">' + L('編集', 'Edit') + '</button></span>'
              // someone else's plant: follow its owner (hidden until the state is read; the SQL 20261219900000)
              : (me() ? '<span class="pl-owner__acts">' + followBtnHtml(p.user_id) + '</span>' : ''))
      + '</div>'
      + askHtml
      + '<div class="pl-head"><p class="pl-kicker">' + kicker
      +   ((p.mine && p.visibility === 'public') || (PLANTS_PUBLIC && p.visibility === 'public') ? '<span class="pl-kicker__acts">'
            // 画像で共有 (12-19, A 名札 12-21; other people's plants too, Yuta さん 12-22: the picture always names the
            // owner) and 共有 (the address): any public plant
            + (p.visibility === 'public' && (p.mine || PLANTS_PUBLIC) ? '<button type="button" class="pl-share pl-share--img" data-pl-go="card">' + L('画像で共有', 'Share as image') + '</button>' : '')
            + (PLANTS_PUBLIC && p.visibility === 'public' ? '<button type="button" class="pl-share" data-pl-go="share">' + L('共有', 'Share') + '</button>' : '') + '</span>' : '') + '</p>'
      + ('<h1 class="pl-title">' + sci(p.cultivar_name) + (nickOwn(p) ? ' <span class="pl-title__nick">\'' + esc(nickOwn(p)) + '\'</span>' : '') + '</h1>'
            // 実生 alone is said by the badge above the name
            + (p.seed_mark || p.propagation === 'clone' ? '<p class="pl-way">' + esc(wayText(p)) + '</p>' : '')
            + (p.cultivar_id ? '<a class="pl-species" href="' + esc(entryHref) + '" data-pl-go="entry"><span class="pl-zukan">' + L('図鑑', 'Archive') + '</span><span class="pl-species__n">' + L('この名前の図鑑を見る', 'See this name in the archive') + '</span><span aria-hidden="true">›</span></a>' : '')
            + (waiting ? '<span class="pl-wait">' + L('区分の確認待ち', 'Kind not checked yet') + '</span>' : ''))
      + '</div>'
      + '<div class="pl-media">'
      + (cover ? slidesHtml(p, slides)
               : '<div class="pl-cover pl-cover--empty"><p>' + (_sendingTo === p.id ? L('写真を送っています…', 'Sending photos…') : L('写真はまだありません', 'No photos yet')) + '</p></div>')
      + '</div><div class="pl-info">'
      + (facts.length ? '<h2 class="section-title pl-facts__h">' + L('この株について', 'About this plant') + (p.mine ? '' : ' <small class="pl-facts__who">' + L('持ち主が書いた内容です', 'Written by the owner') + '</small>') + '</h2>'
      + '<dl class="pl-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl>' : '')
      // the question about 入手の記録 sits right under it (通し確認 12-19: under 系統 it read as a question about the parents)
      + (p.mine && _originSent[p.id] ? '<p class="pl-origin-sent">' + L('図鑑に由来の説を載せました', 'Your origin account is in the archive.') + '<a href="' + esc(entryHref) + '" data-pl-go="entry">' + L('見る ›', 'See it ›') + '</a></p>' : '')
      + kinHtml(p)
      + (memo ? ('<section class="pl-memo-wrap"><h2 class="section-title">' + L('ルーツ', 'Roots') + '</h2><div class="seedling-memo pl-memo">' + memo + '</div></section>')
          : '')
      + (p.cultivar_id ? '<div class="pl-home-slot" id="pl-home-slot"></div>' : '')
      + tlPartHtml(p)
      + nudgeHtml(p, photos)
      // a plant with no 図鑑 name (the 実生 entrance, 12-20) takes photos for its page only (prepareLoose)
      + (p.mine ? '<p class="pl-acts"><button type="button" class="btn btn--primary btn--sm" data-pl-go="add">' + L('写真を追加', 'Add photos') + '</button>'
                + (p.cultivar_id ? '<button type="button" class="btn btn--secondary btn--sm" data-pl-go="from-archive">' + L('図鑑の自分の写真から選ぶ', 'Choose from your archive photos') + '</button>' : '') + '</p>' : '')
      + (askHtml ? '' : partAskHtml(p, false))   // right under 写真を追加
      + (!p.mine ? '<section class="pl-others d-none" id="pl-others"><h2 class="section-title">' + L(esc(o.display_name || name) + ' さんのほかの株', 'More plants by ' + esc(o.display_name || name)) + '</h2><div class="pl-grid pl-grid--app"></div></section>'
          + (p.cultivar_id && me() ? '<div class="pl-grow-too" id="pl-grow-too"><span>' + L('この名前の株を育てていますか？', 'Do you grow this one too?') + '</span><a href="' + esc(entryHref) + '" data-pl-go="entry">' + L('図鑑から株を追加 <span aria-hidden="true">→</span>', 'Add yours from the archive <span aria-hidden="true">→</span>') + '</a>'
              // まだなら: a private 「育ててみたい」 (the owner is not told; SQL 20261219960000)
              + wishBtnHtml(p.cultivar_id, p.visibility === 'public' ? p.id : null) + '</div>' : '') : '')
      // 報告 (通報, 12-19): someone else's page only, quiet, at the very bottom
      + (!p.mine ? '<p class="pl-report">' + (me() ? '<button type="button" class="pl-report__btn" data-pl-go="block">' + L('ブロック', 'Block') + '</button>' : '') + '<button type="button" class="pl-report__btn" data-pl-go="report">' + L('このページを報告', 'Report this page') + '</button></p>' : '')
      + '</div>'
      + '<input type="file" class="d-none" id="pl-add-input" accept="image/jpeg,image/png,image/webp" multiple>'
      + '</div>';
    s.innerHTML = h;
    fillHome(p, 0);
    wireAvatars(s);
    if (p.mine) { adminHiddenNote(p.id, s); offArchiveNote(p, s); }
    promoteBox(p, s);
    if (p.mine) { var fa = null; try { fa = sessionStorage.getItem('ao-pl-fa'); } catch (e) { /* ignore */ } if (fa === String(p.id)) { try { sessionStorage.removeItem('ao-pl-fa'); } catch (e) { /* ignore */ } openFromArchive(p, true); } }
    if (!p.mine) { othersOf(p); growToo(p); if (me()) { fillFollowBtn(s.querySelector('.pl-owner [data-pl-follow]'), p.user_id, o.display_name || ''); fillWishBtn(s.querySelector('#pl-grow-too [data-pl-wish]')); } }
    var byId = {};
    photos.forEach(function (ph) { byId[ph.id] = ph; });
    var row = cover ? wireSlides(s, slides) : null;
    if (p.mine) markTab('mypost'); else markTab('');
    s.querySelectorAll('.pl-kin-wrap img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 240); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
    wireAvatars(s);
    wireTimeline(s, p);
    s._plant = p; s._tl = tlPartHtml(p);
    syncEvents(s, p);
    s.onclick = function (ev) {
      var evb = ev.target.closest('[data-pl-ev]');
      if (evb) { if (p.mine) openEventSheet(p, +evb.getAttribute('data-pl-ev')); return; }
      var ans = ev.target.closest('[data-pl-ans]');
      if (ans) { answerLink(+ans.getAttribute('data-pl-ans'), ans.getAttribute('data-ok') === '1', p.id, ans); return; }
      var kc = ev.target.closest('[data-pl-card]');
      if (kc && kc.closest('.pl-kin-wrap')) { if (ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); openPlant(+kc.getAttribute('data-pl-card')); return; }
      var t = ev.target.closest('[data-pl-zoom],[data-pl-go]');
      if (!t) return;
      if (t.hasAttribute('data-pl-zoom')) { var zp = byId[+t.getAttribute('data-pl-zoom')]; if (zp) zoomPhoto(zp, p, slides, row); return; }
      var a = t.getAttribute('data-pl-go');
      if (a === 'entry') { ev.preventDefault(); if (typeof navigateTo === 'function') navigateTo('cultivar', { genus: p.cultivar_name.split(' ')[0].toLowerCase(), cultivar: p.cultivar_name }); return; }
      if (a === 'add-record') { addRecordTo(p); return; }
      if (a === 'owner') { ev.preventDefault(); if (typeof navigateTo === 'function') navigateTo('profile', o.username ? { username: o.username, userId: p.user_id } : { userId: p.user_id }); return; }   // the id too: no username lookup before the profile opens
      if (a === 'edit') { openEdit(p); return; }
      if (a === 'parts-off') { _partAsk = 0; if (window.aoPhotoParts) window.aoPhotoParts.off(p.id); var pk = $('pl-more-ph'); if (pk) pk.remove(); return; }
      if (a === 'kabu') { kabuAnswer(p, t.getAttribute('data-kabu'), t); return; }
      if (a === 'kabu-way') { kabuWay(p, t.getAttribute('data-way-q')); return; }
      // × with the question open: the question is put away (what was written is kept), then the photos' parts
      if (a === 'ask-off' && $('pl-kabu')) { kabuDone(p); return; }
      if (a === 'ask-off') { _partAsk = 0; askOff(p.id); var ak = $('pl-ask-acq'); if (ak) ak.remove(); return; }
      if (a === 'share') {
        var url = location.origin + base() + 'plant/' + p.id + '/';
        var text = L(name + ' さんの ' + shown(p.cultivar_name) + '｜Aroid Origins', name + '\'s ' + shown(p.cultivar_name) + ' | Aroid Origins');
        if (window.aoShareOrCopy) window.aoShareOrCopy({ title: text, text: text, url: url }, text + ' ' + url, null, function () { toast(L('アドレスをコピーしました', 'Link copied')); });
        return;
      }
      if (a === 'card') { if (p.visibility === 'public' && (p.mine || PLANTS_PUBLIC)) openCardDialog(p); return; }
      if (a === 'from-archive') { openFromArchive(p); return; }
      if (a === 'ev-add') { openEventSheet(p, null); return; }
      if (a === 'report') { if (!p.mine) openPlantReport(p, name); return; }
      if (a === 'block') { if (!p.mine && window.aoBlocks) window.aoBlocks.block(p.user_id, (p.owner && p.owner.display_name) || ''); return; }
      if (a === 'add' || a === 'add-part') {
        if (window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()) { toast(L('「運営として投稿」の間は、株のページに写真を追加できません', 'You can\'t add photos to a plant page while posting as Aroid Origins.'), true); return; }
        var inp = $('pl-add-input'); inp._part = a === 'add-part' ? t.getAttribute('data-part') : ''; inp.value = ''; inp.click(); return;
      }
    };
    var inp = $('pl-add-input');
    inp.onchange = function () {
      var files = Array.prototype.slice.call(inp.files || []);
      var ent = entryOf(p.cultivar_name);
      if (files.length && window.openPhotoSheet) window.openPhotoSheet(p.cultivar_name, files, { plantId: p.id, cultivarId: p.cultivar_id, isPrivate: !!(ent && ent._isPrivate), part: inp._part || '' });
    };
    if (typeof updateMeta === 'function' && isShown(p.id)) updateMeta({ title: fullName(p) + ' – ' + name + L(' さんの株', '\'s plant') + ' | Aroid Origins', description: L(name + ' さんが育てている ' + shown(p.cultivar_name) + ' の記録。', name + '\'s ' + shown(p.cultivar_name) + '.'), path: 'plant/' + p.id + '/', noindex: true });
    var h1f = s.querySelector('.pl-title');
    if (h1f && document.activeElement === document.body) { h1f.tabIndex = -1; try { h1f.focus({ preventScroll: true }); } catch (e) {} }
  }

  // ---------- 画像で共有 (12-19; design A 名札 12-21): the plant as a picture for Instagram (stories 1080×1920, posts 1080×1080) ----------
  // Roles' talk (設計・利用者・デザイン・確認, 12-19): hobbyists share on Instagram, so a public plant of one's own can
  // be saved or sent as an image. The owner's own plant only: the photos on it are theirs, while someone else's
  // photos stay on that person's page (their page keeps the link 共有). The photo goes in whole, never cut
  // (制作ガイド 6: 「写真は切らずに元の比率で」「葉を切らない」); the name in botanical style (sciNameHtml); the line under
  // it only from a sourced record (originText), never the AI draft. A photo that cannot be drawn (no CORS answer, a
  // tainted canvas) gives the tag alone. The picture is made when the dialog opens; 共有する then calls the share sheet
  // at once from the tap (Safari refuses a share that waited on loading).
  // Design A 名札 (Yuta さん 12-21): the cover photo edge to edge on the new look's pale green-grey (a story crops a
  // photo taller than 3:4 to 1440 px high, from the middle; nothing else is cut); a paper tag with the site's green
  // band and a soft shadow laid over the photo's foot: 株／実生 and the owner, the name in the plant page's own bold
  // sans (--font-name), the nickname, one line of date or 由来, a hairline, the plant page's address. Story: the tag's
  // foot at y 1580 (Instagram's safe zone is about 250–1650), over the photo by 100 px or more, the wordmark below.
  // Square: a portrait photo (≤ 0.8) at full height on the left with a 480 px tag on its lower right; any other
  // photo fitted above a full-width tag; the wordmark inside the tag. No photo: the tag alone in the middle.
  // Japanese in the system gothic; nothing essential under 32 px on a story or 26 px on a square.
  var CARD_C = { ground: '#EDF1EC', tag: '#FBF9F4', ink: '#1E2622', mid: '#5B655F', acc: '#2F5D4A', rule: '#D9D3C5' };
  var F_SANS = '-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", Meiryo, sans-serif';
  var F_JA = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", "BIZ UDPGothic", Meiryo, sans-serif';
  var F_MARK = '"Cormorant Garamond", "Hiragino Mincho ProN", "Yu Mincho", serif';
  var CARD_KINDS = { story: { w: 1080, h: 1920 }, square: { w: 1080, h: 1080 } };
  function cardFonts() {
    var fs = document.fonts;
    if (!fs || typeof fs.load !== 'function') return Promise.resolve();
    // the wordmark's Cormorant only: everything else is the system's own
    var all = fs.load('600 40px "Cormorant Garamond"', 'Aroid Origins').catch(function () { return null; }).then(function () { return fs.ready; });
    return Promise.race([all, new Promise(function (r) { setTimeout(r, 4000); })]);   // a font that never comes does not hold the card
  }
  function loadCardImg(u) {
    return new Promise(function (res, rej) {
      var im = new Image(), t = setTimeout(function () { rej(new Error('timeout')); }, 15000);
      im.crossOrigin = 'anonymous';   // the canvas stays readable (Supabase storage answers with Access-Control-Allow-Origin: *)
      im.addEventListener('load', function () { clearTimeout(t); res(im); });
      im.addEventListener('error', function () { clearTimeout(t); rej(new Error('load')); });
      im.src = u;
    });
  }
  // the cover at 1080 px; a copy the browser already holds without CORS headers is asked for once more under its own address
  function cardPhoto(ph) {
    if (!ph || !ph.storage_path) return Promise.resolve(null);
    return photoSrc(ph.storage_path, 1080).then(function (u) {
      if (!u) return null;
      return loadCardImg(u).catch(function () { return loadCardImg(u + (u.indexOf('?') === -1 ? '?' : '&') + 'ao_card=1'); }).catch(function () { return null; });
    }, function () { return null; });
  }
  // the entry's sourced 由来 fields, in the shape originText reads (archive.js describe keeps the same names)
  function specOf(name) {
    var e = entryOf(name), RG = window.RecordGate;
    if (!e || / \[Seedling\]$/.test(name)) return null;
    var cl = function (v) { v = v == null ? '' : String(v).trim(); return /^(不明|unknown|null|undefined|n\/?a)$/i.test(v) ? '' : v; };
    var yearOf = function (v) { var m = String(v == null ? '' : v).match(/(1[5-9]\d\d|20\d\d)/); return m ? m[1] : ''; };
    var os = (e.origins || []).filter(function (o) { return o && !o._type && !(RG && RG.isDraft && RG.isDraft(o)); })
      .sort(function (a, b) { return (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0); });
    var o = os[0];
    if (!o) return null;
    // sourced only: the name database, a cited source, or a checked entry
    var sourced = o.source_type === 'ipni_powo' || !!(RG && RG.hasSourceUrl && RG.hasSourceUrl(o)) || !!e._verifiedAt;
    if (!sourced) return null;
    if (RG && window.recForGate && RG.state(window.recForGate(name, e, { type: e._type })) !== 'ok') return null;
    var s = o.structured || {}, tags = e._tags || [], sf = (s.formula && typeof s.formula === 'object') ? s.formula : {}, ps = e._parents || [];
    var d = { type: String(e._type || s.origin_type || 'species').toLowerCase(), tags: tags, isIndividual: tags.indexOf('individual') !== -1,
      author: cl(s.author_name), pubYear: yearOf(s.publication_year) || yearOf(o.discovery_year),
      breeder: cl(s.breeder) || cl(o.discoverer_or_breeder), namer: cl(s.namer), namingYear: yearOf(s.naming_year),
      parentA: cl(ps[0]) || cl((e.formula && e.formula.parentA) || sf.parentA || s.parentA || s.parent_a),
      parentB: cl(ps[1]) || cl((e.formula && e.formula.parentB) || sf.parentB || s.parentB || s.parent_b) };
    d.year = d.pubYear || d.namingYear;
    if (d.isIndividual) { d.namer = d.namer || d.breeder; d.breeder = ''; }
    if (tags.indexOf('breeder_unconfirmed') !== -1) { d.breederSaid = d.breeder; d.breeder = ''; }
    return d;
  }
  function nameRuns(p) {
    var e = entryOf(p.cultivar_name), n = shown(p.cultivar_name);
    try { if (e && window.EntryMeta && window.EntryMeta.name) n = window.EntryMeta.name({ cultivar_name: n, type: e._type, origins: e.origins || [], species_qualifier: e._qualifier }); } catch (x) { /* keep the stored name */ }
    return runsOf(typeof sciNameHtml === 'function' ? sciNameHtml(n) : esc(n));
  }
  // --- card text (tests/share-card.test.js reads this block) ---
  // <i>…</i> from sciNameHtml / italicizeSciNames → [{ t, i }]
  function runsOf(html) {
    var out = [], it = false, un = function (x) { return x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); };
    String(html || '').split(/(<\/?i>)/).forEach(function (x) {
      if (x === '<i>') { it = true; return; }
      if (x === '</i>') { it = false; return; }
      x = un(x.replace(/<[^>]*>/g, ''));
      if (x) out.push({ t: x, i: it });
    });
    return out;
  }
  // the spaces a line never breaks at (12-21): after × (a line may start with ×, never end with it), between an
  // abbreviated genus and its epithet (A. crystallinum), and inside a quoted name ('Dark Form'); they become U+00A0
  function glueRuns(runs) {
    var text = runs.map(function (r) { return r.t; }).join(''), keep = {}, m, re;
    var mark = function (from, s) { for (var k = 0; k < s.length; k++) if (/[ \t]/.test(s.charAt(k))) keep[from + k] = true; };
    re = /×[ \t]+/g;
    while ((m = re.exec(text))) mark(m.index, m[0]);
    re = /(^|[^A-Za-z])([A-Z]\.)([ \t]+)(?=[a-z])/g;
    while ((m = re.exec(text))) mark(m.index + m[1].length + m[2].length, m[3]);
    re = /(^|[\s(])('[^'\n]*'(?:[A-Za-z]+')?|‘[^’\n]*’|"[^"\n]*"|“[^”\n]*”)/g;
    while ((m = re.exec(text))) mark(m.index + m[1].length, m[2]);
    var at = 0;
    return runs.map(function (r) {
      var t = '';
      for (var k = 0; k < r.t.length; k++) t += keep[at + k] ? '\u00a0' : r.t.charAt(k);
      at += r.t.length;
      return { t: t, i: r.i };
    });
  }
  var CARD_CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
  var CARD_NO_START = /^[、。，．,.:;!?)\]）」』】！？・ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ…]/, CARD_NO_END = /[(\[（「『【]$/;
  // a text style: { size, weight, fam, color, lh, ls (em) }; a run's own italic goes on top
  function fontOf(st, it) { return (it ? 'italic ' : '') + (st.weight || 400) + ' ' + st.size + 'px ' + st.fam; }
  function setFont(ctx, st, it) {
    ctx.font = fontOf(st, it);
    if ('letterSpacing' in ctx) ctx.letterSpacing = st.ls ? (st.ls * st.size).toFixed(2) + 'px' : '0px';
  }
  function runsW(ctx, runs, st) { var w = 0; runs.forEach(function (r) { setFont(ctx, st, r.i); w += ctx.measureText(r.t).width; }); return w; }
  // greedy lines: a line breaks at a space, or between two Japanese characters but not before 、。）」 and the like;
  // the glued spaces above hold. A piece wider than the line on its own is broken at its glued spaces, never the one
  // after × (lines.split says so; fitBlock takes a smaller size first).
  // The last line ends in … when cut.
  function wrapRuns(ctx, runs, st, maxW, maxLines) {
    var units = [], prev = null, split = false;
    glueRuns(runs).forEach(function (r) {
      (r.t.match(/[ \t\n]+|[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^ \t\n\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+/g) || []).forEach(function (t) {
        setFont(ctx, st, r.i);
        var tk = { t: t, i: r.i, w: ctx.measureText(t).width }, sp = /^[ \t\n]+$/.test(t), u = units[units.length - 1];
        var joins = u && !u.sp && !sp && prev && !(CARD_CJK.test(t.charAt(0)) || CARD_CJK.test(prev.t.charAt(prev.t.length - 1))
          ? !CARD_NO_START.test(t) && !CARD_NO_END.test(prev.t) : false);
        if (joins) { u.toks.push(tk); u.w += tk.w; } else units.push({ toks: [tk], w: tk.w, sp: sp });
        prev = tk;
      });
    });
    var lines = [[]], w = 0;
    var put = function (u) {
      var line = lines[lines.length - 1];
      if (u.sp) { if (line.length) { line.push(u); w += u.w; } return; }
      if (w + u.w > maxW && line.length) {
        while (line.length && line[line.length - 1].sp) line.pop();
        lines.push(line = []); w = 0;
      }
      if (u.w > maxW) {
        var parts = [], hold = false;
        u.toks.forEach(function (tk) {
          (tk.t.match(/[^\u00a0]*\u00a0|[^\u00a0]+/g) || []).forEach(function (t) {
            setFont(ctx, st, tk.i);
            var pc = { t: t, i: tk.i, w: ctx.measureText(t).width }, last = parts[parts.length - 1];
            if (hold && last) { last.toks.push(pc); last.w += pc.w; } else parts.push({ toks: [pc], w: pc.w, sp: false });
            hold = !(/\u00a0$/.test(t) && !/×\u00a0$/.test(t));   // a new piece only after a glued space that is not the one after ×
          });
        });
        if (parts.length > 1) { split = true; parts.forEach(put); return; }
      }
      line.push(u); w += u.w;
    };
    units.forEach(put);
    var cut = lines.length > maxLines;
    lines = lines.slice(0, maxLines).map(function (l) {
      var o = [];
      l.forEach(function (u) { u.toks.forEach(function (tk) { var last = o[o.length - 1]; if (last && last.i === tk.i) last.t += tk.t; else o.push({ t: tk.t, i: tk.i }); }); });
      var e = o[o.length - 1];
      if (e) { e.t = e.t.replace(/[\s\u00a0]+$/, ''); if (!e.t) o.pop(); }   // a glued space left at a line's end
      return o;
    });
    if (cut) {
      var l = lines[lines.length - 1];
      var fits = function () { return runsW(ctx, l.concat([{ t: '…', i: false }]), st) <= maxW; };
      while (l.length && !fits()) { var r = l[l.length - 1]; r.t = r.t.slice(0, -1).replace(/[\s\u00a0]+$/, ''); if (!r.t) l.pop(); }
      l.push({ t: '…', i: false });
    }
    lines.split = split;
    return lines;
  }
  // one block of text at the largest size from st.sizes that keeps it within maxLines lines, … only after the smallest.
  // st.oneLine: one line at any of the sizes first (「窓辺のクリス / タ」 reads worse than a smaller 「窓辺のクリスタ」).
  // st.balance: then the narrowest width that keeps the same number of lines, so the lines come out even.
  function fitBlock(ctx, runs, st, maxW, maxLines) {
    var sizes = st.sizes || [st.size], s, lines, k;
    var ok = function (ls, s2) { return !ls.split && ls.every(function (l) { return runsW(ctx, l, s2) <= maxW + 0.5; }); };
    var res = function (s2, ls) { return { st: s2, lines: ls, h: ls.length * Math.round(s2.size * (s2.lh || 1.3)) }; };
    if (st.oneLine) {
      for (k = 0; k < sizes.length; k++) {
        s = Object.assign({}, st, { size: sizes[k] });
        lines = wrapRuns(ctx, runs, s, maxW, 99);
        if (lines.length === 1 && ok(lines, s)) return res(s, lines);
      }
    }
    for (k = 0; k < sizes.length; k++) {
      s = Object.assign({}, st, { size: sizes[k] });
      lines = wrapRuns(ctx, runs, s, maxW, 99);
      if (lines.length <= maxLines && ok(lines, s)) break;
    }
    if (lines.length > maxLines) return res(s, wrapRuns(ctx, runs, s, maxW, maxLines));
    if (st.balance && lines.length > 1) {
      var n = lines.length, step = Math.max(4, Math.round(s.size / 10)), bw = maxW;
      while (bw - step > maxW * 0.45) {
        var t = wrapRuns(ctx, runs, s, bw - step, 99);
        if (t.length > n || t.split) break;
        bw -= step; lines = t;
      }
    }
    return res(s, lines);
  }
  // --- end card text ---
  function drawBlock(ctx, b, x, y) {
    var lh = Math.round(b.st.size * (b.st.lh || 1.3));
    b.lines.forEach(function (l, k) {
      var lx = x, by = y + k * lh + Math.round((lh - b.st.size) / 2 + b.st.size * 0.86);
      ctx.fillStyle = b.st.color;
      l.forEach(function (r) { setFont(ctx, b.st, r.i); ctx.fillText(r.t, lx, by); lx += ctx.measureText(r.t).width; });
    });
    setFont(ctx, { size: 10, fam: F_SANS }, false);
  }
  function cardRound(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // a single line cut with … to fit
  function cardClip(ctx, t, maxW) {
    t = String(t || '');
    if (ctx.measureText(t).width <= maxW) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t.replace(/\s+$/, '') + '…';
  }
  // the photo into a box, from the middle when the box's shape differs (only a story's tall photo does)
  function cardPhotoAt(ctx, im, x, y, w, h) {
    var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, sx = 0, sy = 0, sw = iw, sh = ih;
    if (iw / ih > w / h) { sw = Math.round(ih * w / h); sx = Math.round((iw - sw) / 2); }
    else if (iw / ih < w / h - 0.001) { sh = Math.round(iw * h / w); sy = Math.round((ih - sh) / 2); }
    ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  }
  // info: { name: runs, nick, owner, seed, since, origin, addr }; im: a loaded photo or null
  // 12-21 (Yuta さん): the photo sits in the site's own 3:4 frame and the words go ONLY in the room the frame leaves
  // (a story: the 480 px band under a 1080×1440 photo; a square: the 270 px column beside an 810×1080 photo), so no
  // word lies on a leaf. A story keeps its last 160 px empty (Instagram's reply bar). A wide photo (wider than 1.1) on a
  // square sits on top at full width with the words under it; a photo wider than 3:4 on a story is fitted, not cut.
  function drawCard(kind, info, im) {
    var K = CARD_KINDS[kind], W = K.w, H = K.h, story = kind === 'story';
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = CARD_C.ground; ctx.fillRect(0, 0, W, H);
    var r = im ? (im.naturalWidth || im.width) / (im.naturalHeight || im.height) : 0.75;
    var box, band = null;
    if (story) {
      if (im) {
        if (r > 1.1) { var fh = Math.round(W / r); cardPhotoAt(ctx, im, 0, 1440 - fh, W, fh); }   // a wide photo: fitted, its foot on the band
        else cardPhotoAt(ctx, im, 0, 0, W, 1440);                                                    // 3:4 from the middle, as the site's frame
        band = { x: 0, y: 1440, w: W, h: H - 1440 };
        box = { x: 76, y: 1440 + 40, w: W - 76 - 56, h: H - 1440 - 40 - 160 };
      } else box = { x: 100, y: 620, w: W - 200, h: 560 };
    } else if (im && r < 1.1) {
      cardPhotoAt(ctx, im, 0, 0, 810, H);
      band = { x: 810, y: 0, w: W - 810, h: H };
      box = { x: 810 + 34, y: 44, w: W - 810 - 34 - 26, h: H - 44 - 40 };
    } else if (im) {
      var ph = Math.min(Math.round(W / r), 740);
      cardPhotoAt(ctx, im, 0, 0, W, ph);
      band = { x: 0, y: ph, w: W, h: H - ph };
      box = { x: 76, y: ph + 34, w: W - 76 - 56, h: H - ph - 34 - 36 };
    } else box = { x: 100, y: 220, w: W - 200, h: 640 };
    var narrow = box.w < 400;
    // the band: paper, with the site's green rule along its photo side (the 名札's band)
    if (band) {
      ctx.fillStyle = CARD_C.tag; ctx.fillRect(band.x, band.y, band.w, band.h);
      ctx.fillStyle = CARD_C.acc;
      if (narrow) ctx.fillRect(band.x, band.y, 10, band.h); else ctx.fillRect(band.x, band.y, band.w, 10);
    }
    var X = box.x, iw = box.w;
    // 株／実生 and the owner (side by side; one under the other in the narrow column)
    var ks = narrow ? 26 : 34, chipPad = narrow ? 10 : 16, rowGap = narrow ? 10 : 16, chipH = Math.round(ks * 1.3) + 8;
    setFont(ctx, { size: ks, weight: 700, fam: F_JA });
    var chip = info.seed ? L('実生', 'Seedling') : L('株', 'Plant'), chipW = Math.round(ctx.measureText(chip).width) + chipPad * 2;
    var os = narrow ? 24 : ks;
    setFont(ctx, { size: os, weight: 600, fam: F_JA });
    var owner = cardClip(ctx, info.owner, narrow ? iw : iw - chipW - rowGap), ownerLh = Math.round(os * 1.35);
    var headH = narrow ? chipH + 8 + ownerLh : chipH;
    // the foot: the address and the wordmark (beside it on a wide band; the narrow column has the address on two lines)
    var addrSize = narrow ? 24 : 32, addrLh = Math.round(addrSize * 1.3), markSize = narrow ? 30 : 36, markLh = Math.round(markSize * 1.25);
    setFont(ctx, { size: addrSize, weight: 600, fam: F_SANS });
    var addrLines = narrow ? [String(info.addr || '').replace(/\/.*$/, ''), String(info.addr || '').replace(/^[^/]*/, '')].filter(Boolean)
      : [cardClip(ctx, info.addr, iw)];
    if (narrow) addrLines = addrLines.map(function (t) { return cardClip(ctx, t, iw); });
    var addrW = ctx.measureText(addrLines[0] || '').width;
    setFont(ctx, { size: markSize, weight: 600, fam: F_MARK });
    var markW = ctx.measureText('Aroid Origins').width;
    var markBeside = !narrow && addrW + 24 + markW <= iw;
    var footH = markBeside ? Math.max(addrLh, markLh) : markLh + 10 + addrLines.length * addrLh;
    // the name, then the nickname and the date or 由来 line while there is room (they go first when it is short)
    var gapA = narrow ? 18 : 18, gapB = narrow ? 10 : 8, gapF = narrow ? 20 : 22;
    var avail = box.h - headH - gapA - gapF - footH;
    // the whole name before any …: the largest size whose lines all fit (3 at most on a wide band); … only past the smallest
    var nameSizes = story ? [68, 62, 56, 50, 46, 42] : narrow ? [40, 36, 32, 30, 28] : [60, 54, 48, 44, 40, 36];
    var maxL = narrow ? 6 : 3;
    var nick = info.nick ? fitBlock(ctx, [{ t: info.nick, i: false }], { fam: F_JA, weight: 700, color: CARD_C.mid, lh: 1.3, oneLine: !narrow,
      sizes: narrow ? [28, 26] : [38, 34, 32] }, iw, narrow ? 2 : 1) : null;
    var way = info.way ? fitBlock(ctx, [{ t: info.way, i: false }], { fam: F_JA, weight: 600, color: CARD_C.ink, lh: 1.3, size: narrow ? 26 : 32 }, iw, narrow ? 3 : 1) : null;
    var subT = info.since || info.origin || '';
    var sub = subT ? fitBlock(ctx, info.since ? [{ t: subT, i: false }] : runsOf(sci(subT)), { fam: F_JA, weight: 400, color: CARD_C.mid, lh: 1.4,
      size: narrow ? 24 : 30 }, iw, narrow ? 4 : 1) : null;
    var name = null, k;
    var nameSt = function (sz) { return { fam: F_SANS, weight: 700, color: CARD_C.ink, ls: -0.01, lh: 1.14, balance: true, sizes: [sz] }; };
    for (k = 0; k < nameSizes.length; k++) {
      name = fitBlock(ctx, info.name, nameSt(nameSizes[k]), iw, 99);
      if (name.lines.length <= maxL && name.h <= avail) break;
      name = null;
    }
    if (!name) name = fitBlock(ctx, info.name, nameSt(nameSizes[nameSizes.length - 1]), iw, maxL);
    var rest = avail - name.h;
    if (way && way.h + gapB > rest) way = null; else if (way) rest -= way.h + gapB;
    if (nick && nick.h + gapB > rest) nick = null; else if (nick) rest -= nick.h + gapB;
    if (sub && sub.h + gapB > rest) sub = null;
    // draw
    var y = box.y;
    var cy = y + chipH / 2;
    ctx.fillStyle = CARD_C.acc; cardRound(ctx, X, y, chipW, chipH, 8); ctx.fill();
    setFont(ctx, { size: ks, weight: 700, fam: F_JA });
    ctx.fillStyle = '#fff'; ctx.fillText(chip, X + chipPad, Math.round(cy + ks * 0.36));
    setFont(ctx, { size: os, weight: 600, fam: F_JA });
    ctx.fillStyle = CARD_C.ink;
    if (narrow) ctx.fillText(owner, X, Math.round(y + chipH + 8 + ownerLh / 2 + os * 0.36));
    else ctx.fillText(owner, X + chipW + rowGap, Math.round(cy + ks * 0.36));
    y += headH + gapA;
    drawBlock(ctx, name, X, y); y += name.h;
    if (nick) { y += gapB; drawBlock(ctx, nick, X, y); y += nick.h; }
    if (way) { y += gapB; drawBlock(ctx, way, X, y); y += way.h; }
    if (sub) { y += gapB; drawBlock(ctx, sub, X, y); y += sub.h; }
    // the foot, pinned to the box's bottom
    var fy = box.y + box.h - footH;
    if (!band) fy = Math.min(fy, y + gapF + 20);
    if (markBeside) {
      var base = fy + Math.round((Math.max(addrLh, markLh) + addrSize * 0.72) / 2);
      setFont(ctx, { size: addrSize, weight: 600, fam: F_SANS }); ctx.fillStyle = CARD_C.acc; ctx.fillText(addrLines[0], X, base);
      setFont(ctx, { size: markSize, weight: 600, fam: F_MARK }); ctx.fillStyle = CARD_C.ink; ctx.fillText('Aroid Origins', X + iw - markW, base);
    } else {
      setFont(ctx, { size: markSize, weight: 600, fam: F_MARK }); ctx.fillStyle = CARD_C.ink;
      ctx.fillText('Aroid Origins', X, fy + Math.round((markLh - markSize) / 2 + markSize * 0.86));
      setFont(ctx, { size: addrSize, weight: 600, fam: F_SANS }); ctx.fillStyle = CARD_C.acc;
      addrLines.forEach(function (t, i) { ctx.fillText(t, X, fy + markLh + 10 + i * addrLh + Math.round((addrLh - addrSize) / 2 + addrSize * 0.86)); });
    }
    return cv;
  }
  function canvasBlob(cv) {
    return new Promise(function (res, rej) {
      try { cv.toBlob(function (b) { if (b) res(b); else rej(new Error('blob')); }, 'image/jpeg', 0.92); } catch (e) { rej(e); }   // a tainted canvas throws here
    });
  }
  // the tag's words: 株／実生 (isSeedPlant), the owner, the name, the nickname, since when (入手した時期) or else the
  // sourced 由来 line, and the plant page's address (the pages are open to everyone since 12-21)
  function cardInfo(p) {
    var o = p.owner || {}, who = o.display_name || L('名前のない人', 'Someone'), ym = ymText(p.acquired_ym);
    return { name: nameRuns(p), nick: p.nickname || '', way: p.seed_mark ? wayText(p) : '', owner: who, seed: isSeedPlant(p),
      since: ym ? L(ym + 'から', 'Since ' + ym) : '', origin: originText(specOf(p.cultivar_name)), addr: 'aroidorigins.com/plant/' + p.id };
  }
  // → Promise<{ blob, photo: drawn or not }>; test hook: window.aoPlantCard
  function makeCard(p, kind, opts) {
    var info = Object.assign(cardInfo(p), opts || {});
    var cover = coverOf(p, p.photos || []);
    return Promise.all([cardFonts(), cardPhoto(cover)]).then(function (r) {
      var im = r[1];
      return canvasBlob(drawCard(kind, info, im)).then(function (b) { return { blob: b, photo: !!im }; },
        function () { return canvasBlob(drawCard(kind, info, null)).then(function (b) { return { blob: b, photo: false }; }); });
    });
  }
  window.aoPlantCard = function (p, kind, opts) { return makeCard(p, kind, opts); };
  function openCardDialog(p) {
    var d = $('pl-card-dialog');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'pl-card-dialog';
      d.className = 'dialog-clean pl-card-dlg';
      d.setAttribute('aria-labelledby', 'pl-card-title'); d.setAttribute('aria-modal', 'true');
      document.body.appendChild(d);
    }
    var made = {}, urls = [], kind = 'story', alive = true;
    var probe = null;
    try { probe = new File([new Blob(['x'], { type: 'image/jpeg' })], 'a.jpg', { type: 'image/jpeg' }); } catch (e) { /* old browser: save only */ }
    var canShare = !!(probe && navigator.share && navigator.canShare && navigator.canShare({ files: [probe] }));
    var title = fullName(p);
    d.innerHTML = '<h3 class="dialog-title" id="pl-card-title" tabindex="-1">' + L('画像で共有', 'Share as an image') + '</h3>'
      + '<p class="dialog-subtitle">' + sci(title) + '</p>'
      + '<div class="pl-card__kinds" role="radiogroup" aria-label="' + L('画像の形', 'Image shape') + '">'
      +   '<label class="pl-card__kind"><input type="radio" name="pl-card-kind" value="story" checked><span>' + L('ストーリーズ（縦長）', 'Story (tall)') + '</span></label>'
      +   '<label class="pl-card__kind"><input type="radio" name="pl-card-kind" value="square"><span>' + L('投稿（正方形）', 'Post (square)') + '</span></label></div>'
      + '<figure class="pl-card__fig pl-card__fig--story"><img id="pl-card-img" alt=""><p class="pl-card__wait" id="pl-card-wait" role="status">' + L('画像を作っています…', 'Making the image…') + '</p></figure>'
      + '<p class="pl-card__note text-xs text-muted" id="pl-card-note"></p>'
      + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" data-pc="close">' + L('閉じる', 'Close') + '</button>'
      + (canShare ? '<button type="button" class="btn btn--secondary btn--sm" data-pc="save" disabled>' + L('保存', 'Save') + '</button>'
                  + '<button type="button" class="btn btn--primary btn--sm" data-pc="share" disabled>' + L('共有する', 'Share') + '</button>'
                  : '<button type="button" class="btn btn--primary btn--sm" data-pc="save" disabled>' + L('画像を保存', 'Save image') + '</button>') + '</div>';
    var img = $('pl-card-img'), wait = $('pl-card-wait'), note = $('pl-card-note'), fig = d.querySelector('.pl-card__fig');
    function fname(k) { return 'aroidorigins-plant-' + p.id + '-' + k + '.jpg'; }
    function show() {
      fig.className = 'pl-card__fig pl-card__fig--' + kind;
      d.querySelectorAll('.pl-card__kind').forEach(function (lb) { var r = lb.querySelector('input'); lb.classList.toggle('is-on', !!(r && r.value === kind)); });
      var m = made[kind];
      d.querySelectorAll('[data-pc="save"],[data-pc="share"]').forEach(function (b) { b.disabled = !m; });
      if (!m) { img.removeAttribute('src'); wait.hidden = false; return; }
      wait.hidden = true;
      img.src = m.url;
      img.alt = L(title + ' の画像（' + (kind === 'story' ? 'ストーリーズ用' : '投稿用') + '）', 'Image of ' + title + ' (' + (kind === 'story' ? 'story' : 'post') + ')');
      var n = [];
      if (!m.photo) n.push(L('写真を読み込めなかったため、名札だけの画像です', 'The photo could not be loaded, so this image has the name tag only.'));
      note.textContent = n.join('\n');
    }
    function build(k) {
      return makeCard(p, k).then(function (r) {
        if (!alive) return;
        var u = URL.createObjectURL(r.blob); urls.push(u);
        made[k] = { blob: r.blob, url: u, photo: r.photo };
        if (k === kind) show();
      }, function () {
        if (!alive || k !== kind) return;
        wait.textContent = L('画像を作れませんでした。もう一度お試しください', 'Couldn\'t make the image. Please try again.');
      });
    }
    function save() {
      var m = made[kind]; if (!m) return;
      var a = document.createElement('a');
      a.href = m.url; a.download = fname(kind); a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      toast(L('画像を保存しました', 'Image saved'));
    }
    function share() {
      var m = made[kind]; if (!m) return;
      var f;
      try { f = new File([m.blob], fname(kind), { type: 'image/jpeg' }); } catch (e) { save(); return; }
      // straight from the tap: no waiting before the sheet
      var pr;
      try { pr = navigator.share({ files: [f], title: title + ' | Aroid Origins' }); } catch (e) { pr = Promise.reject(e); }
      Promise.resolve(pr).then(function () { /* sent */ }, function (err) { if (err && err.name === 'AbortError') return; save(); });
    }
    d.onchange = function (ev) {
      var r = ev.target.closest && ev.target.closest('input[name="pl-card-kind"]');
      if (r) { kind = r.value; show(); }
    };
    d.onclick = function (ev) {
      if (ev.target === d) { d.close(); return; }
      var b = ev.target.closest && ev.target.closest('[data-pc]');
      if (!b || b.disabled) return;
      var a = b.getAttribute('data-pc');
      if (a === 'close') d.close(); else if (a === 'save') save(); else if (a === 'share') share();
    };
    d.onclose = function () { alive = false; urls.forEach(function (u) { URL.revokeObjectURL(u); }); };
    if (typeof d.showModal !== 'function') return;
    if (!d.open) d.showModal();
    d.querySelector('.dialog-title').focus();
    show();
    build('story').then(function () { return build('square'); });
  }

  // ---------- 報告 (通報, 12-19): someone else's plant page into the existing 報告 ----------
  // The same 報告 as entries, photos, profiles and comments (deletion_requests through submit_deletion_request,
  // target 'plant' = the plant's id; supabase/migrations/20261219500000_plants_reports.sql). Built here like the
  // site's report dialog (js/dialogs.js keeps its own to itself). Before that SQL is in, the database refuses
  // the kind and the visitor gets a plain message, nothing more.
  var REPORT_REASONS = [
    { v: 'copyright', ja: 'ほかの人の写真を使っている', en: 'Uses someone else\'s photo', ask: { req: false, ja: 'もとの写真の場所（リンク）や、撮った人がわかれば書いてください（任意）', en: 'Where the original photo is (a link), or who took it, if you know (optional)' } },
    { v: 'inappropriate', ja: '不適切な写真・内容', en: 'Inappropriate photo or content' },
    { v: 'spam', ja: 'スパム・宣伝', en: 'Spam or advertising' },
    { v: 'rights', ja: '権利の侵害（名誉・プライバシーなど）', en: 'Infringes someone\'s rights (reputation, privacy, etc.)', ask: { req: true, ja: 'どの部分が、どの権利を侵害していますか？', en: 'Which part infringes which right?', need: ['どの部分が、どう侵害しているかを書いてください', 'Please say which part infringes and how'] } },
    { v: 'other', ja: 'その他', en: 'Other', ask: { req: true, ja: '詳細を入力…', en: 'Add details…', need: ['詳細を入力してください', 'Please add some details'] } }
  ];
  // the database's words, in the page's language; anything else (the SQL not in yet, a dropped line) is one plain line
  function reportErrText(m) {
    m = String(m || '');
    if (/株ページが見つかりません/.test(m)) return L('この株のページは見つかりませんでした', 'This plant page could not be found.');
    if (/自分の株は報告できません/.test(m)) return L('自分の株は報告できません', 'You can\'t report your own plant.');
    if (/短時間に送信が多すぎます/.test(m)) return L('短時間に送信が多すぎます。時間をおいてお試しください', 'Too many reports in a short time. Please try again later.');
    return L('いまは報告を送れませんでした。時間をおいてお試しください', 'Couldn\'t send the report just now. Please try again later.');
  }
  function openPlantReport(p, ownerName) {
    var d = $('pl-report-dialog');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'pl-report-dialog';
      d.className = 'dialog-clean pl-report-dlg';
      d.setAttribute('aria-labelledby', 'pl-report-title'); d.setAttribute('aria-modal', 'true');
      document.body.appendChild(d);
    }
    var target = fullName(p) + (ownerName ? L(' · ' + ownerName + ' さんの株', ' · ' + ownerName + '\'s plant') : '');
    d.innerHTML = '<h3 class="dialog-title" id="pl-report-title" tabindex="-1">' + L('この株のページを報告', 'Report this plant page') + '</h3>'
      + '<p class="dialog-subtitle">' + sci(target) + '</p>'
      + '<div class="dialog-options pl-report__opts" role="radiogroup" aria-labelledby="pl-report-title">'
      + REPORT_REASONS.map(function (r) { return '<label class="pl-report__opt"><input type="radio" name="pl-report-reason" value="' + r.v + '"><span>' + L(r.ja, r.en) + '</span></label>'; }).join('')
      + '</div>'
      + '<textarea class="dialog-textarea d-none" id="pl-report-detail" rows="3" maxlength="2000" aria-describedby="pl-report-note"></textarea>'
      + '<p class="dialog-detail-note text-xs text-muted d-none" id="pl-report-note">' + L('書いた内容は管理者だけが読みます。', 'Only the admin reads what you write.') + '</p>'
      + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" data-rp="cancel">' + L('キャンセル', 'Cancel') + '</button>'
      + '<button type="button" class="btn btn--sm btn--danger" data-rp="send">' + L('送信', 'Send') + '</button></div>';
    var detail = $('pl-report-detail'), note = $('pl-report-note'), sending = false;
    function reasonOf() { var c = d.querySelector('input[name="pl-report-reason"]:checked'); return c ? REPORT_REASONS.filter(function (r) { return r.v === c.value; })[0] : null; }
    d.onchange = function (ev) {
      if (!ev.target || ev.target.name !== 'pl-report-reason') return;
      var r = reasonOf(), ask = r && r.ask;
      detail.classList.toggle('d-none', !ask);
      note.classList.toggle('d-none', !ask);
      if (ask) { detail.placeholder = L(ask.ja, ask.en); detail.setAttribute('aria-label', L(ask.ja, ask.en)); detail.focus(); }
    };
    function send(btn) {
      if (sending) return;
      var r = reasonOf();
      if (!r) { toast(L('理由を選んでください', 'Please choose a reason'), true); return; }
      var text = r.ask ? detail.value.trim() : '';
      if (r.ask && r.ask.req && !text) { toast(L(r.ask.need[0], r.ask.need[1]), true); detail.focus(); return; }
      var c = sb();
      if (!c) { toast(reportErrText(''), true); return; }
      sending = true;
      btn.disabled = true;
      btn.textContent = L('送信中…', 'Sending…');
      var done = function (err) {
        sending = false;
        btn.disabled = false;
        btn.textContent = L('送信', 'Send');
        if (err != null) { toast(reportErrText(err), true); return; }
        d.close();
        toast(L('報告を送信しました。ありがとうございます', 'Report sent. Thank you.'));
      };
      c.rpc('submit_deletion_request', { p_target_type: 'plant', p_target_id: String(p.id), p_target_name: target, p_reason: r.v, p_reason_detail: text || null })
        .then(function (res) {
          if (res && res.error) return done(res.error.message || '');
          var out = res && res.data;
          if (!out || out.success === false) return done((out && out.error) || '');
          done(null);
        }, function () { done(''); });
    }
    d.onclick = function (ev) {
      if (ev.target === d) { d.close(); return; }
      var b = ev.target.closest && ev.target.closest('[data-rp]');
      if (!b) return;
      if (b.getAttribute('data-rp') === 'cancel') d.close();
      else send(b);
    };
    if (typeof d.showModal !== 'function') return;
    if (!d.open) d.showModal();
    d.querySelector('.dialog-title').focus();
  }

  // ======================================================================
  // 4. Lists: 「みんなの株」 on the species page, 「株」 on the profile
  // ======================================================================
  // last (自分の株 in the order 「記録が古い順」 only): { plant id: the day of its last record }, said on each card
  function cardsHtml(list, withOwner, last) {
    return appCardsHtml(list, withOwner, last);
  }
  // the new look: a card holds two links (the plant page, the owner's profile), so it is a <div>, not an <a>
  var LIST_CAP = 200;
  function nPlus(n) { return n >= LIST_CAP ? LIST_CAP + '+' : String(n); }
  function appCardsHtml(list, withOwner, last) {
    return list.map(function (p) {
      var own = withOwner && !!me() && p.user_id === me().id;
      var title = p.nickname ? nickQ(p.nickname) : (own ? L('自分の株', 'My plant') : withOwner ? L(esc(p.display_name || '名前のない人') + ' さんの株', esc(p.display_name || 'Someone') + '\'s plant') : sci(p.cultivar_name));
      var way = wayText(p) ? '<span class="pl-card__way">' + esc(wayText(p)) + '</span>' : '';
      var sub = withOwner ? '' : (p.nickname ? sci(p.cultivar_name) : '');
      var n = Number(p.photo_count) || 0;
      return '<div class="pl-card pl-card--app">'
        + '<a class="pl-card__hit" href="' + base() + 'plant/' + p.id + '/" data-pl-card="' + p.id + '"'
        +   (withOwner && !p.nickname ? ' aria-label="' + (own ? L('自分の株', 'My plant') : L(esc(p.display_name || '名前のない人') + ' さんの株', esc(p.display_name || 'Someone') + '\'s plant')) + '"' : '') + '>'
        +   '<span class="pl-card__img pl-ph"><img alt="" data-src-path="' + esc(p.cover_path || '') + '">'
        +     (p.visibility === 'private' ? '<span class="pl-card__lock">' + L('自分だけ', 'Only me') + '</span>' : '')
        +     (p.status === 'gone' ? '<span class="pl-card__gone">' + L('手放した', 'No longer kept') + '</span>' : '')
        +     (own ? '<span class="pl-card__mine">' + L('自分', 'Mine') + '</span>' : '')
        +     (n > 1 ? '<span class="pl-card__count">' + n + L(' 枚', (n === 1 ? ' photo' : ' photos')) + '</span>' : '')
        +   '</span>'
        // みんなの株 (withOwner): the owner row below is the card's name; a title only when the owner gave a 呼び名 (Fable 12-19)
        +   (withOwner && !p.nickname ? (Number(p.count) > 1 || way ? '<span class="pl-card__body">' + way + (Number(p.count) > 1 ? '<span class="pl-card__pots">' + esc(String(p.count)) + L(' 鉢', ' pots') + '</span>' : '') + '</span>' : '')
            : '<span class="pl-card__body"><span class="pl-card__name">' + title + (Number(p.count) > 1 ? ' <span class="pl-card__pots">' + esc(String(p.count)) + L(' 鉢', ' pots') + '</span>' : '') + '</span>' + (sub ? '<span class="pl-card__nick">' + sub + '</span>' : '') + way
              + (last && p.id in last ? '<span class="pl-card__last">' + (last[p.id] ? L('最後の記録 ', 'Last record ') + '<span class="num">' + esc(dayText(last[p.id])) + '</span>' : L('記録はまだありません', 'No records yet')) + '</span>' : '') + '</span>')
        + '</a>'
        + (withOwner ? '<a class="pl-card__who" href="' + esc(profileHref({ username: p.username }, p.user_id)) + '" data-pl-owner="' + esc(p.user_id) + '" data-pl-un="' + esc(p.username || '') + '">'
                     + avatarHtml(p.avatar_url, p.user_id, 'pl-av pl-av--sm') + '<span>' + esc(p.display_name || L('名前のない人', 'Someone')) + '</span></a>' : '')
        + '</div>';
    }).join('');
  }
  // 「＋ 株を追加」: the last cell of a card grid (the species page; one's own profile). Logged out in the new look (it
  // opens to everyone later) it is there too and asks for the login first, then 株を追加 (archive.js aoStartPlantRecord)
  function addTile(grid, n, where) {
    if (!grid || where === 'sample') return;
    grid.insertAdjacentHTML('beforeend', '<button type="button" class="pl-card pl-card--add" data-pl-add="1"><span class="pl-card--add__plus" aria-hidden="true">＋</span>'
      + '<span class="pl-card--add__t">' + L('株を追加', 'Add a plant') + '</span>'
      + '<span class="pl-card--add__d">' + (!me() ? (n ? L('ログインすると、この名前であなたの株のページを作れます', 'Sign in to start your plant page under this name') : L('まだ誰も記録していません。ログインすると最初の1株を記録できます', 'No plants yet. Sign in to record the first one'))
          : where === 'mine' ? L('名前と写真を選ぶと、あなたの株のページができます', 'Pick the name and photos to start your plant page')
          // the species page: the name is this page's, so only the photos are chosen (通し確認 12-19)
          : n ? L('この名前で、あなたの株のページを作ります', 'Starts your plant page under this name') : L('まだ誰も記録していません。この名前で、あなたの株のページを作ります', 'No plants yet. Starts your plant page under this name')) + '</span></button>');
  }
  function startPlantRecord() { if (window.aoStartPlantRecord) window.aoStartPlantRecord(); }
  function wireCards(box) {
    box.querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 480); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
    box.onclick = function (ev) {
      var o = ev.target.closest('[data-pl-owner]');
      if (o) {
        if (ev.metaKey || ev.ctrlKey) return;
        ev.preventDefault();
        var un = o.getAttribute('data-pl-un');
        if (typeof navigateTo === 'function') navigateTo('profile', un ? { username: un, userId: o.getAttribute('data-pl-owner') } : { userId: o.getAttribute('data-pl-owner') });
        return;
      }
      if (ev.target.closest('[data-pl-add]')) { ev.preventDefault(); startPlantRecord(); return; }
      var a = ev.target.closest('[data-pl-card]');
      if (!a || ev.metaKey || ev.ctrlKey) return;
      ev.preventDefault();
      openPlant(+a.getAttribute('data-pl-card'));
    };
  }
  // a section's heading text (the count after it stays)
  function sectionTitle(s, t) {
    var h = s && s.querySelector('.section-title');
    if (h && h.firstChild && h.firstChild.nodeType === 3) h.firstChild.nodeValue = t + ' ';
  }
  function section(id, title) {
    var s = document.createElement('section');
    s.id = id; s.className = 'pl-many';
    s.innerHTML = '<h2 class="section-title">' + title + ' <span class="mono pl-count"></span></h2><div class="pl-grid"></div><p class="pl-more d-none"><button type="button" class="btn btn--secondary btn--sm"></button></p>';
    return s;
  }
  // withAdd: the 「＋ 株を追加」 tile goes last (new look only)
  // a 実生: grown from seed (propagation 'seed'). list_plants returns propagation since the SQL 20261220150000 (always
  // there, null when not set); a row without the field (an older reader) falls back to: no 図鑑 name, a mark (self, S2 …
  // are kept only for a 実生), or a 図鑑 seedling record's name
  function isSeedPlant(p) {
    if (!p) return false;
    if (Object.prototype.hasOwnProperty.call(p, 'propagation')) return p.propagation === 'seed';
    if (!p.cultivar_id || p.seed_mark) return true;
    var e = entryOf(shown(p.cultivar_name));
    return !!(e && e._type === 'seedling');
  }
  function shelfOf(list) { return { kabu: list.filter(function (p) { return !isSeedPlant(p); }), seed: list.filter(isSeedPlant) }; }
  // ---------- 自分の株をさがす (12-25, Yuta 「3進めて」): a name search, the longest without a record first, and
  // 手放した in a shelf of its own. On the 自分の株 page only; the search and the order from 8 plants, as the list of
  // names below them does (archive.js loadMine). ----------
  var FIND_FROM = 8;
  // the name, the 呼び名, the mark, and the 図鑑's other spellings (katakana); each word may stand anywhere
  function plantFound(p, q) {
    var fold = typeof foldName === 'function' ? foldName : function (t) { return String(t || '').toLowerCase(); };
    var fq = fold(q);
    if (!fq) return true;
    var e = entryOf(p.cultivar_name);
    var keys = [plantName(p.cultivar_name, p.nickname, p.seed_mark), p.nickname].concat((e && e._aliases) || []).map(fold).filter(Boolean);
    if (keys.some(function (k) { return k.indexOf(fq) !== -1; })) return true;
    var words = String(q).split(/\s+/).map(fold).filter(Boolean);
    return words.length > 1 && words.every(function (w) { return keys.some(function (k) { return k.indexOf(w) !== -1; }); });
  }
  // the day of each own plant's last record (SQL 20261225110000 my_plants_last_record); null = could not read
  function readLast() {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return c.rpc('my_plants_last_record').then(function (r) { return r.error || !r.data ? null : r.data; }, function () { return null; });
  }
  function lastFirst(list, last) {
    // no photo and no event yet (null): its place is by the day it was added; not read yet (a plant added just now): last
    var day = function (p) { return p.id in last ? last[p.id] || String(p.created_at || '').slice(0, 10) : '9999'; };
    return list.slice().sort(function (a, b) {
      var x = day(a), y = day(b);
      return x < y ? -1 : x > y ? 1 : a.id - b.id;
    });
  }
  function findTools(s, n, redraw) {
    var f = s._find, t = s.querySelector('.pl-find');
    if (n < FIND_FROM) { if (t) t.remove(); f.q = ''; f.sort = 'new'; return; }
    if (t && t.dataset.lang === (en() ? 'en' : 'ja')) return;   // kept as it is: someone may be typing in it
    if (t) t.remove();
    t = document.createElement('div');
    t.className = 'pl-find'; t.dataset.lang = en() ? 'en' : 'ja';
    t.innerHTML = '<input type="search" class="pl-find__q" enterkeyhint="search" placeholder="' + L('名前でさがす', 'Find by name') + '" aria-label="' + L('自分の株を名前や呼び名でさがす', 'Find your plants by name or nickname') + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">'
      + '<select class="pl-find__sort" aria-label="' + L('並べ替え', 'Sort') + '"><option value="new">' + L('追加が新しい順', 'Recently added') + '</option><option value="old">' + L('記録が古い順', 'Oldest record first') + '</option></select>'
      + '<span class="pl-find__say visually-hidden" role="status"></span>';
    var q = t.querySelector('.pl-find__q'), so = t.querySelector('.pl-find__sort');
    q.value = f.q; so.value = f.sort;
    var typed = function (ev) {
      // half-typed romaji after kana (「くりs」) is not looked for yet
      var v = ev && ev.isComposing ? q.value.replace(/([\u3041-\u30ff])[a-zａ-ｚ]+$/i, '$1') : q.value;
      f.q = v.trim(); f.tap = ''; redraw(true);
    };
    q.addEventListener('input', typed);
    q.addEventListener('compositionend', function () { typed(); });
    q.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) q.blur(); });   // the list is already there: the keyboard goes
    so.addEventListener('change', function () {
      f.sort = so.value;
      s.classList.toggle('is-sorting', f.sort === 'old'); s.setAttribute('aria-busy', String(f.sort === 'old'));
      if (f.sort !== 'old') { redraw(); return; }
      readLast().then(function (m) {
        s.classList.remove('is-sorting'); s.removeAttribute('aria-busy');
        if (f.sort !== 'old') return;
        if (!m) { f.sort = so.value = 'new'; toast(L('並べ替えできませんでした。もう一度お試しください', 'Couldn\'t sort them. Please try again.'), true); return; }
        f.last = m; redraw();
      });
    });
    s.querySelector('.section-title').insertAdjacentElement('afterend', t);
  }
  function fillSection(s, list, withOwner, emptyHtml, withAdd, where, typing) {
    var grid = s.querySelector('.pl-grid'), more = s.querySelector('.pl-more');
    var add = withAdd, last = null;
    s.querySelector('.pl-count').textContent = list.length ? nPlus(list.length) : '';
    // one's own plants in the new look: 株 / 実生, each with its count
    var bar = s.querySelector('.pl-shelf');
    if (add && list.length) {
      var all = list, cur = s.dataset.shelf || 'kabu';
      var f = s.id === 'mine-plants-section' ? (s._find = s._find || { q: '', sort: 'new', last: null, tap: '' }) : null;
      var gone = f ? list.filter(function (p) { return p.status === 'gone'; }) : [];
      if (f) {
        s._again = function (t) { fillSection(s, all, withOwner, emptyHtml, withAdd, where, t); };
        findTools(s, all.length, function (t) { s._again(t); });
        if (f.sort === 'old' && f.last) { list = lastFirst(list, f.last); last = f.last; }
        if (f.q) list = list.filter(function (p) { return plantFound(p, f.q); });
      }
      var sh = shelfOf(gone.length ? list.filter(function (p) { return p.status !== 'gone'; }) : list);
      sh.gone = gone.length ? list.filter(function (p) { return p.status === 'gone'; }) : [];
      if (!sh[cur] || (cur === 'gone' && !gone.length)) cur = 'kabu';
      // searching: the shelf that has it opens by itself, unless one was just tapped; the search cleared, one's own shelf is back
      if (f && f.q) {
        if (f.tap && sh[f.tap]) cur = f.tap;
        else if (!sh[cur].length) cur = ['kabu', 'seed', 'gone'].filter(function (k) { return sh[k].length; })[0] || cur;
      }
      if (!bar) {
        bar = document.createElement('div'); bar.className = 'pl-shelf'; bar.setAttribute('role', 'tablist');
        grid.parentNode.insertBefore(bar, grid);
      }
      bar.classList.toggle('pl-shelf--3', gone.length > 0);
      bar.innerHTML = [['kabu', L('株', 'Plants')], ['seed', L('実生', 'Seedlings')]].concat(gone.length ? [['gone', L('手放した', 'No longer kept')]] : []).map(function (o) {
        return '<button type="button" role="tab" class="pl-shelf__b' + (cur === o[0] ? ' is-on' : '') + '" aria-selected="' + (cur === o[0]) + '" data-shelf="' + o[0] + '">' + o[1] + ' <span class="pl-shelf__n">' + sh[o[0]].length + '</span></button>';
      }).join('');
      bar.onclick = function (ev) {
        var b = ev.target.closest('[data-shelf]'); if (!b) return;
        if (f && f.q) f.tap = b.getAttribute('data-shelf'); else s.dataset.shelf = b.getAttribute('data-shelf');
        fillSection(s, all, withOwner, emptyHtml, withAdd, where);
        var on = bar.querySelector('.is-on'); if (on) on.focus({ preventScroll: true });   // the bar was drawn again: the keyboard stays on it
      };
      list = sh[cur];
      if (f) {
        // each letter typed: the same cards stay as they are (no photo blinks)
        var sig = [cur, en(), !!f.q, list.map(function (p) { return p.id + (last ? ':' + last[p.id] : ''); }).join()].join('|');
        var say = s.querySelector('.pl-find__say');
        if (say) say.textContent = !f.q ? '' : L('株 ' + sh.kabu.length + '、実生 ' + sh.seed.length + (gone.length ? '、手放した ' + sh.gone.length : ''), 'Plants ' + sh.kabu.length + ', Seedlings ' + sh.seed.length + (gone.length ? ', No longer kept ' + sh.gone.length : ''));
        if (typing && s._sig === sig) return;
        s._sig = sig;
        if (cur === 'gone') add = false;   // no 「＋ 株を追加」 among the plants let go
      }
      if (!list.length) {
        grid.innerHTML = '<p class="text-muted pl-empty-note">' + (f && f.q ? L('当てはまる株はありません。', 'No plants match.') : cur === 'kabu' && gone.length ? L('いま育てている株はありません。', 'You are not growing any plants now.') : cur === 'seed' ? L('実生はまだありません。「株を追加」の「自分の実生」から追加できます。', 'No seedlings yet. Add one with "My seedling" in Add a plant.') : L('株はまだありません。', 'No plants yet.')) + '</p>';
        if (add && !(f && f.q)) addTile(grid, 0, where);   // while searching, the sentence is enough
        wireCards(grid);
        more.classList.add('d-none');
        return;
      }
    } else { if (bar) bar.remove(); if (s._find) { s._find.q = ''; if (s.querySelector('.pl-find')) s.querySelector('.pl-find').remove(); } }
    if (!list.length) {
      grid.innerHTML = add ? '' : (emptyHtml || '');
      more.classList.add('d-none');
      if (add) { addTile(grid, 0, where); wireCards(grid); }
      return;
    }
    var N = 24, first = list.slice(0, N), rest = list.slice(N);
    grid.innerHTML = cardsHtml(first, withOwner, last);
    if (add) addTile(grid, list.length, where);
    wireCards(grid); wireAvatars(grid);
    more.classList.toggle('d-none', !rest.length);
    if (rest.length) {
      var b = more.querySelector('button');
      var capd = list.length >= LIST_CAP ? '+' : '';
      b.textContent = L('ほかに ' + rest.length + capd + ' 株', rest.length + capd + ' more');
      b.onclick = function () {
        var tile = grid.querySelector('[data-pl-add]');
        if (tile) tile.insertAdjacentHTML('beforebegin', cardsHtml(rest, withOwner, last)); else grid.insertAdjacentHTML('beforeend', cardsHtml(rest, withOwner, last));
        wireCards(grid); wireAvatars(grid); more.classList.add('d-none');
      };
    }
  }
  // the species page (Yuta 12-19: 「全体ページから個人のその品種へ移動できたら良い」): under each 図鑑 photo that belongs
  // to a plant, a link to that plant page
  var _entryFor = '', _entryName = '', _bridge = {}, _bridgeObs = null;
  function decorateGallery() {
    var g = $('gallery-carousel');
    if (!g) return;
    g.querySelectorAll('[data-image-id]').forEach(function (item) {
      var p = _bridge[item.getAttribute('data-image-id')];
      var old = item.querySelector('.pl-bridge');
      if (!p) { if (old) old.remove(); return; }
      if (old && old.getAttribute('data-pl-card') === String(p.id)) return;
      if (old) old.remove();
      var a = document.createElement('a');
      a.className = 'pl-bridge';
      a.href = base() + 'plant/' + p.id + '/';
      a.setAttribute('data-pl-card', String(p.id));
      a.innerHTML = '<span class="pl-kabu">' + L('株', 'Plant') + '</span>' + esc(p.mine ? L('自分の株のページへ →', 'My plant page →') : L((p.display_name || '') + ' さんの株を見る →', 'See ' + (p.display_name || '') + '\'s plant →'));
      a.addEventListener('click', function (ev) { if (ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); ev.stopPropagation(); openPlant(p.id); });
      var credit = item.querySelector('.gallery__credit');
      if (credit && credit.parentNode) credit.parentNode.insertBefore(a, credit.nextSibling);
      else item.appendChild(a);
    });
  }
  function watchGallery() {
    var g = $('gallery-carousel');
    if (_bridgeObs) { _bridgeObs.disconnect(); _bridgeObs = null; }
    if (!g || !Object.keys(_bridge).length) return;
    decorateGallery();
    // the gallery draws (and redraws) after the page: link the photos as they come
    var t = null;
    _bridgeObs = new MutationObserver(function () { clearTimeout(t); t = setTimeout(decorateGallery, 60); });
    _bridgeObs.observe(g, { childList: true, subtree: true });
  }
  // the new look: a small chip near the top of the species page (tiny photos + 「みんなの株 n ›」) that scrolls to the cards
  // list: null = still loading (an invisible chip keeps its place, so the photo below does not jump)
  // the chip and 「＋ 株を追加」 sit in one row under the name (Fable 12-19: the main action of a 図鑑 page was ~1,100px down)
  function dropJump() { var r = $('pl-jumprow'); if (r) r.remove(); var j = $('plants-jump'); if (j) j.remove(); }
  function drawJump(list) {
    dropJump();
    var head = document.querySelector('#page-cultivar .detail-head'); if (!head) return;
    var a = document.createElement('a');
    a.id = 'plants-jump'; a.className = 'pl-jump' + (list ? '' : ' is-loading'); a.href = '#plants-section';
    if (!list) { a.setAttribute('aria-hidden', 'true'); a.tabIndex = -1; }
    var n = list ? list.length : 0;
    a.innerHTML = (n ? '<span class="pl-jump__thumbs">' + list.slice(0, 3).map(function (p) {
        return '<span class="pl-ph"><img alt="" data-src-path="' + esc(p.cover_path || '') + '"></span>'; }).join('') + '</span>' : '<span class="pl-jump__plus" aria-hidden="true">＋</span>')
      + '<span class="pl-part__n pl-jump__num" aria-hidden="true">1</span><span class="pl-jump__t">' + L('みんなの株', 'Everyone\'s plants') + '</span>'
      + (n ? '<span class="pl-jump__n">' + nPlus(n) + '</span>' : (list ? '<span class="pl-jump__first">' + L('最初に記録する', 'Be the first') + '</span>' : ''))
      + '<span class="pl-jump__go" aria-hidden="true">›</span>';
    var row = document.createElement('div');
    row.id = 'pl-jumprow'; row.className = 'pl-jumprow';
    row.appendChild(a);
    if (!(list && !n)) {
      var add = document.createElement('button');
      add.type = 'button'; add.id = 'plants-jump-add'; add.className = 'pl-jump-add';
      add.innerHTML = '<span aria-hidden="true">＋</span>' + L('株を追加', 'Add a plant');
      add.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); startPlantRecord(); });
      row.appendChild(add);
    }
    head.insertAdjacentElement('afterend', row);
    var wb = $('pl-wish-entry'); if (wb) row.insertAdjacentElement('afterend', wb);
    a.querySelectorAll('img[data-src-path]').forEach(function (img) { var pth = img.getAttribute('data-src-path'); if (pth) fillImg(img, pth, 160); else img.closest('.pl-ph').classList.add('pl-ph--none'); });
    a.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (list && !n) { startPlantRecord(); return; }
      var t = $('plants-section'); if (!t) return;
      var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      t.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    });
  }
  // Yuta 12-19 「全体は個人から引っ張る＋出典で情報をまとめる＋管理者が追加できる仕組み」: in the new look the species
  // page says which part is which. After the roles' talk (12-19 15:40) the ①②③ numbers are hidden in CSS and the parts are
  // told apart by words: 図鑑 badge, 「名前の情報（出典つき）」, the owners' band, and the admin box.
  // 12-19 (Yuta: 名前の下に由来を1行; roles' talk): only from the sourced label fields on the page, never the AI draft;
  // nothing known, a seedling, or an unconfirmed parentage: no line. A tap goes to the label (the sources).
  // the one line itself, as plain text (the plant page's 「画像で共有」 draws it too): from the label fields only
  function originText(d) { return window.EntryMeta && window.EntryMeta.oneLine ? window.EntryMeta.oneLine(d, window.currentLang === 'en') : ''; }
  function originLine() {
    var old = $('pl-origin-line'); if (old) old.remove();
    if (!$('pl-zukan')) return;
    var d = window._aoSpecD, h1 = document.querySelector('#page-cultivar .detail-title');
    if (!d || !h1 || d.type === 'seedling' || d.fullName !== _entryName) return;   // a label from the page before (by name: opened from a list, the address changes after the label is drawn, and the line was lost)
    var t = originText(d);
    if (!t) return;
    var a = document.createElement('a');
    a.id = 'pl-origin-line'; a.className = 'pl-origin-line'; a.href = '#specimen-label';
    a.innerHTML = sci(t) + ' <span aria-hidden="true">›</span>';
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      var tg = $('specimen-label'); if (!tg) return;
      var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      tg.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    });
    var al = $('detail-aliases');
    (al && !al.classList.contains('d-none') ? al : h1).insertAdjacentElement('afterend', a);
  }
  document.addEventListener('ao:specimen', function () { if ($('pl-zukan')) originLine(); });
  function dropParts() {
    var ol = $('pl-origin-line'); if (ol) ol.remove();
    // a name waiting for the team: its own kind line comes back (only if it is still the one this file wrote)
    var kd = document.querySelector('#page-cultivar .detail-standard');
    if (kd && kd.hasAttribute('data-old-kind')) { if (kd.querySelector('.pl-wait-k')) kd.innerHTML = kd.getAttribute('data-old-kind'); kd.removeAttribute('data-old-kind'); }
    var wn = $('pl-wait-note'); if (wn) wn.remove();
    var pc = $('page-cultivar'); if (pc) pc.classList.remove('pl-waiting');
    ['pl-part-photo', 'pl-part-src', 'pl-part-admin', 'pl-parts', 'pl-zukan'].forEach(function (id) { var n = $(id); if (n) n.remove(); });
    var pb = $('detail-add-photo-btn');
    if (pb && pb.hasAttribute('data-old-text')) { if (pb.textContent === L('株を追加', 'Add a plant')) pb.textContent = pb.getAttribute('data-old-text'); pb.removeAttribute('data-old-text'); }
    var rb = $('detail-add-record-btn');
    if (rb && rb.hasAttribute('data-old-text')) { if (rb.textContent === L('由来の記録を追加', 'Add an origin record')) rb.textContent = rb.getAttribute('data-old-text'); rb.removeAttribute('data-old-text'); }
    if (rb) rb.classList.remove('pl-sp-norec');
    document.querySelectorAll('#page-cultivar .pl-empty-row').forEach(function (r) { r.classList.remove('pl-empty-row'); });
  }
  function drawParts() {
    dropParts();
    var page = $('page-cultivar'); if (!page) return;
    var gal = page.querySelector('.detail-photo'), spec = $('specimen-label'), og = $('origins-container');
    var tag = function (id, n, t) { var p = document.createElement('p'); p.id = id; p.className = 'pl-part'; p.innerHTML = '<span class="pl-part__n">' + n + '</span>' + t; return p; };
    if (gal) gal.insertAdjacentElement('afterbegin', tag('pl-part-photo', '1', L('写真は、みんなの株から', 'Photos come from people\'s plants')));
    if (spec && spec.parentNode) spec.parentNode.insertBefore(tag('pl-part-src', '2', page.classList.contains('is-species')
      ? L('名前の情報（出典つき）', 'Name details (sourced)')   // 12-24: a 原種's records come from the literature, not from visitors
      : L('名前の情報（出典つき・だれでも追加できます）', 'Name details (sourced, anyone can add)')), spec);
    var head = page.querySelector('.detail-head');
    // Yuta 12-19: the species page is the 図鑑 (a settled reference); a person's plant lives in their user page
    var kind = page.querySelector('.detail-standard');
    // Fable 12-19: a name that came from a person's record and is not sorted yet says so, instead of a kind nobody decided
    var ent = entryOf(_entryName), waiting = !!(ent && (ent._tags || []).indexOf('needs_kind') !== -1);
    if (kind && waiting) { kind.setAttribute('data-old-kind', kind.innerHTML); kind.innerHTML = '<span class="pl-wait-k">' + L('区分の確認待ち', 'Kind not checked yet') + '</span>'; }
    if (kind) kind.insertAdjacentHTML('afterbegin', '<span class="pl-zukan" id="pl-zukan">' + L('図鑑', 'Archive') + '</span>');
    if (waiting) {
      page.classList.add('pl-waiting');
      var h1w = page.querySelector('.detail-title');
      if (h1w) h1w.insertAdjacentHTML('afterend', '<p class="preg-newnote" id="pl-wait-note">' + L('株の記録から載った新しい名前です。区分（原種・Hybrid・Clone）と由来は、運営が確かめてから入ります。', 'A new name added from a plant record. Its kind (species, hybrid, clone) and origin are filled in once the team has checked them.') + '</p>');
    }
    markTab('top');
    originLine();
    // the photo button on a species page starts 株を追加 (every photo goes to someone's plant)
    var pb = $('detail-add-photo-btn');
    if (pb && pb.getAttribute('data-i18n') !== 'seedling_add_growth') { if (!pb.hasAttribute('data-old-text')) pb.setAttribute('data-old-text', pb.textContent); pb.textContent = L('株を追加', 'Add a plant'); }
    // 記録 meant three things in one box: the origin button says what it adds
    var rb = $('detail-add-record-btn');
    if (rb && rb.getAttribute('data-i18n') === 'detail_add_record') { if (!rb.hasAttribute('data-old-text')) rb.setAttribute('data-old-text', rb.textContent); rb.textContent = L('由来の記録を追加', 'Add an origin record'); }
    // gap review 12-20 (8): a 原種's origin comes from the taxonomic sources (README §3; the ＋投稿 sheet already hides it):
    // no 由来の記録を追加 under its name in the new look. The button stays in the page (③ 運営の追加 uses it)
    if (rb && ent && ent._type === 'species') rb.classList.add('pl-sp-norec');
    // the 図鑑's empty rows (記録なし) say nothing: hidden in the new look
    if (spec) spec.querySelectorAll('.specimen__row, .specimen__cell, tr, dl > div').forEach(function (r) { if (/^(記録なし|Not recorded)$/.test((r.lastElementChild ? r.lastElementChild.textContent : '').trim())) r.classList.add('pl-empty-row'); });
    if (head) {
      var g = document.createElement('nav');
      g.id = 'pl-parts'; g.className = 'pl-parts'; g.setAttribute('aria-label', L('このページのでき方', 'How this page is made'));
      var jumpNow = $('plants-jump');
      g.innerHTML = (jumpNow ? '' : '<a href="#plants-section" data-part="plants"><span class="pl-part__n">1</span>' + L('みんなの株', 'People\'s plants') + '</a>')
        + '<a href="#specimen-label" data-part="src"><span class="pl-part__n">2</span>' + L('由来の説（出典つき）', 'Origin (sourced)') + '</a>'
        + (isAdmin(me()) ? '<a href="#pl-part-admin" data-part="admin"><span class="pl-part__n">3</span>' + L('運営の追加', 'Admin') + '</a>' : '');
      g.addEventListener('click', function (ev) {
        var a = ev.target.closest('a[href^="#"]'); if (!a) return;
        ev.preventDefault();
        var t = document.querySelector(a.getAttribute('href')); if (!t) return;
        var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        t.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      });
      var jump = $('pl-jumprow') || $('plants-jump');
      (jump || head).insertAdjacentElement('afterend', g);
    }
    // ③ the admin's own additions: the buttons that already exist, gathered in one place (admin only)
    if (isAdmin(me()) && og && og.parentNode && og.parentNode.parentNode) {
      var box = document.createElement('section');
      box.id = 'pl-part-admin'; box.className = 'pl-admin';
      box.innerHTML = '<p class="pl-part"><span class="pl-part__n">3</span>' + L('運営が追加・直す', 'Added and fixed by the admin') + '</p>'
        + '<p class="pl-admin__d">' + L('出典つきの記録を足したり、名前の情報を直したりできます。この枠は運営にだけ見えています。', 'Add sourced records or fix the name\'s details. Only the admin sees this box.') + '</p>'
        + '<p class="pl-admin__acts"><button type="button" class="btn btn--secondary btn--sm" data-admin-act="record">' + L('由来の記録を追加', 'Add an origin record') + '</button>'
        + '<a class="btn btn--secondary btn--sm" href="' + base() + 'admin.html" target="_blank" rel="noopener">' + L('管理画面で直す', 'Fix in the admin page') + '</a></p>';
      box.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-admin-act="record"]'); if (!b) return;
        var r = $('detail-add-record-btn') || $('btn-add-origin'); if (r) r.click();
      });
      var ps = $('plants-section');
      if (ps && ps.parentNode) ps.parentNode.insertBefore(box, ps.nextSibling);
      else og.parentNode.parentNode.insertBefore(box, og.parentNode.nextSibling);
    }
  }
  // the bottom bar: the species page under 図鑑, one's own plant under 自分の株
  // the name list (/anthurium/) is under 図鑑 too
  document.addEventListener('ao:page', function (e) { if (e.detail === 'genus') setTimeout(function () { markTab('top'); }, 0); });
  function markTab(k) {
    if (!on()) return;
    document.querySelectorAll('.appbar [data-appbar]').forEach(function (a) { if (a.getAttribute('data-appbar') === k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  function drawEntrySection(name) {
    _entryName = name;
    var old = $('plants-section');
    _bridge = {};
    if (_bridgeObs) { _bridgeObs.disconnect(); _bridgeObs = null; }
    document.querySelectorAll('#gallery-carousel .pl-bridge').forEach(function (n) { n.remove(); });
    var jump0 = $('plants-jump');
    var wish0 = $('pl-wish-entry'); if (wish0) wish0.remove();
    dropParts();
    if (!on()) { if (old) old.remove(); dropJump(); return; }
    var e = entryOf(name);
    if (!e || !e._id) { if (old) old.remove(); dropJump(); return; }
    var key = shown(name);
    var sameName = _entryFor === key && !!old && !!old.querySelector('.pl-grid [data-pl-card]');
    _entryFor = key;
    var s = old;
    dropJump();
    drawJump(null); drawWishEntry(e);
    if (!s) {
      // (Yuta 12-19: 図鑑は詳しく、そこに紐付いた一人ひとりのカード): a card grid at the end of the 図鑑 part
      var pg = $('page-cultivar');
      if (!pg) return;
      s = section('plants-section', L('みんなの株', 'Everyone\'s plants'));
      s.classList.add('pl-many--app');
      s.querySelector('.section-title').insertAdjacentHTML('afterbegin', '<span class="pl-kabu">' + L('株', 'Plant') + '</span>');
      s.querySelector('.section-title').insertAdjacentHTML('afterend', '<p class="pl-many__sub">' + L('一人ひとりが記録した株です', 'Plants recorded by their owners.') + '</p>');
      var ind = $('individuals-section'), og = $('origins-container');
      if (ind && ind.parentNode) ind.parentNode.insertBefore(s, ind);
      else if (og && og.parentNode && og.parentNode.parentNode) og.parentNode.parentNode.insertBefore(s, og.parentNode.nextSibling);
      else (pg.querySelector('.container') || pg).appendChild(s);
    }
    if (!(sameName && s === old)) {
      s.querySelector('.pl-grid').innerHTML = '';
      s.classList.add('d-none');
    }
    // the badge, the one line and the headings at once: they do not depend on the list, and arriving after it they pushed
    // the label down (12-25)
    drawParts();
    listPlants({ cultivarId: e._id, limit: LIST_CAP }).then(function (list) {
      if (_entryFor !== key || !document.body.contains(s)) return;
      if (list === null || list === false) { s.remove(); dropJump(); return; }   // no table yet / not loaded
      s.classList.remove('d-none');
      drawParts();
      if (!s.querySelector('.pl-part')) s.insertAdjacentHTML('afterbegin', '<p class="pl-part"><span class="pl-part__n">1</span>' + L('みんなの株から', 'From people\'s plants') + '</p>');
      var sub = s.querySelector('.pl-many__sub');
      if (sub) sub.classList.toggle('d-none', !list.length || list.length >= LIST_CAP);   // not all counted: no number
      if (sub && list.length && 'status' in list[0]) {
        var grow = list.filter(function (p) { return p.status !== 'gone'; }), ppl = {}, gone = list.length - grow.length;
        grow.forEach(function (p) { ppl[p.user_id] = 1; });
        var np = Object.keys(ppl).length;
        sub.textContent = (np ? L(np + ' 人が育てています', np + (np === 1 ? ' person grows it' : ' people grow it')) : L('いま育てている人はいません', 'Nobody grows it now'))
          + (gone ? L('（手放した株 ' + gone + '）', ' (' + gone + ' no longer kept)') : '');
      }
      var firstAt = {};
      list.forEach(function (p, i) { if (!(p.user_id in firstAt)) firstAt[p.user_id] = i; });
      var myId = me() && me().id;
      var view = list.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) {
        return ((b.p.user_id === myId) - (a.p.user_id === myId)) || (firstAt[a.p.user_id] - firstAt[b.p.user_id])
          || ((a.p.status === 'gone') - (b.p.status === 'gone')) || (a.i - b.i);
      }).map(function (x) { return x.p; });
      fillSection(s, view, true, '', true);
      drawJump(list);
      wishEntryGrowing(list);
      list.forEach(function (p) { (p.image_ids || []).forEach(function (id) { _bridge[id] = p; }); });
      watchGallery();
    });
  }
  // a species' own page (its HTML says which): its plants are asked for at once, not after the whole list (12-25)
  (function () {
    var se = document.querySelector('.static-entry--plant[data-id]');
    if (se && on()) listPlants({ cultivarId: +se.getAttribute('data-id'), limit: LIST_CAP }).catch(function () {});   // the page itself asks again and says so
  })();
  // the profile: 「株」 above 「写真」
  var _profFor = '';
  // the new look: 「記録した株 N」 first in the profile's numbers (the plants are what a profile is about now);
  // null takes it away. The list is read 60 at a time, so 60 reads 60+
  function profileStat(n) {
    var w = $('profile-plant-count-wrap');
    if (n == null) { if (w) w.remove(); return; }
    var box = document.querySelector('#page-profile .profile-stats');
    if (!box) return;
    if (!w) {
      w = document.createElement('a');
      w.id = 'profile-plant-count-wrap'; w.className = 'text-sm pl-prof-stat'; w.href = '#profile-plants-section';
      w.addEventListener('click', function (ev) { var t = $('profile-plants-section'); if (!t) return; ev.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      box.insertBefore(w, box.firstChild);
    }
    var own = !!(me() && _profFor && me().id === _profFor);
    w.innerHTML = esc(own ? L('自分の株', 'My plants') : L('株', 'Plants')) + ' <strong>' + nPlus(n) + '</strong>';
  }
  function drawProfileSection(userId) {
    var old = $('profile-plants-section');
    drawFollowBox(userId);
    if (!on() || !userId || (hid(userId) && !(me() && me().id === userId))) { if (old) old.remove(); profileStat(null); return; }
    _profFor = userId;
    profileStat(null);
    var s = old || section('profile-plants-section', L('自分の株', 'My plants'));
    s.classList.add('pl-many--app');
    if (!old) {
      var page = $('page-profile');
      if (!page) return;
      var holder = $('profile-photos-section'), card = page.querySelector('.container > .card');
      s.classList.add('mt-xl');
      if (card && card.parentNode) card.parentNode.insertBefore(s, card.nextSibling);
      else if (holder) holder.parentNode.insertBefore(s, holder);
      else (page.querySelector('.container') || page).appendChild(s);
    }
    s.querySelector('.pl-grid').innerHTML = '';
    s.classList.add('d-none');   // shown when the list is in (no bare heading that then grows)
    listPlants({ userId: userId, limit: LIST_CAP }).then(function (list) {
      if (_profFor !== userId || !document.body.contains(s)) return;
      if (list === null || list === false) { s.remove(); return; }
      s.classList.remove('d-none');
      var mine = me() && me().id === userId;
      // the heading names whose plants these are: 自分の株 / ○○ さんの株 (owner 12-20, the naming set)
      var nm = (list[0] && list[0].display_name) || ($('profile-display-name') && $('profile-display-name').textContent) || L('名前のない人', 'Someone');
      sectionTitle(s, mine ? L('自分の株', 'My plants') : L(nm + ' さんの株', nm + '\'s plants'));
      profileStat(list.length);
      fillSection(s, list, false, mine ? '<p class="text-muted pl-empty-note">' + L('「株を追加」で名前と写真を選ぶと、ここに自分の株が並びます。', 'Add a plant with its name and photos, and your plants are listed here.') + '</p>' : '', mine, 'mine');
      if (!list.length && !mine) s.remove();
    });
  }

  // the 自分の株 page (bottom tab): the person's plant cards on top of the names they recorded (利用者役 12-19)
  var _mineReq = 0;
  // 自分の株, logged out in the new look: someone's plants (archive.js MINE_EXAMPLE_USER, the site's own) in the same 株 /
  // 実生 shelves and cards one's own plants have, under 「たとえば、こう並びます」. false: not this look (the caller draws
  // the old example); fallback: the plants could not be read
  function drawMineSample(grid, uid, fallback) {
    var old = $('mine-sample'); if (old) old.remove();
    if (me() || !grid || !grid.parentNode || !uid) return false;
    var s = section('mine-sample', L('たとえば、こう並びます', 'For example'));
    s.classList.add('pl-many--app', 'pl-sample', 'd-none');
    s.querySelector('.section-title').insertAdjacentHTML('afterend', '<p class="pl-many__sub">' + L('運営者の株から。ログインすると、あなたの株と実生がこの形で並び、写真や記録をここから足せます。', 'From the site owner\'s plants. Sign in and yours are listed like this, with photos and notes added from here.') + '</p>');
    grid.parentNode.insertBefore(s, grid.nextSibling);
    listPlants({ userId: uid, limit: 24 }).then(function (list) {
      if (me() || !document.body.contains(s)) { s.remove(); return; }
      if (!list || !list.length) { s.remove(); if (fallback) fallback(); return; }
      s.classList.remove('d-none');
      fillSection(s, list, false, '', true, 'sample');
    });
    return true;
  }
  function drawMineSection() {
    var smp = $('mine-sample'); if (smp && me()) smp.remove();
    var old = $('mine-plants-section'), u = me();
    if (!on() || !u) { if (old) old.remove(); drawFeedSection(); drawWishSection(); return; }
    var s = old || section('mine-plants-section', L('自分の株', 'My plants'));
    s.classList.add('pl-many--app');
    if (!old) {
      var grid0 = $('mypost-grid');
      if (!grid0 || !grid0.parentNode) return;
      s.classList.add('mb-lg');
      grid0.parentNode.insertBefore(s, grid0);
    }
    if (!old || !s.querySelector('.pl-grid [data-pl-card]')) s.classList.add('d-none');
    drawWishSection();
    drawFeedSection();
    var req = ++_mineReq;
    // the list as it was last time, at once; the fresh one takes its place when it is in (12-26, Yuta さん)
    var kept = s.querySelector('.pl-grid [data-pl-card]') ? null : mineKept(u.id), keptAs = kept ? JSON.stringify(kept) : '';
    var fill = function (list) { fillSection(s, list, false, mineEmpty(), true, 'mine'); };
    if (kept && kept.length) { s.classList.remove('d-none'); fill(kept); }
    listPlants({ userId: u.id, limit: LIST_CAP }).then(function (list) {
      if (req !== _mineReq || !document.body.contains(s)) return;
      if (list === false && kept && kept.length) return;   // could not be read: last time's list stays
      if (list === null || list === false) { s.remove(); return; }
      mineKeep(u.id, list);
      s.classList.remove('d-none');
      // back from a plant's page in 「記録が古い順」: the days are read again, as a record may have been added there
      if (s._find && s._find.sort === 'old') readLast().then(function (m) { if (m && req === _mineReq && s._find.sort === 'old' && s._again) { s._find.last = m; s._again(true); } });
      if (keptAs && JSON.stringify(list) === keptAs && s.querySelector('.pl-grid [data-pl-card]')) return;   // nothing changed: no photo blinks
      fill(list);
    });
  }
  function mineEmpty() { return '<p class="text-muted pl-empty-note">' + L('「株を追加」で名前と写真を選ぶと、ここに自分の株が並びます。', 'Add a plant with its name and photos, and it shows here.') + '</p>'; }
  // kept on this device for the person signed in; signing out takes it away (app-core.js AO_PERSONAL_PREFIX)
  var MINE_KEPT = 'ao-mine-plants:';
  function mineKept(uid) {
    try { var l = JSON.parse(localStorage.getItem(MINE_KEPT + uid) || 'null'); return Array.isArray(l) ? l.filter(function (p) { return p && p.id && p.user_id === uid && genusShown(p.cultivar_name); }) : null; } catch (e) { return null; }
  }
  function mineKeep(uid, list) {
    try { var t = JSON.stringify(list); if (t.length < 300000) localStorage.setItem(MINE_KEPT + uid, t); else localStorage.removeItem(MINE_KEPT + uid); } catch (e) { /* full or private: only slower */ }
  }

  // ======================================================================
  // フォロー と 「フォロー中の人の株」 (12-19, roles' talk; SQL 20261219900000_plant_follows.sql). New look only.
  // A follow changes only what the follower sees: the people they follow, their plants as they come in (自分の株 tab).
  // Nobody is ranked: no follower counts or names for anyone else. One's own フォロー中 and フォロワー, with their names, are for
  // oneself only (owner 12-27; SQL 20261227220000 list_followers).
  // Until the SQL is in, every part stays away (get_follow / follow_feed missing → nothing drawn).
  // ======================================================================
  var _follow = {};   // user id → { following } as last read or set here
  function followState(uid) {
    var c = sb();
    if (!c || !uid) return Promise.resolve(null);
    return c.rpc('get_follow', { p_user: uid }).then(function (r) {
      if (r.error) { noteMissing(r.error); return null; }
      if (r.data && r.data.signed_in && !r.data.self) _follow[uid] = !!r.data.following;
      return r.data || null;
    }, function () { return null; });
  }
  function followErrText(err) {
    var h = (err && (err.hint || '')) + ' ' + (err && (err.message || ''));
    if (/account_suspended|利用を停止/.test(h)) return L('このアカウントは利用を停止しているため、フォローできません', 'This account is suspended, so it can\'t follow anyone.');
    if (/follow_rate|short time/.test(h)) return L('続けてたくさんフォローしたため、少し時間をおいてからお試しください', 'You followed many people in a short time. Please try again a little later.');
    if (/follow_limit|too many/.test(h)) return L('フォローできるのは 1000 人までです', 'You can follow up to 1,000 people.');
    return L('うまくいきませんでした。もう一度お試しください', 'That did not work. Please try again.');
  }
  function followLabel(btn, on) {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? L('フォロー中', 'Following') : L('フォローする', 'Follow');
  }
  // one tap = follow / stop following. The button shows the new state at once and goes back if the save fails.
  function setFollow(uid, on) {
    var c = sb();
    if (!c || !me()) return Promise.reject(new Error('signed out'));
    var q = on ? c.from('follows').insert({ followee_id: uid }) : c.from('follows').delete().eq('follower_id', me().id).eq('followee_id', uid);
    return q.then(function (r) {
      // already following (another tab, a double tap): the state wanted is there
      if (r.error && !(on && r.error.code === '23505')) { noteMissing(r.error); throw r.error; }
      _follow[uid] = on;
      return on;
    });
  }
  function wireFollowBtn(btn, uid, name) {
    if (!btn || btn._aoFollow) return;
    btn._aoFollow = true;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (btn._aoBusy) return;
      var on = btn.getAttribute('aria-pressed') !== 'true';
      btn._aoBusy = true; btn.setAttribute('aria-busy', 'true');
      followLabel(btn, on);
      setFollow(uid, on).then(function () {
        btn._aoBusy = false; btn.removeAttribute('aria-busy');
        toast(on ? L((name || '') + ' さんをフォローしました。「自分の株」タブの「フォロー中」に並びます', 'Following ' + (name || '') + '. They are listed under "Following" in the My plants tab.')
                 : L('フォローをやめました', 'Stopped following'));
      }, function (err) {
        btn._aoBusy = false; btn.removeAttribute('aria-busy');
        followLabel(btn, !on);
        toast(followErrText(err), true);
      });
    });
  }
  function followBtnHtml(uid) {
    return '<button type="button" class="pl-follow" data-pl-follow="' + esc(uid) + '" aria-pressed="false" hidden>' + L('フォローする', 'Follow') + '</button>';
  }
  // shows a hidden follow button once the state is read (signed in, someone else, the SQL in)
  function fillFollowBtn(btn, uid, name) {
    if (!btn) return;
    followState(uid).then(function (st) {
      if (!st || !st.signed_in || st.self || !btn.isConnected) return;
      followLabel(btn, !!st.following);
      btn.hidden = false;
      wireFollowBtn(btn, uid, name);
    });
  }
  // the profile: someone else's → the button; one's own → the two numbers, for oneself only
  var _followFor = '';
  function drawFollowBox(userId) {
    var old = $('pl-follow-box'); if (old) old.remove();
    _followFor = userId;
    if (!on() || !userId || !me() || hid(userId)) return;   // no follow either way while a block stands
    var head = document.querySelector('#page-profile .profile-header');
    if (!head) return;
    followState(userId).then(function (st) {
      if (_followFor !== userId || !st || !st.signed_in) return;
      var o = $('pl-follow-box'); if (o) o.remove();
      var box = document.createElement('div');
      box.id = 'pl-follow-box'; box.className = 'pl-follow-box';
      if (st.self) {
        var fc = Number(st.following_count) || 0, fr = Number(st.follower_count) || 0;
        box.innerHTML = [['following', L('フォロー中', 'Following'), fc], ['followers', L('フォロワー', 'Followers'), fr]].map(function (o) {
          return '<button type="button" class="pl-follow-stat" data-pl-people="' + o[0] + '">' + o[1] + ' <strong>' + o[2] + '</strong> <span aria-hidden="true">›</span></button>';
        }).join('') + '<small class="pl-follow-note">' + L('どちらも、あなたにだけ見えています', 'Only you see these.') + '</small>';
        box.querySelectorAll('[data-pl-people]').forEach(function (b) { b.addEventListener('click', function () { openPeopleSheet(b.getAttribute('data-pl-people')); }); });
      } else {
        var nm = ($('profile-display-name') && $('profile-display-name').textContent) || '';
        box.innerHTML = followBtnHtml(userId) + '<small class="pl-follow-note">' + L('フォローすると、「自分の株」タブの「フォロー中」に並びます。相手のフォロワーの一覧に、あなたの名前が出ます。', 'They are listed under "Following" in the My plants tab, and your name appears in their list of followers.') + '</small>';
        var b = box.querySelector('[data-pl-follow]');
        followLabel(b, !!st.following); b.hidden = false;
        wireFollowBtn(b, userId, nm);
      }
      head.insertAdjacentElement('afterend', box);
    });
  }
  // フォロー中 ／ フォロワー (owner 12-27): the same two lists on the 自分の株 tab and in the sheet of one's own profile
  function readPeople() {
    var c = sb();
    return Promise.all([
      c.rpc('list_following', { p_limit: 500 }),
      // not there (an old database): フォロー中 alone, nothing else goes quiet
      c.rpc('list_followers', { p_limit: 500 }).then(function (r) { return r.error || !r.data ? null : r.data; }, function () { return null; })
    ]).then(function (r) {
      if (r[0].error) { noteMissing(r[0].error); throw r[0].error; }
      return { following: r[0].data || [], followers: r[1] && r[1].people || null, unnamed: r[1] ? Number(r[1].unnamed) || 0 : 0 };
    });
  }
  function drawPeople(el, data, tab, id, changed) {
    if (!data.followers) tab = 'following';
    var fr = data.followers ? data.followers.length + data.unnamed : 0;
    var list = tab === 'followers' ? data.followers : data.following;
    var say = tab === 'followers'
      ? (data.unnamed ? L((list.length ? 'ほかに ' : '') + data.unnamed + ' 人います。名前が出るようになる前にフォローした人なので、名前は出ません。', (list.length ? data.unnamed + ' more' : data.unnamed + (data.unnamed === 1 ? ' person' : ' people')) + ' followed you before names were shown, so they are not named.')
        : list.length ? '' : L('まだフォロワーはいません。', 'No followers yet.'))
      : list.length ? '' : L('気になる人のページで「フォローする」を押すと、ここに並びます。', 'Tap "Follow" on someone\'s page and they are listed here.');
    el.innerHTML = '<div class="pl-shelf" role="tablist">' + [['following', L('フォロー中', 'Following'), data.following.length]].concat(data.followers ? [['followers', L('フォロワー', 'Followers'), fr]] : []).map(function (o) {
      return '<button type="button" role="tab" class="pl-shelf__b' + (tab === o[0] ? ' is-on' : '') + '" aria-selected="' + (tab === o[0]) + '" data-people-tab="' + o[0] + '">' + o[1] + ' <span class="pl-shelf__n">' + o[2] + '</span></button>';
    }).join('') + '</div><div class="pl-fl-list">' + list.map(function (x) {
      var nm = x.display_name || L('名前のない人', 'Someone'), now = _follow[x.user_id], isOn = now != null ? now : tab === 'following' || !!x.following;
      return '<div class="pl-fl-row"><a class="pl-fl-who" href="' + esc(profileHref({ username: x.username }, x.user_id)) + '" data-fl-who="' + esc(x.user_id) + '" data-fl-un="' + esc(x.username || '') + '">'
        + avatarHtml(x.avatar_url, x.user_id, 'pl-av pl-av--sm') + '<span id="' + id + esc(x.user_id) + '">' + esc(nm) + '</span></a>'
        + '<button type="button" class="pl-follow' + (isOn ? ' is-on' : '') + '" data-pl-follow="' + esc(x.user_id) + '" data-fl-name="' + esc(nm) + '" aria-pressed="' + isOn + '" aria-describedby="' + id + esc(x.user_id) + '">' + (isOn ? L('フォロー中', 'Following') : L('フォローする', 'Follow')) + '</button></div>';
    }).join('') + '</div>' + (say ? '<p class="pl-many__sub pl-follows__sub">' + say + '</p>' : '');
    wireAvatars(el);
    el.querySelectorAll('[data-pl-follow]').forEach(function (b) {
      wireFollowBtn(b, b.getAttribute('data-pl-follow'), b.getAttribute('data-fl-name'));
      b.addEventListener('click', function () { el._dirty = true; if (changed) changed(); });
    });
    el.querySelectorAll('[data-people-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-people-tab'); if (k === tab) return;
        el._tab = k;
        drawPeople(el, data, k, id, changed);
        var on = el.querySelector('.pl-shelf .is-on'); if (on) on.focus({ preventScroll: true });
        // someone was followed or stopped just now: both lists are read again
        if (!el._dirty) return;
        el._dirty = false;
        readPeople().then(function (d) { if (el.isConnected && el._tab === k) drawPeople(el, d, k, id, changed); }, function () {});
      });
    });
  }
  // a tap on someone in either list → their page; true when it was that
  function personTap(ev) {
    var who = ev.target.closest('[data-fl-who]');
    if (!who || ev.metaKey || ev.ctrlKey) return false;
    ev.preventDefault();
    var un = who.getAttribute('data-fl-un');
    if (typeof navigateTo === 'function') navigateTo('profile', un ? { username: un, userId: who.getAttribute('data-fl-who') } : { userId: who.getAttribute('data-fl-who') });
    return true;
  }
  function openPeopleSheet(tab) {
    if (!sb() || !me()) return;
    var d = $('pl-following-sheet');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'pl-following-sheet';
      d.className = 'dialog-clean sheet-dialog pl-sheet';
      d.setAttribute('aria-labelledby', 'pl-following-title'); d.setAttribute('aria-modal', 'true');
      document.body.appendChild(d);
      // a stop made in the list shows at once in the numbers and the feed behind it
      d.addEventListener('close', function () {
        if (!d._changed) return;
        d._changed = false;
        if ($('pl-follow-box') && me() && _followFor === me().id) drawFollowBox(_followFor);
        if ($('follow-feed-section')) drawFeedSection();
      });
      d.addEventListener('click', function (ev) {
        if (ev.target === d || ev.target.closest('[data-fl="close"]')) { d.close(); return; }
        if (personTap(ev)) d.close();
      });
    }
    d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="pl-following-title" tabindex="-1">' + L('フォロー', 'Follows') + '</h3><button type="button" class="record-sheet__close" data-fl="close" aria-label="' + L('閉じる', 'Close') + '">&times;</button></div>'
      + '<div id="pl-people"><p class="text-muted">' + L('読み込み中…', 'Loading…') + '</p></div>';
    if (!d.open) d.showModal();
    readPeople().then(function (data) {
      var el = $('pl-people'); if (el) drawPeople(el, data, tab, 'pl-fl-n-', function () { d._changed = true; });
    }, function () { var el = $('pl-people'); if (el) el.innerHTML = '<p class="text-muted">' + L('読み込めませんでした', 'Could not load') + '</p>'; });
  }
  // ---------- 「フォロー中の人の株」 on the 自分の株 tab ----------
  var FEED_SEEN = 'ao-follow-feed-seen', _feedReq = 0;
  function feedSeen() { try { return localStorage.getItem(FEED_SEEN) || ''; } catch (e) { return ''; } }
  function agoText(iso) {
    var t = Date.parse(iso); if (!t) return '';
    var m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 1) return L('たった今', 'just now');
    if (m < 60) return L(m + ' 分前', m + ' min ago');
    var h = Math.floor(m / 60); if (h < 24) return L(h + ' 時間前', h + (h === 1 ? ' hour ago' : ' hours ago'));
    var d = Math.floor(h / 24); if (d < 7) return L(d + ' 日前', d + (d === 1 ? ' day ago' : ' days ago'));
    return dateShort(new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString());
  }
  function feedActText(p) {
    if (p.kind === 'photo') { var n = Number(p.new_photos) || 1; return L('写真を ' + n + ' 枚追加', 'Added ' + n + (n === 1 ? ' photo' : ' photos')); }
    if (p.kind === 'event') { var k = evKindOf(p.event_kind); return L(k.ja + 'を記録', k.en); }
    return L('株を追加', 'Added a plant');
  }
  function feedCardsHtml(list, seen) {
    return list.map(function (p) {
      var fresh = !!seen && String(p.activity_at || '') > seen;
      var n = Number(p.photo_count) || 0;
      return '<div class="pl-card pl-card--app pl-card--feed">'
        + '<a class="pl-card__hit" href="' + base() + 'plant/' + p.id + '/" data-pl-card="' + p.id + '">'
        +   '<span class="pl-card__img pl-ph"><img alt="" data-src-path="' + esc(p.cover_path || '') + '">'
        +     (fresh ? '<span class="pl-card__new">' + L('新着', 'New') + '</span>' : '')
        +     (n > 1 ? '<span class="pl-card__count">' + n + L(' 枚', ' photos') + '</span>' : '')
        +   '</span>'
        +   '<span class="pl-card__body"><span class="pl-card__name">' + (p.nickname ? nickQ(p.nickname) : sci(p.cultivar_name)) + '</span>'
        +     (p.nickname ? '<span class="pl-card__nick">' + sci(p.cultivar_name) + '</span>' : '')
        +     (wayText(p) ? '<span class="pl-card__way">' + esc(wayText(p)) + '</span>' : '')
        +     '<span class="pl-card__act">' + esc(feedActText(p)) + '<span aria-hidden="true"> · </span><time datetime="' + esc(p.activity_at || '') + '">' + esc(agoText(p.activity_at)) + '</time></span></span>'
        + '</a>'
        + '<a class="pl-card__who" href="' + esc(profileHref({ username: p.username }, p.user_id)) + '" data-pl-owner="' + esc(p.user_id) + '" data-pl-un="' + esc(p.username || '') + '">'
        +   avatarHtml(p.avatar_url, p.user_id, 'pl-av pl-av--sm') + '<span>' + esc(p.display_name || L('名前のない人', 'Someone')) + '</span></a>'
        + '</div>';
    }).join('');
  }
  function readFeed(before) {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return c.rpc('follow_feed', { p_before: before || null, p_limit: 30 }).then(function (r) {
      if (r.error) { noteMissing(r.error); return null; }
      return r.data || [];
    }, function () { return null; });
  }
  // owner 12-20 「フォローした人の株はいらないと思う。フォローしたらフォローした人の一覧でいい」: the section lists the
  // people you follow (each to their page), not their plants. readFeed/feedCardsHtml stay for now, unused.
  function drawFeedSection() {
    var old = $('follow-feed-section'), u = me();
    if (!on() || !u) { if (old) old.remove(); return; }
    var c = sb(); if (!c) return;
    var s = old;
    if (!s) {
      var mine = $('mine-plants-section'), grid0 = $('mypost-grid');
      var after = $('grow-wish-section') || mine || null;
      if (!after && !(grid0 && grid0.parentNode)) return;
      s = document.createElement('section');
      s.id = 'follow-feed-section'; s.className = 'pl-many pl-many--app pl-follows mb-lg';
      s.innerHTML = '<h2 class="section-title">' + L('フォロー', 'Follows') + '</h2><div class="pl-people"></div>';
      if (after) after.insertAdjacentElement('afterend', s); else grid0.parentNode.insertBefore(s, grid0);
      s.addEventListener('click', personTap);
    }
    var box = s.querySelector('.pl-people'), req = ++_feedReq;
    if (!box._tab) s.classList.add('d-none');   // the first time: nothing until it is read
    readPeople().then(function (data) {
      if (req !== _feedReq || !document.body.contains(s)) return;
      box._tab = box._tab || 'following';
      drawPeople(box, data, box._tab, 'pl-ff-n-');
      s.classList.remove('d-none');
    }, function () { if (req === _feedReq && s.isConnected) s.remove(); });   // the SQL is not in yet (or not readable): nothing
  }

  // ======================================================================
  // 「育ててみたい」 (12-19, roles' talk; SQL 20261219960000_grow_wishes.sql). New look only.
  // A quiet, private bookmark on a 図鑑 entry and on someone's public plant. Only the person sees their own list (自分の株
  // tab); nobody gets a count or a notice (the owner of the plant included). Recording one's own plant of a name on the
  // list takes it off, says so, and offers 元に戻す. Until the SQL is in, no button and no section are drawn.
  // ======================================================================
  var _wish = null;   // { uid, ids: { cultivar id: row }, list, p } as last read (one read per sign-in, then kept here)
  function wishLoad(force) {
    var c = sb(), u = me();
    if (!c || !u) return Promise.resolve(null);
    if (_wish && _wish.uid === u.id && !force) return _wish.p;
    var w = { uid: u.id, ids: {}, list: [] };
    w.p = c.rpc('list_grow_wishes', { p_limit: 500 }).then(function (r) {
      if (r.error) {
        // not there yet (42P01/PGRST202/PGRST205) or an older shape (42703): stays quiet for this visit
        if (!(noteMissing(r.error) || r.error.code === '42703') && _wish === w) _wish = null;
        return null;
      }
      w.list = Array.isArray(r.data) ? r.data : [];
      w.list.forEach(function (x) { w.ids[x.cultivar_id] = x; });
      return w;
    }, function () { if (_wish === w) _wish = null; return null; });
    _wish = w;
    return w.p;
  }
  function wishErrText(err) {
    var h = (err && (err.hint || '')) + ' ' + (err && (err.message || ''));
    if (/account_suspended|利用を停止/.test(h)) return L('このアカウントは利用を停止しているため、追加できません', 'This account is suspended, so nothing can be added.');
    if (/wish_rate|short time/.test(h)) return L('続けてたくさん追加したため、少し時間をおいてからお試しください', 'You added many in a short time. Please try again a little later.');
    if (/wish_limit|too many/.test(h)) return L('「育ててみたい」に入れられるのは 500 件までです', 'Your "Want to grow" list holds up to 500 names.');
    return L('うまくいきませんでした。もう一度お試しください', 'That did not work. Please try again.');
  }
  // on = put on / take off. plantId: the public plant where it was seen (a link back for the person only)
  function setWish(cid, on, plantId) {
    var c = sb(), u = me();
    if (!c || !u || !cid) return Promise.reject(new Error('signed out'));
    var q = on ? c.from('grow_wishes').insert(plantId ? { cultivar_id: cid, plant_id: plantId } : { cultivar_id: cid })
               : c.from('grow_wishes').delete().eq('user_id', u.id).eq('cultivar_id', cid);
    return q.then(function (r) {
      // that plant is no longer someone's public plant: the name alone
      if (r.error && on && plantId && /wish_no_plant/.test(r.error.hint || '')) return setWish(cid, true, null);
      // already on the list (another tab, a double tap): the state wanted is there
      if (r.error && !(on && r.error.code === '23505')) { noteMissing(r.error); throw r.error; }
      if (_wish && _wish.uid === u.id) {
        if (on) _wish.ids[cid] = _wish.ids[cid] || { cultivar_id: cid, plant_id: plantId || null };
        else delete _wish.ids[cid];
      }
      return on;
    });
  }
  var WISH_ICON = '<svg class="pl-wish__i" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5.5 2.75h9a1 1 0 0 1 1 1v13.5L10 13.9l-5.5 3.35V3.75a1 1 0 0 1 1-1z"/></svg>';
  function wishBtnHtml(cid, plantId, id) {
    return '<button type="button" class="pl-wish"' + (id ? ' id="' + id + '"' : '') + ' data-pl-wish="' + Number(cid) + '"' + (plantId ? ' data-pl-wish-plant="' + Number(plantId) + '"' : '')
      + ' aria-pressed="false" hidden>' + WISH_ICON + '<span>' + L('育ててみたい', 'Want to grow') + '</span></button>';
  }
  function wishShow(btn, on) { btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); }
  // every button and the list on screen follow a change made anywhere (a button, the list, a new plant)
  function wishSync() {
    document.querySelectorAll('[data-pl-wish]').forEach(function (b) { if (_wish && !b._aoBusy) wishShow(b, !!_wish.ids[+b.getAttribute('data-pl-wish')]); });
    if ($('grow-wish-section')) drawWishSection();
  }
  function wireWishBtn(btn) {
    if (!btn || btn._aoWish) return;
    btn._aoWish = true;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (btn._aoBusy) return;
      var cid = +btn.getAttribute('data-pl-wish'), pid = +btn.getAttribute('data-pl-wish-plant') || null;
      var on = btn.getAttribute('aria-pressed') !== 'true';
      btn._aoBusy = true; btn.setAttribute('aria-busy', 'true');
      wishShow(btn, on);
      setWish(cid, on, pid).then(function () {
        btn._aoBusy = false; btn.removeAttribute('aria-busy');
        toast(on ? L('「育ててみたい」に入れました。「自分の株」タブに並びます（ほかの人には見えません）', 'Added to "Want to grow". It\'s listed in the My plants tab, and nobody else sees it.')
                 : L('「育ててみたい」から外しました', 'Removed from "Want to grow"'));
        wishSync();
      }, function (err) {
        btn._aoBusy = false; btn.removeAttribute('aria-busy');
        wishShow(btn, !on);
        toast(wishErrText(err), true);
      });
    });
  }
  // shows a hidden button once the list is read (signed in, the SQL in). growing: the person already grows it, so
  // the button is offered only to take it off a list it is still on
  function fillWishBtn(btn, growing) {
    if (!btn) return;
    wishLoad().then(function (w) {
      if (!w || !btn.isConnected) return;
      var cid = +btn.getAttribute('data-pl-wish'), onList = !!w.ids[cid];
      if (growing && !onList) { btn.hidden = true; return; }
      wishShow(btn, onList);
      btn.hidden = false;
      wireWishBtn(btn);
    });
  }
  // the species page: beside 「みんなの株」 under the name (drawJump keeps it there)
  function drawWishEntry(e) {
    var old = $('pl-wish-entry'); if (old) old.remove();
    if (!me() || !e || !e._id || e._isPrivate) return;
    var jump = $('pl-jumprow') || $('plants-jump'), head = document.querySelector('#page-cultivar .detail-head');
    var at = jump || head; if (!at) return;
    at.insertAdjacentHTML('afterend', wishBtnHtml(e._id, null, 'pl-wish-entry'));
    fillWishBtn($('pl-wish-entry'));
  }
  // the list is in: the person grows it already → only a pressed button stays (to take it off)
  function wishEntryGrowing(list) {
    var b = $('pl-wish-entry'), u = me();
    if (!b || !u) return;
    var grows = (list || []).some(function (p) { return p.user_id === u.id && p.status !== 'gone'; });
    if (grows) fillWishBtn(b, true);
  }
  // after the person records their own plant of a name: off the list, said, with 元に戻す
  function wishAfterRecord(cid) {
    if (!cid || !on()) return;
    wishLoad().then(function (w) {
      if (!w || !w.ids[cid]) return;
      var row = w.ids[cid];
      setWish(cid, false).then(function () {
        wishSync();
        toast(L('記録したので「育ててみたい」から外しました', 'Recorded, so it\'s off your "Want to grow" list.'), false, { action: { label: L('元に戻す', 'Undo'), fn: function () {
          setWish(cid, true, row.plant_id || null).then(function () { wishSync(); toast(L('「育ててみたい」に戻しました', 'Back on your "Want to grow" list.')); }, function (err) { toast(wishErrText(err), true); });
        } } });
      }, function () { /* stays on the list; the list's ✕ still takes it off */ });
    });
  }
  // ---------- 「育ててみたい」 on the 自分の株 tab ----------
  var _wishReq = 0, WISH_FIRST = 6;
  function wishRowsHtml(list) {
    return list.map(function (x, i) {
      var name = shown(x.cultivar_name || ''), href = typeof entryPathOf === 'function' ? base() + entryPathOf(name) + '/' : '#';
      var owner = x.owner_name || L('名前のない人', 'Someone');
      return '<li class="pl-wish-row">'
        + '<a class="pl-wish-row__hit" href="' + esc(href) + '" data-wish-entry="' + i + '"><span class="pl-wish-row__img pl-ph"><img alt="" data-wish-img="' + i + '"></span>'
        +   '<span class="pl-wish-row__name">' + sci(name) + '</span></a>'
        + (x.plant_id ? '<a class="pl-wish-row__from" href="' + base() + 'plant/' + Number(x.plant_id) + '/" data-wish-plant="' + Number(x.plant_id) + '">'
            + L(esc(owner) + ' さんの株で見た <span aria-hidden="true">›</span>', 'Seen on ' + esc(owner) + '\'s plant <span aria-hidden="true">›</span>') + '</a>' : '')
        + '<button type="button" class="pl-wish-row__x" data-wish-off="' + i + '" aria-label="' + esc(L(name + ' を「育ててみたい」から外す', 'Remove ' + name + ' from "Want to grow"')) + '"><span aria-hidden="true">✕</span></button>'
        + '</li>';
    }).join('');
  }
  function wishImgs(s, list) {
    s.querySelectorAll('img[data-wish-img]').forEach(function (img) {
      var x = list[+img.getAttribute('data-wish-img')]; if (!x) return;
      if (x.cover_path) { fillImg(img, x.cover_path, 160); return; }
      var map = (typeof _thumbMap !== 'undefined' && _thumbMap) || window._thumbMap || {};
      var p = map[shown(x.cultivar_name || '')];
      if (p && window.galleryImg) fillImg(img, p, 160);
      else img.closest('.pl-ph').classList.add('pl-ph--none');
    });
  }
  function drawWishSection() {
    var old = $('grow-wish-section'), u = me();
    if (!on() || !u) { if (old) old.remove(); return; }
    var s = old;
    if (!s) {
      var mine = $('mine-plants-section'), feed = $('follow-feed-section'), grid0 = $('mypost-grid');
      if (!mine && !feed && !(grid0 && grid0.parentNode)) return;
      s = document.createElement('section');
      s.id = 'grow-wish-section'; s.className = 'pl-many pl-many--app pl-wishes mb-lg d-none';
      s.innerHTML = '<h2 class="section-title">' + L('育ててみたい', 'Want to grow') + ' <span class="mono pl-count"></span></h2>'
        + '<p class="pl-many__sub">' + L('あなただけに見えるリストです。株の持ち主に知らせは届きません', 'Only you see this list. Plant owners aren\'t notified.') + '</p>'
        + '<ul class="pl-wish-list"></ul><p class="pl-more d-none"><button type="button" class="btn btn--secondary btn--sm"></button></p>';
      // 記録した株 → 育ててみたい → フォロー中の人の株
      if (mine) mine.insertAdjacentElement('afterend', s);
      else if (feed) feed.parentNode.insertBefore(s, feed);
      else grid0.parentNode.insertBefore(s, grid0);
      s.addEventListener('click', function (ev) {
        var t = ev.target.closest('[data-wish-entry],[data-wish-plant],[data-wish-off]');
        if (!t || !s._list) return;
        if (t.hasAttribute('data-wish-plant')) { if (ev.metaKey || ev.ctrlKey) return; ev.preventDefault(); openPlant(+t.getAttribute('data-wish-plant')); return; }
        var x = s._list[+(t.getAttribute('data-wish-entry') || t.getAttribute('data-wish-off'))];
        if (!x) return;
        if (t.hasAttribute('data-wish-entry')) {
          if (ev.metaKey || ev.ctrlKey) return;
          ev.preventDefault();
          var nm = shown(x.cultivar_name || '');
          if (typeof navigateTo === 'function') navigateTo('cultivar', { genus: nm.split(' ')[0].toLowerCase(), cultivar: nm });
          return;
        }
        if (t.disabled) return;
        t.disabled = true;
        setWish(x.cultivar_id, false).then(function () {
          toast(L('「育ててみたい」から外しました', 'Removed from "Want to grow"'), false, { action: { label: L('元に戻す', 'Undo'), fn: function () {
            setWish(x.cultivar_id, true, x.plant_id || null).then(wishSync, function (err) { toast(wishErrText(err), true); });
          } } });
          wishSync();
        }, function (err) { t.disabled = false; toast(wishErrText(err), true); });
      });
    }
    var req = ++_wishReq;
    wishLoad(true).then(function (w) {
      if (req !== _wishReq || !s.isConnected) return;
      if (!w) { s.remove(); return; }   // the SQL is not in yet (or not readable): nothing
      var list = w.list, ul = s.querySelector('.pl-wish-list'), more = s.querySelector('.pl-more');
      s._list = list;
      // an empty list draws nothing: the buttons on the pages are how it starts
      s.classList.toggle('d-none', !list.length);
      if (!list.length) { ul.innerHTML = ''; return; }
      s.querySelector('.pl-count').textContent = String(list.length);
      var all = !!s._all || list.length <= WISH_FIRST + 1;
      ul.innerHTML = wishRowsHtml(all ? list : list.slice(0, WISH_FIRST));
      wishImgs(s, list);
      more.classList.toggle('d-none', all);
      var b = more.querySelector('button');
      b.textContent = L('すべて表示（' + list.length + '）', 'Show all (' + list.length + ')');
      b.onclick = function () { s._all = true; ul.innerHTML = wishRowsHtml(list); wishImgs(s, list); more.classList.add('d-none'); };
    });
  }

  // ======================================================================
  // 5. 図鑑に載せた写真から選ぶ: the owner's species-page photos into this plant
  // ======================================================================
  function openFromArchive(p, all) {
    var c = sb(), u = me();
    if (!c || !u) return;
    var d = $('plant-from-archive');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'plant-from-archive';
      d.className = 'dialog-clean sheet-dialog sheet-dialog--full pl-sheet';
      d.setAttribute('aria-labelledby', 'plant-fa-title'); d.setAttribute('aria-modal', 'true');
      d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="plant-fa-title" tabindex="-1">' + L('図鑑の自分の写真から選ぶ', 'Choose from your archive photos') + '</h3><button type="button" class="record-sheet__close" data-fa="close" aria-label="' + L('閉じる', 'Close') + '">&times;</button></div>'
        + '<p class="sheet-dialog__kind" id="plant-fa-name"></p><p class="form-hint">' + L('選んだ写真は、図鑑に載ったまま、この株のページにも並びます。', 'The photos stay in the archive and also show on this plant page.') + '</p>'
        + '<div class="pl-fa-grid" id="plant-fa-grid"></div>'
        + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" data-fa="close">' + L('やめる', 'Cancel') + '</button><button type="button" class="btn btn--primary btn--sm" data-fa="add" disabled></button></div>';
      document.body.appendChild(d);
    }
    var grid = $('plant-fa-grid'), addBtn = d.querySelector('[data-fa="add"]'), chosen = [];
    $('plant-fa-name').innerHTML = sci(p.cultivar_name);
    grid.innerHTML = '<p class="text-muted">' + L('読み込み中…', 'Loading…') + '</p>';
    var label = function () { addBtn.textContent = L('この株に入れる（' + chosen.length + '枚）', 'Add to this plant (' + chosen.length + ')'); addBtn.disabled = !chosen.length; };
    label();
    d.onclick = function (ev) {
      var t = ev.target.closest('[data-fa],[data-fa-img]');
      if (!t) return;
      if (t.hasAttribute('data-fa-img')) {
        var id = t.getAttribute('data-fa-img'), i = chosen.indexOf(id);
        if (i === -1) chosen.push(id); else chosen.splice(i, 1);
        t.classList.toggle('is-on', i === -1); t.setAttribute('aria-pressed', String(i === -1));
        label(); return;
      }
      var a = t.getAttribute('data-fa');
      if (a === 'close') { d.close(); return; }
      if (a === 'add' && chosen.length) {
        addBtn.disabled = true;
        var taken = {};
        (d._rows || []).forEach(function (r) { taken[r.id] = r.taken_on || null; });
        nextOrder(p.id).then(function (o) {
          var rows = chosen.map(function (id, k) { var r = { plant_id: p.id, image_id: id, sort_order: o + k }; if (taken[id]) r.taken_on = taken[id]; return r; });
          return c.from('plant_photos').insert(rows).then(function (r) {
            if (r.error) throw r.error;
            d.close();
            toast(L('株のページに写真を ' + rows.length + ' 枚追加しました', 'Added ' + rows.length + (rows.length === 1 ? ' photo' : ' photos') + ' to the plant page'));
            refreshIfShown(p.id);
          });
        }).catch(function (err) { console.warn(err); label(); toast(L('入れられませんでした。もう一度お試しください', 'That did not work. Please try again.'), true); });
      }
    };
    if (!d.open) d.showModal();
    // my own photos of this name, not posted as 運営, not already in a plant
    Promise.all([
      c.from('cultivar_images').select('id,storage_path,taken_on,caption,created_at').eq('cultivar_name', shown(p.cultivar_name)).eq('user_id', u.id).eq('as_official', false).order('created_at', { ascending: false }).limit(200),
      c.from('plant_photos').select('image_id').eq('user_id', u.id).not('image_id', 'is', null).limit(1000)
    ]).then(function (rs) {
      var used = {};
      ((rs[1] && rs[1].data) || []).forEach(function (x) { used[x.image_id] = true; });
      var rows = ((rs[0] && rs[0].data) || []).filter(function (x) { return !used[x.id] && !/^pv:/.test(x.storage_path || ''); });
      d._rows = rows;
      if (!rows.length) { grid.innerHTML = '<p class="text-muted">' + L('入れられる写真がありません。この名前にあなたが載せた写真のうち、まだどの株にも入っていないものがここに出ます。', 'No photos to add. Photos you put on this name that are not in a plant yet appear here.') + '</p>'; return; }
      grid.innerHTML = rows.map(function (r) {
        return '<button type="button" class="pl-ph pl-fa-item" data-fa-img="' + esc(r.id) + '" aria-pressed="false"><img alt="" data-src-path="' + esc(r.storage_path) + '"><span>' + esc(dateShort(r.taken_on) || dateShort(r.created_at)) + '</span></button>';
      }).join('');
      grid.querySelectorAll('img[data-src-path]').forEach(function (img) { fillImg(img, img.getAttribute('data-src-path'), 320); });
      // a page just made from a posted name: every photo starts ticked (one tap puts them all in)
      if (all) { grid.querySelectorAll('[data-fa-img]').forEach(function (b) { chosen.push(b.getAttribute('data-fa-img')); b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true'); }); label(); }
    }, function () { grid.innerHTML = '<p class="text-muted">' + L('読み込めませんでした', 'Could not load') + '</p>'; });
  }

  // ---------- hooks for the other files ----------
  // ======================================================================
  // 実生を記録: 母・父を自分の株から選ぶ (12-19, Yuta: 選択→紐付け / 手動で画像と名前入力→紐付けなし; admin-only
  // new look; the link itself needs the lineage SQL). A choice fills the name; typing another name drops the link.
  // ======================================================================
  var _seed = { mother: null, father: null };
  function seedInputs() { var b = $('seedling-formula-inputs'); return b ? b.querySelectorAll('input[type="text"]') : []; }
  // what a chosen parent says (inside .pl-seedpick__on). Owner 12-20: 「もう少し紐づけたように感じるように。紐づけた名前と
  // 左に小さい画像も」, and the ✕ sat on the words: its photo, 「母・自分の株とつながっています」 over its name, ✕ apart
  function seedOnHtml(role, lab, s) {
    return '<span class="pl-seedpick__img pl-ph"><img alt="" data-seed-cover="' + s.id + '"></span>'
      + '<span class="pl-seedpick__txt"><small>' + L(lab + '・自分の株とつながっています', (role === 'mother' ? 'Mother' : 'Father') + ' · linked to your plant') + '</small>'
      + '<b>' + sci(s.cultivar_name) + (s.nickname ? ' ' + nickQ(s.nickname) : '') + '</b></span>'
      + '<button type="button" class="pl-seedpick__x" data-seed-x="' + role + '" aria-label="' + L(lab + 'のつながりを外す', 'Remove the link to the ' + (role === 'mother' ? 'mother' : 'father')) + '">✕</button>';
  }
  // the chosen parents' photos (the picker keeps the path it found; else it is read once here)
  function seedCovers() {
    ['mother', 'father'].forEach(function (role) {
      var s = _seed[role]; if (!s) return;
      var img = document.querySelector('#page-contribute img[data-seed-cover="' + s.id + '"]'); if (!img) return;
      var put = function (p) { if (p) fillImg(img, p, 160); else { var ph = img.closest('.pl-ph'); if (ph) ph.classList.add('pl-ph--none'); } };
      if (s._cover !== undefined) { put(s._cover); return; }
      coversOf([s.id]).then(function (cv) {
        var l = cv[s.id] || [], pk = l.filter(function (z) { return z.id === s.cover_photo_id; })[0] || l[l.length - 1];
        s._cover = pk ? pk.path : ''; put(s._cover); ppDraw();
      }, function () { s._cover = ''; put(''); ppDraw(); });
    });
  }
  function seedPickHint() { return '<p class="form-hint">' + L('自分の株から選ぶと、実生の株のページと親株のページがつながります。名前を手で入れたときは、つながりません', 'Choose from your plants to link the seedling\'s plant page to the parent\'s. A name typed by hand is not linked.') + '</p>'; }
  function drawSeedPick() {
    var old = $('pl-seedpick'); if (old) old.remove();
    Array.prototype.forEach.call(document.querySelectorAll('#page-contribute .seedf-pick, #page-contribute .seedf-linked'), function (e) { e.remove(); });
    var box = $('seedling-formula-inputs');
    if (!box || !on() || !me()) { _seed = { mother: null, father: null }; return; }
    var ins = seedInputs(); if (ins.length < 2) return;
    // a name typed by hand that differs from the chosen plant's: written by hand, no link
    [['mother', ins[0]], ['father', ins[1]]].forEach(function (x) {
      if (x[1]._aoSeedWired) return; x[1]._aoSeedWired = true;
      x[1].addEventListener('input', function () { var s = _seed[x[0]]; if (s && x[1].value.trim() !== shown(s.cultivar_name)) { _seed[x[0]] = null; drawSeedPick(); } });
    });
    var w = document.createElement('div');
    w.id = 'pl-seedpick'; w.className = 'pl-seedpick';
    // the 株を追加 layout (seedLayout): 自分の株から選ぶ at the right of each field's label, a chosen parent under its
    // field, the one line under 交配式が不明. Its clicks are taken by #seedf-1
    var laid = $('seedf') && $('seedf').contains(box);
    if (laid) {
      [['mother', ins[0], L('母', 'Mother')], ['father', ins[1], L('父', 'Father')]].forEach(function (x) {
        var s = _seed[x[0]];
        if (s) {
          var on = document.createElement('span');
          on.className = 'pl-seedpick__on seedf-linked'; on.innerHTML = seedOnHtml(x[0], x[2], s);
          x[1].insertAdjacentElement('afterend', on);
          return;
        }
        var head = box.querySelector('[data-seed-slot="' + x[0] + '"]'); if (!head) return;
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'preg-link seedf-pick'; b.setAttribute('data-seed-pick', x[0]);
        b.setAttribute('aria-label', L(x[2] + 'を自分の株から選ぶ', 'Choose the ' + (x[0] === 'mother' ? 'mother' : 'father') + ' from your plants'));
        b.textContent = L('自分の株から選ぶ', 'Choose from your plants');
        head.appendChild(b);
      });
      w.innerHTML = seedPickHint();
      var unk = $('seedling-formula-unknown'), ul = unk && unk.closest('label');
      (ul && ul.parentNode === box.parentNode ? ul : box).insertAdjacentElement('afterend', w);
      seedCovers();
      ppDraw();
      return;
    }
    var slot = function (role, lab) {
      var s = _seed[role];
      return s ? '<span class="pl-seedpick__on">' + seedOnHtml(role, lab, s) + '</span>'
        : '<button type="button" class="btn btn--secondary btn--sm" data-seed-pick="' + role + '">' + L(lab + 'を自分の株から選ぶ', 'Choose the ' + (role === 'mother' ? 'mother' : 'father') + ' from your plants') + '</button>';
    };
    w.innerHTML = '<div class="pl-seedpick__row">' + slot('mother', L('母', 'Mother')) + slot('father', L('父', 'Father')) + '</div>'
      + seedPickHint();
    box.insertAdjacentElement('afterend', w);
    seedCovers();
    w.addEventListener('click', function (ev) {
      var p = ev.target.closest('[data-seed-pick]'); if (p) { seedPicker(p.getAttribute('data-seed-pick')); return; }
      var x = ev.target.closest('[data-seed-x]'); if (x) { _seed[x.getAttribute('data-seed-x')] = null; drawSeedPick(); }
    });
  }
  function seedPicker(role) {
    var d = $('pl-seed-picker');
    if (!d) { d = document.createElement('dialog'); d.id = 'pl-seed-picker'; d.className = 'dialog-clean sheet-dialog sheet-dialog--full pl-sheet'; d.setAttribute('aria-labelledby', 'pl-seed-title'); d.setAttribute('aria-modal', 'true'); document.body.appendChild(d); }
    d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="pl-seed-title" tabindex="-1">' + (role === 'mother' ? L('母（種子親）を選ぶ', 'Choose the mother') : L('父（花粉親）を選ぶ', 'Choose the father')) + '</h3><button type="button" class="record-sheet__close" data-sp="close" aria-label="' + L('閉じる', 'Close') + '">&times;</button></div>'
      + '<p class="form-label">' + L('あなたの株から選ぶ', 'Choose from your plants') + '</p><div id="pl-seed-own"><p class="text-muted">' + L('読み込み中…', 'Loading…') + '</p></div>';
    d.onclick = function (ev) {
      if (ev.target === d || ev.target.closest('[data-sp="close"]')) { d.close(); return; }
      var b = ev.target.closest('[data-sp-own]'); if (!b) return;
      var id = +b.getAttribute('data-sp-own'), q = (d._own || []).filter(function (z) { return z.id === id; })[0];
      if (!q) return;
      _seed[role] = q;
      var ins = seedInputs(); var inp = ins[role === 'mother' ? 0 : 1];
      if (inp) { inp.value = shown(q.cultivar_name); inp.dispatchEvent(new Event('change', { bubbles: true })); }
      var unk = $('seedling-formula-unknown'); if (unk && unk.checked) { unk.checked = false; unk.dispatchEvent(new Event('change', { bubbles: true })); }
      d.close(); drawSeedPick();
    };
    d.showModal();
    ownPlants().then(function (own) {
      d._own = own;
      var box = $('pl-seed-own'); if (!box) return;
      if (!own.length) { box.innerHTML = '<p class="text-muted">' + L('まだ自分の株がありません。先に親株を追加すると、ここから選べます', 'You have no plants yet. Add the parent first, then choose it here.') + '</p>'; return; }
      box.innerHTML = own.map(function (q) {
        return '<button type="button" class="pl-pick__row" data-sp-own="' + q.id + '"><span class="pl-pick__thumb pl-ph"><img alt="" data-plant-cover="' + q.id + '"></span><span class="pl-pick__text"><b>' + sci(q.cultivar_name) + '</b>' + (nickMark(q) ? '<small>' + nickMark(q) + '</small>' : '') + '</span></button>';
      }).join('');
      coversOf(own.map(function (q) { return q.id; })).then(function (cv) {
        own.forEach(function (q) { var l = cv[q.id] || [], pk = l.filter(function (z) { return z.id === q.cover_photo_id; })[0] || l[l.length - 1]; q._cover = pk ? pk.path : ''; var img = box.querySelector('img[data-plant-cover="' + q.id + '"]'); if (img && pk) fillImg(img, pk.path, 160); });
      });
    });
  }
  // forms-post.js, once the seedling's entry is saved: its plant page, linked to the chosen parents. Never rejects.
  function afterSeedling(entryId, name, isPrivate) {
    var m = _seed.mother, fa = _seed.father, c = sb();
    _seed = { mother: null, father: null };
    var old = $('pl-seedpick'); if (old) old.remove();
    Array.prototype.forEach.call(document.querySelectorAll('#page-contribute .seedf-linked'), function (e) { e.remove(); });
    ppDraw();
    if (!entryId || !c || !on() || (!m && !fa)) return Promise.resolve(null);
    return c.from('plants').insert({ cultivar_id: entryId, cultivar_name: shown(name), visibility: isPrivate ? 'private' : 'public', propagation: 'seed', source_hidden: true }).select('id').single().then(function (r) {
      if (r.error) { noteMissing(r.error); var lim = dayLimitText(r.error); if (lim) toast(lim, true); return null; }
      var id = r.data.id;
      return c.rpc('set_plant_links', { p_plant_id: id, p_from: null, p_mother: m ? m.id : null, p_father: fa ? fa.id : null }).then(function (lr) {
        var ok = !lr.error && !(lr.data && lr.data.success === false);
        toast(ok ? L('実生の株を追加し、親株とつなぎました', 'Added the seedling and linked its parents') : L('実生の株を追加しました。親株とのつながりは、株のページの「編集」からもう一度選べます', 'Added the seedling. Choose the parents again from its Edit.'), !ok,
          { action: { label: L('見る', 'View'), fn: function () { openPlant(id); } } });
        return id;
      }, function () { return id; });
    }, function () { return null; });
  }
  document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') setTimeout(drawSeedPick, 0); else _seed = { mother: null, father: null }; });
  document.addEventListener('ao:auth', function () { if ($('page-contribute') && !$('page-contribute').classList.contains('d-none') && $('page-contribute').offsetParent) drawSeedPick(); });

  // ======================================================================
  // 12-20 実生の投稿ページを「株を追加」（自分の株のシート）の形に（Fable 5.2 の設計、オーナー「おｋ」）: the new look only.
  // The page stays a page (its steps, Back, the draft and the checks belong to it); its fields are moved into
  // ① 交配式 ② 写真 ③ この実生について, never rebuilt (ids, names and listeners stay). Every move leaves a marker
  // (a comment) where the field was, and seedLayout(false) puts each one back, takes away what was added and gives
  // back the words and placeholders it changed: archive.js go() passes through here on every step and kind
  // ======================================================================
  var _sf = null;   // [[element, marker], ...] while the page is laid out
  function sfNode(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function sfMove(e, key) {
    if (!e || !e.parentNode) return e;
    var c = document.createComment('seedf:' + key);
    e.parentNode.insertBefore(c, e);
    _sf.push([e, c]);
    return e;
  }
  function sfText(e, t) {
    if (!e) return;
    if (!e.hasAttribute('data-seedf-t')) {
      e.setAttribute('data-seedf-t', '1'); e.setAttribute('data-t0', e.textContent);
      if (e.hasAttribute('data-i18n')) { e.setAttribute('data-i18n0', e.getAttribute('data-i18n')); e.removeAttribute('data-i18n'); }
    }
    e.textContent = t;
  }
  function sfPh(e, t) {
    if (!e) return;
    if (!e.hasAttribute('data-seedf-ph')) {
      e.setAttribute('data-seedf-ph', '1'); e.setAttribute('data-ph0', e.getAttribute('placeholder') || '');
      if (e.hasAttribute('data-i18n-placeholder')) { e.setAttribute('data-i18n-ph0', e.getAttribute('data-i18n-placeholder')); e.removeAttribute('data-i18n-placeholder'); }
    }
    e.setAttribute('placeholder', t);
  }
  function sfSeedling(p) { return ((p.querySelector('input[name="cultivar-type"]:checked') || {}).value) === 'seedling'; }
  function seedLayout(want) {
    var p = $('page-contribute');
    if (!p) return;
    if (!(want && on() && p.classList.contains('contribute--stepped') && sfSeedling(p))) { if (_sf) seedUndo(); return; }
    if (_sf && $('seedf')) { seedWhy(); return; }
    var nb = $('name-builder'), infoCard = nb && nb.closest('.card');
    var box = $('seedling-formula-inputs'), formula = box && box.closest('.form-group');
    var up = $('contribute-upload-area'), imgCard = up && up.closest('.card');
    var date = $('sf-sowing-date') && $('sf-sowing-date').closest('.form-group');
    var creator = $('creator-name-input') && $('creator-name-input').closest('.form-group');
    var words = $('sf-notes') && $('sf-notes').closest('.form-group');
    var pv = $('seedling-pv'), pph = $('parent-photos-section');
    var sources = $('sf-sources-label') && $('sf-sources-label').closest('.form-group');
    var unkBox = $('seedling-formula-unknown'), unk = unkBox && unkBox.closest('label');
    var genus = $('contribute-genus-select') && $('contribute-genus-select').closest('.form-group');
    var ins = box ? box.querySelectorAll('input[type="text"]') : [];
    if (!infoCard || !formula || !imgCard || !date || !creator || !words || !pv || !pph || !sources || !unk || ins.length < 2) return;
    _sf = [];

    var f = sfNode('div', 'seedf seedf-x'); f.id = 'seedf'; f.setAttribute('data-cstep', '2');
    f.innerHTML = '<p class="preg-lead" id="seedf-lead">' + L('母と父の名前だけで、実生の株を追加できます。写真はあとからでも足せます。', 'The mother and the father are all a seedling needs. Photos can come later.') + '</p>'
      + '<div class="preg-way" role="group" aria-label="' + L('何を追加するか', 'What to add') + '">'
      +   '<button type="button" class="preg-way__b" aria-pressed="false" id="seedf-way-plant">' + L('自分の株', 'My plant') + '<small>' + L('名前のある株', 'A named plant') + '</small></button>'
      +   '<button type="button" class="preg-way__b is-on" aria-pressed="true" id="seedf-way-seed">' + L('実生', 'Seedling') + '<small>' + L('自分で種をまいた株', 'Grown from your own seed') + '</small></button></div>'
      + '<section class="seedf-sec" id="seedf-1" aria-labelledby="seedf-h1"><h2 class="seedf-h" id="seedf-h1">' + L('① 交配式', '① The cross') + '</h2></section>'
      + '<section class="seedf-sec" id="seedf-2" aria-labelledby="seedf-h2"><h2 class="seedf-h" id="seedf-h2">' + L('② 写真（3 枚まで）', '② Photos (up to 3)') + '</h2></section>'
      + '<section class="seedf-sec" id="seedf-3" aria-labelledby="seedf-h3"><h2 class="seedf-h" id="seedf-h3">' + L('③ この実生について', '③ About this seedling') + '</h2>'
      +   '<div class="seedf-vis pl-quick" id="seedf-vis"><p class="seedf-vis__l" id="seedf-vis-l">' + L('見える範囲', 'Who can see it') + '</p></div>'
      +   '<details class="seedf-more" id="seedf-more"><summary>' + L('親株の写真・情報元リンクを足す（任意）', 'Add the parents\' photos or source links (optional)') + '</summary><div class="seedf-more__body" id="seedf-more-body"></div></details>'
      + '</section>';
    infoCard.insertAdjacentElement('afterend', f);
    // the genus: hidden while one genus is open (.cstep-one-genus); with more, its select sits under the switch
    if (genus) f.insertBefore(sfMove(genus, 'genus'), $('seedf-1'));

    // ① 交配式: 母 → × → 父 → 交配式が不明 → (the line about choosing from your plants) → 個体名・番号 → 名前
    var s1 = $('seedf-1'), h1 = $('seedf-h1');
    s1.appendChild(sfMove(formula, 'formula'));
    var th = formula.querySelector('.term-help');
    if (th) { sfMove(th, 'term'); h1.appendChild(document.createTextNode(' ')); h1.appendChild(th); }
    [[ins[0], 'mother', L('母（種子親）', 'Mother (seed parent)'), L('例: crystallinum', 'e.g. crystallinum')],
     [ins[1], 'father', L('父（花粉親）', 'Father (pollen parent)'), L('例: \'Dark Mama\'', 'e.g. \'Dark Mama\'')]].forEach(function (x) {
      // no id on the two fields: the draft keys them by their place in the box (forms-post.js keyOf), so the label
      // names them by aria-labelledby and a tap on it focuses the field
      var head = sfNode('div', 'seedf-slot__head seedf-x', '<label class="form-label" id="seedf-' + x[1] + '-l">' + x[2] + '</label>');
      head.setAttribute('data-seed-slot', x[1]);
      x[0].parentNode.insertBefore(head, x[0]);
      if (!x[0].hasAttribute('aria-labelledby')) { x[0].setAttribute('aria-labelledby', 'seedf-' + x[1] + '-l'); x[0].setAttribute('data-seedf-al', '1'); }
      sfPh(x[0], x[3]);
    });
    box.insertAdjacentElement('afterend', sfMove(unk, 'unknown'));
    s1.appendChild(sfMove(nb, 'name'));
    sfText(nb.querySelector('label[for="nb-seedlabel"]'), L('個体名・番号（任意）', 'Name or number (optional)'));
    var slRow = $('nb-seedlabel-row');
    if (slRow) { var lh = sfNode('p', 'form-hint seedf-x', L('同じ交配の株を見分ける名前です（例: HR1、#3）。\' \' は書かなくて大丈夫です', 'Tells plants of the same cross apart (e.g. HR1, #3). No need to type the \' \'.')); lh.id = 'seedf-label-hint'; slRow.appendChild(lh); }
    sfText(nb.querySelector('label[for="cultivar-name-input"]'), L('名前（交配式から自動で入ります）', 'Name (made from the cross)'));
    sfPh($('cultivar-name-input'), L('母と父を入れると、ここに名前が出ます', 'The name appears here once the mother and the father are in'));

    // ② 写真
    $('seedf-2').appendChild(sfMove(imgCard, 'photos'));
    sfText(up.querySelector('.upload-area__text'), L('＋ 写真を追加', '+ Add photos'));
    var ph = sfNode('p', 'form-hint seedf-photo-hint seedf-x', L('この実生の写真です。なくても追加できます。位置と日付は、追加のあとに合わせます', 'Photos of this seedling. It can be added without them; the framing and the date come after.'));
    ph.id = 'seedf-photo-hint'; up.insertAdjacentElement('afterend', ph);

    // ③ この実生について: 播種日 → 作出者 → ルーツ・メモ (examples under it) → 見える範囲 → the fold (parents' photos, links)
    var s3 = $('seedf-3'), vis = $('seedf-vis');
    s3.insertBefore(sfMove(date, 'date'), vis);
    s3.insertBefore(sfMove(creator, 'creator'), vis);
    s3.insertBefore(sfMove(words, 'words'), vis);
    sfText(date.querySelector('label'), L('播種日（任意）', 'Date sown (optional)'));
    sfText(creator.querySelector('label'), L('作出者（任意）', 'Breeder (optional)'));
    sfText(words.querySelector('label'), L('この実生のルーツ・メモ（任意）', 'Roots and notes (optional)'));
    sfPh($('sf-notes'), L('例: 2025 年の春に交配して、5 月に播いた', 'e.g. Crossed in spring 2025, sown in May'));
    var ex = words.querySelector('.origin-words__ex'); if (ex) words.appendChild(sfMove(ex, 'examples'));
    vis.appendChild(sfMove(pv, 'visibility'));
    var mb = $('seedf-more-body');
    mb.appendChild(sfMove(pph, 'parent-photos'));
    mb.appendChild(sfMove(sources, 'sources'));
    sfText(pph.querySelector(':scope > .form-label'), L('親株の写真（任意）', 'The parents\' photos (optional)'));
    Array.prototype.forEach.call(pph.querySelectorAll('.upload-area__text'), function (t, i) { sfText(t, i ? L('＋ 父株の写真', '+ Father\'s photo') : L('＋ 母株の写真', '+ Mother\'s photo')); });
    sfText($('sf-sources-label'), L('情報元リンク（任意）', 'Source links (optional)'));
    sfText(sources.querySelector('button'), L('＋ 追加', '+ Add'));
    // something already in it (a draft brought back): open
    if (pph.querySelector('img') || sources.querySelector('.source-list__item')) $('seedf-more').open = true;

    // the bar: what is still needed, one line; the check step: one line under the title
    var bar = $('cstep-bar');
    if (bar) { var why = sfNode('p', 'photo-sheet__why seedf-x'); why.id = 'seedf-why'; why.setAttribute('aria-live', 'polite'); bar.insertBefore(why, bar.firstChild); }
    var rv = $('cstep-review');
    if (rv) { var rl = sfNode('p', 'preg-lead seedf-review-lead seedf-x', L('この内容で追加します。直すところは「直す」から戻れます。', 'This will be added. Use Fix to go back to a field.')); rl.id = 'seedf-review-lead'; rl.setAttribute('data-cstep', '3'); rv.parentNode.insertBefore(rl, rv); }

    // 自分の株 on the switch: what is typed is kept as a draft, and the 株を追加 sheet opens over this page
    // (its やめる comes back here). 自分の株から選ぶ (each field's label) and ✕ under a chosen parent
    f.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t.closest('#seedf-way-plant')) {
        if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft();
        if (typeof window.aoOpenPlantForm === 'function' && window.aoOpenPhotoPick) window.aoOpenPlantForm();
        return;
      }
      var pk = t.closest('[data-seed-pick]'); if (pk) { seedPicker(pk.getAttribute('data-seed-pick')); return; }
      var x = t.closest('[data-seed-x]'); if (x) { _seed[x.getAttribute('data-seed-x')] = null; drawSeedPick(); return; }
      var lb = t.closest('.seedf-slot__head .form-label');
      if (lb) { var fi = box.querySelector('input[aria-labelledby="' + lb.id + '"]'); if (fi) fi.focus(); }
    });
    if (!p._seedfWired) {
      p._seedfWired = true;
      ['input', 'change'].forEach(function (k) { p.addEventListener(k, function () { if (_sf) setTimeout(seedWhy, 0); }); });
    }
    ppWire(pph);
    document.body.classList.add('seedf-on');
    p.classList.add('contribute--seedf');
    ppMark('mother'); ppMark('father');
    drawSeedPick();
    seedWhy();
  }
  function seedUndo() {
    var list = _sf || []; _sf = null;
    for (var i = list.length - 1; i >= 0; i--) {
      var e = list[i][0], c = list[i][1];
      if (c.parentNode) { c.parentNode.insertBefore(e, c); c.parentNode.removeChild(c); }
    }
    Array.prototype.forEach.call(document.querySelectorAll('.seedf-x, #page-contribute .seedf-pick, #page-contribute .seedf-linked'), function (e) { e.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-seedf-t]'), function (e) {
      e.textContent = e.getAttribute('data-t0') || '';
      if (e.hasAttribute('data-i18n0')) { e.setAttribute('data-i18n', e.getAttribute('data-i18n0')); e.removeAttribute('data-i18n0'); }
      e.removeAttribute('data-t0'); e.removeAttribute('data-seedf-t');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-seedf-ph]'), function (e) {
      e.setAttribute('placeholder', e.getAttribute('data-ph0') || '');
      if (e.hasAttribute('data-i18n-ph0')) { e.setAttribute('data-i18n-placeholder', e.getAttribute('data-i18n-ph0')); e.removeAttribute('data-i18n-ph0'); }
      e.removeAttribute('data-ph0'); e.removeAttribute('data-seedf-ph');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-seedf-al]'), function (e) { e.removeAttribute('aria-labelledby'); e.removeAttribute('data-seedf-al'); });
    var nx = $('cstep-next'); if (nx) nx.classList.remove('is-wait');
    var nm = $('cultivar-name-input'); if (nm) nm.classList.remove('is-filled');
    ppUnmark();
    document.body.classList.remove('seedf-on');
    var p = $('page-contribute'); if (p) p.classList.remove('contribute--seedf');
    drawSeedPick();
  }
  // the bar's one line and the main button's 「まだ」 look (it stays pressable: a press says which field is short)
  function seedWhy() {
    var p = $('page-contribute'); if (!p || !_sf || !$('seedf')) return;
    var last = p.getAttribute('data-cstep-now') === '3';
    var nm = $('cultivar-name-input'), why = $('seedf-why'), nx = $('cstep-next'), unk = $('seedling-formula-unknown');
    var empty = !nm || !nm.value.trim();
    if (why) why.textContent = last || !empty ? '' : unk && unk.checked ? L('「交配式が不明」のときは、個体名・番号を入れると進めます', 'With "Cross unknown", a name or number lets you go on') : L('母と父を入れると進めます', 'Enter the mother and the father to go on');
    if (nx) nx.classList.toggle('is-wait', !last && empty);
    if (nm) nm.classList.toggle('is-filled', !empty);
    ppNote();
  }

  // ======================================================================
  // 12-20 親株の写真（オーナー「親の写真追加とかの時も画像の表示範囲の編集ができるようにした方がいい気がするが、母が左、
  // 父が右の位置がずれるからそれもかんがえどころ」→ 案に「おｋ」）: the new look's 実生 form only.
  // - The two boxes stay where they are (母 left, 父 right). A tap on a chosen photo opens the plant photos' frame
  //   (forms.js aoMakeFramer) large in a sheet; 完了 puts the framed photo (3:4, black where the photo does not reach)
  //   in its place, やめる keeps what was there. The frame always starts from the photo as chosen (kept here), with
  //   the frame where it was left.
  // - A parent linked from your own plants: its box gives way to that plant's photo. On sending, that photo is copied
  //   as the record's parent photo only where it shows nobody anything new: a 自分だけ seedling (into your private
  //   folder), or a public plant's photo that is already a public 図鑑 photo. A plant-only photo (pv:) is not copied
  //   for a 公開 seedling: who else may see plant-only photos is not decided yet (handoff §7).
  // ======================================================================
  var _pp = { mother: null, father: null };   // role -> { orig: the File as chosen, framed: File|null, pos, url }
  function ppLab(role) { return role === 'mother' ? L('母株', 'Mother') : L('父株', 'Father'); }
  function ppCol(role) { var u = $(role + '-upload'); return u ? u.parentNode : null; }
  function ppImg(role) { var pv = $(role + '-preview'); return pv ? pv.querySelector('img.photo-preview__img') : null; }
  function ppForget(role) { var o = _pp[role]; if (o && o.url) { try { URL.revokeObjectURL(o.url); } catch (e) {} } _pp[role] = null; }
  function ppWire(pph) {
    if (!pph || pph._ppWired) return;
    pph._ppWired = true;
    // the photo as chosen (forms-post.js takes the same file after the same two checks)
    pph.addEventListener('change', function (ev) {
      var t = ev.target, role = t && t.id === 'mother-photo-input' ? 'mother' : t && t.id === 'father-photo-input' ? 'father' : '';
      var file = role && t.files && t.files[0];
      if (!file || !file.type || file.type.indexOf('image/') !== 0 || file.size > 20 * 1024 * 1024) return;
      ppForget(role);
      _pp[role] = { orig: file, framed: null, pos: null, url: '' };
    }, true);
    // a tap (or Enter / Space) on a chosen photo opens its frame, before forms-post.js would open the file picker
    var open = function (ev) {
      if (!_sf) return;
      // ✕ (forms-post.js takes the photo away): the same photo can be chosen again (its field kept the old value,
      // so choosing it again changed nothing)
      var rm = ev.type === 'click' && ev.target.closest && ev.target.closest('#mother-preview .parent-photo-remove, #father-preview .parent-photo-remove');
      if (rm) { var fi = $((rm.closest('#mother-preview') ? 'mother' : 'father') + '-photo-input'); if (fi) fi.value = ''; return; }
      var img = ev.target.closest && ev.target.closest('#mother-preview img.photo-preview__img, #father-preview img.photo-preview__img');
      if (!img) return;
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      var role = img.closest('#mother-preview') ? 'mother' : 'father';
      if (!_pp[role] || !_pp[role].orig || typeof window.aoMakeFramer !== 'function') return;
      ev.preventDefault(); ev.stopPropagation();
      ppEdit(role);
    };
    pph.addEventListener('click', open, true);
    pph.addEventListener('keydown', open, true);
    // forms-post.js draws the chosen photo (and takes it away on ✕): marked while laid out
    if (typeof MutationObserver === 'function') {
      ['mother', 'father'].forEach(function (role) {
        var pv = $(role + '-preview'); if (!pv) return;
        new MutationObserver(function () {
          if (!ppImg(role)) ppForget(role);
          if (_sf) ppMark(role);
        }).observe(pv, { childList: true });
      });
    }
  }
  function ppMark(role) {
    var img = ppImg(role), o = _pp[role];
    if (!img || !o || !o.orig) return;
    img.setAttribute('role', 'button'); img.setAttribute('tabindex', '0'); img.setAttribute('data-pp-mark', '1');
    img.setAttribute('aria-label', L(ppLab(role) + 'の写真の位置を合わせる', 'Frame the ' + (role === 'mother' ? 'mother' : 'father') + '\'s photo'));
    var hint = img.parentNode.querySelector('.photo-tap-hint');
    if (hint) {
      if (!hint.hasAttribute('data-pp-t0')) hint.setAttribute('data-pp-t0', hint.textContent);
      hint.textContent = L(ppLab(role) + '・タップで位置を合わせる', ppLab(role) + ' · tap to frame');
    }
    if (o.framed && o.url && img.getAttribute('src') !== o.url) img.src = o.url;
  }
  function ppUnmark() {
    ['mother', 'father'].forEach(function (role) {
      var col = ppCol(role); if (col) col.classList.remove('seedf-pp-on');
      var img = ppImg(role);
      if (img && img.hasAttribute('data-pp-mark')) { img.removeAttribute('role'); img.removeAttribute('tabindex'); img.removeAttribute('aria-label'); img.removeAttribute('data-pp-mark'); }
      var hint = img && img.parentNode.querySelector('.photo-tap-hint[data-pp-t0]');
      if (hint) { hint.textContent = hint.getAttribute('data-pp-t0'); hint.removeAttribute('data-pp-t0'); }
    });
  }
  // the frame, large, in a sheet: 完了 puts the framed photo in, やめる (✕, Esc) keeps what was there
  function ppEdit(role) {
    var o = _pp[role];
    if (!o || !o.orig || typeof window.aoMakeFramer !== 'function') return;
    var d = $('seedf-ppe');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'seedf-ppe'; d.className = 'dialog-clean sheet-dialog pl-sheet seedf-ppe';
      d.setAttribute('aria-labelledby', 'seedf-ppe-title'); d.setAttribute('aria-modal', 'true');
      document.body.appendChild(d);
      d.addEventListener('close', function () { d.innerHTML = ''; d.onclick = null; });
    }
    d.innerHTML = '<div class="record-sheet__head"><h3 class="dialog-title" id="seedf-ppe-title" tabindex="-1">' + L(ppLab(role) + 'の写真の位置', 'Frame the ' + (role === 'mother' ? 'mother' : 'father') + '\'s photo') + '</h3>'
      + '<button type="button" class="record-sheet__close" data-ppe="cancel" aria-label="' + L('やめる', 'Cancel') + '">&times;</button></div>'
      + '<p class="form-hint seedf-ppe__lead">' + L('指で動かし、2 本の指か「大きさ」で大きさを変えます。白い枠の中が保存されます（写真のない所は黒）', 'Move it with a finger; two fingers or the slider change its size. What is inside the white frame is saved (black where the photo does not reach).') + '</p>'
      + '<figure class="seedf-ppe__fig" id="seedf-ppe-fig"></figure>'
      + '<p class="seedf-ppe__other"><button type="button" class="preg-link" data-ppe="other">' + L('別の写真にする', 'Choose another photo') + '</button></p>'
      + '<div class="dialog-actions"><button type="button" class="btn btn--secondary btn--sm" data-ppe="cancel">' + L('やめる', 'Cancel') + '</button>'
      +   '<button type="button" class="btn btn--primary btn--sm" data-ppe="done">' + L('完了', 'Done') + '</button></div>';
    d.showModal();
    var st = window.aoMakeFramer($('seedf-ppe-fig'), o.orig);
    // the frame where it was left the last time (the photo itself is always the one chosen)
    if (o.pos) {
      var t0 = Date.now(), pos = o.pos;
      (function put() {
        if (!d.open || $('seedf-ppe-fig') === null) return;
        if (st.ready && st.W && st.draw) { var k = st.W / pos.W; st.s = pos.s * k; st.x = pos.x * k; st.y = pos.y * k; st.touched = true; st.draw(); return; }
        if (Date.now() - t0 < 4000) setTimeout(put, 50);
      })();
    }
    var busy = false;
    d.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-ppe]'); if (!b) return;
      var k = b.getAttribute('data-ppe');
      if (k === 'cancel') { d.close(); return; }
      if (k === 'other') {
        d.close();
        var inp = $(role + '-photo-input'); if (inp) { inp.value = ''; inp.click(); }
        return;
      }
      if (k !== 'done' || busy) return;
      busy = true; b.disabled = true;
      Promise.resolve(window.aoExportFramed ? window.aoExportFramed(st, o.orig) : o.orig).then(function (f) {
        // a photo chosen meanwhile, or the frame never ready: nothing changes
        if (_pp[role] === o && f && f !== o.orig) {
          o.framed = f; o.pos = { s: st.s, x: st.x, y: st.y, W: st.W };
          if (o.url) { try { URL.revokeObjectURL(o.url); } catch (e) {} }
          o.url = URL.createObjectURL(f);
          var img = ppImg(role); if (img) img.src = o.url;
        }
        if (d.open) d.close();
      });
    };
  }
  // a parent linked from your own plants: its box gives way to that plant's photo (no photo: the box stays)
  function ppDraw() {
    ['mother', 'father'].forEach(function (role) {
      var col = ppCol(role); if (!col) return;
      var old = col.querySelector('.seedf-pp-linked'); if (old) old.remove();
      var s = _sf ? _seed[role] : null, on = !!(s && s._cover);
      col.classList.toggle('seedf-pp-on', on);
      if (!on) return;
      var b = sfNode('div', 'seedf-pp-linked seedf-x');
      b.setAttribute('data-pp-linked', role);
      b.innerHTML = '<span class="pl-ph seedf-pp-linked__img"><img alt="' + esc(L(ppLab(role) + '（つないだ株）の写真', 'The ' + (role === 'mother' ? 'mother' : 'father') + ' (linked plant)')) + '"></span>'
        + '<p class="seedf-pp-linked__t">' + L(ppLab(role) + '・つないだ株の写真', ppLab(role) + ' · the linked plant\'s photo') + '</p>'
        + '<p class="seedf-pp-linked__n" data-pp-note="' + role + '"></p>';
      col.insertBefore(b, $(role + '-upload'));
      fillImg(b.querySelector('img'), s._cover, 320);
    });
    ppNote();
  }
  function ppPrivate() { var cb = $('seedling-private'); return !!(cb && cb.checked); }
  // copied as the record's parent photo? (see above: nothing is shown that was not already)
  function ppSaveOk(role, priv) {
    var s = _seed[role];
    if (!s || !s._cover) return false;
    return !!priv || (!/^pv:/.test(s._cover) && s.visibility === 'public');
  }
  function ppNote() {
    var priv = ppPrivate();
    Array.prototype.forEach.call(document.querySelectorAll('#page-contribute [data-pp-note]'), function (n) {
      n.textContent = ppSaveOk(n.getAttribute('data-pp-note'), priv)
        ? L('この実生の記録にも、親株の写真として入ります', 'Also saved as this record\'s parent photo')
        : L('株のページだけの写真なので、公開の記録には入れません', 'A photo of the plant page only: not put on the public record');
    });
  }
  function ppDownload(path) {
    var c = sb();
    if (!c || !path) return Promise.resolve(null);
    var pv = /^pv:/.test(path);
    return c.storage.from(pv ? 'private-images' : 'gallery-images').download(pv ? path.slice(3) : path).then(function (r) {
      var b = r && !r.error && r.data;
      if (!b) return null;
      // compressImage names its output after the file's name: a File, not a bare Blob
      var type = b.type || 'image/jpeg', name = 'parent.' + (type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg');
      try { return new File([b], name, { type: type }); } catch (e) { try { b.name = name; } catch (e2) {} return b; }
    }, function () { return null; });
  }
  // forms-post.js, sending a new seedling: is a linked parent's photo to go up?
  function ppAny() { return !!_sf && ['mother', 'father'].some(function (r) { return !!(_seed[r] && _seed[r]._cover); }); }
  // forms-post.js, for each parent: undefined = send the photo chosen by hand as it is; else a promise of what to send
  // instead (null = nothing). Never rejects.
  function ppPhoto(role, file, priv) {
    if (!_sf) return undefined;
    var s = _seed[role];
    if (s && s._cover) return ppSaveOk(role, priv) ? ppDownload(s._cover) : Promise.resolve(null);
    var o = _pp[role];
    if (file && o && o.orig === file && o.framed) return Promise.resolve(o.framed);
    return undefined;
  }
  // leaving the form puts every field back (the other pages never see the layout)
  document.addEventListener('ao:page', function (e) { if (e.detail !== 'contribute' && _sf) seedUndo(); });
  // 運営として投稿 came on (the sign-in is known late): the form goes back to its old layout where it is
  document.addEventListener('ao:auth', function () { setTimeout(function () { if (_sf && !on() && window.aoCstep && window.aoCstep.refresh) window.aoCstep.refresh(); }, 0); });

  window.aoSeedParents = { any: ppAny, photo: ppPhoto };
  window.aoPlants = {
    afterSeedling: afterSeedling,
    seedLayout: seedLayout,
    seedWhy: seedWhy,
    drawSeedPick: drawSeedPick,
    prepareSheet: prepareSheet,
    sheetChoice: sheetChoice,
    takeSheet: takeSheet,
    clearSheet: clearSheet,
    // 編集 in the same sheet (plant-register.js open({ edit }), forms.js 保存する / やめる)
    prepareEdit: prepareEdit,
    saveEdit: saveForm,
    editDirty: editDirty,
    sheetPhotos: sheetPhotos,
    drawEntrySection: drawEntrySection,
    drawProfileSection: drawProfileSection,
    drawMineSection: drawMineSection,
    // plant-register.js: own plants' covers, and whether the plant tables are there
    photoSrc: photoSrc,
    isMissing: isMissing,
    // plant-register.js: whether a plant can have no 図鑑 name yet (the 実生 entrance; SQL 20261220120000)
    seedCol: seedCol,
    // plant-register.js (plan B): 自分の実生's 母・父, and 「こう登録します」 redrawn
    mountSeedParents: mountSeedParents,
    seedParentsReset: seedParentsReset,
    seedFormula: seedFormula,
    seedFormulaAlt: seedFormulaAlt,
    seedToggleF1: seedToggleF1,
    seedWays: seedWays,
    seedSetWay: seedSetWay,
    seedOwnOf: seedOwnOf,
    seedHasMother: seedHasMother,
    seedHas: seedHas,
    seedPickMother: seedPickMother,
    seedPickFather: function (name) { seedPickParent('father', name); },
    syncFinal: function () { syncPreview(); },
    originGate: originGate,
    mountTag: mountTag,
    drawMineSample: drawMineSample,
    parkTag: parkTag,
    drawFeedSection: drawFeedSection,
    drawWishSection: drawWishSection,
    // for the tests
    _agoText: agoText,
    _feedActText: feedActText,
    _ymText: ymText,
    _isMissing: isMissing,
    _cleanMark: cleanMark, _seedyMark: seedyMark, _wayText: wayText, _fullName: fullName, _splitWay: splitWay, _crossMark: crossMark, _nickMark: nickMark, _cloneOk: cloneOk,
    // the one plant form (12-21)
    _ymOf: ymOf, _originWanted: originWanted, _dateLabel: dateLabel, _sinceText: sinceText, _editRow: editRow,
    _plantName: plantName,
    _isSeedPlant: isSeedPlant, _feedCardsHtml: feedCardsHtml,
    _sdlSet: function (m, fa, way) { _sdl = { mother: m, father: fa }; _sdlWay = way || ''; },
    _seedWays: seedWays,
    _seedFormulaAlt: seedFormulaAlt,
    _seedFormula: seedFormula
  };
  // a sign-in or sign-out redraws what depends on it
  document.addEventListener('ao:auth', function () {
    if (_wish && (!me() || _wish.uid !== me().id)) _wish = null;
    var cp = $('page-cultivar');
    if (_entryName && cp && cp.classList.contains('active')) drawEntrySection(_entryName);
    if (_current) refreshIfShown(_current);
  });
  // this file comes after the page: a 実生 form already on screen is laid out now (archive.js go() does it from here on)
  (function () {
    var p = $('page-contribute');
    if (p && p.classList.contains('active') && p.classList.contains('contribute--stepped') && window.aoCstep && window.aoCstep.refresh) window.aoCstep.refresh();
  })();

  // 12-21 (Yuta さん): the sheet's buttons sit at its end (scrolled to), not stuck over its foot — the stuck band
  // sometimes cut 「この内容で追加」 on iPhone, and nothing said that the sheet went on. While more of the sheet is
  // below, 「下に続きます ↓」 shows at its foot; a tap goes to the end, where the buttons are.
  (function () {
    var IDS = ['photo-sheet'];
    function wire(d) {
      if (!d || d._aoCue) return;
      d._aoCue = true;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'ao-more-cue'; b.hidden = true;
      b.textContent = L('下に続きます ↓', 'More below ↓');
      b.addEventListener('click', function () { try { d.scrollTo({ top: d.scrollHeight, behavior: 'smooth' }); } catch (e) { d.scrollTop = d.scrollHeight; } });
      d.appendChild(b);
      var raf = 0;
      function look() {
        raf = 0;
        b.textContent = L('下に続きます ↓', 'More below ↓');
        b.hidden = !d.open || d.scrollHeight - d.scrollTop - d.clientHeight < 40;
      }
      function soon() { if (!raf) raf = requestAnimationFrame(look); }
      d.addEventListener('scroll', soon, { passive: true });
      window.addEventListener('resize', soon);
      try { new MutationObserver(soon).observe(d, { attributes: true, attributeFilter: ['open', 'class'], childList: true, subtree: true }); } catch (e) {}
      soon();
    }
    function all() { IDS.forEach(function (id) { wire(document.getElementById(id)); }); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
    // (the photo sheet is in the page; this stays for a sheet that is made later)
    document.addEventListener('click', function () { setTimeout(all, 0); }, true);
  })();
})();
