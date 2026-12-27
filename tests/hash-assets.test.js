// 12-27 改善提案 4 (owner 「全部進めて」): a release makes a phone fetch only the files that changed. Each file's version is
// made from its contents (scripts/hash-assets.js), and sw.js keeps a file only when it is the one its version names.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('node:crypto');
const H = require('../scripts/hash-assets.js');

const W = path.join(__dirname, '..', 'wireframe');
const tmp = [];
function site() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-hash-')); tmp.push(dir);
  for (const d of ['js', 'js/vendor', 'css', 'i18n', 'data', 'data/climate', 'icons', 'images/glossary']) {
    fs.mkdirSync(path.join(dir, d), { recursive: true });
    for (const n of fs.readdirSync(path.join(W, d))) if (fs.statSync(path.join(W, d, n)).isFile()) fs.copyFileSync(path.join(W, d, n), path.join(dir, d, n));
  }
  for (const n of ['index.html', 'admin.html', 'offline.html', '404.html', 'sw.js', 'manifest.json']) fs.copyFileSync(path.join(W, n), path.join(dir, n));
  fs.mkdirSync(path.join(dir, 'anthurium/x'), { recursive: true });
  fs.copyFileSync(path.join(W, 'index.html'), path.join(dir, 'anthurium/x/index.html'));
  return dir;
}
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const refs = html => Object.fromEntries([...html.matchAll(/(?:src|href)="\/?([^"?:]+)\?v=([^"]+)"/g)].map(m => [m[1], m[2]]));
const later = html => JSON.parse(html.match(/<script type="application\/json" id="asset-v">([^<]*)</)[1]);
const kept = sw => Object.fromEntries([...sw.matchAll(/'\.\/([^'?]+)\?v=(h[0-9a-f]{12})'/g)].map(m => [m[1], m[2]]));
test.after(() => tmp.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

test('every file named in a page has the version of its contents, in every page alike', () => {
  const d = site(); H.run(d);
  const top = refs(read(d, 'index.html'));
  assert.ok(Object.keys(top).length > 40);
  for (const [f, v] of Object.entries(top)) assert.strictEqual(v, H.versionOf(fs.readFileSync(path.join(d, f))), f);
  assert.deepStrictEqual(refs(read(d, 'anthurium/x/index.html')), top);
  for (const [f, v] of Object.entries(refs(read(d, 'admin.html')))) assert.strictEqual(v, H.versionOf(fs.readFileSync(path.join(d, f))), f);
  assert.ok(!read(d, 'admin.html').includes('id="asset-v"'), 'the list is for the pages that run the app');
  assert.ok(!/\?v=20\d{6}/.test(read(d, 'index.html') + read(d, 'admin.html')), 'no version by hand is left');
});

test('a changed file changes its own version only; a second run changes nothing', () => {
  const a = site(), b = site();
  fs.appendFileSync(path.join(b, 'js/find.js'), '\n;');
  fs.appendFileSync(path.join(b, 'data/names.json'), '\n');
  H.run(a); H.run(b);
  const A = refs(read(a, 'index.html')), B = refs(read(b, 'index.html'));
  assert.deepStrictEqual(Object.keys(A).filter(f => A[f] !== B[f]), ['js/find.js']);
  const LA = later(read(a, 'index.html')), LB = later(read(b, 'index.html'));
  assert.deepStrictEqual(Object.keys(LA).filter(f => LA[f] !== LB[f]), ['data/names.json']);
  const before = read(a, 'index.html'), sw = read(a, 'sw.js');
  H.run(a);
  assert.strictEqual(read(a, 'index.html'), before); assert.strictEqual(read(a, 'sw.js'), sw);
});

test('a data list alone leaves sw.js as it was, so the 30-minute update never shows a new version', () => {
  const a = site(), b = site();
  fs.appendFileSync(path.join(b, 'data/old-names.json'), '\n');
  H.run(a); H.run(b);
  assert.strictEqual(read(a, 'sw.js'), read(b, 'sw.js'));
});

test('what the app reads later is in the list, and nothing else is asked for with a version', () => {
  const d = site(); H.run(d);
  const L = later(read(d, 'index.html'));
  for (const n of fs.readdirSync(path.join(W, 'js'))) {
    if (!/\.js$/.test(n)) continue;
    const s = read(W, 'js/' + n);
    for (const m of s.matchAll(/(?:aoAsset|besideMe)\('([^']+\.(?:js|css|json))'\)/g)) assert.ok(L[m[1]], n + ' asks for ' + m[1]);
    if (!/^admin-/.test(n) && n !== 'gtag-init.js') assert.ok(!/\.(json|js|css)\?v=/.test(s.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')), n + ' writes a version by hand');
  }
  for (const f of ['forms-post', 'named', 'photo-pick', 'official-post']) assert.ok(L['js/' + f + '.js'], f);
  for (const n of fs.readdirSync(path.join(W, 'data/climate'))) assert.ok(L['data/climate/' + n], n);
  assert.strictEqual(L['i18n/translations.json'], refs(read(d, 'index.html'))['i18n/translations.json'], 'the words: asked for in the head at the same address');
  assert.ok(!Object.keys(L).some(f => /admin/.test(f)));
});

test('aoAsset: the version in the list; without a list the version by hand; never another file\'s own', () => {
  const src = read(W, 'js/app-core.js');
  const code = src.slice(src.indexOf('(function() {\n  var me = (document.currentScript'), src.indexOf('// --- Global Error Monitoring ---'));
  const make = (own, list) => { const window = {}; new Function('window', 'document', code)(window, { currentScript: { src: own }, getElementById: () => list && { textContent: JSON.stringify(list) } }); return window.aoAsset; };
  assert.strictEqual(make('https://x/js/app-core.js?v=20261228g')('data/names.json'), 'data/names.json?v=20261228g');
  assert.strictEqual(make('https://x/js/app-core.js?v=h0123456789ab', { 'data/names.json': 'hffffffffffff' })('data/names.json'), 'data/names.json?v=hffffffffffff');
  assert.strictEqual(make('https://x/js/app-core.js?v=h0123456789ab', {})('data/names.json'), 'data/names.json');
});

test('the deploy gives the versions last, after the files are shrunk', () => {
  const y = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/deploy.yml'), 'utf8');
  const at = s => { const i = y.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('--outdir=wireframe/css') < at('node scripts/hash-assets.js') && at('node scripts/hash-assets.js') < at('upload-pages-artifact'));
  assert.ok(!/run: (node|npx)/.test(y.slice(at('node scripts/hash-assets.js') + 30)));
});

// ---------- the service worker, run on a small site served from a folder ----------
function phone(state) {
  const stores = new Map(), log = [];
  const abs = r => new URL(typeof r === 'string' ? r : r.url, 'https://aroidorigins.com/sw.js').href;
  const open = n => {
    if (!stores.has(n)) stores.set(n, new Map());
    const m = stores.get(n);
    return { put: async (k, r) => { m.set(abs(k), { b: Buffer.from(await r.arrayBuffer()), t: r.headers.get('content-type') }); }, match: async k => hit(m.get(abs(k))),
      delete: async k => m.delete(abs(k)), keys: async () => [...m.keys()].map(url => ({ url })) };
  };
  const hit = e => e && new Response(e.b, { status: 200, headers: { 'content-type': e.t || '' } });
  const caches = { open: async n => open(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n),
    match: async k => { for (const m of stores.values()) if (m.has(abs(k))) return hit(m.get(abs(k))); } };
  const net = async (r, o) => {
    const u = new URL(abs(r)); log.push(u.pathname + u.search);
    if (state.offline) throw new TypeError('offline');
    const f = path.join(state.dir, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (!fs.existsSync(f)) return new Response('', { status: 404 });
    const b = fs.readFileSync(f);
    return new Response(state.old && state.old(u.pathname, o) || b, { status: 200, headers: { 'content-type': /html$/.test(f) ? 'text/html' : '' } });
  };
  function start() {
    const on = {}, told = [];
    const self = { location: { href: 'https://aroidorigins.com/sw.js', hostname: 'aroidorigins.com', origin: 'https://aroidorigins.com', toString() { return this.href; } }, addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {},
      clients: { claim: async () => {}, matchAll: async () => [{ postMessage: m => told.push(m.type) }] } };
    vm.runInNewContext(read(state.dir, 'sw.js'), { self, caches, fetch: net, crypto: webcrypto, URL, Response, Request: function (u) { this.url = abs(u); }, Uint8Array, console });
    return {
      told,
      install: async () => { let p; on.install({ waitUntil: x => { p = x; } }); await p; let q; on.activate({ waitUntil: x => { q = x; } }); await q; },
      get: async (p, mode) => { let r; const w = []; on.fetch({ request: { url: abs(p), method: 'GET', mode: mode || 'no-cors' }, respondWith: x => { r = x; }, waitUntil: x => w.push(x) }); const out = r && await r; await Promise.all(w); return out; },
    };
  }
  return { start, log, stores };
}
const release = (from, n, change) => {
  const d = site(); for (const f of ['js/find.js', 'js/archive.js', 'css/pages.css', 'js/forms-post.js']) fs.copyFileSync(path.join(from || W, f), path.join(d, f));
  if (change) change(d);
  fs.writeFileSync(path.join(d, 'sw.js'), read(d, 'sw.js').replace(/aroid-origins-v\d+/, 'aroid-origins-v' + n));
  H.run(d); return d;
};

test('a new version: only the changed file comes over the network, the rest is what the phone has', async () => {
  const a = release(null, 9001), b = release(null, 9002, d => fs.appendFileSync(path.join(d, 'js/find.js'), '\n// new'));
  const state = { dir: a }, ph = phone(state);
  let w = ph.start(); await w.install();
  assert.ok(ph.log.filter(u => /\?v=h/.test(u)).length > 30);
  const L = later(read(a, 'index.html'));
  await (await w.get('js/forms-post.js?v=' + L['js/forms-post.js'])).text();
  ph.log.length = 0; state.dir = b;
  w = ph.start(); await w.install();
  assert.deepStrictEqual(ph.log.filter(u => /\?v=/.test(u)), ['/js/find.js?v=' + refs(read(b, 'index.html'))['js/find.js']]);
  assert.ok(!ph.log.some(u => /vendor/.test(u)));
  assert.deepStrictEqual([...ph.stores.keys()], ['aroid-origins-v9002'], 'the old set is gone');
  assert.deepStrictEqual(w.told, ['SW_UPDATED']);
  // every kept file is the one of the new version, and what was read later on is still there
  const have = ph.stores.get('aroid-origins-v9002');
  for (const [f, v] of Object.entries(kept(read(b, 'sw.js')))) assert.ok(have.get('https://aroidorigins.com/' + f + '?v=' + v).b.equals(fs.readFileSync(path.join(b, f))), f);
  assert.ok(have.has('https://aroidorigins.com/js/forms-post.js?v=' + L['js/forms-post.js']));
});

test('an old file that comes back just after a release is never kept as the new one', async () => {
  const a = release(null, 9001), b = release(null, 9002, d => fs.appendFileSync(path.join(d, 'js/find.js'), '\n// new'));
  const oldFind = fs.readFileSync(path.join(a, 'js/find.js'));
  const state = { dir: a }, ph = phone(state);
  await ph.start().install();
  state.dir = b;
  // the browser's own cache has the old file: asked once more past it
  state.old = (p, o) => p === '/js/find.js' && !(o && o.cache === 'reload') ? oldFind : null;
  await ph.start().install();
  assert.ok(ph.stores.has('aroid-origins-v9002'));
  // the server itself still gives the old file: the new version is not taken, the one in use stays whole
  const ph2 = phone(state); state.dir = a; state.old = null; await ph2.start().install();
  state.dir = b; state.old = p => p === '/js/find.js' ? oldFind : null;
  await assert.rejects(ph2.start().install(), /not the file of this version/);
  assert.deepStrictEqual([...ph2.stores.keys()], ['aroid-origins-v9001']);
  // read while a page is open: handed on, not kept
  const w = ph2.start(), url = 'js/find.js?v=' + refs(read(b, 'index.html'))['js/find.js'];
  assert.ok(Buffer.from(await (await w.get(url)).arrayBuffer()).equals(oldFind));
  assert.ok(![...ph2.stores.values()].some(m => m.has('https://aroidorigins.com/' + url)));
  // only the browser's own cache has the old file: the page gets the new one
  state.old = (p, o) => p === '/js/find.js' && !(o && o.cache === 'reload') ? oldFind : null;
  assert.ok(Buffer.from(await (await w.get(url)).arrayBuffer()).equals(fs.readFileSync(path.join(b, 'js/find.js'))));
  assert.ok([...ph2.stores.values()].some(m => m.has('https://aroidorigins.com/' + url)));
});

test('the top page of another release stops the new version', async () => {
  const a = release(null, 9001), b = release(null, 9002, d => fs.appendFileSync(path.join(d, 'css/pages.css'), '\n/* new */'));
  const state = { dir: a }, ph = phone(state);
  await ph.start().install();
  state.dir = b; state.old = p => p === '/' ? fs.readFileSync(path.join(a, 'index.html')) : null;
  await assert.rejects(ph.start().install(), /another version/);
  assert.deepStrictEqual([...ph.stores.keys()], ['aroid-origins-v9001']);
});

test('offline: the kept page, its files and the top page as before', async () => {
  const a = release(null, 9001), state = { dir: a }, ph = phone(state), w = ph.start();
  await w.install();
  await w.get('anthurium/x/', 'navigate');
  await new Promise(r => setTimeout(r, 20));
  state.offline = true; ph.log.length = 0;
  assert.strictEqual(await (await w.get('anthurium/x/', 'navigate')).text(), read(a, 'anthurium/x/index.html'));
  assert.strictEqual(await (await w.get('anthurium/other/', 'navigate')).text(), read(a, 'index.html'));
  for (const [f, v] of Object.entries(refs(read(a, 'index.html'))).filter(([f]) => /\.(js|css)$/.test(f) && f !== 'data/photos.js')) assert.ok((await w.get(f + '?v=' + v)).ok, f);
});
