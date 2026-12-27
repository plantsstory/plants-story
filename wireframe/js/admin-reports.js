/* Admin: reports (誤りを報告 on an entry, 報告 / 削除依頼 on a photo), admin reorganisation 2026-11-26.
   Before, the only answer to a report was 承認(削除), which deleted the whole entry even when the report was a
   small mistake in the text. Now each report shows the entry or photo, the reason and who sent it, and the
   owner chooses: 直した (fixed by hand), 記録ごと削除 / 写真を削除, or 却下.
   Statuses: pending → fixed | approved (deleted) | rejected.
   12-19: a plant page (個人の株ページ) can be reported too (target_type 'plant', target_id = the plant's id;
   20261219500000_plants_reports.sql). Its tab 「株ページ」 is added here (admin.html has the other tabs), and its
   cards reach the 株ページ section's 非表示 / 削除 through js/admin-plants.js (adminPlantAct, showPlantInAdmin).
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, loadPeopleNames, personName, fmtDate,
   imgTag, fillPrivateImages, deleteCultivar, showSection. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  var REASON = {
    duplicate: '重複している', wrong_info: '誤った情報', created_by_mistake: '間違えて作成した', spam: 'スパム・不適切な内容',
    irrelevant: '無関係な写真', inappropriate: '不適切な写真', copyright: '著作権侵害の可能性', uploaded_by_mistake: '間違えてアップロードした',
    rights: '権利の侵害', impersonation: 'なりすまし', other: 'その他'
  };
  var STATUS = { pending: '未対応', fixed: '直した', approved: '削除した', rejected: '却下' };
  // the words a plant report's reasons had on the site (js/plants.js REPORT_REASONS)
  var PLANT_REASON = { copyright: 'ほかの人の写真を使っている', inappropriate: '不適切な写真・内容', spam: 'スパム・宣伝', rights: '権利の侵害', other: 'その他' };
  var TABS = ['cultivar', 'image', 'profile', 'comment', 'plant', 'done'];
  var tab = 'cultivar';

  // the 株ページ tab and its list (admin.html is not changed for it)
  (function addPlantTab() {
    if (document.getElementById('dr-plant-content')) return;
    var before = document.querySelector('.dr-tab[data-dr-tab="done"]'), done = document.getElementById('dr-done-content');
    if (!before || !done) return;
    before.insertAdjacentHTML('beforebegin', '<button class="btn btn-sm dr-tab tab-btn" data-dr-tab="plant">株ページ <span id="dr-n-plant"></span></button>');
    done.insertAdjacentHTML('beforebegin', '<div id="dr-plant-content" class="d-none"><div id="dr-plant-list" class="d-grid gap-md"></div>'
      + '<p id="dr-plant-empty" class="desc-text">株ページへの報告はありません</p></div>');
  })();

  // the photo rows and reporter names a list of requests needs
  async function annotate(reqs) {
    // photo ids are uuids, so keep them as text (Number() turned every one into NaN and the photo never showed)
    // only well-formed uuids: one old report holds a cut id, and a single bad value fails the whole lookup
    var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var imgIds = reqs.filter(function (r) { return r.target_type === 'image' && UUID.test(String(r.target_id || '')); }).map(function (r) { return String(r.target_id).toLowerCase(); });
    var imgs = {};
    if (imgIds.length) {
      var q = await sb.from('cultivar_images').select('*').in('id', imgIds);
      ((q && q.data) || []).forEach(function (x) { imgs[x.id] = x; });
    }
    // 教えてほしい株 (11-29): a reported comment, with its words and who wrote it
    var cmIds = reqs.filter(function (r) { return r.target_type === 'comment' && /^[0-9]{1,18}$/.test(String(r.target_id || '')); }).map(function (r) { return Number(r.target_id); });
    var cms = {};
    if (cmIds.length) {
      var qc = await sb.from('ask_comments').select('id, cultivar_id, user_id, body, hidden, created_at').in('id', cmIds);
      ((qc && qc.data) || []).forEach(function (x) { cms[x.id] = x; });
    }
    // 株ページ (12-19): the plant, its owner and whether it is shown (before the plant SQL: no rows, the name stays)
    var plIds = reqs.filter(function (r) { return r.target_type === 'plant' && /^[0-9]{1,18}$/.test(String(r.target_id || '')); }).map(function (r) { return Number(r.target_id); });
    var pls = {}, plErr = null;
    if (plIds.length) {
      var qp = await sb.from('plants').select('id, user_id, cultivar_name, nickname, visibility, hidden_by_admin, status').in('id', plIds);
      if (qp && qp.error) plErr = qp.error.message;
      ((qp && qp.data) || []).forEach(function (x) { pls[x.id] = x; });
    }
    await loadPeopleNames(reqs.map(function (r) { return r.user_id; }).concat(Object.keys(imgs).map(function (k) { return imgs[k].user_id; }))
      .concat(Object.keys(pls).map(function (k) { return pls[k].user_id; }))
      .concat(Object.keys(cms).map(function (k) { return cms[k].user_id; }))
      .concat(reqs.filter(function (r) { return r.target_type === 'profile' && UUID.test(String(r.target_id || '')); }).map(function (r) { return r.target_id; })));
    reqs.forEach(function (r) {
      if (r.target_type === 'image') r._img = imgs[String(r.target_id).toLowerCase()] || null;
      else if (r.target_type === 'comment') { r._comment = cms[Number(r.target_id)] || null; r._entry = r._comment ? (allCultivars.find(function (c) { return c.id === r._comment.cultivar_id; }) || null) : null; }
      else if (r.target_type === 'profile') r._profile = UUID.test(String(r.target_id || '')) ? String(r.target_id) : null;
      else if (r.target_type === 'plant') { r._plant = pls[Number(r.target_id)] || null; r._plantErr = plErr; }
      else r._entry = allCultivars.find(function (c) { return String(c.id) === String(r.target_id); }) || null;
    });
    return reqs;
  }

  window.reportCardHtml = function (r) {
    var pending = r.status === 'pending' || !r.status;
    var reason = r.target_type === 'plant' && PLANT_REASON[r.reason] ? PLANT_REASON[r.reason]
      : r.target_type !== 'image' && r.reason === 'inappropriate' ? '不適切な内容' : (REASON[r.reason] || r.reason || '');
    var h = '<div class="item-card' + (pending ? '' : ' done') + '" data-report-id="' + r.id + '"><div style="display:flex;gap:var(--space-md);align-items:flex-start;flex-wrap:wrap;">';
    if (r.target_type === 'image') {
      h += '<div style="width:120px;flex-shrink:0;">' + (r._img ? imgTag(r._img.storage_path) + (pending ? '<div class="off-slot" data-off-slot="' + r._img.id + '"></div>' : '') : '<div class="desc-text">写真はもうありません</div>') + '</div>';
    }
    h += '<div style="flex:1;min-width:220px;">';
    var entry = r._entry || (r._img && allCultivars.find(function (c) { return (r._img.cultivar_id && c.id === r._img.cultivar_id) || c.cultivar_name === r._img.cultivar_name; }));
    if (r.target_type === 'comment') {
      h += '<div style="font-weight:600;margin-bottom:4px;">コメント · ' + (r._entry ? '<a href="#" data-open-entry="' + r._entry.id + '">' + esc(r._entry.cultivar_name) + '</a>' : esc(r.target_name || ('#' + r.target_id))) + '</div>';
      h += r._comment ? '<div style="font-size:var(--font-size-sm);white-space:pre-wrap;border-left:3px solid #ccc;padding-left:8px;margin:4px 0;">' + esc(r._comment.body) + '</div>'
        + '<div class="item-meta">書いた人: ' + esc(personName(r._comment.user_id)) + ' · ' + esc(new Date(r._comment.created_at).toLocaleString('ja-JP')) + (r._comment.hidden ? ' · <strong>非表示</strong>' : '') + '</div>'
        : '<div class="desc-text">コメントはもうありません</div>';
    } else if (r.target_type === 'plant') {
      var pl = r._plant, plId = esc(r.target_id);
      h += '<div style="font-weight:600;margin-bottom:4px;">株ページ · ' + (pl
          ? '<a href="/plant/' + plId + '/" target="_blank" rel="noopener">' + esc(pl.cultivar_name + (pl.nickname ? '（' + pl.nickname + '）' : '')) + '</a>'
          : esc(r.target_name || ('No. ' + r.target_id)) + ' <span class="text-muted">（' + (r._plantErr ? '株を読めませんでした' : '株ページはもうありません') + '）</span>') + '</div>';
      if (pl) h += '<div class="item-meta dr-plant-meta">持ち主: ' + esc(personName(pl.user_id)) + ' · No. ' + plId + ' · '
        + (pl.hidden_by_admin ? '<strong>運営が非表示</strong>' : pl.visibility === 'public' ? '公開' : '自分だけ（持ち主が非公開にしました。ページを開いても持ち主にしか見えません）')
        + (pl.status === 'gone' ? ' · 手放した' : '') + '</div>';
    } else if (r.target_type === 'profile') {
      h += '<div style="font-weight:600;margin-bottom:4px;">プロフィール · ' + esc(r._profile ? personName(r._profile) : (r.target_name || '')) + '</div>';
    } else h += '<div style="font-weight:600;margin-bottom:4px;">' + (r.target_type === 'image' ? '写真 · ' : '記録 · ')
      + (entry ? '<a href="#" data-open-entry="' + entry.id + '">' + esc(entry.cultivar_name) + '</a>' : esc(r.target_name || ('ID ' + r.target_id)) + (r.target_type === 'cultivar' ? ' <span class="text-muted">（記録はもうありません）</span>' : '')) + '</div>';
    h += '<div style="font-size:var(--font-size-sm);">理由: <strong>' + esc(reason) + '</strong></div>';
    if (r.reason_detail) h += '<div style="font-size:var(--font-size-sm);white-space:pre-wrap;margin-top:2px;">「' + esc(r.reason_detail) + '」</div>';
    h += '<div class="item-meta" style="margin-top:4px;">報告: ' + esc(r.user_id ? personName(r.user_id) : '（ログインなし）') + ' · ' + esc(new Date(r.created_at).toLocaleString('ja-JP'))
      + (r._img ? ' · 写真の投稿: ' + esc(personName(r._img.user_id)) + (r._img.credit ? '（' + esc(r._img.credit) + '）' : '') : '') + '</div>';
    if (!pending) h += '<div class="item-meta">' + esc(STATUS[r.status] || r.status) + (r.resolved_at ? ' · ' + esc(fmtDate(r.resolved_at)) : '') + '</div>';
    if (pending) {
      h += '<div class="item-actions">';
      if (r.target_type === 'comment') {
        if (r._comment) h += '<button class="btn btn-outline btn-sm" data-poster-open="comment:' + r._comment.id + '">書いた人を調べる</button>';
        h += r._comment && !r._comment.hidden ? '<button class="btn btn-outline btn-sm" data-report-act="hide-comment">コメントを隠す</button>' : '<button class="btn btn-primary btn-sm" data-report-act="fixed">片付ける</button>';
        if (r._comment) h += '<button class="btn btn-danger btn-sm" data-report-act="delete-comment">コメントを消す</button>';
      } else if (r.target_type === 'plant') {
        if (r._plant) {
          h += '<a class="btn btn-outline btn-sm" href="/plant/' + esc(r.target_id) + '/" target="_blank" rel="noopener">株ページを開く</a>'
            + '<button class="btn btn-outline btn-sm" data-report-act="plant-list">株ページの一覧で見る</button>'
            + '<button class="btn btn-outline btn-sm" data-poster-open="' + esc(r._plant.user_id) + '">持ち主を調べる</button>';
          h += r._plant.hidden_by_admin ? '<button class="btn btn-primary btn-sm" data-report-act="fixed">対応した</button>'
            : '<button class="btn btn-outline btn-sm" data-report-act="hide-plant">株ページを非表示にする</button>';
          h += '<button class="btn btn-danger btn-sm" data-report-act="delete-plant">株ページを削除</button>';
        } else h += '<button class="btn btn-primary btn-sm" data-report-act="fixed">片付ける</button>';
      } else if (r.target_type === 'profile') {
        if (r._profile) h += '<button class="btn btn-outline btn-sm" data-poster-open="' + esc(r._profile) + '">投稿者を調べる</button>';
        h += '<button class="btn btn-primary btn-sm" data-report-act="fixed">対応した</button>';
      } else if (r.target_type === 'cultivar') {
        if (r._entry) h += '<button class="btn btn-outline btn-sm" data-open-entry="' + r._entry.id + '">記録を開いて直す</button>';
        h += '<button class="btn btn-primary btn-sm" data-report-act="fixed">直した</button>';
        if (r._entry) h += '<button class="btn btn-danger btn-sm" data-report-act="delete-entry">記録ごと削除</button>';
      } else {
        h += r._img ? '<button class="btn btn-primary btn-sm" data-report-act="fixed">対応した</button><button class="btn btn-danger btn-sm" data-report-act="delete-photo">写真を削除</button>' : '<button class="btn btn-primary btn-sm" data-report-act="fixed">片付ける</button>';
      }
      h += '<button class="btn btn-outline btn-sm" data-report-act="rejected">却下（問題なし）</button>'
        + '<button class="btn btn-outline btn-sm" data-case-from="report" data-case-src="' + r.id + '">受付簿に入れる</button></div>';
    }
    return h + '</div></div></div>';
  };

  var cache = {};
  window.reportById = function (id) { return cache[Number(id)] || null; };
  window.reportReasonLabel = function (k) { return REASON[k] || k || ''; };
  window.loadDeletionRequests = async function () {
    var open = await sb.from('deletion_requests').select('*').eq('status', 'pending').order('created_at', { ascending: false });
    if (open.error) { toast('報告の取得エラー: ' + open.error.message); return; }
    var done = await sb.from('deletion_requests').select('*').neq('status', 'pending').order('resolved_at', { ascending: false, nullsFirst: false }).limit(40);
    var all = await annotate((open.data || []).concat((done && done.data) || []));
    all.forEach(function (r) { cache[r.id] = r; });
    var pend = all.filter(function (r) { return r.status === 'pending'; });
    var lists = {
      cultivar: pend.filter(function (r) { return r.target_type === 'cultivar'; }),
      image: pend.filter(function (r) { return r.target_type === 'image'; }),
      profile: pend.filter(function (r) { return r.target_type === 'profile'; }),
      comment: pend.filter(function (r) { return r.target_type === 'comment'; }),
      plant: pend.filter(function (r) { return r.target_type === 'plant'; }),
      done: all.filter(function (r) { return r.status !== 'pending'; })
    };
    TABS.forEach(function (k) {
      if (!document.getElementById('dr-' + k + '-list')) return;
      document.getElementById('dr-' + k + '-list').innerHTML = lists[k].map(window.reportCardHtml).join('');
      document.getElementById('dr-' + k + '-empty').style.display = lists[k].length ? 'none' : '';
    });
    document.getElementById('dr-n-cultivar').textContent = lists.cultivar.length ? '(' + lists.cultivar.length + ')' : '';
    document.getElementById('dr-n-image').textContent = lists.image.length ? '(' + lists.image.length + ')' : '';
    document.getElementById('dr-n-profile').textContent = lists.profile.length ? '(' + lists.profile.length + ')' : '';
    var nc = document.getElementById('dr-n-comment'); if (nc) nc.textContent = lists.comment.length ? '(' + lists.comment.length + ')' : '';
    var np = document.getElementById('dr-n-plant'); if (np) np.textContent = lists.plant.length ? '(' + lists.plant.length + ')' : '';
    loadAllComments();
    fillPrivateImages(document.getElementById('sec-delete-requests'));
  };

  // ---------- every comment (教えてほしい株, 11-29) ----------
  var allComments = [];
  function rpcError(r) { return (r.error && r.error.message) || (r.data && r.data.success === false && r.data.error) || null; }
  async function deleteComment(id) { return rpcError(await sb.rpc('admin_delete_ask_comment', { p_id: Number(id) })); }
  async function loadAllComments() {
    var host = document.getElementById('cm-all'); if (!host) return;
    var q = await sb.from('ask_comments').select('id, cultivar_id, user_id, body, hidden, created_at').order('created_at', { ascending: false }).limit(300);
    if (q.error) { host.innerHTML = '<p class="desc-text">コメントを読めませんでした（SQL がまだ入っていないかもしれません）: ' + esc(q.error.message) + '</p>'; return; }
    allComments = q.data || [];
    await loadPeopleNames(allComments.map(function (c) { return c.user_id; }));
    allComments.forEach(function (c) { c._entry = allCultivars.find(function (x) { return x.id === c.cultivar_id; }) || null; });
    drawAllComments();
  }
  function drawAllComments() {
    var host = document.getElementById('cm-all'); if (!host) return;
    var w = ((document.getElementById('cm-q') || {}).value || '').trim().toLowerCase();
    var hid = (document.getElementById('cm-hidden-only') || {}).checked;
    var list = allComments.filter(function (c) {
      if (hid && !c.hidden) return false;
      if (!w) return true;
      return [c.body, c._entry && c._entry.cultivar_name, personName(c.user_id), '#' + c.id].some(function (t) { return String(t || '').toLowerCase().indexOf(w) !== -1; });
    });
    var n = document.getElementById('cm-all-n'); if (n) n.textContent = '(' + list.length + (list.length !== allComments.length ? ' / ' + allComments.length : '') + ')';
    host.innerHTML = list.length ? list.map(function (c) {
      return '<div class="item-card" data-cm-id="' + c.id + '"><div style="font-weight:600;margin-bottom:4px;">コメント #' + c.id + ' · '
        + (c._entry ? '<a href="#" data-open-entry="' + c._entry.id + '">' + esc(c._entry.cultivar_name) + '</a>' : '<span class="text-muted">（株はもうありません）</span>') + '</div>'
        + '<div class="ap-comment">' + esc(c.body) + '</div>'
        + '<div class="item-meta">書いた人: ' + esc(personName(c.user_id)) + ' · ' + esc(new Date(c.created_at).toLocaleString('ja-JP')) + (c.hidden ? ' · <strong>非表示</strong>' : '') + '</div>'
        + '<div class="item-actions"><button class="btn btn-outline btn-sm" data-poster-open="comment:' + c.id + '">書いた人を調べる</button>'
        + (c.hidden ? '<button class="btn btn-outline btn-sm" data-cm-act="show">表示に戻す</button>' : '<button class="btn btn-outline btn-sm" data-cm-act="hide">隠す</button>')
        + '<button class="btn btn-danger btn-sm" data-cm-act="delete">消す</button></div></div>';
    }).join('') : '<p class="desc-text">' + (allComments.length ? '当てはまるコメントはありません' : 'コメントはまだありません') + '</p>';
  }
  document.addEventListener('input', function (e) { if (e.target && (e.target.id === 'cm-q' || e.target.id === 'cm-hidden-only')) drawAllComments(); });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'cm-hidden-only') drawAllComments(); });
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-cm-act]'); if (!b) return;
    var card = b.closest('[data-cm-id]'); var id = Number(card.getAttribute('data-cm-id')); var act = b.getAttribute('data-cm-act');
    if (act === 'delete' && !confirm('コメント #' + id + ' を削除しますか？サイトからは消え、取り消せません（投稿の記録に内容の写しは残ります）。')) return;
    card.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    var err = act === 'delete' ? await deleteComment(id) : rpcError(await sb.rpc('admin_hide_ask_comment', { p_id: id, p_hidden: act === 'hide' }));
    if (err) { toast('できませんでした: ' + err); card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
    toast(act === 'delete' ? 'コメントを削除しました' : act === 'hide' ? 'コメントを隠しました' : '表示に戻しました');
    await loadAllComments();
  });

  // the open reports about one entry and its photos (the entry page)
  window.reportsFor = async function (c, photos) {
    var r1 = await sb.from('deletion_requests').select('*').eq('status', 'pending').eq('target_type', 'cultivar').eq('target_id', String(c.id));
    var ids = (photos || []).map(function (p) { return String(p.id); });
    var r2 = ids.length ? await sb.from('deletion_requests').select('*').eq('status', 'pending').eq('target_type', 'image').in('target_id', ids) : { data: [] };
    var list = await annotate(((r1 && r1.data) || []).concat((r2 && r2.data) || []));
    list.forEach(function (r) { cache[r.id] = r; });
    return list;
  };

  function pickTab(k) {
    var t = document.querySelector('.dr-tab[data-dr-tab="' + k + '"]');
    if (!t) return;
    tab = k;
    document.querySelectorAll('.dr-tab').forEach(function (x) { x.classList.toggle('active', x === t); });
    TABS.forEach(function (n) { var el = document.getElementById('dr-' + n + '-content'); if (el) el.classList.toggle('d-none', n !== tab); });
  }
  document.querySelectorAll('.dr-tab').forEach(function (t) {
    t.addEventListener('click', function () { pickTab(t.getAttribute('data-dr-tab')); });
  });
  // 「報告 N」 on a plant in the 株ページ section opens this page on the 株ページ tab
  document.addEventListener('click', function (e) {
    var g = e.target.closest && e.target.closest('[data-dr-go]');
    if (g) pickTab(g.getAttribute('data-dr-go'));
  });

  async function setStatus(id, status) {
    var u = await sb.from('deletion_requests').update({ status: status, resolved_at: new Date().toISOString() }).eq('id', id).select('id');
    if (u.error) return u.error.message;
    if (!u.data || !u.data.length) return '更新が許可されませんでした';
    return null;
  }

  async function after() {
    var sec = document.getElementById('sec-delete-requests');
    if (sec && !sec.classList.contains('hidden')) await window.loadDeletionRequests();
    var ent = document.getElementById('sec-entry');
    if (ent && !ent.classList.contains('hidden') && window.renderEntry) window.renderEntry();
    if (window.refreshInbox) window.refreshInbox();
  }

  // a profile report: open the poster lookup for that account
  document.addEventListener('click', function (e) {
    var p = e.target.closest && e.target.closest('[data-poster-open]');
    if (p) { e.preventDefault(); openPosterLookup(p.getAttribute('data-poster-open')); }
  });

  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-report-act]');
    if (!b) return;
    var card = b.closest('[data-report-id]');
    var r = cache[Number(card.getAttribute('data-report-id'))];
    if (!r) return;
    var act = b.getAttribute('data-report-act');
    card.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    var err = null;
    if (act === 'fixed' || act === 'rejected') {
      err = await setStatus(r.id, act);
      if (!err) toast(act === 'fixed' ? '「直した」にしました' : '却下しました');
    } else if (act === 'hide-comment' && r._comment) {
      var hc = await sb.rpc('admin_hide_ask_comment', { p_id: r._comment.id, p_hidden: true });
      err = hc.error ? hc.error.message : (hc.data && hc.data.success === false ? hc.data.error : null);
      if (!err) err = await setStatus(r.id, 'approved');
      if (!err) toast('コメントを隠しました');
    } else if (act === 'delete-comment' && r._comment) {
      if (!confirm('このコメントを削除しますか？サイトからは消え、取り消せません（投稿の記録に内容の写しは残ります）。')) { card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
      err = await deleteComment(r._comment.id);
      if (!err) err = await setStatus(r.id, 'approved');
      if (!err) toast('コメントを削除しました');
    } else if (act === 'plant-list') {
      card.querySelectorAll('button').forEach(function (x) { x.disabled = false; });
      if (window.showPlantInAdmin) window.showPlantInAdmin(r.target_id, r._plant ? (r._plant.nickname || r._plant.cultivar_name) : '');
      return;
    } else if ((act === 'hide-plant' || act === 'delete-plant') && r._plant) {
      // the 株ページ section's own dialogs (asks first, a reason for the record); a delete closes the plant's reports
      var done = window.adminPlantAct ? await window.adminPlantAct(r.target_id, act === 'hide-plant' ? 'hide' : 'delete') : false;
      if (!done) { card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
      if (act === 'hide-plant') err = await setStatus(r.id, 'fixed');
    } else if (act === 'delete-entry' && r._entry) {
      var ok = await deleteCultivar(r._entry.id, r._entry.cultivar_name);   // asks first; closes this report too
      if (!ok) { card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
    } else if (act === 'delete-photo' && r._img) {
      var onPlant = window.plantNoteForImages ? await window.plantNoteForImages([r._img.id]) : '';
      if (!confirm('この写真を削除しますか？ファイルも消え、取り消せません。' + onPlant)) { card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
      var res = await window.deletePhotoFully(r._img);
      if (!res.ok) err = res.error;
      else toast('写真を削除しました' + (res.fileError ? '（ファイルは消せませんでした）' : ''));
    }
    if (err) { toast('できませんでした: ' + err); card.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); return; }
    await after();
  });
})();
