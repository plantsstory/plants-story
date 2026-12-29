// 12-29 (owner 「1〜9を全部進める」, 9): once a month the archive's source links are opened, and the ones that are gone are told to the operator
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const C = require('../scripts/check-source-links');

test('the links are gathered from the records, once each, with the names they stand on', () => {
  const m = C.gather([
    { id: 1, name: 'A', data: [{ body: 'see https://in-the-text.example/', sources: [{ url: 'https://x.example/1#p5' }], structured: { citation_links: [{ url: 'https://x.example/1' }] }, author: { url: 'https://aroidorigins.com/me' } }] },
    { id: 2, name: 'B', data: { source_url: 'https://x.example/1', url: 'javascript:alert(1)', src: [{ u: 'http://y.example/' }] } }]);
  assert.deepStrictEqual([...m.keys()], ['https://x.example/1', 'http://y.example/']);
  assert.deepStrictEqual(m.get('https://x.example/1'), [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
});
test('robots.txt: a site that says no is not opened', () => {
  const t = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow:\n';
  assert.strictEqual(C.allowed(t, '/a'), true); assert.strictEqual(C.allowed(t, '/private/x'), false); assert.strictEqual(C.allowed(t, '/private/ok/1'), true);
  assert.strictEqual(C.allowed('User-agent: *\nDisallow: /', '/a'), false); assert.strictEqual(C.allowed('', '/a'), true);
  assert.strictEqual(C.allowed('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf'), false);
});
test('only 404 and 410, both times, are gone; a refusal, a busy site or no answer is not', async () => {
  const seen = {}, st = { 'https://a.example/gone': [404, 404], 'https://a.example/back': [404, 200], 'https://a.example/410': [410, 410], 'https://b.example/no': [403], 'https://b.example/busy': [503], 'https://c.example/dead': ['x'], 'https://d.example/p': [404] };
  const links = new Map(Object.keys(st).map((u, i) => [u, [{ id: i, name: 'n' + i }]]));
  const r = await C.check(links, { wait: async () => {}, fetch: async (u, o) => {
    if (u.endsWith('/robots.txt')) return { status: u.includes('d.example') ? 200 : 404, text: async () => 'User-agent: *\nDisallow: /' };
    assert.ok(!u.includes('d.example')); assert.ok(o.signal);
    const s = st[u][seen[u] = seen[u] === undefined ? 0 : seen[u] + 1]; if (s === 'x' || s === undefined) throw new Error('no'); return { status: s, body: { cancel: async () => {} } };
  } });
  assert.deepStrictEqual(r.gone.map(x => [x.url, x.status]), [['https://a.example/gone', 404], ['https://a.example/410', 410]]);
  assert.deepStrictEqual(r.gone[0].where, [{ id: 0, name: 'n0' }]);
  assert.deepStrictEqual([r.total, r.ok, r.unsure, r.refused], [7, 1, 3, 1]);
});
test('it runs once a month, started by the database, and the operator sees it in the admin', () => {
  assert.match(rd('.github/workflows/source-links.yml'), /workflow_dispatch/); assert.match(rd('.github/workflows/source-links.yml'), /check-source-links\.js/);
  const q = rd('supabase/migrations/20261229240000_source_links_cron.sql'); assert.match(q, /source-links\.yml\/dispatches/); assert.match(q, /'37 18 6 \* \*'/);
  assert.match(rd('wireframe/admin.html'), /id="source-links-card"/); assert.match(rd('wireframe/js/admin-checks.js'), /source-links\.json/); assert.match(rd('wireframe/js/admin-inbox.js'), /開けなくなった出典/);
});
