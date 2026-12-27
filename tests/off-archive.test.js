// 「図鑑から外す」 (12-27): every read of the 図鑑's photos on the site leaves out a photo the team took out (its owner and
// the admin can still read the row), and the admin's buttons say so
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(R, f), 'utf8');
// reads that keep it on purpose: [file, words that name the read]
const KEEP = [
  ['forms.js', /select\('display_order'\)/],                 // the place of the next photo
  ['archive.js', /select\('created_at, taken_on'\)/],       // the date of my last photo
  ['plants.js', /select\('id,storage_path,taken_on,caption,created_at'\)/]   // 図鑑の自分の写真から選ぶ: it can go back into a plant (and stays out)
];
test('each read of cultivar_images on the site leaves out what is out of the 図鑑', () => {
  let n = 0;
  for (const f of ['app-core.js', 'archive.js', 'forms.js', 'forms-post.js', 'pages.js', 'photo-pick.js', 'plants.js']) {
    const s = rd('wireframe/js/' + f);
    for (const m of s.matchAll(/from\('cultivar_images'\)\s*\.select\(/g)) {
      const q = s.slice(m.index, m.index + 420).split(/\.then\(/)[0];
      if (KEEP.some(([k, re]) => k === f && re.test(q))) continue;
      n++;
      assert.ok(q.includes(".is('off_archive_at', null)"), f + ': ' + q.slice(0, 160));
    }
  }
  assert.ok(n >= 11, 'reads found: ' + n);
});
test('the admin has the button on a photo card, on a photo report and on a plant; the words are in the log', () => {
  assert.ok(rd('wireframe/js/admin-main.js').includes('data-off-slot='));
  assert.ok(rd('wireframe/js/admin-reports.js').includes('data-off-slot='));
  assert.ok(rd('wireframe/js/admin-plants.js').includes("'archive-off'"));
  assert.ok(/archive_off: '図鑑から外した', archive_on: '図鑑に戻した'/.test(rd('wireframe/js/admin-cases.js')));
  const h = rd('wireframe/admin.html');
  assert.ok(h.indexOf('js/admin-off-archive.js') > 0 && h.indexOf('js/admin-off-archive.js') < h.indexOf('js/admin-plants.js'));
});
test('the owner is told on their own page only, and it does not call the plant wrong', () => {
  const p = rd('wireframe/js/plants.js'), fn = p.slice(p.indexOf('function offArchiveNote'), p.indexOf('function offArchiveNote') + 1500);
  assert.ok(/if \(p\.mine\) \{ adminHiddenNote\(p\.id, s\); offArchiveNote\(p, s\); wireKabu\(p\); \}/.test(p));
  assert.ok(!/違う|偽|間違|wrong|fake/.test(fn));
});
test('a plant that is out stays in 「みんなの株」 (owner 12-27), and the admin is told so before pressing', () => {
  assert.ok(/「みんなの株」の一覧は、そのまま残ります/.test(rd('wireframe/js/admin-off-archive.js')));
  assert.ok(/is left, nothing was changed/.test(rd('supabase/migrations/20261227210000_off_archive_keep_in_list.sql')));
});
test('the SQL: only the admin, nobody straight to the column, nothing deleted', () => {
  const s = rd('supabase/migrations/20261227200000_off_archive.sql');
  assert.ok(/if not public\.is_admin\(\) then/.test(s) && /as restrictive for select/.test(s));
  assert.ok(/revoke all on function public\.admin_set_off_archive\(bigint, uuid, boolean, text\) from public, anon;/.test(s));
  assert.ok(!/delete from/i.test(s) && !/grant (insert|update)/i.test(s));
});
