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
