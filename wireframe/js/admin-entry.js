/* Admin: one entry on one page (admin reorganisation 2026-11-26). Everything about a name in one place:
   its facts, the reports and AI suggestions waiting on it, its origins (edit / delete / re-research),
   its photos, its change history with undo, and verification.
   Also the two deletes that must take files with them: a photo (row + file) and a whole entry
   (row + photo rows + photo files + parent photos), each closing the open reports about what it removed.
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, allImageRows, photosOf, personName, entryUrl,
   gateState, GATE_LABEL, fmtDate, originsTableHtml, editCultivar, deleteCultivar, reresearchCultivar,
   photoCardHtml, imgTag, fillPrivateImages, showSection, loadAllCultivars. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }

  // ---------- deletes ----------
  // files by bucket: pv:<path> lives in private-images, everything else in gallery-images
  async function removeFiles(paths) {
    var pub = [], priv = [], errs = [];
    (paths || []).forEach(function (p) { if (!p) return; if (/^pv:/.test(p)) priv.push(p.slice(3)); else pub.push(p); });
    if (pub.length) { var a = await sb.storage.from('gallery-images').remove(pub); if (a.error) errs.push(a.error.message); }
    if (priv.length) { var b = await sb.storage.from('private-images').remove(priv); if (b.error) errs.push(b.error.message); }
    return errs;
  }
  window.removePhotoFiles = removeFiles;

  async function closeReports(type, ids) {
    if (!ids.length) return;
    await sb.from('deletion_requests').update({ status: 'approved', resolved_at: new Date().toISOString() })
      .eq('target_type', type).in('target_id', ids.map(String)).eq('status', 'pending');
  }

  // one photo: the row first (so a failure leaves nothing half gone), then its file
  window.deletePhotoFully = async function (row) {
    var d = await sb.from('cultivar_images').delete().eq('id', row.id).select('id');
    if (d.error) return { ok: false, error: d.error.message };
    if (!d.data || !d.data.length) return { ok: false, error: '削除が許可されませんでした（権限）' };
    var errs = await removeFiles([row.storage_path]);
    await closeReports('image', [row.id]);
    return { ok: true, fileError: errs.join(' / ') || null };
  };

  function parentPhotoPaths(c) {
    var out = [];
    (c.origins || []).forEach(function (o) {
      if (o && o._type === 'formula' && o.formula) {
        if (o.formula.motherPhoto) out.push(o.formula.motherPhoto);
        if (o.formula.fatherPhoto) out.push(o.formula.fatherPhoto);
      }
    });
    return out;
  }

  // a whole entry: read what belongs to it, delete the entry row, then its photo rows and every file
  window.deleteCultivarFully = async function (c) {
    var a = await sb.from('cultivar_images').select('id, storage_path').eq('cultivar_id', c.id);
    var b = await sb.from('cultivar_images').select('id, storage_path').eq('cultivar_name', c.cultivar_name).is('cultivar_id', null);
    if (a.error || b.error) return { ok: false, error: (a.error || b.error).message };
    var seen = {}, rows = (a.data || []).concat(b.data || []).filter(function (r) { if (seen[r.id]) return false; seen[r.id] = true; return true; });
    var del = await sb.from('cultivars').delete().eq('id', c.id).select('id');
    if (del.error) return { ok: false, error: del.error.message };
    if (!del.data || !del.data.length) return { ok: false, error: '削除が許可されませんでした（権限）' };
    var ids = rows.map(function (r) { return r.id; });
    if (ids.length) {
      var di = await sb.from('cultivar_images').delete().in('id', ids);
      if (di.error) return { ok: false, error: '記録は消えましたが写真の行が残りました: ' + di.error.message };
    }
    // a parent photo another entry still shows stays (a formula can be copied to a sibling entry)
    var others = {};
    (window.allCultivars || []).forEach(function (x) { if (x.id !== c.id) parentPhotoPaths(x).forEach(function (p) { others[p] = true; }); });
    var parents = parentPhotoPaths(c).filter(function (p) { return !others[p]; });
    var paths = rows.map(function (r) { return r.storage_path; }).concat(parents).filter(function (p, i, all) { return p && all.indexOf(p) === i; });
    var errs = await removeFiles(paths);
    await closeReports('cultivar', [c.id]);
    await closeReports('image', ids);
    return { ok: true, photos: ids.length, fileErrors: errs.length };
  };

  // ---------- the entry page ----------
  window.openEntry = function (id) {
    window._openEntryId = Number(id);
    showSection('entry', 'cultivars');
    window.renderEntry();
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-open-entry]');
    if (!a) return;
    e.preventDefault();
    window.openEntry(a.getAttribute('data-open-entry'));
  });
  document.getElementById('btn-entry-back').addEventListener('click', function () { showSection('cultivars'); });

  window.renderEntry = async function () {
    var root = document.getElementById('entry-root');
    var c = allCultivars.find(function (x) { return x.id === window._openEntryId; });
    if (!c) { root.innerHTML = '<p class="desc-text">この記録は見つかりません（削除された可能性があります）。</p>'; return; }
    var st = gateState(c), photos = photosOf(c);
    var reCheck = String(c.verification_note || '').indexOf('[要再確認]') === 0;
    // the name, the kind and the records are drawn as the public page draws them, and edited in place
    // (admin-record-edit.js); the facts nobody types stay as one small line above
    // the blue band (redesign 12-22): whether visitors see this name, what it lacks, and the rest of the actions
    var MISS = { record: '記録', locality: '産地', context: '手がかり', author: '記載者', year: '発表年', place: '分布', publication: '原記載', source: '公的な出典',
      parents: '親', person: '作った人', evidence: '出典か説明' };
    var miss = window.RecordGate && RecordGate.gate ? (RecordGate.gate(c).missing || []) : [];
    var seen = c.is_private ? '<b>来た人には出ていません</b>: 非公開の名前'
      : st === 'ok' ? '<b>来た人に見えています</b>'
      : st === 'researching' ? '<b>来た人に見えています</b>: いま AI が調べています'
      : st === 'failed' ? '<b>来た人に見えています</b>: AI の調査が止まっています'
      : '<b>来た人に見えています</b>（「記録不足」の印つき）' + (miss.length ? ': 足りないもの ' + miss.map(function (k) { return MISS[k] || k; }).join('・') : '');
    var verified = c.type === 'seedling' ? '' : c.verified_at ? (reCheck ? '要再確認' : '検証済') : '未検証';
    var html = '<div class="adm-state">'
      + '<span class="adm-state__t">' + seen + (verified ? '<span class="adm-state__v">' + verified + '</span>' : '') + '</span>'
      + '<span class="adm-state__acts">'
      + (c.type === 'species' ? '<span id="entry-traits-cta" hidden></span>' : '')   // admin-traits.js: the AI button, while a field is empty
      + (c.is_private ? '' : '<a class="adm-btn" href="' + esc(entryUrl(c.cultivar_name)) + '" target="_blank" rel="noopener">公開ページ ↗</a>')
      + '<details class="adm-more"><summary>その他の操作</summary><div class="adm-more__in">'
      + '<div class="adm-acts"><button class="adm-btn" id="rr-btn-' + c.id + '" data-entry-act="research">由来を AI で調べ直す</button>'
      + (c.type === 'species' ? '<button class="adm-btn" data-entry-act="traits">生え方・葉柄の断面へ</button>' : '')
      + '<button class="adm-btn adm-btn--danger" data-entry-act="delete">この名前を消す</button></div>'
      + '<p class="adm-facts">#' + c.id + ' · 投稿 ' + esc(personName(c.user_id)) + ' · 登録 ' + esc(fmtDate(c.created_at)) + ' · 更新 ' + esc(fmtDate(c.changed_at || c.updated_at))
      + ' · 写真 ' + photos.length + ' 枚' + (c.ai_status ? ' · AI 調査 ' + esc(c.ai_status) : '')
      + ((c.tags || []).length ? ' · タグ ' + esc((c.tags || []).join(' · ')) : '') + '</p>'
      + '</div></details></span></div>';
    html += '<div class="entry-block" id="entry-reports"></div>';
    html += '<div class="entry-block" id="entry-suggest"></div>';
    html += window.recordEditHtml ? window.recordEditHtml(c) : '<div class="entry-block"><h3>由来</h3>' + originsTableHtml([c]) + '</div>';
    // 名前の意味 (12-24): admin-meaning.js fills it
    if (c.type === 'species') html += '<div class="entry-block" id="entry-meaning"></div>';
    // 生え方・葉柄の断面 (12-22): admin-traits.js fills it
    if (c.type === 'species') html += '<div class="entry-block" id="entry-traits"></div>';
    if (c.type !== 'seedling') {
      html += '<div class="entry-block"><h3>検証</h3><div class="stat-card" style="font-size:var(--font-size-sm);">'
        + (c.verified_at ? (reCheck ? '<strong style="color:#a8712e;">要再確認</strong> ' : '✓ 検証済 ') + esc(fmtDate(c.verified_at)) + ' — ' + esc(String(c.verification_note || '').replace(/^\[要再確認\]\s*/, ''))
          : '未検証') + '<div class="item-actions">'
        + (c.verified_at
          ? (reCheck ? '<button class="btn btn-primary btn-sm" data-entry-verify="on">確認し直した</button>' : '') + '<button class="btn btn-outline btn-sm" data-entry-verify="off">検証済を外す</button>'
          : '<input class="form-input" id="entry-verify-note" placeholder="照合した出典（例: IPNI と照合）" style="max-width:320px;font-size:var(--font-size-xs);"> <button class="btn btn-primary btn-sm" data-entry-verify="on">出典を確認して検証済にする</button>')
        + '</div></div></div>';
    }
    html += '<div class="entry-block"><h3>写真（' + photos.length + '）</h3><div id="entry-photos" class="card-grid-sm"></div></div>';
    var parents = parentPhotoPaths(c);
    if (parents.length && !window.recordEditHtml) html += '<div class="entry-block"><h3>親株の写真</h3><div class="card-grid-sm">' + parents.map(function (p) { return '<div class="photo-card">' + imgTag(p) + '</div>'; }).join('') + '</div></div>';
    html += '<div class="entry-block"><h3>変更の履歴</h3><div id="entry-history" class="stat-card"></div></div>';
    root.innerHTML = html;
    if (window.recordEditAfterRender) window.recordEditAfterRender();
    fillPrivateImages(root);   // a 非公開 seedling's parent photos (pv:) get their signed address

    // photos: the full rows (credit, caption, link)
    var pr = await sb.from('cultivar_images').select('*').in('id', photos.map(function (p) { return p.id; }).concat([-1])).order('display_order').order('created_at', { ascending: false });
    var ph = document.getElementById('entry-photos');
    if (ph) { ph.innerHTML = ((pr && pr.data) || []).map(function (img) { return photoCardHtml(img, { noEntry: true }); }).join('') || '<p class="desc-text">写真はありません</p>'; fillPrivateImages(ph); }
    fillPrivateImages(root);

    // reports about this entry or its photos
    var rep = document.getElementById('entry-reports');
    if (rep && window.reportsFor) {
      var list = await window.reportsFor(c, photos);
      rep.innerHTML = list.length ? '<h3>届いている報告（' + list.length + '）</h3><div class="d-grid gap-md">' + list.map(window.reportCardHtml).join('') + '</div>' : '';
    }
    // AI suggestions waiting on this entry
    var sg = document.getElementById('entry-suggest');
    if (sg) {
      var s = await sb.from('ai_suggestions').select('*').eq('cultivar_id', c.id).eq('status', 'pending').order('field');
      var rows = (s && s.data) || [];
      sg.innerHTML = rows.length && window.aiSuggestionRowHtml ? '<h3>AI の提案（' + rows.length + '）</h3><div class="stat-card">' + rows.map(window.aiSuggestionRowHtml).join('') + '</div>' : '';
    }
    if (window.loadEntryTraits && c.type === 'species') window.loadEntryTraits(c);
    if (window.loadEntryMeaning && c.type === 'species') window.loadEntryMeaning(c);
    if (window.loadOriginHistory) window.loadOriginHistory({ host: document.getElementById('entry-history'), cultivarId: c.id, limit: 30, open: true });
  };

  document.getElementById('entry-root').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-entry-act], [data-entry-verify]');
    if (!b) return;
    var c = allCultivars.find(function (x) { return x.id === window._openEntryId; });
    if (!c) return;
    var act = b.getAttribute('data-entry-act');
    if (act === 'edit') return editCultivar(c.id);
    if (act === 'research') return reresearchCultivar(c.id);
    if (act === 'traits') {   // further down this page (admin-traits.js), with its own AI button
      var more = b.closest('details'), tr = document.getElementById('entry-traits');
      if (more) more.open = false;
      if (tr) { tr.style.scrollMarginTop = '72px'; tr.scrollIntoView({ block: 'start' }); }
      return;
    }
    if (act === 'delete') {
      var done = await deleteCultivar(c.id, c.cultivar_name);
      if (done) showSection('cultivars');
      return;
    }
    var v = b.getAttribute('data-entry-verify');
    if (v) {
      var on = v === 'on';
      var noteEl = document.getElementById('entry-verify-note');
      var note = noteEl ? noteEl.value.trim() : String(c.verification_note || '').replace(/^\[要再確認\]\s*/, '');
      if (on && noteEl && !note) { toast('照合した出典を一言書いてください'); return; }
      b.disabled = true;
      var r = await sb.rpc('set_cultivar_verification', { p_id: c.id, p_verified: on, p_note: note || null });
      if (r.error || (r.data && r.data.success === false)) { toast('エラー: ' + ((r.error && r.error.message) || (r.data && r.data.error))); b.disabled = false; return; }
      toast(on ? '検証済にしました' : '外しました');
      await loadAllCultivars();
      if (window.refreshInbox) window.refreshInbox();
    }
  });
})();
