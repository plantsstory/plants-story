/* 運営として投稿する (2026-12-05, Yuta: 「adminで同じような仕組みの投稿+写真提供者を入力する欄があるようにして。
   そこに入力したのが投稿者代わりになるように」).
   The admin screen 「運営として載せる → 新しく投稿」 opens the site's own posting form (/contribute) in a frame. In that
   frame, or in a tab opened with ?as=official, and only for an admin, the form gets one more card: 提供者 (the person
   whose plant, photos or knowledge it is, with their permission). Whatever is entered there stands where the poster's
   name stands:
     - the post's records:  author {official, role:'provider', teller, teller_instagram, posted_by} → 「投稿 名前 @IG · 許可を得て掲載 運営」
     - its photos:          as_official + credit + credit_instagram → 「写真: 名前 @IG · 許可を得て掲載 運営」
     - the entry's foot:    「投稿 名前 @IG · 許可を得て掲載 運営」 (get_official_poster)
     - はれ's profile:      the entry is tagged official_post and not listed
   The permission is kept in photo_permissions (kind 'post', and kind 'photo' rows linked to it by post_id), listed under
   管理画面 → 許可の記録, where 「外してほしいと言われた」 takes it down. SQL: supabase/migrations/20261205140000_official_posts.sql.
   Everything else is the normal form: the same steps, tiles, checks and photo sheet. */
(function () {
  'use strict';
  var KEY = 'ao-as-official';
  var embedded = false;
  try { embedded = !!(window.frameElement && window.frameElement.id === 'op-post-frame'); } catch (e) {}
  // ?as=official survives the 404 → /?spa_path=… hop as an encoded part of spa_path
  var asked = false;
  try { asked = /(?:[?&]|%3F|%26)as(?:=|%3D)official\b/i.test(location.search); } catch (e) {}
  try { if (asked) sessionStorage.setItem(KEY, '1'); } catch (e) {}
  var tabOn = false;
  try { tabOn = sessionStorage.getItem(KEY) === '1'; } catch (e) {}
  if (!embedded && !tabOn) { window.aoOfficial = { on: function () { return false; }, photoExtra: function (x) { return x; }, photoSaved: function () {} }; return; }

  // the look (and the card) only for a signed-in admin: anyone else who opens ?as=official sees the plain form
  var root = document.documentElement;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isAdmin() { var u = window._currentUser; return !!(u && u.app_metadata && u.app_metadata.role === 'admin'); }
  function on() { return isAdmin(); }
  function todayJst() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function sb() { return window._supabaseClient || (typeof getSupabase === 'function' ? getSupabase() : null); }
  function igName(v) {
    v = String(v || '').trim().replace(/^[@＠\s]+/, '');
    var m = v.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/([^\/?#\s]+)/i);
    if (m) v = m[1];
    v = v.replace(/\/+$/, '');
    return /^[A-Za-z0-9._]{1,30}$/.test(v) ? v : '';
  }

  // ---------- look: the frame shows the form only; the mark says whose post it is ----------
  var css = document.createElement('style');
  css.textContent = [
    'html.ao-embed .site-header, html.ao-embed .appbar, html.ao-embed .site-footer, html.ao-embed footer, html.ao-embed .bottom-nav, html.ao-embed #ao-install, html.ao-embed .cookie-banner { display: none !important; }',
    'html.ao-embed body { padding-top: 0 !important; }',
    '.aop-banner[hidden], .aop-card[hidden] { display: none !important; }',
    'html.ao-official #page-contribute input[name="cultivar-type"][value="seedling"], html.ao-official #page-contribute [data-type-other="seedling"] { display: none !important; }',
    'html.ao-official #page-contribute label:has(> input[name="cultivar-type"][value="seedling"]) { display: none !important; }',
    'html.ao-official #page-contribute .contribute-note, html.ao-official #login-benefits-card { display: none !important; }',
    '.aop-banner { display: flex; align-items: center; gap: 4px 8px; flex-wrap: wrap; margin: 0 0 16px; padding: 4px 16px; min-height: 48px; border-radius: var(--ao-r-md); background: var(--color-paper-2); box-shadow: var(--ao-shadow-1); font-size: var(--fs-small); line-height: 1.5; }',
    '.aop-banner__mark, .aop-pv__mark { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--ao-tint); color: var(--color-primary-dark); font-size: var(--fs-label); font-weight: 600; white-space: nowrap; }',
    '.aop-banner__who { font-weight: 700; }',
    '.aop-banner__who--empty { font-weight: 400; color: var(--color-danger, #b3261e); }',
    '.aop-banner button { margin-left: auto; min-width: 44px; min-height: 44px; background: none; border: 0; padding: 0; font: inherit; text-decoration: underline; text-underline-offset: 3px; color: inherit; cursor: pointer; }',
    '.aop-banner button:focus-visible, .aop-perm > summary:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; border-radius: 4px; }',
    '.aop-card .aop-title { margin: 0 0 4px; font-size: var(--fs-body); font-weight: 700; }',
    '.aop-card .aop-note { margin: 0 0 16px; font-size: var(--fs-label); color: var(--color-mid); line-height: 1.6; }',
    '.aop-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0 8px; }',
    '.aop-at { display: flex; align-items: center; gap: 4px; }',
    '.aop-at > .form-input { flex: 1; min-width: 0; }',
    '.aop-perm { margin: 0 0 16px; border-top: 1px solid var(--color-rule); border-bottom: 1px solid var(--color-rule); }',
    '.aop-perm > summary { padding: 11px 0; min-height: 44px; box-sizing: border-box; cursor: pointer; font-size: var(--fs-small); font-weight: 600; }',
    '.aop-perm > summary span { font-weight: 400; font-size: var(--fs-label); color: var(--color-mid); }',
    '.aop-perm[open] > summary { margin-bottom: 8px; }',
    '.aop-pv-label { margin: 0; font-size: var(--fs-label); color: var(--color-mid); }',
    '.aop-pv { margin-top: 4px; padding: 12px; border-radius: var(--ao-r-sm); background: var(--ao-tint); font-size: var(--fs-label); line-height: 1.8; }',
    '.aop-pv__ig { white-space: nowrap; }',
    '.aop-pv__empty { color: var(--color-mid); }'
  ].join('\n');
  document.head.appendChild(css);

  // ---------- the 提供者 card, first on the form's first step ----------
  function fields() {
    return {
      who: ($('aop-name') ? $('aop-name').value : '').trim().slice(0, 80),
      igRaw: ($('aop-ig') ? $('aop-ig').value : '').trim(),
      ig: igName($('aop-ig') ? $('aop-ig').value : ''),
      granted_on: ($('aop-granted-on') && $('aop-granted-on').value) || null,
      granted_via: ($('aop-granted-via') && $('aop-granted-via').value) || null,
      scope: (($('aop-scope') ? $('aop-scope').value : '').trim().slice(0, 500)) || null
    };
  }
  function creditLine(f) {
    return '<span>投稿</span> ' + (f.who ? '<b>' + esc(f.who) + '</b>' : '<span class="aop-pv__empty">（提供者の名前）</span>')
      + (f.ig ? ' <span class="aop-pv__ig">@' + esc(f.ig) + '</span>' : '')
      + ' · 許可を得て掲載 <span class="aop-pv__mark">運営</span>';
  }
  function refresh() {
    var f = fields();
    var pv = $('aop-preview'); if (pv) pv.innerHTML = creditLine(f);
    var sum = $('aop-perm-sum');
    if (sum) {
      var ev = $('aop-evidence'), hasEv = !!(ev && ev.files && ev.files[0]);
      sum.textContent = [f.granted_on ? f.granted_on.replace(/-/g, '.') : '日付なし', f.granted_via || '', f.scope ? '範囲あり' : '', hasEv ? 'やり取りの画像あり' : ''].filter(Boolean).join(' · ');
    }
    var who = $('aop-banner-who');
    if (who) { who.textContent = f.who || '未入力'; who.className = 'aop-banner__who' + (f.who ? '' : ' aop-banner__who--empty'); }
  }
  function build() {
    var page = $('page-contribute');
    if (!page || $('aop-card')) return !!page;
    var box = page.querySelector('.container') || page;
    var banner = document.createElement('div');
    banner.className = 'aop-banner'; banner.id = 'aop-banner';
    banner.innerHTML = '<span class="aop-banner__mark">運営</span><span>運営として投稿中 · 提供者:</span> <span id="aop-banner-who" class="aop-banner__who"></span>'
      + (embedded ? '' : '<button type="button" id="aop-stop">やめる</button>');
    var card = document.createElement('div');
    card.className = 'card mb-lg aop-card'; card.id = 'aop-card'; card.setAttribute('data-cstep', '1');
    card.innerHTML = '<p class="aop-title">提供者</p>'
      + '<p class="aop-note">写真や情報を提供してくれた人です。ここに入れた名前が投稿者の代わりに表示され、「許可を得て掲載 運営」が付きます。はれのプロフィールには出ません。もうある名前には、管理画面の「写真を足す」「由来の説を足す」から載せてください。</p>'
      + '<div class="form-group"><label class="form-label" for="aop-name">提供者の名前</label><input type="text" class="form-input" id="aop-name" maxlength="80" autocomplete="off" placeholder="例: Instagram の表示名"></div>'
      + '<div class="form-group"><label class="form-label" for="aop-ig">Instagram（任意）</label><div class="aop-at"><span aria-hidden="true">@</span><input type="text" class="form-input" id="aop-ig" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ユーザー名"></div></div>'
      + '<details class="aop-perm" id="aop-perm"><summary>許可の記録 <span id="aop-perm-sum"></span></summary>'
      + '<div class="aop-two"><div class="form-group"><label class="form-label" for="aop-granted-on">許可をもらった日</label><input type="date" class="form-input" id="aop-granted-on"></div>'
      + '<div class="form-group"><label class="form-label" for="aop-granted-via">方法</label><select class="form-input" id="aop-granted-via"><option value="Instagram DM">Instagram DM</option><option value="メール">メール</option><option value="直接">直接</option><option value="その他">その他</option></select></div></div>'
      + '<div class="form-group"><label class="form-label" for="aop-scope">許可の範囲・メモ（任意）</label><input type="text" class="form-input" id="aop-scope" maxlength="500" placeholder="例: サイトと Instagram への掲載"></div>'
      + '<div class="form-group"><label class="form-label" for="aop-evidence">やり取りの画像（任意・管理画面だけで見られます）</label><input type="file" class="form-input" id="aop-evidence" accept="image/jpeg,image/png,image/webp"></div>'
      + '</details>'
      + '<p class="aop-pv-label">サイトでの見え方</p><div class="aop-pv" id="aop-preview"></div>';
    var title = $('contribute-page-title');
    var anchor = box.querySelector('#individual-form') || (title && title.nextElementSibling) || box.firstChild;
    box.insertBefore(banner, anchor);
    box.insertBefore(card, anchor);
    $('aop-granted-on').value = todayJst();
    // 実生 is not posted as 運営: its button is hidden, and so are the words around it (自分で播いた株は…します。)
    var sd = page.querySelector('#type-other [data-type-other="seedling"]');
    if (sd && sd.previousSibling && sd.nextSibling && sd.previousSibling.nodeType === 3 && sd.nextSibling.nodeType === 3) {
      sd.previousSibling.data = sd.previousSibling.data.replace(/自分で播いた株は\s*$/, '');
      sd.nextSibling.data = sd.nextSibling.data.replace(/^\s*します。/, '');
    }
    card.addEventListener('change', refresh);
    card.addEventListener('input', function (ev) {
      if (ev.target.id === 'aop-ig') { var v = ev.target.value, nv = v.replace(/^[\s@＠]+/, ''); if (nv !== v) ev.target.value = nv; }
      refresh();
    });
    var stop = $('aop-stop');
    if (stop) stop.addEventListener('click', function () {
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      location.href = location.pathname.replace(/[?#].*$/, '');
    });
    refresh();
    return true;
  }
  function sync() {
    var admin = isAdmin();
    root.classList.toggle('ao-official', admin);
    root.classList.toggle('ao-embed', admin && embedded);
    if (admin) build();
    ['aop-banner', 'aop-card'].forEach(function (id) { var el = $(id); if (el) el.hidden = !admin; });
  }
  sync();
  setInterval(sync, 600);

  // ---------- the post: the provider stands in for the poster ----------
  // ctx: the provider as they were when the entry was recorded, so its photos (sent a moment later from the photo
  // sheet) carry the same name and point to the same permission row, even after the card is cleared
  var ctx = null;
  function uploadEvidence(uid) {
    var inp = $('aop-evidence'), f = inp && inp.files && inp.files[0];
    if (!f || !/^image\//.test(f.type) || !uid) return Promise.resolve(null);
    var c = sb();
    var squeeze = typeof window.compressImage === 'function' ? window.compressImage(f) : Promise.resolve(f);
    return squeeze.then(function (blob) {
      var kind = window.photoKind ? window.photoKind(blob) : { ext: 'jpg', type: 'image/jpeg' };
      var path = uid + '/permissions/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + kind.ext;
      return c.storage.from('private-images').upload(path, blob, { contentType: kind.type, upsert: false }).then(function (r) {
        return r.error ? null : 'pv:' + path;
      });
    }, function () { return null; });
  }
  function firstBody(entry) {
    var o = (entry.origins || []).filter(function (x) { return x && !x._type; })[0];
    var b = o ? String(o.body || '').replace(/\s+/g, ' ').trim() : '';
    return b ? b.slice(0, 200) : null;
  }
  var addOrig = window.addUserCultivar;
  if (typeof addOrig === 'function') {
    window.addUserCultivar = function (fullName, entry, meta) {
      if (!on()) return addOrig.apply(this, arguments);
      var f = fields();
      if (!f.who) return Promise.reject(new Error('提供者の名前を入れてください（最初のページのいちばん上）'));
      if (f.igRaw && !f.ig) return Promise.reject(new Error('提供者の Instagram のユーザー名を確かめてください（英数字・ . ・ _ ）'));
      if (meta && meta.type === 'seedling') return Promise.reject(new Error('実生は運営としては投稿できません'));
      var uid = window._currentUser.id;
      var now = new Date().toISOString().slice(0, 10);
      (entry.origins || []).forEach(function (o) {
        if (!o || o._type) return;
        o.author = { isAI: false, official: true, role: 'provider', name: '運営', teller: f.who, teller_instagram: f.ig || null, posted_by: uid, date: (o.author && o.author.date) || now };
      });
      entry._tags = (entry._tags || []).filter(function (x) { return x !== 'official_post'; }).concat(['official_post']);
      meta = Object.assign({}, meta || {});
      meta.meta = Object.assign({}, meta.meta || {});
      meta.meta.tags = (meta.meta.tags || []).filter(function (x) { return x !== 'official_post'; }).concat(['official_post']);
      var args = [fullName, entry, meta];
      return addOrig.apply(this, args).then(function (rpc) {
        var id = rpc && rpc.id;
        var my = { who: f.who, ig: f.ig, granted_on: f.granted_on, granted_via: f.granted_via, scope: f.scope, evidence: null, postId: null, name: String(fullName).replace(' [Seedling]', '') };
        ctx = my;
        entry._officialPoster = { official: true, name: f.who, instagram: f.ig || undefined };
        return uploadEvidence(uid).then(function (ev) {
          my.evidence = ev;
          return sb().from('photo_permissions').insert({
            kind: 'post', cultivar_id: id || null, cultivar_name: fullName, photographer: f.who, photographer_instagram: f.ig || null,
            granted_on: f.granted_on, granted_via: f.granted_via, scope: f.scope, evidence_path: ev, excerpt: firstBody(entry)
          }).select('id').single();
        }).then(function (r) {
          if (r && r.error) {
            console.warn('official post permission', r.error);
            if (typeof showToast === 'function') showToast('投稿は載りましたが、許可の記録を残せませんでした。SQL（20261205140000_official_posts.sql）を実行したか確かめてください', true, { sticky: true });
          } else if (r && r.data) my.postId = r.data.id;
          clearSoon();
          return rpc;
        }, function () { return rpc; });
      });
    };
  }

  // ---------- its photos: the provider is the photographer, marked 運営 ----------
  function photoExtra(extra) {
    if (!on()) return extra;
    var name = arguments[1] ? String(arguments[1]).replace(' [Seedling]', '') : '';
    var src = ctx && (!name || ctx.name === name) ? ctx : null;
    var f = src || fields();
    if (!f.who) return null;
    return Object.assign({}, extra || {}, { credit: f.who, credit_instagram: f.ig || null, as_official: true });
  }
  function photoSaved(row) {
    if (!on() || !row || !row.id) return;
    var name = String(row.cultivar_name || '');
    var src = ctx && ctx.name === name ? ctx : null;
    var f = src || fields();
    var go = src ? Promise.resolve(src.evidence) : uploadEvidence(window._currentUser.id);
    go.then(function (ev) {
      return sb().from('photo_permissions').insert({
        kind: 'photo', image_id: row.id, cultivar_name: row.cultivar_name, storage_path: row.storage_path,
        photographer: f.who, photographer_instagram: f.ig || null, granted_on: f.granted_on, granted_via: f.granted_via,
        scope: f.scope, evidence_path: ev, post_id: src ? src.postId : null
      });
    }).then(function (r) { if (r && r.error) console.warn('official photo permission', r.error); }, function () {});
  }
  function creditText(name) {
    var x = photoExtra({}, name);
    return x ? '写真: ' + x.credit + (x.credit_instagram ? ' @' + x.credit_instagram : '') + ' · 許可を得て掲載 運営（運営として載せます）' : '提供者の名前がありません。投稿フォームの最初のページで入れてください';
  }
  window.aoOfficial = { on: on, photoExtra: photoExtra, photoSaved: photoSaved, fields: fields, creditText: creditText, ctx: function () { return ctx; } };

  // once a post is recorded, the card starts over for the next one (the date and the way stay). Not at once: a 原種Clone
  // post records its species page first and then the individual, both for the same provider
  var clearTimer = null;
  function clearSoon() { clearTimeout(clearTimer); clearTimer = setTimeout(clearCard, 8000); }
  function clearCard() {
    ['aop-name', 'aop-ig', 'aop-scope', 'aop-evidence'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    refresh();
  }
  window.aoOfficial.clear = clearCard;
})();
