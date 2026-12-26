/* Admin: 部位なしの写真 (2026-12-26, Yuta: 部位が選択されていない写真が投稿されたら運営に届いて、運営が付けられるように).
   Every photo a visitor can see that nobody has said the plant part of: the 図鑑 photos and the photos put only on a
   public plant page, newest first, old ones too. The six parts stand side by side as buttons (nothing to open); one tap
   saves. A photo just labelled stays in place until 更新, so a wrong tap can be put right there; the same button again
   takes the part off. Photos nobody but their owner sees (非公開, 自分だけ) are left out.
   The part of a 図鑑 photo is written with the admin's own update right; of a plant-page photo through
   admin_set_plant_photo_part (20261226210000). Posting stays as it is: the part is optional, and no notice is sent
   for each photo; やること says how many came in since this page was last opened (admin-inbox.js).
   Also partButtons(kind, id, part), used on the photo cards elsewhere (admin-main.js photoCardHtml).
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, personName, loadPeopleNames, fmtDate, imgTag,
   getImageUrl, fillPrivateImages, PART_LABEL. */
(function () {
  'use strict';
  var STEP = 24;
  var rows = [], shown = STEP, done = {};
  function $(id) { return document.getElementById(id); }
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }

  window.partButtons = function (kind, id, part) {
    return '<div class="adm-parts" role="group" aria-label="写っている部位" data-part-kind="' + kind + '" data-part-id="' + esc(id) + '">'
      + Object.keys(PART_LABEL).map(function (k) {
        return '<button type="button" class="adm-parts__b" data-part-set="' + k + '" aria-pressed="' + (part === k) + '">' + PART_LABEL[k] + '</button>';
      }).join('') + '</div>';
  };

  async function pages(make) {
    var out = [], from = 0;
    for (;;) {
      var r = await make().range(from, from + 999);
      if (r.error) throw r.error;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < 1000) return out;
      from += 1000;
    }
  }
  function entryOf(x) {
    return allCultivars.filter(function (c) { return x.cultivar_id ? c.id === x.cultivar_id : c.cultivar_name === x.cultivar_name; })[0] || null;
  }
  // [{ kind: 'img' | 'plant', id, path, name, entry, plant, user_id, credit, caption, taken_on, created_at }], newest first
  window.loadPartless = async function () {
    var res = await Promise.all([
      pages(function () { return sb.from('cultivar_images').select('id, cultivar_id, cultivar_name, storage_path, user_id, credit, caption, taken_on, created_at').is('part', null).order('created_at', { ascending: false }).order('id'); }),
      pages(function () { return sb.from('plant_photos').select('id, plant_id, storage_path, user_id, caption, taken_on, created_at').is('image_id', null).is('part', null).order('created_at', { ascending: false }).order('id'); })
    ]);
    var plantOf = {}, ids = res[1].map(function (x) { return x.plant_id; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    for (var i = 0; i < ids.length; i += 200) {
      var p = await sb.from('plants').select('id, cultivar_id, cultivar_name, nickname, visibility').in('id', ids.slice(i, i + 200));
      if (p.error) throw p.error;
      (p.data || []).forEach(function (x) { plantOf[x.id] = x; });
    }
    var a = res[0].filter(function (x) { var c = entryOf(x); return !/^pv:/.test(x.storage_path || '') && !(c && c.is_private); }).map(function (x) {
      return { kind: 'img', id: x.id, path: x.storage_path, name: x.cultivar_name, entry: entryOf(x), user_id: x.user_id, credit: x.credit, caption: x.caption, taken_on: x.taken_on, created_at: x.created_at };
    });
    var b = res[1].filter(function (x) { return plantOf[x.plant_id] && plantOf[x.plant_id].visibility === 'public'; }).map(function (x) {
      var pl = plantOf[x.plant_id], c = pl.cultivar_id ? entryOf(pl) : null;
      return { kind: 'plant', id: x.id, path: x.storage_path, name: (c ? c.cultivar_name : pl.cultivar_name) || '名前なし', nickname: pl.nickname, plant: x.plant_id, user_id: x.user_id, caption: x.caption, taken_on: x.taken_on, created_at: x.created_at };
    });
    return a.concat(b).sort(function (x, y) { return String(y.created_at).localeCompare(String(x.created_at)); });
  };

  window.loadPhotoParts = async function () {
    var grid = $('pp-grid');
    if (!grid) return;
    grid.innerHTML = '<p class="desc-text">読み込み中…</p>';
    $('pp-stats').textContent = ''; $('pp-more').classList.add('d-none');
    try {
      rows = await window.loadPartless();
      await loadPeopleNames(rows.map(function (x) { return x.user_id; }));
    } catch (e) {
      grid.innerHTML = '<p class="desc-text">写真を読めませんでした（' + esc(e && e.message) + '）。「更新」を押すと、もう一度読み込みます。</p>';
      return;
    }
    shown = STEP; done = {};
    draw();
    if (window.markInboxSeen) window.markInboxSeen('parts');
  };

  function stats() {
    var n = rows.filter(function (x) { return !done[x.kind + x.id]; }).length, d = rows.length - n;
    $('pp-stats').textContent = '残り ' + n + ' 枚' + (d ? '・いま付けた ' + d + ' 枚' : '') + '（新しい順）';
  }
  function draw() {
    var grid = $('pp-grid'), list = rows.slice(0, shown);
    stats();
    grid.innerHTML = list.map(card).join('') || '<p class="desc-text">部位なしの写真はありません。</p>';
    $('pp-more').classList.toggle('d-none', rows.length <= shown);
    fillPrivateImages(grid);
  }
  function card(x) {
    var pic = imgTag(x.path, 'adm-pp__img');
    var name = esc(x.name) + (x.nickname ? '（' + esc(x.nickname) + '）' : '');
    return '<article class="adm-pp">'
      + (x.kind === 'img' ? '<a class="adm-pp__pic" href="' + esc(getImageUrl(x.path)) + '" target="_blank" rel="noopener" aria-label="写真を大きく見る">' + pic + '</a>' : '<div class="adm-pp__pic">' + pic + '</div>')
      + '<div class="adm-pp__body"><div class="adm-pp__name">'
      + (x.kind === 'plant' ? '<a href="/plant/' + esc(x.plant) + '/" target="_blank" rel="noopener">' + name + '</a>' : x.entry ? '<a href="#" data-open-entry="' + x.entry.id + '">' + name + '</a>' : name) + '</div>'
      + '<div class="item-meta">' + esc(x.user_id ? personName(x.user_id) : x.credit || '投稿者の記録なし') + ' · ' + esc(fmtDate(x.created_at)) + (x.kind === 'plant' ? ' · 株ページだけの写真' : '') + '</div>'
      + (x.caption ? '<div class="item-meta">' + esc(x.caption) + '</div>' : '')
      + window.partButtons(x.kind, x.id, done[x.kind + x.id] || '') + '</div></article>';
  }

  // one tap saves; it shows at once and goes back if the save fails
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-part-set]');
    if (!b) return;
    var box = b.closest('.adm-parts');
    if (!box || box.getAttribute('aria-busy') === 'true') return;
    var kind = box.getAttribute('data-part-kind'), id = box.getAttribute('data-part-id');
    var was = box.querySelector('[aria-pressed="true"]'), old = was ? was.getAttribute('data-part-set') : '';
    var part = b.getAttribute('data-part-set') === old ? '' : b.getAttribute('data-part-set');
    function mark(v) { box.querySelectorAll('[data-part-set]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-part-set') === v)); }); }
    mark(part);
    box.setAttribute('aria-busy', 'true');
    var r, err = null;
    try {
      r = kind === 'plant' ? await sb.rpc('admin_set_plant_photo_part', { p_id: Number(id), p_part: part || null })
        : await sb.from('cultivar_images').update({ part: part || null }).eq('id', id).select('id');
      err = r.error ? r.error.message : (kind === 'plant' ? r.data !== true : !(r.data || []).length) ? '写真が見つかりません。消されたか、非公開になったかもしれません' : null;
    } catch (x) { err = (x && x.message) || '通信できませんでした'; }
    box.removeAttribute('aria-busy');
    if (err) { mark(old); toast('部位を保存できませんでした: ' + err); return; }
    if (kind === 'img') { var o = allImages.filter(function (x) { return String(x.id) === id; })[0]; if (o) o.part = part || null; }
    if (rows.some(function (x) { return x.kind + x.id === kind + id; })) { if (part) done[kind + id] = part; else delete done[kind + id]; if ($('pp-stats')) stats(); }
  });

  if ($('btn-refresh-parts')) $('btn-refresh-parts').addEventListener('click', window.loadPhotoParts);
  if ($('btn-more-parts')) $('btn-more-parts').addEventListener('click', function () {
    // only the next ones are added: the photos already on the screen stay where they are
    var from = shown; shown += STEP;
    var tmp = document.createElement('div');
    tmp.innerHTML = rows.slice(from, shown).map(card).join('');
    var first = tmp.firstChild;
    while (tmp.firstChild) $('pp-grid').appendChild(tmp.firstChild);
    $('pp-more').classList.toggle('d-none', rows.length <= shown);
    fillPrivateImages($('pp-grid'));
    if (first) { first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
  });
})();
