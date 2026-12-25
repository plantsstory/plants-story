// 12-25 (owner: 「Anthurium 〇〇 と種の検索のときに上位に入る…仕組み」「画像検索も一緒」): what every entry's page carries for
// search engines, made by the deploy from made-up rows (scripts/generate-static-pages.js, scripts/lib/search-photos.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const EntryMeta = require('../wireframe/js/entry-meta.js');
const SearchPhotos = require('../scripts/lib/search-photos.js');
const { problems } = require('../scripts/check-search-pages.js');
const { build } = require('./helpers/offline-build.js');
const F = require('./fixtures/unconfirmed-names.js');
const SITE = 'https://aroidorigins.com/';

test('the words for a photo: the name, its Japanese name and the photographer\'s own words, nothing guessed', () => {
  const r = { cultivar_name: 'Anthurium crystallinum', type: 'species', aliases: ['クリスタリナム'], origins: [] };
  assert.equal(EntryMeta.photoAlt(r, 0, ''), 'Anthurium crystallinum（アンスリウム・クリスタリナム）の写真');
  assert.equal(EntryMeta.photoAlt(r, 1, '撮影 2026.11.02 · 南米より'), 'Anthurium crystallinum（アンスリウム・クリスタリナム）の写真 2。南米より');
  assert.equal(EntryMeta.photoAlt(r, 0, '南米より', true), 'Anthurium crystallinum');
  assert.equal(EntryMeta.photoAlt(r, 2, 'New leaf', true), 'Anthurium crystallinum, photo 3: New leaf');
});

test('private photos stay out, and the photographer is named only where the photo names one', () => {
  const by = SearchPhotos.byName([{ cultivar_name: 'A', storage_path: 'pv:x.jpg' }, { cultivar_name: 'A', storage_path: 'a.jpg', credit: 'P' }, { cultivar_name: 'A', storage_path: 'b.jpg' }]);
  assert.deepEqual(by.A.map(p => p.storage_path), ['a.jpg', 'b.jpg']);
  const o = SearchPhotos.imageObjects({ cultivar_name: 'A', type: 'species' }, by.A, (p, w) => p + w, false);
  assert.equal(o[0].creditText, 'P');
  assert.equal(o[0].representativeOfPage, true);
  assert.equal('creditText' in o[1] || 'creator' in o[1], false);
});

test('the sitemap names the photos, and its date only moves forward', () => {
  const xml = '<urlset xmlns="s">\n  <url>\n    <loc>u1</loc>\n    <lastmod>2026-10-01</lastmod>\n  </url>\n  <url>\n    <loc>u2</loc>\n    <lastmod>2026-12-30</lastmod>\n  </url>\n</urlset>';
  const r = SearchPhotos.addToSitemap(xml, { u1: { images: ['i?a&b'], day: '2026-12-25' }, u2: { images: [], day: '2026-12-25' } });
  assert.equal(r.n, 1);
  assert.match(r.xml, /<lastmod>2026-12-25<\/lastmod>\s*<image:image><image:loc>i\?a&amp;b<\/image:loc><\/image:image>\s*<\/url>/);
  assert.match(r.xml, /<lastmod>2026-12-30<\/lastmod>/);
  assert.match(r.xml, /xmlns:image=/);
  assert.equal(SearchPhotos.addToSitemap(r.xml, { u1: { images: ['i?a&b'], day: '' } }).xml, r.xml);
});

test('every page the deploy lists carries all of it', () => {
  const b = build({ rows: F.rows, images: F.images });
  try {
    const xml = b.read('sitemap.xml');
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => /^https:\/\/aroidorigins\.com\/(?:en\/)?anthurium\/[^/]+\/$/.test(u));
    assert.ok(urls.length > 2);
    for (const u of urls) assert.deepEqual(problems(b.read(decodeURIComponent(u.slice(SITE.length)) + 'index.html'), u), [], u);
    // a page that stays out of search says so once
    for (const f of Object.keys(b.files).filter(x => /index\.html$/.test(x))) {
      const n = (b.read(f).match(/<meta name="robots"/g) || []).length;
      assert.ok(n <= 1, f + ' names robots ' + n + ' times');
    }
  } finally { b.clean(); }
});
