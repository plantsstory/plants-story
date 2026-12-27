'use strict';
// The first screen of a plant page is written into its HTML; the app draws the same page under it and takes over once
// (12-25: it was taken away after 8 s on a slow line, leaving an empty page, and the page grew under the reader's eyes).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const EntryMeta = require('../wireframe/js/entry-meta.js');
const CORE = read('wireframe/js/app-core.js'), FORMS = read('wireframe/js/forms.js'), GEN = read('scripts/generate-static-pages.js');

test('the first screen gives way when the records, photos, plants and habit are in, not before', async () => {
  const src = CORE.match(/window\.settleStaticEntry = function\(\) \{[\s\S]*?\n\};/)[0];
  const run = async (state, forMs) => {
    let there = true, released = 0;
    const document = { getElementById: () => (there ? {} : null), querySelector: (q) => (/gallery/.test(q) ? state.gallery : state.jump ? {} : null) };
    const window = { _dataFullyLoaded: state.data, aoTraitsBusy: () => state.traits, releaseStaticEntry: () => { there = false; released++; } };
    new Function('window', 'document', src)(window, document);
    window.settleStaticEntry(); window.settleStaticEntry();
    await new Promise((r) => setTimeout(r, forMs));
    const before = released;
    Object.assign(state, { jump: false, traits: false, gallery: { _aoDrawNo: 2, _aoDoneNo: 2 } }); window._dataFullyLoaded = true;
    await new Promise((r) => setTimeout(r, 200));
    return [before, released];
  };
  const ready = { data: true, jump: false, traits: false, gallery: { _aoDrawNo: 1, _aoDoneNo: 1 } };
  const all = await Promise.all([ready, { data: false }, { jump: true }, { traits: true }, { gallery: { _aoDrawNo: 2, _aoDoneNo: 1 } }].map((x) => run(Object.assign({}, ready, x), 300)));
  assert.deepStrictEqual(all, [[1, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);
});

test('a slow line or a failed read never takes the first screen away for an empty page', () => {
  const show = CORE.slice(CORE.indexOf('function showPage('), CORE.indexOf('function showGenus('));
  assert.match(show, /if \(window\._dataFullyLoaded\) window\.releaseStaticEntry\(\);/);
  assert.doesNotMatch(show, /setTimeout\(window\.releaseStaticEntry/);
});

test('the photo of the first screen is handed over by the name of the plant, not by its description', () => {
  // v452 made the description longer, and the photo was taken away and fetched again
  assert.ok(FORMS.includes("stubImg.getAttribute('data-for') === cultivarName"));
  assert.strictEqual(GEN.split('static-entry__plate"><img data-for="').length - 1, 2, 'the Japanese and the English page');
});

test('the habit and its source are in the page, and the closing tag cannot be broken by a quote', () => {
  const src = GEN.slice(GEN.indexOf('function traitsDataHtml('), GEN.indexOf('// 12-19 (daily proposal 2): English pages'));
  const f = new Function('TRAITS', src + 'return traitsDataHtml;')({ 5: [{ field: 'habit', quote: 'a </script> b' }] });
  const h = f({ id: 5 });
  assert.strictEqual(h.split('</script>').length, 2);
  assert.deepStrictEqual(JSON.parse(h.replace(/^<script[^>]*>|<\/script>$/g, '')), [{ field: 'habit', quote: 'a </script> b' }]);
  assert.strictEqual(f({ id: 6 }), '');
  assert.strictEqual(GEN.split('traitsDataHtml(c) +').length - 1, 2);
});

test('the one line under the name is the same function for the page and the app', () => {
  const L = (d, en) => EntryMeta.oneLine(Object.assign({ tags: [] }, d), en);
  assert.strictEqual(L({ type: 'species', author: 'Croat', pubYear: '1986' }), 'Croat が 1986 年に新種として発表した原種');
  assert.strictEqual(L({ type: 'species', author: 'Croat', pubYear: '1986' }, true), 'A species described by Croat in 1986');
  assert.strictEqual(L({ type: 'clone', isIndividual: true, namer: 'A' }), 'A が名付けた個体（Clone）');
  assert.strictEqual(L({ type: 'hybrid', parentA: 'X', parentB: 'Y', tags: ['parentage_unconfirmed'] }), '');
  assert.strictEqual(L({ type: 'species' }), '');
  assert.ok(read('wireframe/js/plants.js').includes('window.EntryMeta.oneLine(d,'));
});

test('the other names under the name follow one rule on the page and in the app', () => {
  const f = EntryMeta.shownAliases;
  assert.deepStrictEqual(f("Anthurium 'BVIT'", ['Anthurium sp. "BVIT"', 'Black Velvet Indo Type', 'ビーブイ', 'BVIT'], 'hybrid'), ['Black Velvet Indo Type']);
  assert.deepStrictEqual(f('Anthurium crystallinum', ['cristallinum', 'クリスタリナム'], 'species'), ['cristallinum']);
  assert.ok(read('wireframe/js/archive.js').includes('EntryMeta.shownAliases(') && GEN.split('EntryMeta.shownAliases(').length === 3);
});

test('every script of the page is asked for in the head, so none waits for the one before it', () => {
  // the meta CSP stops the browser's look-ahead; 16 scripts were missing here and came one trip at a time (12-25)
  const html = read('wireframe/index.html'), head = html.slice(0, html.indexOf('</head>'));
  const own = [...html.matchAll(/<script (?:async )?src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !/story-early/.test(s));
  const asked = [...head.matchAll(/<link rel="preload" as="script" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(own.filter((s) => !asked.includes(s)), [], 'missing from the head');
  assert.deepStrictEqual(asked.filter((s) => !own.includes(s)), [], 'asked for and never run');
  assert.strictEqual(new Set(asked).size, asked.length);
  // 12-27: the address comes from aoAsset(), the same version as the page's (tests/hash-assets.test.js reads the built page)
  assert.ok(read('wireframe/js/forms.js').includes("fetch(window.aoAsset('i18n/translations.json'))") && /href="i18n\/translations\.json\?v=/.test(head), 'the words, at the same address');
  const B = require('../scripts/build-photos.js');
  const st = B.stampIndex(html, 'abcdef0123');
  assert.strictEqual(st.split('data/photos.js?v=abcdef0123"').length, 3, 'the photo list: one address for both');
});

test('the same question is asked once while a page opens, and anew after that', async () => {
  const src = CORE.slice(CORE.indexOf('var _shared = {};'), CORE.indexOf('// the plant page has its first draw (12-25)'));
  let stub = true, asked = 0, now = 0;
  const window = {};
  new Function('window', 'document', 'Date', src)(window, { getElementById: () => (stub ? {} : null) }, { now: () => now });
  const q = (k, v) => window.aoShare(k, () => { asked++; return Promise.resolve(v); });
  assert.strictEqual(await q('a', 1), 1); await q('a', 2);
  assert.strictEqual(asked, 1, 'while the first screen is up');
  await q('b', 3); assert.strictEqual(asked, 2);
  stub = false;
  assert.strictEqual(await q('a', 4), 4, 'after it, what was just added is seen');
  const p = q('c', 5), r = q('c', 6); assert.strictEqual(await r, 5); await p;   // still on its way
  stub = true; await q('e', { error: 1 }); const n = asked; await q('e', { data: 1 });
  assert.strictEqual(asked, n + 1, 'a failed answer is not kept');
  await assert.rejects(window.aoShare('f', () => Promise.reject(new Error('x')))); assert.strictEqual(await q('f', 7), 7);
});

test('work for pages not on the screen waits for the plant page, and is never lost', async () => {
  const src = CORE.slice(CORE.indexOf('var _afterEntry = [];'), CORE.indexOf('// One answer for the same question'));
  let stub = true;
  const window = {}, seen = [];
  const run = new Function('window', 'document', 'console', src + 'return runAfterEntry;')(window, { querySelector: (s) => (stub && s === '.static-entry--plant' ? {} : null) }, { warn: () => {} });
  window.aoAfterEntry(() => { seen.push(1); throw new Error('one bad'); }); window.aoAfterEntry(() => seen.push(2));
  assert.deepStrictEqual(seen, []);
  stub = false; run(); run();
  window.aoAfterEntry(() => seen.push(3));
  assert.deepStrictEqual(seen, [1, 2, 3]);
  assert.strictEqual(CORE.split('setTimeout(runAfterEntry').length, 3, 'on the hand-over and on leaving for another page');
});
