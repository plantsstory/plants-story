/* ============================================================
   ブロック (2026-12-22, Yuta 12-21; SQL supabase/migrations/20261222100000_user_blocks.sql)
   A blocks B:
     - A sees nothing B made: B's profile (a short line instead), plant pages, 図鑑 photos, records, comments;
       B is left out of the people search and the plant lists.
     - B can open A's profile, but nothing A posted is shown to B.
     - the follows between the two go (block_user), and neither can follow the other (follows_check).
     - B is not told. A takes it off in 設定（プロフィールを編集）→ ブロック.
   The admin can't be blocked (block_user answers 'admin'). Signed out, public things stay readable (agreed 12-21).
   Sets: mine = the people I blocked; hidden = everyone whose things are not shown to me (mine + who blocked me).
   They are kept on this device for the signed-in person so the first page is already right, and read again from
   my_block_sets() at each sign-in; when they changed, the page on screen is drawn again.
   Other scripts ask window.aoBlocks.hides(uid) (things) and window.aoBlocks.blocked(uid) (the profile).
   ============================================================ */
(function () {
  'use strict';
  var KEY = 'ao-blocks';
  var mine = new Set(), hidden = new Set(), owner = null;
  function sb() { return window._supabaseClient; }
  function toast(m, bad) { if (typeof showToast === 'function') showToast(m, bad); }
  function en() { return typeof currentLang !== 'undefined' && currentLang === 'en'; }
  function L(j, e) { return en() ? e : j; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function set(uid, b, h) { owner = uid; mine = new Set(b || []); hidden = new Set(h || []); }
  function save() { try { if (owner) localStorage.setItem(KEY, JSON.stringify({ u: owner, b: Array.from(mine), h: Array.from(hidden) })); else localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  function sig() { return Array.from(mine).sort().join(',') + '|' + Array.from(hidden).sort().join(','); }
  // the last signed-in person's sets, right away (the session is read a moment later)
  try { var c0 = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c0 && c0.u) set(c0.u, c0.b, c0.h); } catch (e) { /* ignore */ }

  function redraw() {
    try { document.dispatchEvent(new CustomEvent('ao:blocks')); } catch (e) { /* ignore */ }
    if (typeof navigateTo === 'function' && typeof parseRoute === 'function') {
      var st = parseRoute();
      if (st && st.page && st.page !== 'profile-edit' && st.page !== 'contribute') { try { navigateTo(st.page, st, false); } catch (e) { /* ignore */ } }
    }
  }
  function load() {
    var c = sb(), u = window._currentUser;
    if (!c) return Promise.resolve();
    if (!u) { var had = mine.size || hidden.size; set(null, [], []); save(); if (had) redraw(); return Promise.resolve(); }
    var before = sig();   // what the page was drawn with; '' here drew every page twice after a first sign-in (12-26)
    return c.rpc('my_block_sets').then(function (r) {
      if (r.error || !r.data) { if (owner !== u.id) { set(u.id, [], []); save(); } return; }   // before the SQL: nothing hidden
      set(u.id, r.data.blocked, r.data.hidden);
      save();
      if (sig() !== before) redraw();
    }, function () {});
  }
  document.addEventListener('ao:auth', function () { setTimeout(load, 0); });

  function name0(n) { return n ? n + L(' さん', '') : L('この人', 'this person'); }
  function block(uid, name) {
    var c = sb(), u = window._currentUser;
    if (!uid) return Promise.resolve(false);
    if (!u) { if (window.requireLogin) window.requireLogin({}); return Promise.resolve(false); }
    var who = name0(name);
    return window.aoConfirm({ title: L(who + 'をブロックしますか？', 'Block ' + (name || 'this person') + '?'),
      text: L(who + 'の株・写真・記録・コメントが、あなたに表示されなくなります。' + who + 'にも、あなたの載せたものが表示されなくなります。お互いのフォローは外れます。\n相手には知らされません。設定（プロフィールを編集）の「ブロック」から解除できます。',
        'Their plants, photos, records and comments will be hidden from you, and yours from them. Follows between you are removed.\nThey are not told. You can unblock in Settings (Edit profile) → Blocked.'),
      ok: L('ブロックする', 'Block') }).then(function (yes) { return yes ? blockNow(c, uid, who) : false; });
  }
  function blockNow(c, uid, who) {
    return c.rpc('block_user', { p_user: uid }).then(function (r) {
      var d = r.data || {};
      if (r.error || d.success === false) {
        var e = d.error || (r.error && r.error.message) || '';
        toast(e === 'admin' ? L('運営はブロックできません', 'The site team can\'t be blocked') : /block_user|function/i.test(e) ? L('まだブロックは使えません', 'Blocking is not available yet') : L('ブロックできませんでした', 'Could not block'), true);
        return false;
      }
      mine.add(uid); hidden.add(uid); save();
      toast(L(who + 'をブロックしました', 'Blocked'));
      try { document.dispatchEvent(new CustomEvent('ao:blocks')); } catch (e2) { /* ignore */ }
      if (typeof navigateTo === 'function') navigateTo('top');
      return true;
    }, function () { toast(L('ブロックできませんでした', 'Could not block'), true); return false; });
  }
  function unblock(uid) {
    var c = sb();
    return c.rpc('unblock_user', { p_user: uid }).then(function (r) {
      if (r.error) { toast(L('解除できませんでした', 'Could not unblock'), true); return false; }
      mine.delete(uid); save();
      // who still hides me comes from the database (the other person may have blocked me too)
      return load().then(function () { return true; });
    }, function () { toast(L('解除できませんでした', 'Could not unblock'), true); return false; });
  }

  window.aoBlocks = {
    hides: function (uid) { return !!(uid && owner && window._currentUser && owner === window._currentUser.id && hidden.has(String(uid))); },
    blocked: function (uid) { return !!(uid && owner && window._currentUser && owner === window._currentUser.id && mine.has(String(uid))); },
    block: block, unblock: unblock, load: load
  };

  // ---- the profile: a person I blocked shows one line; a person who blocked me shows the header only ----
  function profileGate(uid) {
    var pg = document.getElementById('page-profile'); if (!pg) return;
    var box = pg.querySelector('.container'); if (!box) return;
    var head = box.firstElementChild;   // the header card
    var note = document.getElementById('profile-blocked');
    Array.prototype.forEach.call(box.children, function (n) { if (n.hasAttribute('data-blk')) { n.hidden = false; n.removeAttribute('data-blk'); } });
    if (note) note.remove();
    var me = window._currentUser, own = me && me.id === uid;
    var iBlocked = !own && window.aoBlocks.blocked(uid), hid = !own && window.aoBlocks.hides(uid);
    var blk = document.getElementById('profile-block-btn');
    if (blk) blk.classList.toggle('d-none', !!own || !me || iBlocked);
    if (!iBlocked && !hid) return false;
    Array.prototype.forEach.call(box.children, function (n) {
      if (n.hidden || (!iBlocked && n === head)) return;
      n.hidden = true; n.setAttribute('data-blk', '1');
    });
    var p = document.createElement('div');
    p.id = 'profile-blocked'; p.className = 'card p-lg mt-md profile-blocked';
    p.innerHTML = iBlocked
      ? '<p>' + L('この人をブロックしています。', 'You have blocked this person.') + '</p><p class="text-sm text-muted">' + L('設定（プロフィールを編集）の「ブロック」から解除できます。', 'You can unblock in Settings (Edit profile) → Blocked.') + '</p>'
      : '<p class="text-sm text-muted">' + L('表示できるものはありません。', 'Nothing to show.') + '</p>';
    if (iBlocked) box.insertBefore(p, box.firstChild); else head.insertAdjacentElement('afterend', p);
    return true;
  }
  window.aoBlocks.profileGate = profileGate;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#profile-block-btn');
    if (!b) return;
    e.preventDefault();
    var pg = document.getElementById('page-profile');
    var uid = pg && pg.getAttribute('data-profile-uid');
    var nm = (document.getElementById('profile-display-name') || {}).textContent || '';
    if (uid) block(uid, nm);
  });

  // ---- 設定: ブロックした人の一覧と解除 ----
  function drawSettings() {
    var sec = document.getElementById('block-section'), list = document.getElementById('block-list');
    var c = sb();
    if (!sec || !list || !c || !window._currentUser) { if (sec) sec.hidden = true; return; }
    sec.hidden = false;
    list.innerHTML = '<p class="text-sm text-muted">' + L('読み込み中…', 'Loading…') + '</p>';
    c.rpc('list_blocks').then(function (r) {
      if (r.error) { sec.hidden = true; return; }   // before the SQL
      var rows = Array.isArray(r.data) ? r.data : [];
      list.innerHTML = rows.length ? '<ul class="block-list">' + rows.map(function (x) {
        var nm = x.display_name || (x.username ? '@' + x.username : L('名前のない人', 'Someone'));
        return '<li class="block-list__row"><span class="block-list__name">' + esc(nm) + (x.username && x.display_name ? ' <small class="text-muted">@' + esc(x.username) + '</small>' : '') + '</span>'
          + '<button type="button" class="btn btn--secondary btn--sm" data-unblock="' + esc(x.id) + '" data-name="' + esc(nm) + '">' + L('解除', 'Unblock') + '</button></li>';
      }).join('') + '</ul>' : '<p class="text-sm text-muted">' + L('ブロックしている人はいません。', 'You have not blocked anyone.') + '</p>';
    }, function () { sec.hidden = true; });
  }
  window.aoBlocks.drawSettings = drawSettings;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-unblock]');
    if (!b || b.disabled) return;
    var nm = b.getAttribute('data-name') || '';
    window.aoConfirm({ title: L(nm + ' さんのブロックを解除しますか？', 'Unblock ' + nm + '?'), ok: L('解除する', 'Unblock'), danger: false }).then(function (yes) {
      if (!yes || b.disabled) return;
      b.disabled = true;
      unblock(b.getAttribute('data-unblock')).then(function (ok) {
        if (ok) toast(L('ブロックを解除しました', 'Unblocked'));
        drawSettings();
      });
    });
  });
})();
