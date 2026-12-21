/* Admin: one person on one page (redesign step 7, 2026-12-22, Fable design, Yuta さん「全部おすすめで」).
   From 人 → ユーザー, 「この人を見る」 opens it: who they are, then what they made — their plants, the names they put in
   the 図鑑, the records they wrote on other names, their photos — and the reports about them. The actions are the
   ones the user list already has (投稿を調べる, 利用を停止 / 停止を解く: admin-cases.js handles [data-suspend]).
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, allImageRows, OWNER_ID, fmtDate, showSection, entryUrl. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  var uid = null;

  window.openPerson = function (id) {
    uid = String(id);
    showSection('person', 'users');
    draw();
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-open-person]');
    if (!a) return;
    e.preventDefault();
    window.openPerson(a.getAttribute('data-open-person'));
  });

  function writerId(o, c) {
    var a = (o && o.author) || {};
    if (!o || o._type || o.source_type === 'ipni_powo' || a.isAI || a.official) return null;
    var saved = a.name && a.name !== 'User' ? a.name : '';
    return a.user_id || (!saved && c && c.user_id) || null;
  }

  async function draw() {
    var root = document.getElementById('person-root');
    if (!root || !uid) return;
    var u = (window._usersById || {})[uid] || { id: uid };
    var stopped = (window._suspendedUsers || {})[uid];
    var name = String(u.display_name || '').trim() || (window.personName ? personName(uid) : '') || '（表示名なし）';
    var avatar = /^https:\/\//.test(u.avatar_url || '') ? '<img class="adm-person__pic" src="' + esc(u.avatar_url) + '" alt="">' : '<span class="adm-person__pic"></span>';
    var entries = allCultivars.filter(function (c) { return c.user_id === uid && c.type !== 'seedling'; });
    var recs = [];
    allCultivars.forEach(function (c) {
      (c.origins || []).forEach(function (o) { if (writerId(o, c) === uid && c.user_id !== uid) recs.push(c); });
    });
    recs = recs.filter(function (c, i) { return recs.indexOf(c) === i; });
    var pics = allImageRows.filter(function (r) { return r.user_id === uid; }).length;
    var html = '<button class="btn btn-outline btn-sm" data-goto="users">← ユーザーの一覧</button>'
      + '<div class="adm-person">' + avatar + '<div class="adm-person__t"><p class="adm-person__name">' + esc(name)
      + (uid === OWNER_ID ? ' <span class="adm-state__v">運営</span>' : '') + (stopped ? ' <span class="adm-state__v">停止中</span>' : '') + '</p>'
      + '<p class="adm-person__sub">' + (u.username ? '@' + esc(u.username) + ' · ' : '') + (u.created_at ? '登録 ' + esc(fmtDate(u.created_at)) : '')
      + (u.last_sign_in_at ? ' · 最後のログイン ' + esc(fmtDate(u.last_sign_in_at)) : '') + '</p>'
      + (u.email ? '<p class="adm-person__sub">' + esc(u.email) + '</p>' : '') + '</div></div>'
      + '<div class="adm-note"><span class="adm-note__t">株 <b id="ps-n-plants">…</b> · 図鑑に入れた名前 <b>' + entries.length + '</b> · ほかの名前に書いた記録 <b>' + recs.length + '</b> · 写真 <b>' + pics + '</b></span>'
      + '<span class="adm-note__acts"><a class="adm-btn" href="/profile/' + esc(uid) + '/" target="_blank" rel="noopener">公開プロフィール ↗</a>'
      + '<button type="button" class="adm-btn" data-person-lookup="' + esc(uid) + '">投稿を調べる</button>'
      + (uid === OWNER_ID ? '' : '<details class="adm-more"><summary>その他</summary><div class="adm-more__in"><div class="adm-acts">'
        + (stopped ? '<button class="adm-btn" data-suspend="off" data-user="' + esc(uid) + '">停止を解く</button>'
          : '<button class="adm-btn adm-btn--danger" data-suspend="on" data-user="' + esc(uid) + '" data-name="' + esc(name) + '">利用を停止</button>')
        + '</div></div></details>')
      + '</span></div>'
      + '<div id="ps-reports"></div>'
      + '<h3 class="adm-h2">株</h3><div id="ps-plants"><p class="desc-text">読み込み中…</p></div>'
      + '<h3 class="adm-h2">図鑑に入れた名前（' + entries.length + '）</h3>' + linkList(entries)
      + '<h3 class="adm-h2">ほかの名前に書いた記録（' + recs.length + '）</h3>' + linkList(recs);
    root.innerHTML = html;

    var pl = await sb.from('plants').select('id, cultivar_name, nickname, seed_mark, visibility, hidden_by_admin, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(300);
    var box = document.getElementById('ps-plants'), nEl = document.getElementById('ps-n-plants');
    if (pl.error) { if (box) box.innerHTML = '<p class="desc-text">株を読めませんでした（' + esc(pl.error.message) + '）</p>'; if (nEl) nEl.textContent = '?'; }
    else {
      var ps = pl.data || [];
      if (nEl) nEl.textContent = ps.length;
      if (box) box.innerHTML = ps.length ? '<ul class="adm-set">' + ps.map(function (p) {
        var seen = p.hidden_by_admin ? '運営が非表示' : p.visibility === 'public' ? '公開' : '自分だけ';
        return '<li><a class="adm-set__row" href="/plant/' + esc(p.id) + '/" target="_blank" rel="noopener"><span class="adm-set__t"><span class="adm-set__k">'
          + esc((p.cultivar_name || '') + (p.nickname ? '（' + p.nickname + '）' : '') + (p.seed_mark ? ' ' + p.seed_mark : '')) + '</span>'
          + '<span class="adm-set__s">' + esc(seen) + ' · ' + esc(fmtDate(p.created_at)) + '</span></span><span class="adm-set__go" aria-hidden="true">↗</span></a></li>';
      }).join('') + '</ul>' : '<p class="desc-text">株はまだありません。</p>';
    }
    var rq = await sb.from('deletion_requests').select('id, reason, status, created_at').eq('target_type', 'profile').eq('target_id', uid).order('created_at', { ascending: false }).limit(20);
    var rb = document.getElementById('ps-reports');
    var open = ((rq && !rq.error && rq.data) || []).filter(function (r) { return r.status === 'pending'; });
    if (rb && open.length) rb.innerHTML = '<div class="adm-note"><span class="adm-note__t"><b>この人への報告が ' + open.length + ' 件</b>あります</span><span class="adm-note__acts"><a href="#" class="adm-btn" data-goto="delete-requests">報告を開く</a></span></div>';
  }
  function linkList(list) {
    if (!list.length) return '<p class="desc-text">ありません。</p>';
    return '<ul class="adm-set">' + list.map(function (c) {
      return '<li><a href="#" class="adm-set__row" data-open-entry="' + esc(c.id) + '"><span class="adm-set__t"><span class="adm-set__k">' + esc(c.cultivar_name) + '</span>'
        + '<span class="adm-set__s">' + esc(fmtDate(c.created_at)) + (c.is_private ? ' · 非公開' : '') + '</span></span><span class="adm-set__go" aria-hidden="true">›</span></a></li>';
    }).join('') + '</ul>';
  }
  var root = document.getElementById('person-root');
  if (root) root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-person-lookup]');
    if (b && window.openPosterLookup) window.openPosterLookup(b.getAttribute('data-person-lookup'));
  });
})();
