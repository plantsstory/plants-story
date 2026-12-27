/* Admin: 「図鑑から外す」 (12-27, owner: 「決めつけることはできないが…自分の株はそのままだが、図鑑には外すadminを作りたい」).
   A photo that is on someone's plant page, or the whole plant, leaves the 図鑑; the plant page keeps everything, nothing
   is deleted, and 「図鑑に戻す」 brings it back. The plant stays in 「みんなの株」 (20261227210000). Written by admin_set_off_archive (20261227200000_off_archive.sql).
   The buttons go into every [data-off-slot="<photo id>"] (photo cards, photo reports, a plant's photos): a photo that is
   on no plant page has none, since it would be nowhere. Until the SQL is in, no button is shown.
   Uses from admin-main.js: sb, toast, escapeHtml. */
(function () {
  var st = null, reading = null;   // { ok, at, plantOf: {image id: plant id}, images: {id: true}, plants: {id: true} }

  async function pages(q) {
    var out = [];
    for (var i = 0; ; i += 1000) {
      var r = await q().range(i, i + 999);
      if (r.error) throw r.error;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < 1000) return out;
    }
  }
  async function read() {
    try {
      var a = await Promise.all([
        pages(function () { return sb.from('cultivar_images').select('id').not('off_archive_at', 'is', null).order('id'); }),
        pages(function () { return sb.from('plants').select('id').not('off_archive_at', 'is', null).order('id'); }),
        pages(function () { return sb.from('plant_photos').select('image_id, plant_id').not('image_id', 'is', null).order('id'); })
      ]);
      var s = { ok: true, at: Date.now(), images: {}, plants: {}, plantOf: {} };
      a[0].forEach(function (x) { s.images[x.id] = true; });
      a[1].forEach(function (x) { s.plants[x.id] = true; });
      a[2].forEach(function (x) { s.plantOf[x.image_id] = x.plant_id; });
      return s;
    } catch (e) { return { ok: false, at: Date.now(), images: {}, plants: {}, plantOf: {} }; }
  }
  // what is out now; read again after a minute, or when asked to
  window.offArchiveState = async function (fresh) {
    if (!fresh && st && Date.now() - st.at < 60000) return st;
    if (!reading) reading = read().then(function (s) { st = s; reading = null; return s; });
    return reading;
  };

  function slotHtml(id, s) {
    var plant = s.plantOf[id];
    if (!s.ok || !plant) return '';
    if (s.plants[plant]) return '<p class="off-note"><b>株ごと図鑑から外しています</b></p>';
    return s.images[id]
      ? '<p class="off-note"><b>図鑑から外しています</b><br>株のページはそのままです</p><button type="button" class="adm-btn" data-off-photo="' + id + '" data-off-to="0">図鑑に戻す</button>'
      : '<p class="off-note">図鑑に出ています</p><button type="button" class="adm-btn" data-off-photo="' + id + '" data-off-to="1">図鑑から外す</button>';
  }
  window.fillOffArchive = async function (root, fresh) {
    var sl = (root || document).querySelectorAll('[data-off-slot]');
    if (!sl.length) return;
    var s = await window.offArchiveState(fresh);
    Array.prototype.forEach.call(sl, function (el) { el.innerHTML = slotHtml(el.getAttribute('data-off-slot'), s); });
  };

  // o: { plant, image (null: the whole plant), off, name }. Resolves true when it was written
  window.setOffArchive = async function (o, btn) {
    var what = o.image ? 'この写真' : '「' + o.name + '」の株';
    var msg = o.off
      ? what + 'を図鑑から外しますか？\n\n'
        + '・図鑑には出なくなります' + (o.image ? '' : '（この株の写真すべて。あとから足した写真も出ません）') + '\n'
        + '・持ち主の株のページと「みんなの株」の一覧は、そのまま残ります\n'
        + (o.image ? '' : '・「みんなの株」からも消したいときは「非表示にする」を使ってください\n')
        + '・いつでも「図鑑に戻す」で戻せます\n'
        + '・持ち主の株のページには、本人にだけ「図鑑には出していません」と出ます\n\n'
        + '理由のメモ（運営の操作記録に残るだけで、持ち主には見えません。空でもかまいません）'
      : what + 'を図鑑に戻しますか？\n\n図鑑にまた出るようになります。\n\nメモ（空でもかまいません）';
    var reason = prompt(msg, '');
    if (reason === null) return false;
    if (btn) btn.disabled = true;
    var r = await sb.rpc('admin_set_off_archive', { p_plant_id: Number(o.plant), p_image_id: o.image || null, p_off: !!o.off, p_reason: reason.trim() || null });
    var d = r.data || {};
    if (btn) btn.disabled = false;
    if (r.error || d.success === false) { toast('できませんでした: ' + ((r.error && r.error.message) || d.error || '')); return false; }
    toast(o.off ? '図鑑から外しました。株のページはそのままです' : '図鑑に戻しました');
    await window.fillOffArchive(document, true);
    return true;
  };

  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-off-photo]');
    if (!b) return;
    var s = await window.offArchiveState(), id = b.getAttribute('data-off-photo');
    window.setOffArchive({ plant: s.plantOf[id], image: id, off: b.getAttribute('data-off-to') === '1' }, b);
  });
})();
