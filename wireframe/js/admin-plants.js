/* Admin: 株 (12-19 個人の株ページ). Every plant page, private ones too, read through the admin-only function
   admin_list_plants (20261219400000_plants_admin.sql). A page can be hidden (it becomes 自分だけ and stays so
   until the hide is lifted) or deleted (the page, its own photos and its lineage links; the 図鑑 photos stay).
   Before that SQL is in, the section says so plainly instead of showing an error.
   Also plantUsesOfImages(ids): which plant pages show these 図鑑 photos, for the delete / give-away dialogs
   elsewhere on the admin screen.
   報告 (12-19, 20261219500000_plants_reports.sql): a plant with open reports carries a 「報告 N」 tag here, and the
   報告 list (js/admin-reports.js) reaches the same 非表示 / 削除 through adminPlantAct(id, act) and
   showPlantInAdmin(id, hint). Deleting a plant here closes its open reports (削除した), as an entry's delete does.
   Uses admin.html globals: sb, toast, escapeHtml, fmtDate, personName, imgTag, fillPrivateImages, removePhotoFiles. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  function $(id) { return document.getElementById(id); }
  // the table or the function is not there yet (SQL not applied)
  function missing(err) {
    if (!err) return false;
    var c = String(err.code || ''), m = String(err.message || '');
    return c === '42P01' || c === 'PGRST202' || c === 'PGRST205' || c === '42703' || /does not exist|Could not find the (function|table)/i.test(m);
  }
  var NO_SQL = '<p class="desc-text pl-adm-note">株の表を入れる前は出ません。</p>';
  var rows = [], byId = {}, q = '', timer = null, reportsN = {}, focusId = null, relinkOk = null, fixOk = null, filt = '';
  // the filter (12-21): from what admin_list_plants answers, and the open reports read here
  var FILTERS = [['', 'すべて'], ['reported', '報告あり'], ['hidden', '運営が非表示'], ['off', '図鑑から外した'], ['private', '自分だけ'], ['seed', '自分の実生（図鑑なし）']];
  // 「図鑑から外す」 (12-27, admin-off-archive.js): the whole plant, or some of its photos
  var off = { ok: false, plants: {}, images: {}, plantOf: {} };
  function offPhotos(p) { return Object.keys(off.images).filter(function (k) { return String(off.plantOf[k]) === String(p.id); }).length; }
  function isOff(p) { return !!off.plants[p.id] || offPhotos(p) > 0; }
  function passes(p, f) {
    if (f === 'reported') return !!reportsN[String(p.id)];
    if (f === 'hidden') return !!p.hidden_by_admin;
    if (f === 'off') return isOff(p);
    if (f === 'private') return !p.hidden_by_admin && p.visibility !== 'public';
    if (f === 'seed') return !p.cultivar_id && p.propagation === 'seed';
    return true;
  }

  // --- the plant form's fields (12-21, owner: 株の追加と編集は同じ項目): 入手日／播種日・ルーツ・関連リンク, and 入手元
  // where an older plant has one. Read with the plain table (admin_list_plants does not answer them), 200 ids a time;
  // a database without link_url yet is read without it
  var _linkOk = true;
  async function loadDetails(list) {
    var ids = (list || []).filter(function (p) { return p && !p._d; }).map(function (p) { return Number(p.id); });
    for (var i = 0; i < ids.length; i += 200) {
      var part = ids.slice(i, i + 200);
      var cols = 'id, acquired_ym, memo, source' + (_linkOk ? ', link_url' : '');
      var r = await sb.from('plants').select(cols).in('id', part);
      if (r.error && _linkOk) { _linkOk = false; r = await sb.from('plants').select('id, acquired_ym, memo, source').in('id', part); }
      if (r.error) return;
      (r.data || []).forEach(function (d) { var p = byId[String(d.id)]; if (p) p._d = d; });
    }
  }
  function hostOf(u) { var m = /^https?:\/\/([^\/?#]+)/i.exec(String(u || '')); return m ? m[1].replace(/^www\./, '') : ''; }
  function ymText(ym) { var m = /^(\d{4})(?:-(\d{2}))?$/.exec(String(ym || '')); return m ? m[1] + ' 年' + (m[2] ? ' ' + Number(m[2]) + ' 月' : '') : String(ym || ''); }
  function fieldsHtml(p) {
    var d = p._d;
    if (!d) return '';
    var out = '', sown = !p.cultivar_id && p.propagation === 'seed';
    if (d.acquired_ym) out += '<div class="pl-adm-sub">' + (sown ? '播種日' : '入手日') + ' ' + esc(ymText(d.acquired_ym)) + '</div>';
    if (d.memo) {
      var full = String(d.memo), cut = full.length > 60 ? full.slice(0, 60) + '…' : full;
      out += '<div class="pl-adm-sub pl-adm-roots">ルーツ <span data-pl-roots="' + esc(p.id) + '" data-full="0">' + esc(cut) + '</span>'
        + (full.length > 60 ? ' <button type="button" class="pl-adm-link" data-pl-act="roots" data-pl-id="' + esc(p.id) + '">全文</button>' : '') + '</div>';
    }
    var h = hostOf(d.link_url);
    if (h) out += '<div class="pl-adm-sub">関連リンク <a href="' + esc(d.link_url) + '" target="_blank" rel="noopener noreferrer">' + esc(h) + '</a></div>';
    if (d.source) out += '<div class="pl-adm-sub">入手元（前の項目） ' + esc(d.source) + '</div>';
    return out;
  }
  function toggleRoots(id, btn) {
    var sp = document.querySelector('[data-pl-roots="' + id + '"]'), p = byId[id];
    if (!sp || !p || !p._d) return;
    var open = sp.getAttribute('data-full') === '1', full = String(p._d.memo || '');
    sp.textContent = open ? full.slice(0, 60) + '…' : full;
    sp.setAttribute('data-full', open ? '0' : '1');
    btn.textContent = open ? '全文' : '短く';
  }
  // the words searched are also looked for in ルーツ (admin_list_plants searches the names and the owner)
  async function rootsHits(word) {
    if (!word) return [];
    var r = await sb.from('plants').select('id').ilike('memo', '%' + word.replace(/[\\%_]/g, '\\$&') + '%').order('created_at', { ascending: false }).limit(20);
    return (r && !r.error && r.data) ? r.data.map(function (x) { return String(x.id); }) : [];
  }
  // --- end plant fields

  // --- 図鑑に上げる候補 (12-21): the 個体名 people wrote on their public 原種 plants that the 図鑑 has no
  // 原種Clone（ネームド個体） for yet, most people first: a name many people write on their own is a known one.
  // The same name means the same letters (case, curly quotes and spaces aside); never a part of a name.
  // Each plant link opens the plant page, where 「図鑑に上げる」 (運営だけ) makes the entry.
  var _candsRead = false;
  function nickKey(s) { return String(s || '').replace(/[‘’]/g, "'").replace(/^['"\s]+|['"\s]+$/g, '').replace(/\s+/g, ' ').toLowerCase(); }
  function nickLoose(s) { return nickKey(s).replace(/[^\p{L}\p{N}]/gu, ''); }
  function nickShown(s) { return String(s || '').replace(/[‘’]/g, "'").replace(/^['"\s]+|['"\s]+$/g, '').replace(/\s+/g, ' '); }
  // the candidates: { err, errHtml, ps, list (to put up), moves (to move into an entry), nMove }
  async function candData() {
    var r = await sb.from('plants').select('id, user_id, cultivar_id, cultivar_name, nickname, visibility')
      .eq('visibility', 'public').not('nickname', 'is', null).not('cultivar_id', 'is', null).limit(5000);
    if (r.error) return { err: r.error, errHtml: missing(r.error) ? NO_SQL : '<p class="pl-adm-err">読み込みエラー: ' + esc(r.error.message) + '</p>' };
    var ps = (r.data || []).filter(function (p) { return nickKey(p.nickname); });
    var cids = Array.from(new Set(ps.map(function (p) { return Number(p.cultivar_id); })));
    var sp = {}, made = {}, loose = {}, ents = {};
    for (var i = 0; i < cids.length; i += 200) {
      var part = cids.slice(i, i + 200);
      var c = await sb.from('cultivars').select('id, cultivar_name, type, tags, selected_from_id').in('id', part);
      if (c.error) return { err: c.error, errHtml: '<p class="pl-adm-err">読み込みエラー: ' + esc(c.error.message) + '</p>' };
      (c.data || []).forEach(function (x) {
        if (x.type === 'species' && !x.selected_from_id && (x.tags || []).indexOf('individual') === -1) sp[x.id] = x;
      });
      var spIds = part.filter(function (id) { return sp[id]; });
      if (spIds.length) {
        var k = await sb.from('cultivars').select('id, cultivar_name, selected_from_id').in('selected_from_id', spIds);
        ((k && !k.error && k.data) || []).forEach(function (x) {
          var m = /'(.+)'/.exec(String(x.cultivar_name || '').replace(/[‘’]/g, "'"));
          if (!m) return;
          ents[x.id] = { id: x.id, name: x.cultivar_name, plants: [] };
          made[x.selected_from_id + '|' + nickKey(m[1])] = x.id;
          if (nickLoose(m[1])) loose[x.selected_from_id + '|' + nickLoose(m[1])] = x.id;
        });
      }
    }
    var groups = {};
    ps.forEach(function (p) {
      var s = sp[p.cultivar_id]; if (!s) return;
      var key = s.id + '|' + nickKey(p.nickname);
      // a 原種Clone with this 個体名 is in the 図鑑: the plant is one to move there (nearly the same name: to check)
      var to = made[key] || loose[s.id + '|' + nickLoose(p.nickname)];
      if (to && ents[to]) { ents[to].plants.push({ p: p, same: !!made[key] }); return; }
      var g = groups[key] || (groups[key] = { name: s.cultivar_name + " '" + nickShown(p.nickname) + "'", users: {}, plants: [] });
      g.users[p.user_id] = true;
      g.plants.push(p);
    });
    var list = Object.keys(groups).map(function (k) { var g = groups[k]; g.people = Object.keys(g.users).length; return g; })
      .sort(function (a, b) { return b.people - a.people || b.plants.length - a.plants.length || a.name.localeCompare(b.name); });
    var moves = Object.keys(ents).map(function (k) { return ents[k]; }).filter(function (x) { return x.plants.length; })
      .sort(function (a, b) { return b.plants.length - a.plants.length || a.name.localeCompare(b.name); });
    var nMove = moves.reduce(function (n, x) { return n + x.plants.length; }, 0);
    return { ps: ps, list: list, moves: moves, nMove: nMove };
  }
  // for やること (admin-inbox.js): the names to put up and the number of plants to move, or null when unreadable
  window.aoCandSummary = async function () {
    var d = await candData();
    return d.err ? null : { up: d.list.map(function (g) { return g.name; }), move: d.nMove };
  };
  async function loadCands() {
    var body = $('pl-cand-body'), nEl = $('pl-cand-n');
    if (!body) return;
    body.innerHTML = '<p class="desc-text">読み込み中…</p>';
    var d = await candData();
    if (d.err) { body.innerHTML = d.errHtml; return; }
    var ps = d.ps, list = d.list, moves = d.moves, nMove = d.nMove;
    if (nEl) nEl.textContent = '（上げる ' + list.length + '・移す ' + nMove + '）';
    if (!list.length && !moves.length) { body.innerHTML = '<p class="desc-text">いまは候補がありません。原種の株に個体名が書かれると、ここに並びます。</p>'; return; }
    var uids = Array.from(new Set(ps.map(function (p) { return p.user_id; })));
    var names = {};
    var pr = await sb.from('profiles').select('id, display_name, username').in('id', uids.slice(0, 500));
    ((pr && !pr.error && pr.data) || []).forEach(function (x) { names[x.id] = x.display_name || (x.username ? '@' + x.username : ''); });
    var who = function (p) { return esc(names[p.user_id] || (window.personName ? personName(p.user_id) : '') || ('No. ' + p.id)); };
    body.innerHTML = (moves.length ? '<h4 class="pl-cand__h">図鑑にある個体名へ移す株</h4>'
        + '<p class="desc-text">図鑑にもうある原種Clone（ネームド個体）と同じ個体名、または書き方が少し違うだけの個体名がついた株です。同じ番号でも、別の人がつけた別の株のことがあります。株のページでルーツを見て、同じ個体のものだけ選んで移してください。</p>'
        + moves.map(function (x) {
          return '<div class="pl-cand__g" data-cand-g="' + esc(x.id) + '"><p class="pl-cand__n"><b>' + esc(x.name) + '</b></p><ul class="pl-cand__ps">'
            + x.plants.map(function (it) {
              return '<li><label><input type="checkbox" data-cand-plant="' + esc(it.p.id) + '"> ' + who(it.p) + ' さんの \'' + esc(nickShown(it.p.nickname)) + '\''
                + ' <span class="pl-adm-tag' + (it.same ? '' : ' pl-adm-tag--private') + '">' + (it.same ? '同じ名前' : '書き方が少し違う') + '</span></label>'
                + ' <a href="/plant/' + esc(it.p.id) + '/" target="_blank" rel="noopener">株のページ</a></li>';
            }).join('')
            + '</ul><button type="button" class="btn btn-outline btn-sm" data-cand-move="' + esc(x.id) + '">選んだ株をこの名前に移す</button></div>';
        }).join('') : '')
      + (list.length ? '<h4 class="pl-cand__h">図鑑に上げる候補</h4><p class="desc-text">原種の株に書かれた個体名のうち、まだ図鑑にないもの。書いた人の多い順です。株のページを開き、いちばん下の「図鑑に上げる」から載せます。</p>'
      + '<table class="data-table pl-cand__t"><thead><tr><th>名前</th><th>人</th><th>株のページ</th></tr></thead><tbody>'
      + list.map(function (g) {
        return '<tr><td>' + esc(g.name) + '</td><td style="white-space:nowrap;">' + g.people + ' 人' + (g.plants.length > g.people ? '<div class="pl-adm-sub">' + g.plants.length + ' 株</div>' : '') + '</td><td>'
          + g.plants.slice(0, 8).map(function (p) { return '<a href="/plant/' + esc(p.id) + '/" target="_blank" rel="noopener">' + esc(names[p.user_id] || (window.personName ? personName(p.user_id) : '') || ('No. ' + p.id)) + '</a>'; }).join('、')
          + (g.plants.length > 8 ? ' ほか ' + (g.plants.length - 8) : '') + '</td></tr>';
      }).join('') + '</tbody></table>' : '');
  }
  // the chosen plants move to the 図鑑's 個体名 (admin_relink_plant, one by one; the log keeps each)
  async function moveChosen(btn) {
    var g = btn.closest('[data-cand-g]'), to = Number(btn.getAttribute('data-cand-move'));
    var ids = Array.prototype.map.call(g.querySelectorAll('[data-cand-plant]:checked'), function (x) { return Number(x.getAttribute('data-cand-plant')); });
    if (!ids.length) { toast('移す株を選んでください'); return; }
    var name = (g.querySelector('.pl-cand__n b') || {}).textContent || '';
    if (!confirm('選んだ ' + ids.length + ' 株を「' + name + '」に移しますか？\n\n株の個体名やルーツは変わりません。あとから「名前を付け替える」で戻せます。')) return;
    btn.disabled = true;
    var ok = 0, bad = 0;
    for (var i = 0; i < ids.length; i++) {
      var r = await sb.rpc('admin_relink_plant', { p_plant_id: ids[i], p_cultivar_id: to });
      if (r.error || (r.data && r.data.success === false)) bad++; else ok++;
    }
    toast(ok + ' 株を「' + name + '」に移しました' + (bad ? '（' + bad + ' 株は移せませんでした）' : ''));
    loadCands();
    refreshList();
  }
  // --- end 図鑑に上げる候補

  function label(p) { return (p.cultivar_name || '') + (p.nickname ? '（' + p.nickname + '）' : '') + (p.seed_mark ? '・' + p.seed_mark : ''); }
  function owner(p) { return p.display_name || (p.username ? '@' + p.username : '') || (window.personName ? personName(p.user_id) : ''); }
  function shown(p) {
    if (p.hidden_by_admin) return '<span class="pl-adm-tag pl-adm-tag--hidden">運営が非表示</span>';
    return p.visibility === 'public' ? '<span class="pl-adm-tag">公開</span>' : '<span class="pl-adm-tag pl-adm-tag--private">自分だけ</span>';
  }

  window.loadPlantsAdmin = async function () {
    var root = $('plants-admin-root');
    if (!root) return;
    if (!$('pl-adm-q')) {
      root.innerHTML = '<div class="toolbar"><input type="text" class="form-input" id="pl-adm-q" inputmode="search" autocomplete="off" placeholder="品種名・呼び名・持ち主・ルーツで探す" style="flex:1;max-width:340px;">'
        + ' <select class="form-input" id="pl-adm-filter" aria-label="絞り込み" style="max-width:200px;">' + FILTERS.map(function (f) { return '<option value="' + f[0] + '">' + f[1] + '</option>'; }).join('') + '</select>'
        + ' <button class="btn btn-outline btn-sm" id="pl-adm-refresh">更新</button> <span class="desc-text" id="pl-adm-count"></span></div>'
        + '<div id="pl-adm-list" class="mt-md"></div>';
      root.insertAdjacentHTML('afterbegin', '<details class="pl-cand" id="pl-cand"><summary>図鑑の個体名と株（上げる・移す） <span class="desc-text" id="pl-cand-n"></span></summary><div id="pl-cand-body" class="mt-md"></div></details>');
      $('pl-cand').addEventListener('toggle', function () { if (this.open) loadCands(); });
      $('pl-cand-body').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-cand-move]'); if (b && !b.disabled) moveChosen(b);
      });
      $('pl-adm-q').addEventListener('input', function () {
        clearTimeout(timer);
        var v = this.value;
        timer = setTimeout(function () { q = v.trim(); window.loadPlantsAdmin(); }, 300);
      });
      $('pl-adm-refresh').addEventListener('click', function () { window.loadPlantsAdmin(); if ($('pl-cand').open) loadCands(); });
      $('pl-adm-filter').addEventListener('change', function () { filt = this.value; render(); });
    }
    if ($('pl-adm-q').value !== q && document.activeElement !== $('pl-adm-q')) $('pl-adm-q').value = q;
    if (!_candsRead) { _candsRead = true; loadCands(); }
    var list = $('pl-adm-list');
    list.innerHTML = '<p class="desc-text">読み込み中…</p>';
    var r = await sb.rpc('admin_list_plants', { p_search: q || null, p_limit: 300, p_offset: 0 });
    if (r.error) {
      $('pl-adm-count').textContent = '';
      list.innerHTML = missing(r.error) ? NO_SQL : '<p class="pl-adm-err">読み込みエラー: ' + esc(r.error.message) + '</p>';
      return;
    }
    rows = Array.isArray(r.data) ? r.data : [];
    // open reports per plant (none before the report SQL is in: the tag just does not show)
    reportsN = {};
    var rq = await sb.from('deletion_requests').select('target_id').eq('target_type', 'plant').eq('status', 'pending');
    ((rq && !rq.error && rq.data) || []).forEach(function (x) { reportsN[String(x.target_id)] = (reportsN[String(x.target_id)] || 0) + 1; });
    byId = {};
    rows.forEach(function (p) { byId[String(p.id)] = p; });
    if (q) {
      var more = (await rootsHits(q)).filter(function (id) { return !byId[id]; });
      for (var mi = 0; mi < more.length; mi++) {
        var mp = await fetchPlant(more[mi]);
        if (mp && !mp.error) { mp._rootsHit = true; rows.push(mp); byId[String(mp.id)] = mp; }
      }
    }
    await loadDetails(rows);
    if (window.offArchiveState) off = await window.offArchiveState(true);
    // 名前を付け替える (20261219800000_plants_register.sql): shown once the function is there
    if (relinkOk === null) { var pr = await sb.rpc('admin_relink_plant', { p_plant_id: 0, p_cultivar_id: 0 }); relinkOk = !pr.error; }
    // 個体名を直す (20261228120000_admin_fix_plant_name.sql): the same
    if (fixOk === null) { var fr0 = await sb.rpc('admin_fix_plant_name', { p_plant_id: 0 }); fixOk = !fr0.error; }
    // each choice says how many it holds
    Array.prototype.forEach.call($('pl-adm-filter').options, function (o, i) {
      var f = FILTERS[i];
      o.textContent = f[1] + '（' + rows.filter(function (p) { return passes(p, f[0]); }).length + '）';
    });
    render();
  };

  function render() {
    var list = $('pl-adm-list');
    var all = rows;
    var shownRows = rows.filter(function (p) { return passes(p, filt); });
    $('pl-adm-count').textContent = (filt ? shownRows.length + ' / ' : '') + all.length + ' 件' + (all.length >= 300 ? '（新しい 300 件まで。探すと絞れます）' : '');
    if (all.length && !shownRows.length) { list.innerHTML = '<p class="desc-text" style="text-align:center;padding:var(--space-lg);">この絞り込みに当たる株ページはありません。</p>'; return; }
    if (!rows.length) { list.innerHTML = '<p class="desc-text" style="text-align:center;padding:var(--space-lg);">' + (q ? '見つかりませんでした。' : 'まだ株ページはありません。') + '</p>'; return; }
    // one card per plant (redesign 12-22): the plant as its page reads, then the blue line — who sees it, and
    // 写真を見る first; 非表示・名前を付け替える・消す under 「その他」
    list.innerHTML = '<div class="adm-plants">'
      + shownRows.map(function (p) {
        var id = esc(p.id);
        var seenTxt = p.hidden_by_admin ? '<b>来た人には出ていません</b>: 運営が非表示'
          : p.visibility === 'public' ? '<b>来た人に見えています</b>' : '<b>持ち主にだけ見えています</b>（自分だけ）';
        var nRep = reportsN[String(p.id)];
        return '<article class="adm-plant' + (p.hidden_by_admin ? ' adm-plant--dim' : '') + '" data-pl-row="' + id + '">'
          + '<div class="adm-plant__main">'
          + '<a class="adm-plant__name" href="/plant/' + id + '/" target="_blank" rel="noopener">' + esc(label(p)) + '</a>'
          + '<p class="adm-plant__by">' + esc(owner(p)) + ' さんの株 · ' + esc(fmtDate(p.created_at)) + ' · 写真 ' + esc(p.photo_count || 0) + ' 枚'
          + (p.archive_photo_count ? '（うち図鑑にも ' + esc(p.archive_photo_count) + '）' : '')
          + (p.status === 'gone' ? ' · 手放した' : '') + '</p>'
          + (p.entry_gone ? '<div class="pl-adm-sub">' + (p.propagation === 'seed' ? '自分の実生（図鑑には載せない株）' : '図鑑の記録は削除済み') + '</div>' : '')
          + (p.link_count ? '<div class="pl-adm-sub">親株などのつながり ' + esc(p.link_count) + '</div>' : '')
          + (p._rootsHit ? '<div class="pl-adm-sub">ルーツに「' + esc(q) + '」</div>' : '')
          + fieldsHtml(p) + '</div>'
          + '<div class="adm-note"><span class="adm-note__t">' + seenTxt
          + (off.plants[p.id] ? '。<b>図鑑には出していません</b>' : offPhotos(p) ? '。写真 ' + offPhotos(p) + ' 枚は図鑑に出していません' : '')
          + (nRep ? '。<a href="#" data-goto="delete-requests" data-dr-go="plant">報告 ' + esc(nRep) + ' 件</a>' : '') + '</span>'
          + '<span class="adm-note__acts">'
          + (p.photo_count ? '<button type="button" class="adm-btn" data-pl-act="photos" data-pl-id="' + id + '">写真を見る</button>' : '')
          + (off.ok && p.cultivar_id ? '<button type="button" class="adm-btn" data-pl-act="' + (off.plants[p.id] ? 'archive-on' : 'archive-off') + '" data-pl-id="' + id + '">' + (off.plants[p.id] ? '株ごと図鑑に戻す' : '株ごと図鑑から外す') + '</button>' : '')
          + '<details class="adm-more"><summary>その他</summary><div class="adm-more__in"><div class="adm-acts">'
          + (p.hidden_by_admin
            ? '<button type="button" class="adm-btn" data-pl-act="unhide" data-pl-id="' + id + '">非表示を解く</button>'
            : '<button type="button" class="adm-btn" data-pl-act="hide" data-pl-id="' + id + '">非表示にする</button>')
          + (relinkOk ? '<button type="button" class="adm-btn" data-pl-act="relink" data-pl-id="' + id + '">名前を付け替える</button>' : '')
          + (fixOk ? '<button type="button" class="adm-btn" data-pl-act="fix" data-pl-id="' + id + '">' + (p.cultivar_id ? '個体名を直す' : '名前を直す') + '</button>' : '')
          + '<button type="button" class="adm-btn adm-btn--danger" data-pl-act="delete" data-pl-id="' + id + '">この株のページを消す</button>'
          + '</div></div></details></span></div>'
          + '<div class="d-none adm-plant__fix" data-pl-fix="' + id + '"></div>'
          + '<div class="d-none adm-plant__photos" data-pl-photos="' + id + '"><div></div></div>'
          + '</article>';
      }).join('') + '</div>'
      + '<p class="desc-text mt-md">「自分だけ」の株は、株ページを開いても持ち主にしか見えません。中身は「写真を見る」で確かめられます。</p>';
    // opened from a report: mark that plant's row and bring it into view
    if (focusId) {
      var fr = document.querySelector('[data-pl-row="' + focusId + '"]');
      if (fr) { fr.classList.add('pl-adm-row--focus'); fr.scrollIntoView({ block: 'center' }); }
      else list.insertAdjacentHTML('afterbegin', '<p class="desc-text pl-adm-note">報告された株ページ（No. ' + esc(focusId) + '）はこの一覧にありません。もう削除されたかもしれません。</p>');
      focusId = null;
    }
  }

  // the photos of one plant, private ones too (the admin may read plant_photos and the private-images files)
  async function showPhotos(id, btn) {
    var tr = document.querySelector('[data-pl-photos="' + id + '"]');
    if (!tr) return;
    if (!tr.classList.contains('d-none')) { tr.classList.add('d-none'); btn.textContent = '写真を見る'; return; }
    var cell = tr.firstChild;
    cell.innerHTML = '<span class="desc-text">読み込み中…</span>';
    tr.classList.remove('d-none');
    btn.textContent = '写真を閉じる';
    var r = await sb.from('plant_photos').select('id, storage_path, image_id, cultivar_images(storage_path)').eq('plant_id', Number(id)).order('sort_order').order('id');
    if (r.error) { cell.innerHTML = missing(r.error) ? NO_SQL : '<span class="pl-adm-err">読み込みエラー: ' + esc(r.error.message) + '</span>'; return; }
    var phs = r.data || [];
    cell.innerHTML = phs.length ? '<div class="pl-adm-photos">' + phs.map(function (ph) {
      var path = ph.storage_path || (ph.cultivar_images && ph.cultivar_images.storage_path) || '';
      return '<figure>' + imgTag(path, 'adm-img-thumb') + (ph.image_id && off.ok ? '' : '<figcaption>' + (ph.image_id ? '図鑑にも' : '株だけ') + '</figcaption>') + (ph.image_id ? '<div class="off-slot" data-off-slot="' + ph.image_id + '"></div>' : '') + '</figure>';
    }).join('') + '</div>' : '<span class="desc-text">写真はありません。</span>';
    fillPrivateImages(cell);
  }

  async function hide(p, on, btn) {
    var msg = on
      ? '「' + label(p) + '」（' + owner(p) + ' さん）の株ページを非表示にしますか？\n\n持ち主だけに見える「自分だけ」になり、持ち主は公開に戻せなくなります。ページも写真も消えません。あとで「非表示を解く」で戻せます。\n\n理由を書いておけます（操作記録に残ります。空でもかまいません）。'
      : '「' + label(p) + '」の非表示を解きますか？\n\n実生の株は「自分だけ」のまま残り、持ち主が公開に戻せるようになります。実生ではない株は、すぐに公開に戻ります（自分だけにできるのは実生だけです）。\n\n理由を書いておけます（空でもかまいません）。';
    var reason = prompt(msg, '');
    if (reason === null) return false;
    if (btn) btn.disabled = true;
    var r = await sb.rpc('admin_hide_plant', { p_id: Number(p.id), p_on: on, p_reason: reason.trim() || null });
    var d = r.data || {};
    if (r.error || d.success === false) { if (btn) btn.disabled = false; toast('できませんでした: ' + ((r.error && r.error.message) || d.error || '')); return false; }
    toast(on ? '非表示にしました' : '非表示を解きました');
    refreshList();
    return true;
  }
  function refreshList() { if ($('pl-adm-q')) window.loadPlantsAdmin(); }

  async function remove(p, btn) {
    var own = (p.photo_count || 0) - (p.archive_photo_count || 0);
    var msg = '「' + label(p) + '」（' + owner(p) + ' さん）の株ページを削除しますか？\n\n'
      + '・株ページ、株だけの写真 ' + own + ' 枚（ファイルも）、親株などのつながりが消えます。取り消せません。\n'
      + (p.archive_photo_count ? '・図鑑にも載せた写真 ' + p.archive_photo_count + ' 枚は図鑑に残ります（この株ページから外れるだけです）。\n' : '')
      + '\n迷うときは、先に「非表示にする」を使ってください。';
    if (!confirm(msg)) return false;
    var reason = prompt('削除の理由を書いておけます（操作記録に残ります。空でもかまいません）。', '');
    if (reason === null) return false;
    if (btn) btn.disabled = true;
    var r = await sb.rpc('admin_delete_plant', { p_id: Number(p.id), p_reason: reason.trim() || null });
    var d = r.data || {};
    if (r.error || d.success === false) { if (btn) btn.disabled = false; toast('削除できませんでした: ' + ((r.error && r.error.message) || d.error || '')); return false; }
    var files = (d.files || []).map(function (f) { return 'pv:' + f; });
    var errs = files.length && window.removePhotoFiles ? await window.removePhotoFiles(files) : [];
    // the page is gone: its open reports are done (削除した), as an entry's delete closes its own
    await sb.from('deletion_requests').update({ status: 'approved', resolved_at: new Date().toISOString() })
      .eq('target_type', 'plant').eq('target_id', String(p.id)).eq('status', 'pending');
    toast('株ページを削除しました' + (errs.length ? '（写真のファイルは消せませんでした: ' + errs.join(' / ') + '）' : ''));
    refreshList();
    return true;
  }

  // one plant read on its own (the 報告 list names a plant that may not be among the list's newest 300)
  async function fetchPlant(id) {
    id = String(id);
    if (byId[id]) return byId[id];
    var r = await sb.from('plants').select('id, user_id, cultivar_id, cultivar_name, nickname, propagation, visibility, hidden_by_admin, status, created_at').eq('id', Number(id)).maybeSingle();
    if (r.error) return { error: missing(r.error) ? '株の表がまだデータベースにありません' : r.error.message };
    if (!r.data) return { error: '株ページが見つかりません（もう削除されたかもしれません）' };
    var p = r.data;
    var ph = await sb.from('plant_photos').select('image_id').eq('plant_id', Number(id));
    var list = (ph && !ph.error && ph.data) || [];
    p.photo_count = list.length;
    p.archive_photo_count = list.filter(function (x) { return x.image_id; }).length;
    if (window.loadPeopleNames) await loadPeopleNames([p.user_id]);
    p.display_name = window.personName ? personName(p.user_id) : '';
    return p;
  }
  // 非表示 / 非表示を解く / 削除 for one plant, from elsewhere on the admin screen (the 報告 list). The same dialogs
  // as the buttons here. Answers true when it was done.
  window.adminPlantAct = async function (id, act, btn) {
    var p = await fetchPlant(id);
    if (!p || p.error) { toast('できませんでした: ' + ((p && p.error) || '')); return false; }
    if (act === 'hide') return hide(p, true, btn);
    if (act === 'unhide') return hide(p, false, btn);
    if (act === 'delete') return remove(p, btn);
    return false;
  };
  // open the 株ページ section with this plant's row marked (hint: words that find it, e.g. its 呼び名)
  window.showPlantInAdmin = function (id, hint) {
    focusId = String(id);
    filt = '';
    if ($('pl-adm-filter')) $('pl-adm-filter').value = '';
    q = String(hint || '').trim();
    if (window.showSection) window.showSection('plants');
  };

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pl-act]');
    if (!b) return;
    var id = b.getAttribute('data-pl-id'), p = byId[id];
    if (!p) return;
    var act = b.getAttribute('data-pl-act');
    if (act === 'photos') showPhotos(id, b);
    else if (act === 'hide') hide(p, true, b);
    else if (act === 'unhide') hide(p, false, b);
    else if (act === 'delete') remove(p, b);
    else if (act === 'relink') relink(p, b);
    else if (act === 'fix') openFix(p);
    else if (act === 'fix-save') saveFix(p, b);
    else if (act === 'fix-close') closeFix(p);
    else if (act === 'archive-off' || act === 'archive-on') window.setOffArchive({ plant: p.id, image: null, off: act === 'archive-off', name: label(p) }, b).then(function (ok) { if (ok) refreshList(); });
    else if (act === 'roots') toggleRoots(id, b);
  });

  // 個体名を直す (Yuta さん 12-27 「''の忘れとかがあれば運営が手直ししていい？」): the 個体名 and the short words under the name, and
  // the name itself for a plant with no 図鑑 name (自分の実生). Nothing else of the person's plant is touched; the log keeps
  // what was there before
  function fixBox(p) { return document.querySelector('[data-pl-fix="' + p.id + '"]'); }
  function openFix(p) {
    var box = fixBox(p); if (!box) return;
    var id = 'pl-fix-' + esc(p.id), fld = function (k, lab, v, max, hint) {
      return '<label class="form-label" for="' + id + '-' + k + '">' + lab + '</label><input type="text" class="form-input" id="' + id + '-' + k + '" data-fix="' + k + '" maxlength="' + max + '" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(v || '') + '">' + (hint ? '<p class="desc-text">' + hint + '</p>' : '');
    };
    box.innerHTML = (p.cultivar_id ? '' : fld('name', '名前', p.cultivar_name, 200, '個体の名前は \' \' で囲みます（例: Anthurium \'Tezula\' × \'RA10\'）'))
      + fld('nick', '個体名', p.nickname, 40, '\' \' はページが付けるので、書かなくて大丈夫です。')
      + fld('mark', '名前の下に出る言葉', p.seed_mark, 40, 'self・S2・NSE など。2 つあるときは「・」でつなぎます。')
      + '<div class="adm-acts"><button type="button" class="adm-btn adm-btn--solid" data-pl-act="fix-save" data-pl-id="' + esc(p.id) + '">この内容に直す</button>'
      + '<button type="button" class="adm-btn" data-pl-act="fix-close" data-pl-id="' + esc(p.id) + '">やめる</button></div>'
      + '<p class="desc-text">書き方だけを直します。前の言葉は操作記録に残ります。持ち主には知らせが届きません。</p>';
    box.classList.remove('d-none');
    box.querySelector('input').focus();
  }
  function closeFix(p) { var box = fixBox(p); if (box) { box.classList.add('d-none'); box.innerHTML = ''; } }
  async function saveFix(p, btn) {
    var box = fixBox(p), val = function (k) { var i = box.querySelector('[data-fix="' + k + '"]'); return i ? i.value.trim() : ''; };
    if (!p.cultivar_id && !val('name')) { toast('名前を書いてください'); return; }
    btn.disabled = true;
    var r = await sb.rpc('admin_fix_plant_name', { p_plant_id: Number(p.id), p_nickname: val('nick') || null, p_mark: val('mark') || null, p_name: p.cultivar_id ? null : val('name') });
    var d = r.data || {};
    if (r.error || d.success === false) { btn.disabled = false; toast('直せませんでした: ' + ((r.error && r.error.message) || d.error || '')); return; }
    toast(d.same ? '変わったところはありません' : '直しました');
    if (d.same) closeFix(p); else refreshList();
  }

  // a plant registered under the wrong name goes to another 図鑑 name (the name exactly as the 図鑑 shows it)
  async function relink(p, btn) {
    var name = prompt('「' + label(p) + '」（' + owner(p) + ' さん）の株を、どの名前に付け替えますか？\n図鑑の名前をそのまま入れてください（例: Anthurium crystallinum）。', p.cultivar_name || '');
    if (name === null || !name.trim() || name.trim() === p.cultivar_name) return false;
    var r0 = await sb.from('cultivars').select('id, cultivar_name').ilike('cultivar_name', name.trim().replace(/[\\%_]/g, '\\$&')).limit(2);
    var hit = (r0.data || []).filter(function (x) { return x.cultivar_name.toLowerCase() === name.trim().toLowerCase(); })[0];
    if (!hit) { toast('「' + name.trim() + '」は図鑑にありません。名前を確かめてください'); return false; }
    if (btn) btn.disabled = true;
    var r = await sb.rpc('admin_relink_plant', { p_plant_id: Number(p.id), p_cultivar_id: hit.id });
    var d = r.data || {};
    if (r.error || d.success === false) { if (btn) btn.disabled = false; toast('付け替えられませんでした: ' + ((r.error && r.error.message) || d.error || '')); return false; }
    toast('「' + d.cultivar_name + '」に付け替えました');
    refreshList();
    return true;
  }

  // which plant pages show these 図鑑 photos: { image id: plant id }. Empty when the plant tables are not in yet.
  window.plantUsesOfImages = async function (ids) {
    ids = (ids || []).filter(Boolean).map(String);
    if (!ids.length) return {};
    try {
      var r = await sb.from('plant_photos').select('image_id, plant_id').in('image_id', ids);
      if (r.error) return {};
      var out = {};
      (r.data || []).forEach(function (x) { out[String(x.image_id)] = x.plant_id; });
      return out;
    } catch (er) { return {}; }
  };
  // a line for a delete dialog: the photo is also on someone's plant page (empty when not, or tables not in yet)
  window.plantNoteForImages = async function (ids) {
    var uses = await window.plantUsesOfImages(ids);
    var n = Object.keys(uses).length;
    if (!n) return '';
    return '\n\n' + (ids.length > 1 ? 'このうち ' + n + ' 枚は' : 'この写真は') + '株ページにも載っています。削除すると株ページからも消えます。';
  };
  // how many plant pages carry this entry's name (0 when the plant tables are not in yet)
  window.plantCountOfEntry = async function (cultivarId) {
    try {
      var r = await sb.from('plants').select('id', { count: 'exact', head: true }).eq('cultivar_id', cultivarId);
      return r.error ? 0 : (r.count || 0);
    } catch (er) { return 0; }
  };
})();
