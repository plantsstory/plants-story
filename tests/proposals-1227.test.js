// 12-27 (owner 「全部進めて」): 1 the photo mark 「オリジナル由来」 is gone and 「実生」 is said under the photo; 2 the old names
// (synonyms) of a 原種 in its label, from Kew's list
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8').replace(/\r\n/g, '\n');
const EntryMeta = require('../wireframe/js/entry-meta.js'), B = require('../scripts/build-old-names.js');
const DICT = JSON.parse(rd('wireframe/data/anthurium-species.json')), OLD = JSON.parse(rd('wireframe/data/old-names.json'));

test('the photos of the 図鑑: 実生 in words under the photo, nothing for a Clone, 「オリジナル由来」 nowhere a reader looks', () => {
  const f = rd('wireframe/js/forms.js');
  assert.ok(f.includes("opts.specimenKind === 'f_seedling' ? '<span class=\"gallery__kind\">実生</span>' : ''"));
  for (const p of ['wireframe/js/forms.js', 'wireframe/js/admin-main.js', 'wireframe/index.html', 'wireframe/admin.html']) assert.ok(!rd(p).includes('オリジナル由来'), p);
  assert.ok(!/position: absolute/.test(rd('wireframe/css/ao-new.css').match(/\.gallery__kind \{[^}]*\}/)[0]));
});
test('the glossary says both meanings of Clone, in both languages', () => {
  const ja = rd('wireframe/index.html').match(/<dt id="g-clone">[\s\S]*?<\/dd>/)[0];
  const en = JSON.stringify(JSON.parse(rd('wireframe/i18n/ui-en.json'))).match(/<dt id=\\"g-clone\\">[\s\S]*?<\/dd>/)[0];
  assert.ok(ja.includes('その名前が 1 株だけを指すという印') && ja.includes('オリジナルの株とは限りません'));
  assert.ok(en.includes('means one single plant') && en.includes('does not have to be the original'));
  const words = JSON.parse(rd('wireframe/i18n/ui-en.json')), hint = rd('wireframe/index.html').match(/id="photo-sheet-kind">[\s\S]*?<p class="form-hint">([^<]+)</)[1];
  assert.ok(JSON.stringify(words).includes(JSON.stringify(hint).slice(1, -1)), 'the hint has its English');
});
test('old names: only names Kew lists as synonyms of that very name, species first, the older first', () => {
  assert.strictEqual(OLD.made, DICT.meta.wcvp.released, 'made again when the list is (node scripts/build-old-names.js, or the deploy)');
  for (const [n, list] of Object.entries(OLD.sp)) {
    const want = DICT.synonyms.filter(e => e.to === n);
    assert.strictEqual(list.length, want.length, n);
    for (const x of list) assert.ok(want.some(e => e.n === x[0] && (e.a || '') === x[1] && (e.y || 0) === x[2]), n + ' ' + x[0]);
    const ranks = list.map(x => (x[0].includes(' ') ? 1 : 0)); assert.deepStrictEqual(ranks, [...ranks].sort());
  }
  assert.deepStrictEqual(OLD.sp['Anthurium crystallinum'][0], ['killipianum', 'L.Uribe', 1948]);
  assert.ok(B.hasList({ cultivar_name: 'Anthurium regale', type: 'species' }));
  for (const r of [{ cultivar_name: 'Anthurium sp. "Peru"', type: 'species', species_qualifier: 'sp' }, { cultivar_name: "Anthurium 'BVIT'", type: 'hybrid' }, { cultivar_name: 'Monstera dubia', type: 'species' }]) assert.ok(!B.hasList(r), r.cultivar_name);
});
test('the line: the number in one row, a tap opens the names, their source and the lookup; none at all when nothing is recorded', () => {
  const h = (n, en) => EntryMeta.oldNamesHtml(n, OLD.sp[n], OLD.made, en, en ? '/en/' : '/');
  const s = h('Anthurium sagittatum');
  // owner 12-27 「古い名前は1行にして押すと開く形にして」
  assert.ok(s.startsWith('<details ') && !s.includes('<details open') && s.slice(0, s.indexOf('</summary>')).endsWith('9 件</span>')); assert.strictEqual(s.split('<details').length, 2);
  assert.strictEqual(s.split('</summary>')[1].split('<li>').length - 1, 9);
  assert.ok(s.includes('WCVP') && s.includes('2026 年 6 月 4 日版') && s.includes('href="/species-names/?q=sagittatum"'));
  assert.ok(h('Anthurium hookeri').includes('<i lang="la">Anthurium hookeri</i> f. <i lang="la">longicuneatum</i>'), 'the rank is not in italics');
  const c = h('Anthurium crystallinum', true);
  assert.doesNotMatch(c, /[ぁ-んァ-ヶ一-龠]/); assert.ok(c.includes('L.Uribe, 1948') && c.includes('>2 names</span></summary>') && h('Anthurium magnificum', true).includes('>1 name<') && c.includes('4 June 2026'));
  assert.ok(!h('Anthurium veitchii').includes('Anon.'));
  assert.strictEqual(EntryMeta.oldNamesHtml('Anthurium regale', undefined, OLD.made, false, '/'), '');
  assert.ok(EntryMeta.oldNamesHtml('Anthurium x', [['<b>', 'a"b', 0]], '', false, '/').includes('&lt;b&gt;'));
});
test('the app puts it once, under the year, on the page of that 原種 only; the static pages carry the same line', () => {
  const src = rd('wireframe/js/archive.js'), from = src.indexOf('  function fillOldNames(el, d) {'), to = src.indexOf('  // 名前のもとになった標本 (12-25');
  const win = { currentLang: 'ja', EntryMeta }, fill = new Function('window', 'base', '_olds', src.slice(from, to) + 'return fillOldNames;')(win, '/', OLD);
  let h = '|pub||rest|';
  const box = { querySelector: q => (q.includes('--olds') ? (h.includes('--olds') ? {} : null) : q.includes('--pub') ? { insertAdjacentHTML: (w, x) => { assert.strictEqual(w, 'afterend'); h = h.replace('|pub|', '|pub|' + x); } } : null) };
  const d = { id: 3, displayName: 'Anthurium crystallinum' }; win._aoSpecD = d;
  fill({ querySelector: () => box }, d); fill({ querySelector: () => box }, d);
  assert.match(h, /^\|pub\|<details class="specimen__cell[\s\S]+<\/details>\|rest\|$/); assert.strictEqual(h.split('specimen__cell--olds').length, 2);
  h = '|pub|'; win._aoSpecD = { id: 9 }; fill({ querySelector: () => box }, d); assert.strictEqual(h, '|pub|', 'the page has moved on');
  const g = rd('scripts/generate-static-pages.js'); assert.ok(g.includes('cells += oldNamesCell(c, false);') && g.includes('cells += oldNamesCell(c, true);'));
});
