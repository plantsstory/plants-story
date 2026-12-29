// 12-29 (owner 「1〜9を全部進める」, 2): a shared /plant/N/ shows the plant's name and photo. scripts/build-share-plants.js makes
// one light page a public plant at the deploy, which hands a reader on to the app as 404.html does
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const B = require('../scripts/build-share-plants');
const plant = { id: 35, name: 'Anthurium crystallinum', nick: "'Big'", owner: 'A "B" <c>', cover: 'pv:u/plants/35/x.webp' };

test('the page names the plant and its owner, with one photo; search engines leave it out', () => {
  const h = B.page(plant, 'abc.jpg');
  assert.match(h, /<meta property="og:title" content="Anthurium crystallinum 'Big' – A &quot;B&quot; &lt;c&gt; さんの株">/);
  assert.match(h, /<meta property="og:image" content="https:\/\/aroidorigins\.com\/plant\/35\/abc\.jpg">/);
  assert.match(h, /<meta property="og:url" content="https:\/\/aroidorigins\.com\/plant\/35\/">/);
  assert.match(h, /name="robots" content="noindex"/); assert.match(h, /summary_large_image/);
  assert.ok(Buffer.byteLength(h) < 4096, 'light');
  assert.match(B.page({ ...plant, nick: null, owner: null }, ''), /og:title" content="Anthurium crystallinum – 株のページ">[\s\S]*og:image" content="https:\/\/aroidorigins\.com\/images\/og-default-[\d-]+\.png"/);
});
test('a reader is handed on to the app exactly as from 404.html, with the query kept', () => {
  const go = html => { const out = {}; const loc = { pathname: '/plant/35/', search: '?utm_source=line', hostname: 'aroidorigins.com', replace: u => { out.to = u; } };
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { window: { location: loc }, sessionStorage: { setItem: (k, v) => { out[k] = v; } }, encodeURIComponent }); return out; };
  assert.deepStrictEqual(go(B.page(plant, '')), go(rd('wireframe/404.html')));
});
test('photos: the live copy is taken first; a private-bucket photo is read as anyone may; one that cannot be read is left out', async () => {
  const asked = [], files = {};
  const img = b => ({ ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => Buffer.from(b) }), no = { ok: false, headers: { get: () => '' } };
  const deps = { write: (f, b) => { files[f] = String(b); }, shape: async b => 'shaped ' + b, local: p => p === 'g/2.jpg' ? 'copy' : null,
    fetch: async (u, o) => { asked.push(u); if (u.includes('/plant/1/')) return img('live'); if (u.includes('/authenticated/private-images/u/plants/35/x.webp')) { assert.match(o.headers.Authorization, /^Bearer /); return img('own'); } return no; } };
  const n = await B.run([{ ...plant, id: 1 }, plant, { ...plant, id: 2, cover: 'g/2.jpg' }, { ...plant, id: 3, cover: 'pv:gone' }, { ...plant, id: 4, cover: null }, { ...plant, id: '../x' }], deps);
  const pic = id => files[Object.keys(files).find(f => f.startsWith(id + '/') && f.endsWith('.jpg'))];
  assert.deepStrictEqual([pic(1), pic(35), pic(2), pic(3), pic(4)], ['live', 'shaped own', 'shaped copy', undefined, undefined]);
  assert.match(files['3/index.html'], /og-default-/); assert.strictEqual(Object.keys(files).filter(f => f.endsWith('.html')).length, 5); assert.strictEqual(n.pages, 5);
  assert.ok(!asked.some(u => u.includes('supabase') && u.includes('/1/')), 'nothing read from the database for a photo that is live');
});
test('the deploy makes the pages after the photo copies, and a changed plant starts a scheduled deploy', () => {
  const y = rd('.github/workflows/deploy.yml'), at = s => { const i = y.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('build-photos.js') < at('build-share-plants.js') && at('build-share-plants.js') < at('hash-assets.js'));
  assert.match(rd('scripts/build-stamp.js'), /share_plants/); assert.match(rd('.gitignore'), /^wireframe\/plant\/$/m);
});
test('a phone with the app kept opens a plant from the kept app, without the hop', async () => {
  const src = rd('wireframe/sw.js'), on = {}, seen = [];
  vm.runInNewContext(src, { self: { location: { href: 'https://aroidorigins.com/sw.js', hostname: 'aroidorigins.com', toString() { return this.href; } }, addEventListener: (t, f) => { on[t] = f; } }, URL, Promise, Request: function (u) { this.url = u; }, Response,
    caches: { match: async k => k === './index.html' ? 'app' : undefined, open: async () => ({ put: async () => {}, delete: async () => {}, keys: async () => [] }) }, fetch: async r => { seen.push(r.url); return { ok: false }; } });
  const get = async p => { let r; on.fetch({ request: { url: 'https://aroidorigins.com' + p, method: 'GET', mode: 'navigate' }, respondWith: x => { r = x; }, waitUntil() {} }); return r; };
  assert.strictEqual(await get('/plant/35/?x=1'), 'app'); assert.strictEqual(seen.length, 0);
  await get('/anthurium/crystallinum/'); assert.strictEqual(seen.length, 1);
});
