/* 写真の持ち主 (2026-11-28, Yuta: 過去の写真を全てユーザーに振り分けたい / 写真は友人のものなので私が把握しています).
   The photos put up before accounts existed have no owner (user_id is empty). Here the admin ticks photos and gives
   them to an account, or, for a friend without an account yet, writes only their name (credit). A name-only photo
   is given to the account later the same way. Giving a photo to an account empties its name, so the site shows the
   account's own display name with its profile and Instagram links. The last change can be undone.
   Writes go through the admin's own update right on cultivar_images (no new SQL); the post log keeps each change.
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, allImageRows, OWNER_ID, personName, fmtDate,
   loadPeopleNames, peopleNames, SUPABASE_URL, imgTag. */
(function () {
  'use strict';
  var rows = [];            // every photo row (id, name, path, owner, credit, date)
  var picked = {};          // id -> true
  var account = null;       // the chosen account { id, name }
  var lastChange = null;    // [{ id, user_id, credit }] before the last change, for 元に戻す
  var searchTimer = null;

  function esc(s) { return escapeHtml(s == null ? '' : String(s)); }
  function $(id) { return document.getElementById(id); }

  function thumb(path) {
    if (/^pv:/.test(path || '')) return imgTag(path, 'po-img');
    var p = String(path || '').split('/').map(encodeURIComponent).join('/');
    return '<img src="' + esc(SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p + '?width=360&height=720&resize=contain&quality=70')
      + '" loading="lazy" class="po-img" alt="">';
  }
  function original(path) {
    if (/^pv:/.test(path || '')) return '';
    return SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + String(path || '').split('/').map(encodeURIComponent).join('/');
  }
  function ownerText(r) {
    if (r.user_id) return 'アカウント: ' + personName(r.user_id);
    if (r.credit) return '名前だけ: ' + r.credit;
    return '持ち主なし';
  }
  function state(r) { return r.user_id ? 'account' : (r.credit ? 'name' : 'none'); }

  window.loadPhotoOwners = async function () {
    var grid = $('po-grid');
    if (!grid) return;
    grid.innerHTML = '<p class="desc-text">読み込み中...</p>';
    var out = [], from = 0;
    for (;;) {
      var r = await sb.from('cultivar_images').select('id, cultivar_id, cultivar_name, storage_path, user_id, credit, created_at')
        .order('created_at', { ascending: true }).order('id').range(from, from + 999);
      if (r.error) { grid.innerHTML = '<p style="color:#c62828;">写真を読めませんでした: ' + esc(r.error.message) + '</p>'; return; }
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
      from += 1000;
    }
    rows = out;
    await Promise.all([loadPeopleNames(rows.map(function (x) { return x.user_id; })), accounts === null ? loadAccounts() : Promise.resolve()]);
    Object.keys(picked).forEach(function (id) { if (!rows.some(function (x) { return String(x.id) === id; })) delete picked[id]; });
    render();
  };

  function shown() {
    var f = $('po-filter').value;
    var q = ($('po-search').value || '').toLowerCase().trim();
    return rows.filter(function (r) {
      var s = state(r);
      if (f === 'none' && s !== 'none') return false;
      if (f === 'name' && s !== 'name') return false;
      if (f === 'unlinked' && s === 'account') return false;
      if (!q) return true;
      return [r.cultivar_name, r.credit, r.user_id ? personName(r.user_id) : ''].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }

  function render() {
    var list = shown();
    var n = { none: 0, name: 0, account: 0 };
    rows.forEach(function (r) { n[state(r)]++; });
    $('po-stats').textContent = '持ち主なし ' + n.none + '枚 · 名前だけ ' + n.name + '枚 · アカウントあり ' + n.account + '枚';
    var grid = $('po-grid');
    if (!list.length) {
      grid.innerHTML = '<p class="desc-text">' + ($('po-filter').value === 'none' && !$('po-search').value ? 'すべての写真に持ち主がついています。' : '当てはまる写真はありません。') + '</p>';
    } else {
      grid.innerHTML = list.map(function (r) {
        var on = !!picked[String(r.id)];
        var orig = original(r.storage_path);
        return '<label class="po-card' + (on ? ' is-on' : '') + '" data-po-id="' + esc(r.id) + '">'
          + '<input type="checkbox" class="po-check" data-po-check="' + esc(r.id) + '"' + (on ? ' checked' : '') + '>'
          + '<span class="po-pic">' + thumb(r.storage_path) + '</span>'
          + '<span class="po-body">'
          + '<span class="po-name" title="' + esc(r.cultivar_name) + '">' + esc(r.cultivar_name || '不明') + '</span>'
          + '<span class="po-meta">' + esc(fmtDate(r.created_at)) + (orig ? ' · <a href="' + esc(orig) + '" target="_blank" rel="noopener" data-po-open>大きく見る</a>' : '') + '</span>'
          + '<span class="po-owner po-owner--' + state(r) + '">' + esc(ownerText(r)) + '</span>'
          + '</span></label>';
      }).join('');
      if (window.fillPrivateImages) window.fillPrivateImages(grid);
    }
    bar();
    renderAccounts();
    renderNames();
  }

  function pickedIds() { return Object.keys(picked); }

  function bar() {
    var ids = pickedIds();
    var list = shown();
    var allOn = list.length && list.every(function (r) { return picked[String(r.id)]; });
    $('po-all').textContent = allOn ? '表示中の選択を外す' : '表示中をすべて選ぶ';
    $('po-count').textContent = ids.length ? ids.length + '枚を選択中' : '写真を選んでください';
    $('po-give').disabled = !(ids.length && account);
    $('po-give').textContent = account ? (ids.length || '') + (ids.length ? '枚を ' : '') + account.name + ' さんに振り分ける' : 'アカウントに振り分ける';
    $('po-name-btn').disabled = !(ids.length && ($('po-name').value || '').trim());
    $('po-clear').disabled = !ids.length;
    $('po-undo').style.display = lastChange ? '' : 'none';
    $('po-dock').classList.toggle('is-active', !!ids.length);
    $('sec-photo-owners').classList.toggle('po-has-dock', !!ids.length);
    if (!ids.length) $('po-dock').classList.remove('is-open');
    $('po-open').textContent = $('po-dock').classList.contains('is-open') ? '閉じる' : '振り分け先を選ぶ';
    $('po-acct-q').style.display = account ? 'none' : '';
  }

  // --- accounts: every account as a list to pick from; typing narrows it (Yuta 11-28: 検索以外に一覧が欲しい) ---
  var accounts = null;      // every account from admin_list_users (null until read)
  var accountsTotal = 0;
  var accountsError = '';
  function igName(v) { return String(v || '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/^[\s@＠]+/, '').replace(/\/$/, ''); }
  function acctName(u) { return String(u.display_name || '').trim() || '（表示名なし）'; }
  function photosOf(id) { return rows.filter(function (r) { return r.user_id === id; }).length; }

  function loadAccounts() {
    return sb.rpc('admin_list_users', { p_search: null, p_filter_status: null, p_limit: 200, p_offset: 0 }).then(function (res) {
      var d = (res && res.data) || {};
      if (res.error || !d.success) { accountsError = (res.error && res.error.message) || d.error || '読めませんでした'; accounts = []; return; }
      accountsError = '';
      accountsTotal = d.total || 0;
      accounts = (d.users || []).slice().sort(function (a, b) { return acctName(a).localeCompare(acctName(b), 'ja'); });
      accounts.forEach(function (u) { if (u.display_name) peopleNames[u.id] = peopleNames[u.id] || u.display_name; });
    }, function (e) { accountsError = String(e && e.message || e); accounts = []; });
  }

  function acctRow(u) {
    var name = acctName(u), n = photosOf(u.id);
    var sub = [u.username ? '@' + u.username : '', u.sns_instagram ? 'Instagram ' + igName(u.sns_instagram) : '', u.email || ''].filter(Boolean).join(' · ');
    return '<button type="button" class="po-acct" data-po-acct="' + esc(u.id) + '" data-po-acct-name="' + esc(name) + '">'
      + '<span class="po-acct-top"><span class="po-acct-name">' + esc(name) + (u.id === OWNER_ID ? ' （運営）' : '') + '</span>'
      + '<span class="po-acct-n">' + (n ? n + '枚' : '0枚') + '</span></span>'
      + (sub ? '<span class="po-acct-sub">' + esc(sub) + '</span>' : '') + '</button>';
  }

  function renderAccounts() {
    var box = $('po-acct-list');
    if (!box || account) return;
    if (accounts === null) { box.innerHTML = '<div class="po-acct-empty">アカウントを読み込み中...</div>'; return; }
    if (accountsError) { box.innerHTML = '<div class="po-acct-empty" style="color:#c62828;">アカウントを読めませんでした: ' + esc(accountsError) + '</div>'; return; }
    var q = ($('po-acct-q').value || '').toLowerCase().replace(/^@/, '').trim();
    var list = accounts.filter(function (u) {
      if (!q) return true;
      return [u.display_name, u.username, igName(u.sns_instagram), u.sns_twitter, u.email, u.google_name].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var head = '<div class="po-acct-head">' + (q ? '「' + esc(q) + '」に合うアカウント ' + list.length + '人' : 'アカウント一覧（' + accounts.length + '人）')
      + (accountsTotal > accounts.length ? ' · 先頭の' + accounts.length + '人だけ表示。名前で絞ってください' : '') + '</div>';
    if (!list.length) {
      box.innerHTML = head + '<div class="po-acct-empty">見つかりません。アカウントがなければ、下の「名前だけ入れる」を使ってください。</div>';
      if (q && accountsTotal > accounts.length) searchServer(q);
      return;
    }
    box.innerHTML = head + list.map(acctRow).join('');
  }

  // more than 200 accounts: the rest are found by the server search
  function searchServer(q) {
    var asked = q;
    searchServer._asked = asked;
    sb.rpc('admin_list_users', { p_search: q, p_filter_status: null, p_limit: 20, p_offset: 0 }).then(function (res) {
      if (searchServer._asked !== asked || ($('po-acct-q').value || '').toLowerCase().replace(/^@/, '').trim() !== q) return;
      var us = ((res && res.data) || {}).users || [];
      if (us.length) $('po-acct-list').innerHTML = '<div class="po-acct-head">「' + esc(q) + '」に合うアカウント ' + us.length + '人</div>' + us.map(acctRow).join('');
    });
  }

  // the names already written on photos (friends without an account): tap to use the same name again
  function renderNames() {
    var box = $('po-names');
    if (!box) return;
    var count = {};
    rows.forEach(function (r) { if (!r.user_id && r.credit) count[r.credit] = (count[r.credit] || 0) + 1; });
    var names = Object.keys(count).sort(function (a, b) { return a.localeCompare(b, 'ja'); });
    box.innerHTML = names.length
      ? '<span class="po-names-head">入れた名前:</span>' + names.map(function (n) {
        return '<button type="button" class="po-chip" data-po-name="' + esc(n) + '">' + esc(n) + ' <span class="po-acct-n">' + count[n] + '枚</span></button>';
      }).join('')
      : '';
  }

  function chooseAccount(id, name) {
    account = { id: id, name: name };
    peopleNames[id] = peopleNames[id] || name;
    $('po-acct-list').innerHTML = '';
    $('po-acct-q').value = '';
    $('po-acct-chosen').innerHTML = '選んだアカウント: <strong>' + esc(name) + '</strong> <button type="button" class="btn btn-outline btn-sm" id="po-acct-reset">選び直す</button>';
    $('po-acct-chosen').classList.remove('d-none');
    $('po-acct-reset').addEventListener('click', function () {
      account = null;
      $('po-acct-chosen').classList.add('d-none');
      $('po-acct-q').style.display = '';
      bar();
      renderAccounts();
    });
    bar();
  }

  // --- writing ---
  async function write(ids, values, done) {
    var before = rows.filter(function (r) { return ids.indexOf(String(r.id)) >= 0; })
      .map(function (r) { return { id: r.id, user_id: r.user_id, credit: r.credit }; });
    var res = await sb.from('cultivar_images').update(values).in('id', ids).select('id');
    if (res.error) { toast('保存できませんでした: ' + res.error.message); return false; }
    var got = (res.data || []).length;
    if (got < ids.length) {
      toast(got + '枚だけ保存できました（残り ' + (ids.length - got) + '枚は変わっていません）');
    } else {
      toast(done);
    }
    var changed = {};
    (res.data || []).forEach(function (x) { changed[String(x.id)] = true; });
    lastChange = before.filter(function (b) { return changed[String(b.id)]; });
    rows.forEach(function (r) { if (changed[String(r.id)]) { Object.keys(values).forEach(function (k) { r[k] = values[k]; }); } });
    // the shared photo list (counts on the users page, the entry page) follows
    if (typeof allImageRows !== 'undefined') allImageRows.forEach(function (r) { if (changed[String(r.id)]) Object.keys(values).forEach(function (k) { r[k] = values[k]; }); });
    picked = {};
    render();
    return true;
  }

  // 12-19: a photo on someone's plant page (株ページ) leaves that page when it goes to another person (the database
  // unlinks it; 20261219400000_plants_admin.sql). Undo gives the photo back but does not put it on the page again.
  async function plantLine(ids, to) {
    if (!window.plantUsesOfImages) return '';
    var uses = await window.plantUsesOfImages(ids);
    var n = rows.filter(function (r) { return picked[String(r.id)] && uses[String(r.id)] && (r.user_id || null) !== (to || null); }).length;
    return n ? '\n\nこのうち ' + n + '枚は、今の持ち主の株ページにも載っています。振り分けると株ページからは外れます（図鑑の写真はそのまま。「元に戻す」でも株ページには戻りません）。' : '';
  }

  async function giveToAccount() {
    var ids = pickedIds();
    if (!ids.length || !account) return;
    var hadName = rows.filter(function (r) { return picked[String(r.id)] && r.credit; }).length;
    var msg = ids.length + '枚の写真を「' + account.name + '」さんに振り分けます。\n\n'
      + 'サイトの写真の下に「写真: ' + account.name + '」と、その人のプロフィールと Instagram へのリンクが出ます。'
      + 'その人のプロフィールにもこの写真が並び、本人が削除依頼を出せるようになります。'
      + (hadName ? '\n\n名前だけ入れていた ' + hadName + '枚は、名前を消してアカウントの表示名に変わります。' : '')
      + await plantLine(ids, account.id)
      + '\n\nよろしいですか？';
    if (!confirm(msg)) return;
    $('po-give').disabled = true;
    await write(ids, { user_id: account.id, credit: null }, ids.length + '枚を ' + account.name + ' さんに振り分けました');
  }

  async function giveName() {
    var ids = pickedIds();
    var name = ($('po-name').value || '').trim().slice(0, 80);
    if (!ids.length || !name) return;
    var withAcct = rows.filter(function (r) { return picked[String(r.id)] && r.user_id; }).length;
    var msg = ids.length + '枚の写真に名前「' + name + '」を入れます。\n\n'
      + 'サイトの写真の下に「写真: ' + name + '」と出ます（リンクはつきません）。あとでその人がアカウントを作ったら、ここでアカウントに振り分け直せます。'
      + (withAcct ? '\n\nアカウントに振り分け済みの ' + withAcct + '枚は、アカウントから外れて名前だけになります。' : '')
      + await plantLine(ids, null)
      + '\n\nよろしいですか？';
    if (!confirm(msg)) return;
    $('po-name-btn').disabled = true;
    var ok = await write(ids, { user_id: null, credit: name }, ids.length + '枚に「' + name + '」の名前を入れました');
    if (ok) { $('po-name').value = ''; bar(); }
  }

  async function undo() {
    if (!lastChange || !lastChange.length) return;
    if (!confirm('直前の変更（' + lastChange.length + '枚）を元に戻しますか？')) return;
    var groups = {};
    lastChange.forEach(function (b) {
      var k = JSON.stringify([b.user_id || null, b.credit || null]);
      (groups[k] = groups[k] || []).push(String(b.id));
    });
    var back = lastChange;
    for (var k in groups) {
      var v = JSON.parse(k);
      var res = await sb.from('cultivar_images').update({ user_id: v[0], credit: v[1] }).in('id', groups[k]).select('id');
      if (res.error) { toast('元に戻せませんでした: ' + res.error.message); await window.loadPhotoOwners(); return; }
    }
    rows.forEach(function (r) { back.forEach(function (b) { if (String(b.id) === String(r.id)) { r.user_id = b.user_id; r.credit = b.credit; } }); });
    if (typeof allImageRows !== 'undefined') allImageRows.forEach(function (r) { back.forEach(function (b) { if (String(b.id) === String(r.id)) { r.user_id = b.user_id; r.credit = b.credit; } }); });
    lastChange = null;
    toast(back.length + '枚を元に戻しました');
    render();
  }

  // --- events ---
  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();
  function init() {
    if (init._done || !$('sec-photo-owners')) return;
    init._done = true;
    $('po-grid').addEventListener('change', function (e) {
      var c = e.target.closest('[data-po-check]');
      if (!c) return;
      var id = c.getAttribute('data-po-check');
      if (c.checked) picked[id] = true; else delete picked[id];
      var card = c.closest('.po-card');
      if (card) card.classList.toggle('is-on', c.checked);
      bar();
    });
    $('po-grid').addEventListener('click', function (e) {
      if (e.target.closest('[data-po-open]')) e.stopPropagation();   // 大きく見る opens the photo, it does not tick it
    });
    $('po-filter').addEventListener('change', render);
    $('po-search').addEventListener('input', render);
    $('po-refresh').addEventListener('click', function () { accounts = null; window.loadPhotoOwners(); });
    $('po-all').addEventListener('click', function () {
      var list = shown();
      var allOn = list.length && list.every(function (r) { return picked[String(r.id)]; });
      list.forEach(function (r) { if (allOn) delete picked[String(r.id)]; else picked[String(r.id)] = true; });
      render();
    });
    $('po-clear').addEventListener('click', function () { picked = {}; render(); });
    $('po-acct-q').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(renderAccounts, 150); });
    $('po-names').addEventListener('click', function (e) {
      var b = e.target.closest('[data-po-name]');
      if (!b) return;
      $('po-name').value = b.getAttribute('data-po-name');
      bar();
    });
    $('po-acct-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-po-acct]');
      if (b) chooseAccount(b.getAttribute('data-po-acct'), b.getAttribute('data-po-acct-name'));
    });
    $('po-give').addEventListener('click', giveToAccount);
    $('po-name').addEventListener('input', bar);
    $('po-name-btn').addEventListener('click', giveName);
    $('po-undo').addEventListener('click', undo);
    // on a phone the dock stays one line until it is opened, so the photos stay in view while ticking
    $('po-open').addEventListener('click', function () { $('po-dock').classList.toggle('is-open'); bar(); });
  }
})();
