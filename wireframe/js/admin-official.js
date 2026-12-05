/* Admin: 運営として載せる (2026-12-05, Yuta: 「運営が載せる時はadminから載せる仕組みに」「adminで専用で作る」,
   「今の普通のページの写真追加時のやつは廃止です。運営はadminからできるように」).
   One page for everything the team (運営) puts up for someone else, with their permission:
     新しく投稿 a new entry, through the site's own posting form in a frame (official-post.js): the 提供者 entered
              there stands where the poster's name stands (records, photos, the entry's foot). 12-05.
     写真     a photo someone took. The site shows 「写真: 撮影した人 @Instagram · 許可を得て掲載 [運営]」 under it.
     由来の説 a story an owner told. It becomes one record (説) like anyone's, and the site shows
              「話してくれた人: 名前 @Instagram · 許可を得て掲載 [運営]」 where a writer's name stands.
   Either way the permission (who, when, how, what they allowed, a picture of the exchange) is kept in
   photo_permissions and listed under 許可の記録, where 「外してほしいと言われた」 takes it down.
   Neither shows on the admin's (はれ's) profile. The SQL is supabase/migrations/20261205120000_official_photos.sql
   and 20261205130000_official_origins.sql.
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, allImageRows, entryUrl. */
(function () {
  'use strict';
  var FRAME_W = 1500, FRAME_H = 2000;   // the site's photo frame, 3 wide to 4 tall (forms.js makeFramer)
  var MAX_PHOTOS = 3;
  var state = { kind: 'post', entry: null, photos: [] };   // photos: [{ file, img, fit: 'cover' | 'contain' }]

  function $(id) { return document.getElementById(id); }
  function esc(s) { return escapeHtml(s == null ? '' : String(s)); }
  function todayJst() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function siteUrl(path) { return 'https://aroidorigins.com/' + String(path || '').replace(/^\/+/, ''); }
  // an Instagram name from what was typed: @, spaces and a pasted profile address are fine ('' when it is not one)
  function igName(v) {
    v = String(v || '').trim().replace(/^[@＠\s]+/, '');
    var m = v.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/([^\/?#\s]+)/i);
    if (m) v = m[1];
    v = v.replace(/\/+$/, '');
    return /^[A-Za-z0-9._]{1,30}$/.test(v) ? v : '';
  }
  // '' when empty, the address when it is a web address, null when it is not one (the photo sheet's rule)
  function webLink(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[\/?#]|$)/i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    return v.length <= 500 && /^https?:\/\/[^\s<>"]+$/i.test(v) ? v : null;
  }

  // ---------- the plant ----------
  function postable(c) { return c && c.type !== 'seedling' && !/ \[Seedling\]$/.test(c.cultivar_name || '') && !c.is_private; }
  function fillNames() {
    var dl = $('op-names');
    if (!dl || typeof allCultivars === 'undefined') return;
    dl.innerHTML = allCultivars.filter(postable).map(function (c) { return '<option value="' + esc(c.cultivar_name) + '">'; }).join('');
  }
  function pickEntry() {
    var v = ($('op-name').value || '').trim();
    var c = (typeof allCultivars !== 'undefined' ? allCultivars : []).find(function (x) { return x.cultivar_name === v; }) || null;
    var hint = $('op-name-hint');
    state.entry = c && postable(c) ? c : null;
    if (!v) hint.textContent = '';
    else if (c && !postable(c)) hint.textContent = '実生と非公開の記録には、運営としては載せられません。';
    else if (!c) hint.textContent = '一覧にない名前です。一覧から選んでください。';
    else {
      var kinds = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', unknown: '不明' };
      var n = (c.origins || []).filter(function (o) { return o && !o._type; }).length;
      hint.innerHTML = esc(kinds[c.type] || c.type || '') + ' · 由来の記録 ' + n + ' 件 · <a href="' + esc(siteUrl(entryUrl(c.cultivar_name))) + '" target="_blank" rel="noopener">サイトで開く</a>';
    }
    var kindRow = $('op-specimen-row');
    if (kindRow) kindRow.classList.toggle('d-none', !(state.entry && (state.entry.type === 'clone' || state.entry.type === 'hybrid')));
    preview();
  }

  // ---------- what to put up ----------
  function setKind(k) {
    state.kind = k === 'origin' ? 'origin' : k === 'photo' ? 'photo' : 'post';
    document.querySelectorAll('[data-op-kind]').forEach(function (b) {
      var on = b.getAttribute('data-op-kind') === state.kind;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-op-only]').forEach(function (el) { el.classList.toggle('d-none', el.getAttribute('data-op-only').split(' ').indexOf(state.kind) === -1); });
    if (state.kind === 'post') { openPostFrame(false); return; }
    var who = state.kind === 'photo' ? '撮影した人' : '話してくれた人';
    $('op-who-label').textContent = who + 'の名前';
    $('op-ig-label').textContent = who + 'の Instagram（任意）';
    $('op-send').textContent = state.kind === 'photo' ? '写真を運営として載せる' : '由来の説を運営として載せる';
    preview();
  }

  // ---------- 新しく投稿: the site's own posting form, in a phone-wide frame (official-post.js adds 提供者) ----------
  // 12-05, Yuta: 「adminで同じような仕組みの投稿+写真提供者を入力する欄があるようにして。そこに入力したのが投稿者代わりになるように」
  function openPostFrame(again) {
    var fr = $('op-post-frame');
    if (!fr) return;
    if (fr.getAttribute('src') && !again) return;
    // /contribute has no file of its own: the site's 404 page hands it to the app (as for any visitor)
    fr.setAttribute('src', new URL('contribute', location.href).href);
  }

  // ---------- photos, framed 3:4 as the site shows them ----------
  function addFiles(list) {
    var files = Array.prototype.filter.call(list || [], function (f) { return /^image\/(jpeg|png|webp)$/.test(f.type); });
    var room = MAX_PHOTOS - state.photos.length;
    if (files.length > room) toast('一度に載せられるのは ' + MAX_PHOTOS + ' 枚までです');
    files.slice(0, Math.max(0, room)).forEach(function (f) {
      var p = { file: f, img: new Image(), fit: 'cover' };
      p.img.onload = function () { drawPlates(); };
      p.img.src = URL.createObjectURL(f);
      state.photos.push(p);
    });
    drawPlates();
  }
  function drawFrame(p, canvas) {
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    var iw = p.img.naturalWidth, ih = p.img.naturalHeight;
    if (!iw || !ih) return;
    var s = p.fit === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(p.img, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
  }
  function drawPlates() {
    var box = $('op-plates');
    box.innerHTML = '';
    state.photos.forEach(function (p, i) {
      var fig = document.createElement('figure');
      fig.className = 'op-plate';
      var c = document.createElement('canvas'); c.width = 300; c.height = 400;
      drawFrame(p, c);
      fig.appendChild(c);
      var tools = document.createElement('div');
      tools.className = 'op-plate__tools';
      tools.innerHTML = '<button type="button" data-op-fit="cover" data-i="' + i + '" class="' + (p.fit === 'cover' ? 'on' : '') + '">枠いっぱい</button>'
        + '<button type="button" data-op-fit="contain" data-i="' + i + '" class="' + (p.fit === 'contain' ? 'on' : '') + '">全体を入れる</button>'
        + '<button type="button" data-op-drop="' + i + '" class="op-plate__drop" aria-label="この写真を外す">×</button>';
      fig.appendChild(tools);
      box.appendChild(fig);
    });
    $('op-photo-count').textContent = state.photos.length ? state.photos.length + ' / ' + MAX_PHOTOS + ' 枚' : '';
    $('op-date-row').classList.toggle('d-none', state.photos.length > 1);
  }
  function framedBlob(p) {
    return new Promise(function (resolve, reject) {
      var c = document.createElement('canvas'); c.width = FRAME_W; c.height = FRAME_H;
      drawFrame(p, c);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('写真を書き出せませんでした')); }, 'image/jpeg', 0.92);
    });
  }

  // ---------- what the site will show ----------
  function preview() {
    var box = $('op-preview');
    if (!box) return;
    var name = ($('op-who').value || '').trim(), ig = igName($('op-ig').value);
    var who = state.kind === 'photo' ? '写真:' : '話してくれた人:';
    var line = '<span class="op-pv-label">' + who + '</span> ' + (name ? esc(name) : '<span class="op-pv-empty">（名前）</span>')
      + (ig ? ' <span class="op-pv-ig">@' + esc(ig) + '</span>' : '')
      + ' · 許可を得て掲載 <span class="op-pv-mark">運営</span>';
    var body = '';
    if (state.kind === 'origin') {
      var t = ($('op-body').value || '').trim();
      body = '<p class="op-pv-body">' + (t ? esc(t.length > 160 ? t.slice(0, 160) + '…' : t) : '<span class="op-pv-empty">（聞いた話）</span>') + '</p>';
      line = '<span class="op-pv-rank">記録</span> ' + line;
    }
    box.innerHTML = '<div class="op-pv op-pv--' + state.kind + '">' + (state.kind === 'origin' ? line + body : line) + '</div>';
  }

  // ---------- the permission picture: the admin's own private folder ----------
  async function uploadEvidence() {
    var inp = $('op-evidence'), f = inp && inp.files && inp.files[0];
    if (!f || !/^image\//.test(f.type)) return null;
    var uid = window._adminUser && window._adminUser.id;
    if (!uid) return null;
    var c = await compressImage(f);
    var path = uid + '/permissions/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';
    var r = await sb.storage.from('private-images').upload(path, c, { contentType: 'image/jpeg', upsert: false });
    if (r.error) throw new Error('やり取りの画像を保存できませんでした: ' + r.error.message);
    return 'pv:' + path;
  }

  function permissionFields() {
    return {
      who: ($('op-who').value || '').trim().slice(0, 80),
      igRaw: ($('op-ig').value || '').trim(),
      ig: igName($('op-ig').value),
      granted_on: $('op-granted-on').value || null,
      granted_via: $('op-granted-via').value || null,
      scope: ($('op-scope').value || '').trim().slice(0, 500) || null
    };
  }

  async function sendPhotos(btn, e, pf) {
    var note = ($('op-caption').value || '').trim().slice(0, 120);
    var link = webLink($('op-link').value);
    if (link === null) { toast('関連リンクは https:// で始まるアドレスを入れてください'); $('op-link').focus(); return; }
    var date = state.photos.length === 1 ? $('op-date').value : '';
    var caption = [date ? '撮影 ' + date.replace(/-/g, '.') : '', note].filter(Boolean).join(' · ');
    var kindIn = document.querySelector('#op-specimen-row:not(.d-none) select');
    var kind = kindIn ? kindIn.value : 'unknown';
    if (!confirm('「' + e.cultivar_name + '」に写真 ' + state.photos.length + ' 枚を、運営として載せます。\n写真: ' + pf.who + (pf.ig ? ' @' + pf.ig : '') + ' · 許可を得て掲載 運営')) return;
    btn.disabled = true; btn.textContent = '載せています…';
    try {
      var evidence = await uploadEvidence();
      // in front of the plant's photos, in the order they were picked (the photo sheet does the same)
      var first = await sb.from('cultivar_images').select('display_order').eq('cultivar_name', e.cultivar_name).order('display_order', { ascending: true }).limit(1);
      var m = first && !first.error && first.data && first.data[0] ? Number(first.data[0].display_order) : NaN;
      var base = (isFinite(m) ? m - 1 : 0) - (state.photos.length - 1);
      var safeName = e.cultivar_name.replace(/[^a-zA-Z0-9_' -]/g, '_');
      var done = 0, permMissed = 0;
      for (var i = 0; i < state.photos.length; i++) {
        var blob = await framedBlob(state.photos[i]);
        var path = safeName + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';
        var up = await sb.storage.from('gallery-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw new Error((done ? done + ' 枚は載りました。' : '') + '写真を送れませんでした: ' + up.error.message);
        var row = { cultivar_name: e.cultivar_name, storage_path: path, user_id: window._adminUser.id, display_order: base + i,
          credit: pf.who, as_official: true };
        if (pf.ig) row.credit_instagram = pf.ig;
        if (caption) row.caption = caption;
        if (link) row.link_url = link;
        if (kind && kind !== 'unknown') row.specimen_kind = kind;
        var ins = await sb.from('cultivar_images').insert(row).select().single();
        if (ins.error) {
          await sb.storage.from('gallery-images').remove([path]);
          throw new Error((done ? done + ' 枚は載りました。' : '') + '写真を記録できませんでした: ' + ins.error.message);
        }
        done++;
        if (typeof allImageRows !== 'undefined') allImageRows.unshift(ins.data);
        var pr = await sb.from('photo_permissions').insert({
          kind: 'photo', image_id: ins.data.id, cultivar_name: ins.data.cultivar_name, storage_path: ins.data.storage_path,
          photographer: pf.who, photographer_instagram: pf.ig || null, granted_on: pf.granted_on, granted_via: pf.granted_via,
          scope: pf.scope, evidence_path: evidence
        });
        if (pr.error) permMissed++;
      }
      done1('写真 ' + done + ' 枚を運営として載せました', e, permMissed ? '許可の記録を ' + permMissed + ' 件残せませんでした。SQL（20261205130000_official_origins.sql）を実行したか確かめてください。' : '');
    } catch (err) {
      toast(err.message || String(err));
      $('op-result').innerHTML = '<p class="op-result op-result--err">' + esc(err.message || String(err)) + '</p>';
    } finally {
      btn.disabled = false; setKind(state.kind);
    }
  }

  async function sendOrigin(btn, e, pf) {
    var body = ($('op-body').value || '').trim();
    if (!body) { toast('聞いた話を入れてください'); $('op-body').focus(); return; }
    if (body.length > 4000) { toast('4000 字までです（いま ' + body.length + ' 字）'); return; }
    if (!confirm('「' + e.cultivar_name + '」に由来の説を 1 件、運営として載せます。\n話してくれた人: ' + pf.who + (pf.ig ? ' @' + pf.ig : '') + ' · 許可を得て掲載 運営')) return;
    btn.disabled = true; btn.textContent = '載せています…';
    try {
      var evidence = await uploadEvidence();
      var r = await sb.rpc('append_official_origin', {
        p_cultivar_name: e.cultivar_name, p_body: body, p_teller: pf.who, p_teller_instagram: pf.ig || null,
        p_granted_on: pf.granted_on, p_granted_via: pf.granted_via, p_scope: pf.scope, p_evidence_path: evidence
      });
      if (r.error) throw new Error(/append_official_origin/.test(r.error.message) ? 'まだ SQL（20261205130000_official_origins.sql）が実行されていません' : r.error.message);
      if (!r.data || r.data.success === false) {
        var msg = { 'Origin limit reached for this cultivar': 'この名前の記録は 50 件に達しています', 'Not for seedlings': '実生には載せられません', 'Cultivar not found': '名前が見つかりません' }[r.data && r.data.error] || (r.data && r.data.error) || '載せられませんでした';
        throw new Error(msg);
      }
      // the entry's records as they are now (the list, the entry page and the counts read allCultivars)
      var fresh = await sb.from('cultivars').select('*').eq('id', e.id).maybeSingle();
      if (fresh.data) { var i = allCultivars.findIndex(function (x) { return x.id === e.id; }); if (i >= 0) allCultivars[i] = fresh.data; }
      done1('由来の説を運営として載せました', e, '');
    } catch (err) {
      toast(err.message || String(err));
      $('op-result').innerHTML = '<p class="op-result op-result--err">' + esc(err.message || String(err)) + '</p>';
    } finally {
      btn.disabled = false; setKind(state.kind);
    }
  }

  function done1(msg, e, warn) {
    toast(msg);
    $('op-result').innerHTML = '<p class="op-result">' + esc(msg) + '。<a href="' + esc(siteUrl(entryUrl(e.cultivar_name))) + '" target="_blank" rel="noopener">サイトで見る</a>'
      + ' · <a href="#" data-goto="photo-permissions">許可の記録</a></p>' + (warn ? '<p class="op-result op-result--err">' + esc(warn) + '</p>' : '');
    // the same plant and the same person often come together, so those stay; the rest starts over
    state.photos.forEach(function (p) { try { URL.revokeObjectURL(p.img.src); } catch (x) {} });
    state.photos = [];
    ['op-caption', 'op-link', 'op-date', 'op-body', 'op-files', 'op-evidence'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    drawPlates(); pickEntry();
  }

  async function send(btn) {
    var e = state.entry;
    if (!e) { toast('株の名前を一覧から選んでください'); $('op-name').focus(); return; }
    var pf = permissionFields();
    if (!pf.who) { toast((state.kind === 'photo' ? '撮影した人' : '話してくれた人') + 'の名前を入れてください'); $('op-who').focus(); return; }
    if (pf.igRaw && !pf.ig) { toast('Instagram のユーザー名を確かめてください（英数字・ . ・ _ ）'); $('op-ig').focus(); return; }
    $('op-result').innerHTML = '';
    if (state.kind === 'photo') {
      if (!state.photos.length) { toast('写真を選んでください'); return; }
      return sendPhotos(btn, e, pf);
    }
    return sendOrigin(btn, e, pf);
  }

  // ---------- wiring ----------
  function load() {
    fillNames();
    var g = $('op-granted-on'); if (g && !g.value) g.value = todayJst();
    pickEntry();
    setKind(state.kind);
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t.closest || !t.closest('#sec-official-post')) return;
    var k = t.closest('[data-op-kind]'); if (k) { setKind(k.getAttribute('data-op-kind')); return; }
    var f = t.closest('[data-op-fit]');
    if (f) { var p = state.photos[+f.getAttribute('data-i')]; if (p) { p.fit = f.getAttribute('data-op-fit'); drawPlates(); } return; }
    var d = t.closest('[data-op-drop]');
    if (d) { var q = state.photos.splice(+d.getAttribute('data-op-drop'), 1)[0]; if (q) { try { URL.revokeObjectURL(q.img.src); } catch (x) {} } drawPlates(); return; }
    if (t.closest('#op-send')) { send(t.closest('#op-send')); return; }
    if (t.closest('#op-post-reload')) { var fr = $('op-post-frame'); if (fr) { fr.removeAttribute('src'); openPostFrame(true); } }
  });
  document.addEventListener('input', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'op-name') pickEntry();
    if (id === 'op-ig') { var v = ev.target.value, nv = v.replace(/^[\s@＠]+/, ''); if (nv !== v) ev.target.value = nv; }
    if (id === 'op-who' || id === 'op-ig' || id === 'op-body') preview();
    if (id === 'op-body') { var n = $('op-body-count'); if (n) n.textContent = ev.target.value.trim().length + ' / 4000'; }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target && ev.target.id === 'op-files') { addFiles(ev.target.files); ev.target.value = ''; }
    if (ev.target && ev.target.id === 'op-name') pickEntry();
  });

  window.loadOfficialPost = load;
  window._opState = state;   // for the checks
})();
