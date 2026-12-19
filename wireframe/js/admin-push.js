/* Admin: notifications on this device (owner 2026-12-20 「通知を作って。管理人専用です」).
   Web Push for the admin only. 「この端末に通知を受け取る」 subscribes this browser through the site's service worker
   (sw.js, push / notificationclick) and keeps the subscription in admin_push_subscriptions (RLS: the admin's own rows,
   SQL 20261220100000). post-check sends a notification when someone else adds a name; admin-push gives the public key
   and sends a test. On iPhone, Web Push works only in the site added to the home screen (not in a Safari tab).
   Also: a notification's link (admin.html?open=quick|entry&entry=ID) opens that list or entry after login
   (window.aoAdminLanding, called by admin-main.js enterAdmin). Uses admin.html globals: sb, toast, showSection. */
(function () {
  'use strict';
  var TABLE = 'admin_push_subscriptions';
  var publicKey = '', busy = false, seen = null;   // seen: the last state() (registration, subscription)

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function isIos() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function keyBytes(b64) {
    var s = String(b64).replace(/-/g, '+').replace(/_/g, '/');
    s += '='.repeat((4 - s.length % 4) % 4);
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function b64(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function registration() {
    var reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) reg = await navigator.serviceWorker.register('/sw.js');
    return navigator.serviceWorker.ready.then(function (r) { return r || reg; });
  }
  async function fetchKey() {
    if (publicKey) return publicKey;
    var r = await sb.functions.invoke('admin-push', { body: { action: 'key' } });
    publicKey = (r && r.data && r.data.public_key) || '';
    return publicKey;
  }
  async function me() {
    var s = await sb.auth.getSession();
    return s && s.data && s.data.session ? s.data.session.user : null;
  }

  // what this device is doing now: 'on' (subscribed and saved), 'off', 'blocked' (permission denied), 'none' (no push here)
  async function state() {
    if (!supported()) return { st: 'none' };
    if (Notification.permission === 'denied') return { st: 'blocked' };
    var reg = await registration();
    var sub = await reg.pushManager.getSubscription();
    if (!sub) return { st: 'off', reg: reg };
    var r = await sb.from(TABLE).select('id').eq('endpoint', sub.endpoint).limit(1);
    if (r.error) return { st: 'off', reg: reg, sub: sub, tableMissing: /admin_push_subscriptions/.test(r.error.message || '') };
    return { st: (r.data || []).length ? 'on' : 'off', reg: reg, sub: sub };
  }

  async function render(note) {
    var root = document.getElementById('push-root');
    if (!root) return;
    var s;
    try { s = await state(); } catch (e) { s = { st: 'none', err: String(e && e.message || e) }; }
    seen = s;
    var line = isIos() && !standalone()
      ? 'iPhone では、ホーム画面に追加したアプリから開いたときだけ通知を受け取れます（Safari のタブでは届きません）。'
      : 'ほかの人が新しい名前を足すと、この端末に通知が届きます（管理人だけ）。iPhone ではホーム画面に追加したアプリからだけ使えます。';
    var h = '<h3 style="font-size:1rem;margin:0 0 4px;">この端末への通知</h3>'
      + '<p class="desc-text" style="margin:0 0 var(--space-sm);">' + esc(line) + '</p>';
    if (s.st === 'none') {
      h += '<p style="margin:0;font-size:var(--font-size-sm);">この端末・ブラウザでは通知を受け取れません。' + (isIos() ? 'ホーム画面に追加した Aroid Origins から管理画面を開いてください。' : '') + '</p>';
    } else if (s.st === 'blocked') {
      h += '<p style="margin:0;font-size:var(--font-size-sm);">通知がブロックされています。端末の設定で、このサイト（アプリ）の通知を許可してください。</p>';
    } else {
      h += '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">'
        + '<span style="font-size:var(--font-size-sm);">' + (s.st === 'on' ? '受け取る中' : '受け取っていません') + '</span>'
        + (s.st === 'on'
          ? '<button class="btn btn-outline btn-sm" id="push-off" style="min-height:40px;">止める</button>'
            + '<button class="btn btn-outline btn-sm" id="push-test" style="min-height:40px;">テスト通知を送る</button>'
          : '<button class="btn btn-primary btn-sm" id="push-on" style="min-height:40px;">この端末に通知を受け取る</button>')
        + '</div>';
      if (s.tableMissing) h += '<p style="margin:6px 0 0;font-size:var(--font-size-sm);color:#a8712e;">通知の表（SQL 20261220100000）がまだありません。</p>';
    }
    if (note) h += '<p style="margin:6px 0 0;font-size:var(--font-size-sm);">' + esc(note) + '</p>';
    root.innerHTML = h;
    var on = document.getElementById('push-on'), off = document.getElementById('push-off'), test = document.getElementById('push-test');
    if (on) on.addEventListener('click', function () { subscribe(); });
    if (off) off.addEventListener('click', function () { unsubscribe(); });
    if (test) test.addEventListener('click', function () { sendTest(); });
    // the key is fetched ahead, so the tap goes straight to the permission prompt (iPhone wants it inside the tap)
    if (s.st === 'off') fetchKey().catch(function () { /* asked again on the tap */ });
  }

  async function subscribe() {
    if (busy) return;
    busy = true;
    try {
      // the key and the worker were made ready when the panel was drawn, so subscribe() is the first thing the tap
      // waits for: iPhone asks for the permission only inside the tap, and subscribe() asks for it
      var key = publicKey || await fetchKey();
      if (!key) { await render('通知の鍵がまだ設定されていません（Supabase の Secrets: VAPID_PUBLIC_KEY ほか）。'); return; }
      var reg = (seen && seen.reg) || await registration();
      var sub = seen && seen.sub;
      if (sub) {
        // a subscription made with another key cannot be used: make it again
        var old = sub.options && sub.options.applicationServerKey;
        if (old && b64(old) !== key) { await sub.unsubscribe(); sub = null; }
      }
      if (!sub) {
        try {
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
        } catch (e) {
          if (Notification.permission !== 'granted') { await render('通知が許可されませんでした。'); return; }
          throw e;
        }
      }
      var j = sub.toJSON(), user = await me();
      if (!user) { await render('ログインし直してください。'); return; }
      var r = await sb.from(TABLE).upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
        ua: String(navigator.userAgent || '').slice(0, 300) }, { onConflict: 'endpoint' });
      if (r.error) { await render('保存できませんでした: ' + r.error.message); return; }
      await render('この端末で通知を受け取ります。「テスト通知を送る」で確かめられます。');
    } catch (e) {
      await render('通知を受け取れるようにできませんでした: ' + String(e && e.message || e));
    } finally {
      busy = false;
    }
  }

  async function unsubscribe() {
    if (busy) return;
    busy = true;
    try {
      var reg = await registration();
      var sub = await reg.pushManager.getSubscription();
      if (sub) {
        await sb.from(TABLE).delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }
      await render('この端末への通知を止めました。');
    } catch (e) {
      await render('止められませんでした: ' + String(e && e.message || e));
    } finally {
      busy = false;
    }
  }

  async function sendTest() {
    if (busy) return;
    busy = true;
    try {
      var r = await sb.functions.invoke('admin-push', { body: { action: 'test' } });
      var d = (r && r.data) || {};
      if (r.error || !d.ok) await render('送れませんでした: ' + ((d && d.error) || (r.error && r.error.message) || ''));
      else await render('テスト通知を送りました（届いた端末 ' + (d.sent || 0) + ' 台' + (d.removed ? '・使えなくなった登録 ' + d.removed + ' 件を消しました' : '') + (d.failed ? '・送れなかった ' + d.failed + ' 台' : '') + '）。');
    } catch (e) {
      await render('送れませんでした: ' + String(e && e.message || e));
    } finally {
      busy = false;
    }
  }

  // after login: the panel, and the page a notification asked for
  window.aoAdminLanding = function () {
    render();
    var q = new URLSearchParams(location.search);
    var open = q.get('open'), id = /^[0-9]{1,12}$/.test(q.get('entry') || '') ? q.get('entry') : '';
    if (!open) return;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* keep the address */ }
    if (open === 'quick') {
      window._verifyOpen = { tab: 'quick', focus: id };
      showSection('verify');
    } else if (open === 'entry' && id && window.openEntry) {
      // the entry page reads the list loaded at login: wait for it (10 s at most)
      var tries = 0;
      (function wait() {
        if (typeof allCultivars !== 'undefined' && allCultivars && allCultivars.some(function (c) { return String(c.id) === id; })) { window.openEntry(id); return; }
        if (++tries < 40) setTimeout(wait, 250);
      })();
    }
  };
})();
