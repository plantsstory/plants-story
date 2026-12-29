/* Admin: 自動の控え (12-29, owner 「1〜9を全部進める」 1). The weekly copy is made by a job in the owner's private repository
   (docs/backup.md); here its key is made, shown once, and the day of the last copy is told. SQL 20261229250000_backup_read. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function day(t) { return new Date(t).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  // the line under the heading; d: admin_backup_status()
  function statusText(d, now) {
    if (!d) return { t: 'まだ始まっていません。鍵を作り、GitHub の非公開の置き場所に入れると始まります。', warn: false };
    if (!d.last_at) return { t: '鍵は ' + day(d.made_at) + ' に作りました。最初の控えを待っています。', warn: false };
    var days = Math.floor((now - Date.parse(d.last_at)) / 864e5), n = d.last && d.last.rows, und = (d.last && d.last.undecided) || [];
    return { t: '最後の控え: ' + day(d.last_at) + (n ? '（' + n + ' 件）' : '') + (days > 9 ? '。' + days + ' 日あいています。自動の控えが止まっているかもしれません。' : '')
      + (und.length ? ' 控えに入れるか決めていない新しい表: ' + und.join('、') : ''), warn: days > 9 || und.length > 0 };
  }
  window.aoBackupStatusText = statusText;
  async function load() {
    var p = document.getElementById('backup-status');
    if (!p) return;
    var r = await sb.rpc('admin_backup_status');
    if (r.error) { p.textContent = '状態を読めませんでした: ' + r.error.message; return; }
    var s = statusText(r.data, Date.now());
    p.innerHTML = s.warn ? '<strong>' + esc(s.t) + '</strong>' : esc(s.t);
    document.getElementById('btn-backup-key').setAttribute('data-has', r.data ? '1' : '');
  }
  var btn = document.getElementById('btn-backup-key');
  if (!btn) return;
  btn.addEventListener('click', async function () {
    if (btn.getAttribute('data-has') && !confirm('新しい鍵を作ると、前の鍵は使えなくなります。GitHub の BACKUP_KEY も入れ替えるまで、控えは止まります。作りますか？')) return;
    btn.disabled = true;
    var r = await sb.rpc('admin_new_backup_key');
    btn.disabled = false;
    if (r.error || !r.data) { toast('鍵を作れませんでした: ' + ((r.error && r.error.message) || '')); return; }
    var box = document.getElementById('backup-key-box'), inp = document.getElementById('backup-key');
    box.classList.remove('hidden'); inp.value = r.data; load();
  });
  document.getElementById('btn-backup-copy').addEventListener('click', function () {
    var inp = document.getElementById('backup-key');
    (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { toast('コピーしました'); }, function () { inp.type = 'text'; inp.focus(); inp.select(); toast('欄を長押ししてコピーしてください'); });
  });
  SECTION_LOADERS.bulk = load;   // each time 書き出し opens
})();
