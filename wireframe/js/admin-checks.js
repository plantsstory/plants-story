/* Admin: the automatic name and text checks (BOARD 10-07b T103). CI writes data/name-check.json on every deploy;
   the データ点検 page shows the count and the list (admin reorganisation 2026-11-26: its own page, loaded when opened).
   Nothing here changes data. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  window.loadNameChecks = async function () {
    var host = document.getElementById('name-check-card');
    if (!host) return;
    loadSpeciesDictChanges();
    loadSpeciesMapChanges();
    loadSourceLinks();
    host.textContent = '読み込み中...';
    var j;
    try { var r = await fetch('data/name-check.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status); j = await r.json(); }
    catch (e) { host.textContent = 'データ点検: まだ結果がありません（次のデプロイで作られます）'; return; }
    var errs = j.issues.filter(function (i) { return i.level === 'error'; }), warns = j.issues.filter(function (i) { return i.level !== 'error'; });
    var html = '<strong>データ点検</strong> — 収録 ' + j.recorded + ' 件 · 要修正 ' + errs.length + ' · 確認 ' + warns.length
      + ' <span style="font-size:var(--font-size-xs);color:var(--color-gray);">（' + esc(String(j.checked_at).slice(0, 16).replace('T', ' ')) + ' 時点、デプロイごとに更新）</span>';
    if (j.issues.length) {
      html += '<details open style="margin-top:6px;"><summary style="cursor:pointer;">一覧を開く</summary><ul style="margin:6px 0 0;padding-left:18px;font-size:var(--font-size-xs);">'
        + j.issues.map(function (i) { return '<li>' + (i.level === 'error' ? '<strong>要修正</strong> ' : '') + esc(i.name) + ' — ' + esc(i.msg) + '</li>'; }).join('') + '</ul></details>';
    }
    host.innerHTML = html;
  };
  // 12-29 the source links that no longer open, looked at once a month (.github/workflows/source-links.yml)
  async function loadSourceLinks() {
    var host = document.getElementById('source-links-card');
    if (!host) return;
    var j;
    try { var r = await fetch('data/source-links.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status); j = await r.json(); }
    catch (e) { host.textContent = '開けなくなった出典: まだ結果がありません（毎月 7 日に点検します）'; return; }
    var g = j.gone || [], small = 'font-size:var(--font-size-xs);';
    var html = '<strong>開けなくなった出典</strong> — ' + g.length + ' 件 <span style="' + small + 'color:var(--color-gray);">（' + esc(j.checked) + ' に ' + esc(j.total) + ' 件を点検、毎月 7 日）</span>';
    if (Date.now() - Date.parse(j.checked) > 40 * 86400000) html += '<p style="margin:6px 0 0;' + small + '"><strong>40 日以上更新されていません。</strong>自動の点検が止まっているかもしれません。</p>';
    if (g.length) html += '<ul style="margin:6px 0 0;padding-left:18px;' + small + '">' + g.map(function (x) {
      return '<li style="overflow-wrap:anywhere;">' + x.where.map(function (w) { return '<a href="#" data-open-entry="' + esc(w.id) + '">' + esc(w.name) + '</a>'; }).join('、') + ' — <a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.url) + '</a>（' + esc(x.since) + ' から）</li>';
    }).join('') + '</ul><p style="margin:6px 0 0;' + small + 'color:var(--color-gray);">移転先や保存版（archive.org など）があれば、その記録の出典を差し替えてください。直すと、次の点検で一覧から消えます。</p>';
    if (j.unsure || j.refused) html += '<p style="margin:6px 0 0;' + small + 'color:var(--color-gray);">自動では確かめられなかった出典 ' + esc((j.unsure || 0) + (j.refused || 0)) + ' 件（相手のサイトが自動の点検を断っている、混み合っているなど）。</p>';
    host.innerHTML = html;
  }
  // 12-23 the maps of where specimens were collected: which species got one, which have too few specimens, and what
  // stopped the monthly job (.github/workflows/species-maps.yml, scripts/species-maps/run.js)
  async function loadSpeciesMapChanges() {
    var host = document.getElementById('species-maps-card');
    if (!host) return;
    var j;
    try { var r = await fetch('data/species-maps-changes.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status); j = await r.json(); }
    catch (e) { host.textContent = '標本が採れた場所の地図: 結果を読めませんでした'; return; }
    var hold = j.hold || [], wait = j.waiting || [], miss = j.missing || [], runs = j.runs || [], small = 'font-size:var(--font-size-xs);';
    var list = function (a, f) { return '<ul style="margin:6px 0 0;padding-left:18px;' + small + '">' + a.map(function (x) { return '<li>' + f(x) + '</li>'; }).join('') + '</ul>'; };
    var late = Date.now() - Date.parse(j.checked) > 40 * 86400000;
    var html = '<strong>標本が採れた場所の地図</strong> — 地図がない原種 ' + miss.length + ' 件 <span style="' + small + 'color:var(--color-gray);">（' + esc(j.checked || '-') + ' 点検、毎月 6 日に更新）</span>';
    if (late) html += '<p style="margin:6px 0 0;' + small + '"><strong>40 日以上更新されていません。</strong>自動の点検が止まっているかもしれません。</p>';
    if (hold.length) html += '<p style="margin:8px 0 0;' + small + '"><strong>確認が必要（地図の更新を止めています）</strong></p>' + list(hold, function (x) { return x.name ? esc(x.name) + ' — 標本が ' + esc(x.was) + ' 回から ' + esc(x.n) + ' 回に減った' : '図鑑の ' + esc(x.id) + ' 番 — 地図があるのに、原種の一覧にない（名前や種類が変わった）'; });
    if (wait.length) html += '<p style="margin:8px 0 0;' + small + '"><strong>地図を作れるが、まだ出していない</strong></p>' + list(wait, function (x) { return esc(x.name) + ' — 標本 ' + esc(x.n) + ' 回'; });
    if (runs.length) html += '<p style="margin:8px 0 0;' + small + '"><strong>新しく地図が付いた</strong></p>' + list(runs.slice(0, 6), function (x) { return esc(x.date) + ' — ' + x.added.map(function (a) { return esc(a.name) + '（標本 ' + esc(a.n) + ' 回）'; }).join('、'); });
    if (miss.length) html += '<details style="margin-top:6px;"><summary style="cursor:pointer;">地図がない原種と理由</summary>' + list(miss, function (x) {
      return esc(x.name) + ' — ' + (x.why === 'name' ? 'GBIF で名前を確かめられない' + (x.gbif ? '（' + esc(x.gbif) + '）' : '') : x.why === 'range' ? '図鑑に分布の国の記録がないため、標本を確かめられない' : '場所を確かめられた標本がない（1 回から地図を出します）');
    }) + '</details>';
    host.innerHTML = html;
  }
  // 12-20 the species-name dictionary (株を追加): names that were accepted and no longer are upstream stay in the list
  // (hold) until the admin lists them in scripts/species-dict/overrides.json acceptUpstream. Written monthly by
  // .github/workflows/species-dict.yml (scripts/refresh-species-dict.mjs)
  async function loadSpeciesDictChanges() {
    var host = document.getElementById('species-dict-card');
    if (!host) return;
    var j;
    try { var r = await fetch('data/species-dict-changes.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status); j = await r.json(); }
    catch (e) { host.textContent = '名前が変わった原種: 一覧を読めませんでした'; return; }
    var p = Array.isArray(j.pending) ? j.pending : [];
    var html = '<strong>名前が変わった原種</strong> — 確認待ち ' + p.length + ' 件'
      + ' <span style="font-size:var(--font-size-xs);color:var(--color-gray);">（Kew WCVP ' + esc(j.wcvpReleased || '-') + ' 版、' + esc(j.generated || '-') + ' 取得、毎月 5 日に更新）</span>';
    if (p.length) {
      html += '<ul style="margin:6px 0 0;padding-left:18px;font-size:var(--font-size-xs);">' + p.map(function (x) {
        return '<li>Anthurium ' + esc(x.n) + ' — ' + (x.s === 'synonym' && x.to ? '異名に（今の名前 ' + esc(x.to) + '）' : esc(x.s === 'removed' ? '一覧から消えた' : x.s || '')) + (x.since ? '・' + esc(x.since) + ' から' : '') + '</li>';
      }).join('') + '</ul><p style="margin:6px 0 0;font-size:var(--font-size-xs);color:var(--color-gray);">株を追加ではまだ原種として扱います。確かめたら scripts/species-dict/overrides.json の acceptUpstream に名前を入れると、次の更新で外れます。</p>';
    }
    host.innerHTML = html;
  }
})();
