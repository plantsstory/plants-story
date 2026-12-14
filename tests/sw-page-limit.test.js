// 12-14: pages kept for offline use are capped at the newest PAGE_LIMIT (sw.js keepPage)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'sw.js'), 'utf8');
const limit = +src.match(/var PAGE_LIMIT = (\d+);/)[1];
const fn = src.match(/var pageWrites = Promise\.resolve\(\);\nfunction keepPage\(key, response\) \{[\s\S]*?\n\}/)[0];

// a cache whose keys() keep the order the entries were put in, as the Cache API does
function fakeCaches() {
  const store = new Map();
  const cache = {
    delete: (k) => Promise.resolve(store.delete(k)),
    put: (k, v) => { store.set(k, v); return Promise.resolve(); },
    keys: () => Promise.resolve([...store.keys()])
  };
  return { store, caches: { open: () => Promise.resolve(cache) } };
}
function load(caches) {
  return new Function('caches', 'PAGE_CACHE', 'PAGE_LIMIT', fn + '\nreturn keepPage;')(caches, 'pages', limit);
}

test('the cap is a small number of pages', () => {
  assert.ok(limit >= 10 && limit <= 50, String(limit));
  assert.match(src, /key !== CACHE_VERSION && key !== PAGE_CACHE/);
});

test('only the newest pages stay', async () => {
  const f = fakeCaches();
  const keep = load(f.caches);
  const all = [];
  for (let i = 0; i < limit + 12; i++) all.push(keep('/p' + i + '/', 'html' + i));
  await Promise.all(all);
  assert.strictEqual(f.store.size, limit);
  assert.ok(!f.store.has('/p0/'));
  assert.ok(f.store.has('/p' + (limit + 11) + '/'));
});

test('a page seen again moves to the newest end', async () => {
  const f = fakeCaches();
  const keep = load(f.caches);
  for (let i = 0; i < limit; i++) await keep('/p' + i + '/', 'x');
  await keep('/p0/', 'again');
  await keep('/new/', 'x');
  assert.ok(f.store.has('/p0/'));
  assert.ok(!f.store.has('/p1/'));
  assert.strictEqual(f.store.size, limit);
});
