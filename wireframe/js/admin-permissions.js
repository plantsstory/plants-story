/* Admin: 許可の記録 (2026-12-05, Yuta: 運営として、許可をもらった写真を載せる; 由来も運営で載せたい).
   Since 12-05 (20261204l) both are put up from 「運営として載せる」 (admin-official.js); a story's record has
   kind 'origin', the record's id and its first words, and is taken down with revoke_official_origin.
   Every photo put up 「運営として」 has a permission record here: who took it, their Instagram, when and how they
   said yes, what they allowed, and a picture of the exchange (kept in the admin's private folder). When the
   photographer asks to take it down, 「外してほしいと言われた」 deletes the photo (row and file, as 写真 → 削除 does)
   and keeps the record with the day and a note. Nothing here is shown on the site.
   The SQL is supabase/migrations/20261205120000_official_photos.sql.
   Since 12-05 (20261204m) a whole post can be made as 運営 too (「運営として載せる → 新しく投稿」, official-post.js):
   its record has kind 'post' (the provider and the entry), and the photos that came with it point to it (post_id).
   The post's card shows them together, and 「外してほしいと言われた」 takes down the provider's records
   (revoke_official_post) and those photos at once. SQL: 20261205140000_official_posts.sql.
   Uses admin.html globals: sb, toast, escapeHtml, imgTag, fillPrivateImages, fmtDate, allImageRows, deletePhotoFully. */
(function () {
  'use strict';
  var rows = [];
  function esc(s) { return escapeHtml(s == null ? '' : String(s)); }
  function $(id) { return document.getElementById(id); }
  function todayJst() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }

  async function load() {
    var box = $('pp-list'), stats = $('pp-stats');
    if (!box) return;
    box.innerHTML = '<p class="desc-text">読み込み中…</p>';
    var r = await sb.from('photo_permissions').select('*').order('created_at', { ascending: false });
    if (r.error) {
      box.innerHTML = '<p class="desc-text">読めませんでした: ' + esc(r.error.message)
        + '<br>まだなら、Supabase の SQL Editor で supabase/migrations/20261205120000_official_photos.sql と 20261205130000_official_origins.sql を実行してください。</p>';
      if (stats) stats.textContent = '';
      return;
    }
    rows = r.data || [];
    render();
  }

  function render() {
    var box = $('pp-list'), stats = $('pp-stats'), f = ($('pp-filter') || {}).value || 'live', k = ($('pp-kind') || {}).value || '';
    var live = rows.filter(function (p) { return !p.revoked_on; }).length;
    if (stats) stats.textContent = '掲載中 ' + live + ' 件 · 外した ' + (rows.length - live) + ' 件';
    var posts = {};
    rows.forEach(function (p) { if (p.kind === 'post') posts[p.id] = p; });
    var list = rows.filter(function (p) {
      if (!(f === 'all' ? true : f === 'revoked' ? !!p.revoked_on : !p.revoked_on) || !(!k || (p.kind || 'photo') === k)) return false;
      // a photo that came with a post is shown on the post's card (unless only photos are listed)
      return !(k !== 'photo' && p.post_id && posts[p.post_id]);
    });
    if (!list.length) { box.innerHTML = '<p class="desc-text">' + (rows.length ? 'この絞り込みに当たる記録はありません' : 'まだ記録はありません。「運営として載せる」で写真や由来の説を載せると、ここに残ります。') + '</p>'; return; }
    box.innerHTML = list.map(card).join('');
    fillPrivateImages(box);
  }

  function linkedPhotos(p) { return rows.filter(function (x) { return x.post_id === p.id; }); }
  function card(p) {
    if (p.kind === 'origin') return originCard(p);
    if (p.kind === 'post') return postCard(p);
    var gone = !p.image_id;
    var h = '<div class="photo-card pp-card" data-pp-id="' + p.id + '">'
      + '<div style="position:relative;">' + (p.storage_path && !gone ? imgTag(p.storage_path) : '<div class="pp-gone">写真は外しました</div>') + '</div>'
      + '<div class="photo-body">'
      + '<div class="adm-text-truncate"><strong>' + esc(p.cultivar_name || '') + '</strong></div>'
      + '<div class="item-meta">撮影: ' + esc(p.photographer) + (p.photographer_instagram ? ' · <a href="https://www.instagram.com/' + esc(p.photographer_instagram) + '/" target="_blank" rel="noopener noreferrer">@' + esc(p.photographer_instagram) + '</a>' : '') + '</div>'
      + '<div class="item-meta">許可: ' + esc(p.granted_on ? p.granted_on.replace(/-/g, '.') : '日付なし') + (p.granted_via ? ' · ' + esc(p.granted_via) : '') + '</div>'
      + (p.scope ? '<div class="item-meta">範囲・メモ: ' + esc(p.scope) + '</div>' : '')
      + (p.evidence_path ? '<div class="item-meta">やり取り:</div><a href="#" data-pp-evidence="' + esc(p.evidence_path) + '">' + imgTag(p.evidence_path, 'pp-evidence') + '</a>' : '<div class="item-meta" style="color:#a8712e;">やり取りの画像なし</div>')
      + '<div class="item-meta">記録: ' + esc(fmtDate(p.created_at)) + '</div>';
    if (p.revoked_on) {
      h += '<div class="item-meta" style="color:var(--color-danger,#c0392b);">外した: ' + esc(p.revoked_on.replace(/-/g, '.')) + (p.revoked_note ? ' · ' + esc(p.revoked_note) : '') + '</div>';
    } else {
      h += '<div><button type="button" class="btn btn-sm btn-danger" data-pp-revoke="' + p.id + '">外してほしいと言われた</button></div>';
    }
    return h + '</div></div>';
  }

  // a story put up as 運営: its first words stand where a photo would
  function originCard(p) {
    var h = '<div class="photo-card pp-card pp-card--origin" data-pp-id="' + p.id + '">'
      + '<div class="pp-story"><span class="pp-story__kind">由来の説</span>' + (p.revoked_on ? '<span class="pp-story__gone">サイトから外しました</span>' : '')
      + '<p>' + esc(p.excerpt || '') + (p.excerpt && p.excerpt.length >= 200 ? '…' : '') + '</p></div>'
      + '<div class="photo-body">'
      + '<div class="adm-text-truncate"><strong>' + esc(p.cultivar_name || '') + '</strong></div>'
      + (p.cultivar_name && !p.revoked_on ? '<div class="item-meta"><a href="https://aroidorigins.com/' + esc(String(entryUrl(p.cultivar_name)).replace(/^\/+/, '')) + '" target="_blank" rel="noopener">サイトで開く</a></div>' : '')
      + '<div class="item-meta">話してくれた人: ' + esc(p.photographer) + (p.photographer_instagram ? ' · <a href="https://www.instagram.com/' + esc(p.photographer_instagram) + '/" target="_blank" rel="noopener noreferrer">@' + esc(p.photographer_instagram) + '</a>' : '') + '</div>'
      + '<div class="item-meta">許可: ' + esc(p.granted_on ? p.granted_on.replace(/-/g, '.') : '日付なし') + (p.granted_via ? ' · ' + esc(p.granted_via) : '') + '</div>'
      + (p.scope ? '<div class="item-meta">範囲・メモ: ' + esc(p.scope) + '</div>' : '')
      + (p.evidence_path ? '<div class="item-meta">やり取り:</div><a href="#" data-pp-evidence="' + esc(p.evidence_path) + '">' + imgTag(p.evidence_path, 'pp-evidence') + '</a>' : '<div class="item-meta" style="color:#a8712e;">やり取りの画像なし</div>')
      + '<div class="item-meta">記録: ' + esc(fmtDate(p.created_at)) + '</div>';
    if (p.revoked_on) {
      h += '<div class="item-meta" style="color:var(--color-danger,#c0392b);">外した: ' + esc(p.revoked_on.replace(/-/g, '.')) + (p.revoked_note ? ' · ' + esc(p.revoked_note) : '') + '</div>';
    } else {
      h += '<div><button type="button" class="btn btn-sm btn-danger" data-pp-revoke="' + p.id + '">外してほしいと言われた</button></div>';
    }
    return h + '</div></div>';
  }

  // a post made as 運営: the provider, the entry, its first words and the photos that came with it
  function postCard(p) {
    var ph = linkedPhotos(p);
    var thumbs = ph.map(function (x) { return x.image_id && x.storage_path ? '<span class="pp-post__ph">' + imgTag(x.storage_path) + '</span>' : '<span class="pp-post__ph pp-gone">外した</span>'; }).join('');
    var h = '<div class="photo-card pp-card pp-card--origin pp-card--post" data-pp-id="' + p.id + '">'
      + '<div class="pp-story"><span class="pp-story__kind">投稿</span>' + (p.revoked_on ? '<span class="pp-story__gone">サイトから外しました</span>' : '')
      + (thumbs ? '<div class="pp-post__phs">' + thumbs + '</div>' : '')
      + '<p>' + esc(p.excerpt || '（由来の文なし）') + (p.excerpt && p.excerpt.length >= 200 ? '…' : '') + '</p></div>'
      + '<div class="photo-body">'
      + '<div class="adm-text-truncate"><strong>' + esc(p.cultivar_name || '') + '</strong></div>'
      + (p.cultivar_name ? '<div class="item-meta"><a href="https://aroidorigins.com/' + esc(String(entryUrl(p.cultivar_name)).replace(/^\/+/, '')) + '" target="_blank" rel="noopener">サイトで開く</a></div>' : '')
      + '<div class="item-meta">提供者: ' + esc(p.photographer) + (p.photographer_instagram ? ' · <a href="https://www.instagram.com/' + esc(p.photographer_instagram) + '/" target="_blank" rel="noopener noreferrer">@' + esc(p.photographer_instagram) + '</a>' : '') + '</div>'
      + '<div class="item-meta">写真 ' + ph.length + ' 枚</div>'
      + '<div class="item-meta">許可: ' + esc(p.granted_on ? p.granted_on.replace(/-/g, '.') : '日付なし') + (p.granted_via ? ' · ' + esc(p.granted_via) : '') + '</div>'
      + (p.scope ? '<div class="item-meta">範囲・メモ: ' + esc(p.scope) + '</div>' : '')
      + (p.evidence_path ? '<div class="item-meta">やり取り:</div><a href="#" data-pp-evidence="' + esc(p.evidence_path) + '">' + imgTag(p.evidence_path, 'pp-evidence') + '</a>' : '<div class="item-meta" style="color:#a8712e;">やり取りの画像なし</div>')
      + '<div class="item-meta">記録: ' + esc(fmtDate(p.created_at)) + '</div>';
    if (p.revoked_on) {
      h += '<div class="item-meta" style="color:var(--color-danger,#c0392b);">外した: ' + esc(p.revoked_on.replace(/-/g, '.')) + (p.revoked_note ? ' · ' + esc(p.revoked_note) : '') + '</div>';
    } else {
      h += '<div><button type="button" class="btn btn-sm btn-danger" data-pp-revoke="' + p.id + '">外してほしいと言われた</button></div>';
    }
    return h + '</div></div>';
  }

  // the provider's records go (revoke_official_post), then each photo that came with the post, as a photo is taken down
  async function revokePost(p) {
    var ph = linkedPhotos(p).filter(function (x) { return !x.revoked_on; });
    var note = window.prompt('「' + p.photographer + '」さんの投稿（' + (p.cultivar_name || '') + '）をサイトから外します。この人の由来の記録とその投票、写真 ' + ph.length + ' 枚（ファイルも）が消え、元に戻せません。名前のページは残り、投稿者は「運営」になります。\n記録に残すメモ（例: 12/6 DMで外してほしいと連絡）', '');
    if (note === null) return;
    note = note.trim().slice(0, 1000) || null;
    var r = await sb.rpc('revoke_official_post', { p_permission_id: p.id, p_note: note });
    if (r.error || !r.data || r.data.success === false) { toast('外せませんでした: ' + ((r.error && r.error.message) || (r.data && r.data.error) || '')); return; }
    var failed = 0;
    for (var i = 0; i < ph.length; i++) { if (!(await takeDownPhoto(ph[i], note))) failed++; }
    toast(failed ? '記録は外しましたが、写真 ' + failed + ' 枚を外せませんでした。写真のカードから外してください' : '投稿を外して、記録に残しました（記録 ' + (r.data.removed || 0) + ' 件・写真 ' + ph.length + ' 枚）');
    if (typeof loadAllCultivars === 'function') loadAllCultivars();
    load();
  }

  async function revokeOrigin(p) {
    var note = window.prompt('「' + p.photographer + '」さんから聞いた由来の説（' + (p.cultivar_name || '') + '）をサイトから外します。この説への投票も消え、元に戻せません。\n記録に残すメモ（例: 12/6 DMで外してほしいと連絡）', '');
    if (note === null) return;
    var r = await sb.rpc('revoke_official_origin', { p_permission_id: p.id, p_note: note.trim().slice(0, 1000) || null });
    if (r.error || !r.data || r.data.success === false) { toast('外せませんでした: ' + ((r.error && r.error.message) || (r.data && r.data.error) || '')); return; }
    if (!r.data.removed) toast('説はもうサイトにありませんでした。記録に外した日を残しました');
    else toast('由来の説を外して、記録に残しました');
    if (typeof loadAllCultivars === 'function') loadAllCultivars();
    load();
  }

  // the photo row and file go (as 写真 → 削除 does); the permission keeps the day and the note. true when done
  async function takeDownPhoto(p, note) {
    if (p.image_id) {
      var img = (typeof allImageRows !== 'undefined' && allImageRows.find(function (r) { return r.id === p.image_id; })) || null;
      if (!img) {
        var q = await sb.from('cultivar_images').select('id, storage_path').eq('id', p.image_id).maybeSingle();
        img = q.data || null;
      }
      if (img) {
        var d = await window.deletePhotoFully(img);
        if (!d.ok) { toast('写真を消せませんでした: ' + d.error); return false; }
        if (d.fileError) toast('写真の行は消えましたが、ファイルが残りました: ' + d.fileError);
        if (typeof allImageRows !== 'undefined') { var i = allImageRows.findIndex(function (r) { return r.id === img.id; }); if (i >= 0) allImageRows.splice(i, 1); }
      }
    }
    var u = await sb.from('photo_permissions').update({ revoked_on: todayJst(), revoked_note: note, image_id: null }).eq('id', p.id).select().maybeSingle();
    if (u.error) { toast('写真は外しましたが、記録を更新できませんでした: ' + u.error.message); return false; }
    Object.assign(p, u.data || {});
    return true;
  }

  async function revoke(id) {
    var p = rows.find(function (x) { return String(x.id) === String(id); });
    if (!p) return;
    if (p.kind === 'origin') return revokeOrigin(p);
    if (p.kind === 'post') return revokePost(p);
    var note = window.prompt('「' + p.photographer + '」さんの写真（' + (p.cultivar_name || '') + '）をサイトから外します。写真のファイルも消え、元に戻せません。\n記録に残すメモ（例: 12/6 DMで外してほしいと連絡）', '');
    if (note === null) return;
    if (await takeDownPhoto(p, note.trim().slice(0, 1000) || null)) { toast('写真を外して、記録に残しました'); render(); }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pp-revoke]');
    if (b) { e.preventDefault(); revoke(b.getAttribute('data-pp-revoke')); return; }
    var ev = e.target.closest && e.target.closest('[data-pp-evidence]');
    if (ev) {
      e.preventDefault();
      var img = ev.querySelector('img');
      if (img && img.src) window.open(img.src, '_blank', 'noopener');
    }
  });
  document.addEventListener('change', function (e) { if (e.target && (e.target.id === 'pp-filter' || e.target.id === 'pp-kind')) render(); });
  document.addEventListener('click', function (e) { if (e.target && e.target.id === 'pp-refresh') load(); });

  window.loadPhotoPermissions = load;
})();
