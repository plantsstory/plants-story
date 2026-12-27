// 12-19 the opening-day switch (RecordGate.HIDE_UNCONFIRMED_NAMES in wireframe/js/record-gate.js): the day the plant
// pages open to everyone, a name made from a plant page that still waits for its kind (tag needs_kind) stays out of
// every public list and opens only by its own address. Off (as it is until that day), nothing changes anywhere:
//   - the deploy's pages (sitemap, band, genus/people/locality/ig/English pages) come out byte for byte the same
//     whether or not a name carries needs_kind, and the same with the switch on when no name carries it;
//   - the site's lists (genus lists, band, search, suggestions, related names) take every name, as before.
// On: the names are in none of those lists, and their own pages are still written (noindex).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const RecordGate = require('../wireframe/js/record-gate.js');
const AoBand = require('../wireframe/js/band.js');
const { build } = require('./helpers/offline-build.js');
const F = require('./fixtures/unconfirmed-names.js');

const JS = path.join(__dirname, '..', 'wireframe', 'js');
const src = f => fs.readFileSync(path.join(JS, f), 'utf8');
function cut(code, name) {
  const at = code.indexOf('function ' + name + '(');
  assert.ok(at !== -1, name + ' not found');
  let depth = 0, i = code.indexOf('{', at);
  for (; i < code.length; i++) { if (code[i] === '{') depth++; else if (code[i] === '}' && --depth === 0) break; }
  return code.slice(at, i + 1);
}
function withSwitch(on, fn) {
  const was = RecordGate.HIDE_UNCONFIRMED_NAMES;
  RecordGate.HIDE_UNCONFIRMED_NAMES = on;
  try { return fn(); } finally { RecordGate.HIDE_UNCONFIRMED_NAMES = was; }
}
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort();

// (the tests set the switch themselves, so they hold before and after the day it is turned on)
test('one switch, read by the site and the deploy alike', () => {
  const rg = src('record-gate.js');
  assert.equal((rg.match(/HIDE_UNCONFIRMED_NAMES = (true|false);/g) || []).length, 1);
  assert.equal(typeof RecordGate.HIDE_UNCONFIRMED_NAMES, 'boolean');
  withSwitch(false, () => {
    assert.equal(RecordGate.listed({ tags: ['needs_kind'] }), true);
    assert.equal(RecordGate.listed({ _tags: ['from_plant', 'quick_post', 'needs_kind'] }), true);
  });
  withSwitch(true, () => {
    assert.equal(RecordGate.listed({ tags: ['from_plant', 'quick_post', 'needs_kind'] }), false);
    assert.equal(RecordGate.listed({ _tags: ['needs_kind'] }), false);
    assert.equal(RecordGate.listed({ tags: ['quick_post'] }), true);
    assert.equal(RecordGate.listed({ tags: null }), true);
    assert.equal(RecordGate.listed({}), true);
    assert.equal(RecordGate.listed(null), true);
  });
  // nobody keeps a second switch: the scripts and the pages ask RecordGate.listed
  for (const f of ['generate-sitemap.js', 'generate-static-pages.js', 'build-band.js', 'make-ig-images.js']) {
    const s = fs.readFileSync(path.join(__dirname, '..', 'scripts', f), 'utf8');
    assert.match(s, /RecordGate\.listed/, f);
    assert.doesNotMatch(s, /needs_kind'\s*\)/, f + ' reads the tag itself');
  }
});

test('the deploy, switch off: the tag changes nothing (byte for byte)', () => {
  const tagged = build({ rows: F.rows, images: F.images });
  const untagged = build({ rows: F.untagged(), images: F.images });
  const onPlain = build({ rows: F.untagged(), images: F.images, hideUnconfirmed: true });
  try {
    // only the list file the app starts from carries the tags themselves
    assert.deepEqual(diff(tagged.files, untagged.files), ['data/cultivars.json']);
    // the switch on, with no name waiting for its kind: the same pages as with it off
    assert.deepEqual(diff(untagged.files, onPlain.files), []);
    // the new names are in the lists today (they are what the switch would take out)
    assert.match(tagged.read('sitemap.xml'), /anthurium\/night-sky\//);
    assert.match(JSON.parse(tagged.read('data/band.json')).jp, /data-key="Anthurium newname"/);
    assert.match(tagged.read('anthurium/index.html'), /static-seo-links[^]*hiddenspecies/);
  } finally { tagged.clean(); untagged.clean(); onPlain.clean(); }
});

test('the deploy, switch on: the new names leave every list and keep their own page', () => {
  const off = build({ rows: F.rows, images: F.images });
  const on = build({ rows: F.rows, images: F.images, hideUnconfirmed: true });
  try {
    const sitemap = on.read('sitemap.xml');
    for (const seg of ['night-sky', 'hiddenspecies', 'newname']) assert.doesNotMatch(sitemap, new RegExp('anthurium/' + seg + '/'), seg);
    // people and places that only the new names bring
    assert.doesNotMatch(sitemap, /people\/(croat|new-namer)\//);
    assert.doesNotMatch(sitemap, /locality\/ecuador\//);
    assert.ok(!on.has('people/croat/index.html') && !on.has('people/new-namer/index.html') && !on.has('locality/ecuador/index.html'));
    assert.ok(off.has('people/croat/index.html') && off.has('locality/ecuador/index.html'));
    // recorded names stay
    for (const seg of ['crystallinum', 'magnificum', 'dark-mama']) assert.match(sitemap, new RegExp('anthurium/' + seg + '/'), seg);
    // the band, the genus page's links (Japanese and English), the Instagram plates, the parent's children
    const band = JSON.parse(on.read('data/band.json'));
    for (const n of F.HIDDEN) assert.ok(!band.jp.includes('data-key="' + n.replace(/'/g, '&#39;') + '"') && !band.en.includes(n.replace(/'/g, '&#39;')), n);
    assert.match(band.jp, /data-key="Anthurium crystallinum"/);
    assert.ok(!on.read('index.html').includes('Anthurium newname'));
    for (const page of ['anthurium/index.html', 'en/anthurium/index.html', 'ig/index.html', 'anthurium/crystallinum/index.html', 'people/index.html', 'locality/index.html']) {
      const h = on.read(page);
      for (const seg of ['night-sky', 'hiddenspecies', 'newname']) assert.ok(!h.includes('/anthurium/' + seg + '/'), page + ' links ' + seg);
    }
    assert.ok(off.read('anthurium/crystallinum/index.html').includes('/anthurium/night-sky/'));
    assert.match(on.read('anthurium/index.html'), /（3品種）/);
    // their own pages are still there, kept out of search engines, with no English page of their own in the sitemap
    for (const seg of ['night-sky', 'hiddenspecies', 'newname']) {
      assert.match(on.read('anthurium/' + seg + '/index.html'), /<meta name="robots" content="noindex/, seg);
      assert.doesNotMatch(sitemap, new RegExp('/en/anthurium/' + seg + '/'), seg);
    }
    assert.doesNotMatch(on.read('anthurium/crystallinum/index.html'), /<meta name="robots" content="noindex/);
    // the app's list file keeps them: their pages open by address
    assert.ok(JSON.parse(on.read('data/cultivars.json')).rows.some(r => r.cultivar_name === 'Anthurium newname'));
  } finally { off.clean(); on.clean(); }
});

// ---------- the site ----------
function store(rows) {
  const s = {};
  for (const r of rows) s[r.cultivar_name] = { origins: r.origins || [], _tags: r.tags, _id: r.id, _type: r.type, _created_at: r.created_at, _isPrivate: !!r.is_private };
  return s;
}
const NOW = Date.parse('2026-12-19T03:00:00Z');
const VIS = { anthurium: true };

test('the band (js/band.js): every name while the switch is off, no new name once it is on', () => {
  const st = store(F.rows);
  const posts = F.rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12);
  const photos = F.images.slice().reverse();
  const plain = AoBand.recentMoves(st, posts, photos, VIS, true, NOW, 12);
  const off = withSwitch(false, () => AoBand.recentMoves(st, posts, photos, VIS, true, NOW, 12, RecordGate.listed));
  assert.deepEqual(off, plain);
  assert.ok(plain.some(m => m.key === 'Anthurium newname') && plain.some(m => m.key === "Anthurium 'Night Sky'"));
  const on = withSwitch(true, () => AoBand.recentMoves(st, posts, photos, VIS, true, NOW, 12, RecordGate.listed));
  assert.deepEqual(on.map(m => m.key), plain.map(m => m.key).filter(k => !F.HIDDEN.includes(k)));
  // a post row read before the archive is in carries its own tags
  const early = withSwitch(true, () => AoBand.recentMoves({}, F.rows.filter(r => r.id === 10 || r.id === 1), [], VIS, false, NOW, 12, RecordGate.listed));
  assert.deepEqual(early.map(m => m.key), ['Anthurium crystallinum']);
});

// app-core.js: a name goes into cultivarData (its page) and _genusItems (the genus lists, their counts, search)
function appCore() {
  const code = src('app-core.js');
  const ctx = { window: { RecordGate }, cultivarData: {}, _genusItems: {} };
  vm.runInNewContext(cut(code, 'aoListed') + cut(code, 'addCultivarRow') + '; this.add = addCultivarRow;', ctx);
  ctx.window.RecordGate = RecordGate;
  return ctx;
}
test('the genus lists (app-core.js addCultivarRow): off as before, on the page only', () => {
  for (const on of [false, true]) {
    withSwitch(on, () => {
      const c = appCore();
      for (const r of F.rows) {
        c.add(r.cultivar_name, { origins: [], _tags: r.tags }, { genus: 'Anthurium', type: r.type, id: r.id, created_at: r.created_at });
      }
      const listed = Array.from(c._genusItems.anthurium || [], it => it.fullName);
      assert.equal(Object.keys(c.cultivarData).length, F.rows.length, 'every page opens');
      if (!on) assert.deepEqual(listed, F.rows.map(r => r.cultivar_name));
      else assert.deepEqual(listed, F.rows.map(r => r.cultivar_name).filter(n => !F.HIDDEN.includes(n)));
    });
  }
  // an old cached record-gate.js without the switch: every name is listed
  const c = appCore();
  c.window.RecordGate = { state() {} };
  c.add('Anthurium x', { origins: [], _tags: ['needs_kind'] }, { genus: 'Anthurium', type: 'species' });
  assert.equal(c._genusItems.anthurium.length, 1);
});

test('the band read from the database (app-core.js): the same question while the switch is off', () => {
  const code = src('app-core.js');
  function run(on) {
    const asked = [];
    let rendered = null;
    const q = {
      select(s) { asked.push(['select', s]); return q; }, eq() { return q; }, in() { return q; },
      order() { return q; }, limit(n) { asked.push(['limit', n]); return q; },
      then(ok) { return Promise.resolve(ok({ data: F.rows.slice().reverse().map(r => ({ id: r.id, cultivar_name: r.cultivar_name, tags: r.tags, created_at: r.created_at })) })); }
    };
    const ph = { select() { return ph; }, is() { return ph; }, order() { return ph; }, limit() { return ph; }, then(ok) { return Promise.resolve(ok({ data: [] })); } };
    const ctx = {
      window: { RecordGate, _generaData: [{ name: 'Anthurium' }], newStripWaitHtml: () => '' },
      document: { getElementById: () => ({ querySelector: () => null, innerHTML: '' }) },
      supabase: { from: t => (t === 'cultivars' ? q : ph) }, Promise,
      renderRecentCards: (g, items) => { rendered = items.map(i => i.cultivar_name); },
      bandFailHtml: () => 'fail', bandEmptyHtml: () => 'empty', skeletonCards: () => '', refreshRecentlyUpdatedFromMemory() {},
    };
    vm.runInNewContext(cut(code, 'aoListed') + cut(code, 'refreshRecentlyUpdated') + '; this.go = refreshRecentlyUpdated;', ctx);
    const was = RecordGate.HIDE_UNCONFIRMED_NAMES;
    RecordGate.HIDE_UNCONFIRMED_NAMES = on;
    ctx.go();
    return new Promise(r => setTimeout(r, 10)).then(() => { RecordGate.HIDE_UNCONFIRMED_NAMES = was; return { asked, rendered: Array.from(rendered || []) }; });
  }
  return run(false).then(off => {
    assert.deepEqual(JSON.parse(JSON.stringify(off.asked)), [['select', 'id, cultivar_name, genus, type, origins, updated_at, created_at'], ['limit', 12]]);
    assert.ok(off.rendered.includes('Anthurium newname'));
    return run(true);
  }).then(on => {
    assert.deepEqual(JSON.parse(JSON.stringify(on.asked)), [['select', 'id, cultivar_name, genus, type, origins, updated_at, created_at, tags'], ['limit', 40]]);
    assert.deepEqual(on.rendered, F.rows.slice().reverse().map(r => r.cultivar_name).filter(n => !F.HIDDEN.includes(n)));
  });
});

test('search, suggestions, related names, people and places (archive.js collectAll), and the form suggestions', () => {
  const code = src('archive.js');
  const st = store(F.rows);
  const ctx = { window: { RecordGate, cultivarData: st }, visibleSlugs: () => VIS, describe: (name) => ({ fullName: name }) };
  vm.runInNewContext(cut(code, 'listedEntry') + cut(code, 'collectAll') + '; this.all = collectAll;', ctx);
  const names = () => Array.from(ctx.all(), d => d.fullName);
  assert.deepEqual(withSwitch(false, names), Object.keys(st));
  assert.deepEqual(withSwitch(true, names), Object.keys(st).filter(n => !F.HIDDEN.includes(n)));
  // the other lists that read the archive directly ask the same question
  for (const fn of ['weekLine', 'siteCounts']) assert.match(cut(code, fn), /listedEntry\(e\)/, fn);
  assert.match(code, /recentMoves\(store, posts, photos, visibleSlugs\(\), !!window\._dataFullyLoaded, Date\.now\(\), max, window\.RecordGate && window\.RecordGate\.listed\)/);
  // named.js: the species names offered while typing
  const nm = src('named.js');
  const nctx = { window: { RecordGate }, store: () => st };
  vm.runInNewContext(cut(nm, 'suggestions') + '; this.sug = suggestions;', nctx);
  assert.deepEqual(withSwitch(false, () => Array.from(nctx.sug('Anthurium', 'h'))), ['Anthurium hiddenspecies']);
  assert.deepEqual(withSwitch(true, () => Array.from(nctx.sug('Anthurium', 'h'))), []);
  // pages.js: a person's public profile lists what they recorded
  assert.match(src('pages.js'), /shownGenusName\(r\.genus \|\| String\(r\.cultivar_name \|\| ''\)\.split\(' '\)\[0\]\) && \(!window\.aoListed \|\| window\.aoListed\(r\)\)/);
  // plants.js: a name registered on this page goes to its page, and into the lists only while the switch is off
  assert.match(cut(src('plants.js'), 'addLocalEntry'), /if \(window\.aoListed && !window\.aoListed\(entry\)\) return;\n\s+if \(typeof _genusItems/);
});
