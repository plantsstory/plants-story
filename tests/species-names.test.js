// 学名をしらべる (12-27, owner 「A」): /species-names/ and the sentence in the search screen. The answers come from the
// dictionary of species names; its names are not put in the 図鑑, and a link needs a 原種 written exactly the same.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const D = require('../wireframe/js/species-dict.js');
const FIX = {
  accepted: [{ n: 'crystallinum', a: 'Linden & André', y: 1873 }, { n: 'crystallinus', a: 'X', y: 1900 }, { n: 'pedatoradiatum', a: 'Schott', y: 1859 }],
  ipniNew: [{ n: 'ambirubrum', a: 'Croat', y: 2026, ref: 'Aroideana 49' }],
  hybrids: [{ n: 'hero', a: 'N.E.Br.', y: 1890, f: 'A. crystallinum × A. veitchii' }],
  synonyms: [{ n: 'killipianum', a: 'L.Uribe', y: 1948, to: 'Anthurium crystallinum' }, { n: 'crystallinum f. peltifolium', a: 'Engl.', y: 1905, to: 'Anthurium crystallinum' },
    { n: 'pedatoradiatum', a: 'Other', y: 1800, to: 'Anthurium crystallinum' }, { n: 'candidum', a: 'W.Bull', y: 1875, to: 'Spathiphyllum patinii' }],
  unplaced: [{ n: 'albanense', a: 'Sander', y: 1892, s: 'unplaced' }],
};
const IX = D.makeIndex(FIX), ask = q => D.ask(IX, q);

test('the answer to a typed name', () => {
  assert.strictEqual(ask('').kind, 'start'); assert.strictEqual(ask('Anthurium ').kind, 'start');
  assert.strictEqual(ask('crystallinum').kind, 'accepted');
  const s = ask('Anthurium killipianum'); assert.deepStrictEqual([s.kind, s.e.to], ['synonym', 'Anthurium crystallinum']);
  assert.strictEqual(ask('× hero').kind, 'hybrid'); assert.strictEqual(ask('ambirubrum').kind, 'new'); assert.strictEqual(ask('albanense').kind, 'unplaced');
  assert.deepStrictEqual(ask('pedatoradiatum').others.map(e => [e.kind, e.a]), [['synonym', 'Other']], 'the same spelling by another author is told apart');
  assert.deepStrictEqual(ask('cryst').rows.map(r => r.n), ['crystallinum', 'crystallinus', 'crystallinum f. peltifolium']);
  assert.strictEqual(ask('crystalinum').suggest[0].n, 'crystallinum'); assert.strictEqual(ask('クリスタリナム').suggest[0].n, 'crystallinum');
  assert.strictEqual(ask('sp. Peru').kind, 'skip'); assert.strictEqual(ask('silver blush').kind, 'unknown');
});
test('old names of a name, and the name in use an old one points to', () => {
  assert.deepStrictEqual(D.olds(IX, 'Anthurium crystallinum').map(e => e.n), ['killipianum', 'crystallinum f. peltifolium', 'pedatoradiatum']);
  assert.deepStrictEqual(D.olds(IX, 'Anthurium ambirubrum'), []);
  assert.strictEqual(D.current(IX, 'Anthurium crystallinum').y, 1873); assert.strictEqual(D.current(IX, 'Anthurium × hero').kind, 'hybrid');
  for (const n of ['Anthurium hero', 'Anthurium killipianum', 'Spathiphyllum patinii', '']) assert.strictEqual(D.current(IX, n), null, n);
});

function page(lang, entries) {
  const els = { 'spn-q': { value: '', addEventListener() {}, blur() {} }, 'spn-form': { addEventListener() {} }, 'spn-body': { innerHTML: '', addEventListener() {} } };
  const meta = { wcvp: { released: '2026-06-04' }, ipni: { fetched: '2026-12-20' }, counts: { acceptedSpecies: 1459, acceptedInfraspecific: 63, synonyms: 601, ipniNew: 68, hybrids: 18 }, credit: 'WCVP (2026).' };
  const w = { currentLang: lang, aoSpeciesDict: Object.assign({}, D, { ask, olds: n => D.olds(IX, n), current: n => D.current(IX, n), meta: () => meta, day: (k, e) => (e ? 'E' : 'J') + k }),
    aoSpeciesEntry: n => entries.includes(n) ? { href: '/x/', attrs: 'data-nav="cultivar"' } : null };
  vm.runInNewContext(read('wireframe/js/species-names.js'), { window: w, document: { getElementById: id => els[id] }, location: { pathname: '', search: '' }, history: {}, setTimeout, clearTimeout, encodeURIComponent });
  return q => { w._aoRenderSpeciesNames(q, '/'); return els['spn-body'].innerHTML; };
}
test('the page: the current name first, a link only to a name the 図鑑 has, the source and its date', () => {
  const P = page('jp', ['Anthurium crystallinum']);
  const s = P('killipianum');
  assert.ok(s.includes('古い名前（異名）です。') && s.indexOf('今の名前') < s.indexOf('入れた名前') && s.includes('図鑑の Anthurium crystallinum を見る') && s.includes('Jwcvp版'));
  assert.ok(!P('crystallinus').includes('図鑑の'), 'no page, no link');
  assert.ok(P('candidum').includes('別の属の名前で呼ばれます') && !P('candidum').includes('この名前を引く'));
  assert.ok(P('ambirubrum').includes('IPNI') && P('').includes('1,522'));
  assert.ok(P('silver blush').includes('まちがいと決まったわけではありません'));
});
test('the page: typed text is never written as HTML, and the English page has no Japanese', () => {
  const X = '<img src=x onerror=alert(1)>', E = page('en', ['Anthurium crystallinum']), P = page('jp', []);
  for (const q of [X, 'zz<b>zz', 'zz"onx=']) for (const f of [P, E]) assert.ok(!/<img|zz<b>|zz"onx/.test(f(q)), q);
  for (const q of ['', 'crystallinum', 'killipianum', 'candidum', 'hero', 'ambirubrum', 'albanense', 'pedatoradiatum', 'cryst', 'crystalinum', 'sp. Peru', 'silver blush'])
    assert.doesNotMatch(E(q), /[ぁ-んァ-ヶ一-龠]/, q || 'before typing');
});
test('it is wired: address, menu, search engines, search screen, and read only when needed', () => {
  const C = read('wireframe/js/app-core.js'), A = read('wireframe/js/archive.js'), H = read('wireframe/index.html'), F = read('wireframe/js/find.js');
  assert.ok(C.includes("'explore', 'species-names'];") && C.includes("if (first === 'species-names') return") && C.includes("_basePath + 'species-names/'"));
  assert.ok(H.includes('id="page-species-names"') && H.includes('<a href="/species-names/" data-nav="species-names">'));
  assert.ok(!/<script[^>]*species-(?:names|dict)\.js/.test(H), 'not loaded for every visitor');
  assert.ok(A.includes("besideMe('js/species-names.js')") && A.includes("=== name && (d.genus || 'Anthurium') === 'Anthurium'"), 'a page is joined by the exact name');
  assert.ok(F.includes('q.length >= 3 && window.aoSpeciesDictLoad') && !/fetch\(/.test(F + read('wireframe/js/species-names.js')), 'nothing typed is sent');
  assert.ok(read('scripts/generate-sitemap.js').includes("'/species-names/'") && read('scripts/generate-static-pages.js').includes("dir: 'species-names'"));
  const ui = JSON.parse(read('wireframe/i18n/ui-en.json')).text, sec = H.slice(H.indexOf('id="page-species-names"'), H.indexOf('id="spn-body"'));
  for (const m of sec.matchAll(/>([^<>]*[ぁ-んァ-ヶ一-龠][^<>]*)<|(?:placeholder|aria-label)="([^"]*[ぁ-んァ-ヶ一-龠][^"]*)"/g)) assert.ok(ui[(m[1] || m[2]).trim()], 'English for ' + (m[1] || m[2]));
});
test('a kept sign-in still being confirmed does not read as signed out (12-27)', () => {
  const C = read('wireframe/js/app-core.js');
  const f = C.slice(C.indexOf('  function keptLogin() {'), C.indexOf('  function updateLoginUI() {'));
  const run = (user, kept) => vm.runInNewContext('var _aoTokenKey = "k";' + f + ' keptLogin();', { window: { _currentUser: user }, aoStore: { getItem: () => kept }, JSON });
  assert.strictEqual(run(null, '{"refresh_token":"r"}'), true); assert.strictEqual(run({ id: 1 }, '{"refresh_token":"r"}'), false);
  assert.strictEqual(run(null, null), false); assert.strictEqual(run(null, 'broken'), false);
  assert.match(C, /var done = function \(\) \{\s*aoStore\.removeItem\(_aoTokenKey\);/, 'a sign-out made offline leaves nothing behind');
});
