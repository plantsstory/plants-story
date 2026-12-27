// 12-20 Fable 5.2 gap review of 株を追加 (admin-only new look, js/plant-register.js): what the list offers for a typed
// name. The list is drawn in a stub document (aoPlantRegister._drawFor), so these are the rows a person would see.
//   4  a 原種 followed by a plant name without ' ' is that 原種's 個体名, never a 交配種 name
//   5  a 原種 and a mark alone (self / F2 / S2) is the 原種 種から + the mark
//   6  a cross typed under 名前のある株 says it goes to 自分の実生
//   9  a read that failed is said with 「もう一度」, not a way out to another form
//   13 sp. / aff. / cf. / var. / subsp. are a 原種's way of writing only
//   15 a name now in another genus is one line, nothing to register
//   16 < > is said at once
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const D = require('../wireframe/js/species-dict.js');
const SRC = read('wireframe/js/plant-register.js');
const plain = x => JSON.parse(JSON.stringify(x));

// a small part of Kew's list: crystallinum, papillilaminum, besseae, warocqueanum; gloriosum now a Philodendron
const IX = D.makeIndex({
  accepted: [{ n: 'crystallinum', a: 'Linden & André', y: 1873 }, { n: 'papillilaminum', a: 'Croat', y: 1983 }, { n: 'magnificum', a: 'Linden', y: 1865 },
    { n: 'besseae', a: 'Croat', y: 1991 }, { n: 'warocqueanum', a: 'T.Moore', y: 1878 }, { n: 'rugulosum', a: 'Croat', y: 1991 }],
  ipniNew: [], hybrids: [], unplaced: [],
  synonyms: [{ n: 'gloriosum', a: 'André', y: 1877, to: 'Philodendron gloriosum' }]
});
const DATA = {
  'Anthurium crystallinum': { _id: 20, _type: 'species' },
  'Anthurium magnificum': { _id: 21, _type: 'species' },
  'Anthurium papillilaminum': { _id: 32, _type: 'species' },
  "Anthurium 'Dark Mama'": { _id: 23, _type: 'hybrid' }
};

function sheet() {
  const els = {};
  const el = id => els[id] || (els[id] = { id, value: '', innerHTML: '', placeholder: '', textContent: '', hidden: false, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } }, setAttribute() {}, focus() {} });
  const document = { getElementById: el, createElement() { return {}; }, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, body: { appendChild() {} } };
  const w = { currentLang: 'ja', _dataFullyLoaded: true, cultivarData: DATA, _currentUser: { id: 'me' },
    aoSpeciesDict: { find: q => D.lookup(IX, q), search: (q, n) => D.search(IX, q, n), kana: (q, n) => D.kana(IX, q, n) } };
  vm.runInContext(SRC, vm.createContext({ window: w, document, console, Promise, Date, String, Math, Object, Array, JSON, setTimeout() { return 0; }, clearTimeout() {}, sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} } }));
  return w.aoPlantRegister;
}
const R = sheet();
const draw = (q, st) => R._drawFor(q, st, true);
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const sp = h => ({ crystallinum: 'crystallinum', papillilaminum: 'papillilaminum', magnificum: 'magnificum' })[String(h).toLowerCase()] || '';

test('4: a 原種 and a plant name without quotes is that 原種\'s 個体名 (one row), never a 交配種 name', () => {
  assert.deepStrictEqual(plain(R._splitTyped('crystallinum dark form', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: 'Dark Form', mark: '' });
  assert.deepStrictEqual(plain(R._splitTyped('papillilaminum ralph lynam', sp)), { head: 'papillilaminum', ep: 'papillilaminum', nick: 'Ralph Lynam', mark: '' });
  // owner 12-28: a seller's letters are not a 個体名; a number or ' ' makes it one
  assert.deepStrictEqual(plain(R._splitTyped('crystallinum NSE', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: '', mark: 'NSE' });
  assert.deepStrictEqual(plain(R._splitTyped('crystallinum RA10 NSE', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: 'RA10', mark: 'NSE' });
  assert.strictEqual(R._splitTyped('crystallinum RA10', sp).nick, 'RA10');
  assert.strictEqual(R._splitTyped("crystallinum 'NSE'", sp).nick, 'NSE');
  assert.deepStrictEqual(plain(R._splitTyped('crystallinum 2', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: '2', mark: '' }, 'a number stays as typed');
  assert.deepStrictEqual(plain(R._splitTyped('crystallinum lord of the rings S2', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: 'Lord of the Rings', mark: 'S2' });
  assert.strictEqual(R._splitTyped('Crystallinum dark form', sp).nick, 'Dark Form', 'a capital on the 原種 too');
  // never a 個体名: a cross, a rank or qualifier, 'hybrid', another 原種, one letter
  for (const q of ['crystallinum x magnificum', 'crystallinum X magnificum', 'crystallinum magnificum', 'crystallinum hybrid', 'warocqueanum var. foo', 'besseae aff.', 'crystallinum s', 'moon glow', 'crystallinum <b>x</b>'])
    assert.strictEqual(R._splitTyped(q, q.startsWith('warocqueanum') || q.startsWith('besseae') ? () => 'x' : sp), null, q);
  for (const [q, name] of [['crystallinum dark form', "Anthurium crystallinum 'Dark Form'"], ['papillilaminum ralph lynam', "Anthurium papillilaminum 'Ralph Lynam'"], ['crystallinum 2', "Anthurium crystallinum '2'"]]) {
    const d = draw(q);
    assert.ok(text(d.list).startsWith('図鑑の名前 ' + name + ' 原種・個体名'), q + ': ' + text(d.list));
    assert.strictEqual(d.make, '', q + ': no new name');
    assert.ok(!/'Crystallinum|'Papillilaminum/.test(d.list + d.make), q + ': not a 交配種 name');
  }
  // a 原種 only in Kew's list: the same row, as a new 原種
  const k = draw('rugulosum big leaf');
  assert.deepStrictEqual(plain(k.typed), { pending: { name: 'Anthurium rugulosum', kind: 'species', dict: 'in' }, nick: 'Big Leaf', mark: '' });
  // two 原種 side by side: nothing makes 'Crystallinum magnificum'
  const two = draw('crystallinum magnificum');
  assert.ok(!/Crystallinum magnificum/.test(two.list + two.make), text(two.list + two.make));
  assert.ok(!plain(R._newOptions('crystallinum magnificum', null, (r, k2) => R._displayFor(r, k2, null, true), sp)).some(o => o.k === 'other'));
});

test('5: a 原種 and a mark alone is the 原種 種から + the mark', () => {
  for (const [q, mark] of [['crystallinum self', 'self'], ['crystallinum S1', 'self'], ['crystallinum F2', 'F2'], ['crystallinum S2', 'S2']]) {
    const d = draw(q);
    assert.deepStrictEqual(plain(d.typed), { name: 'Anthurium crystallinum', nick: '', mark, e: { _id: 20, _type: 'species' } }, q);
    assert.ok(text(d.list).startsWith('図鑑の名前 Anthurium crystallinum ' + mark + ' 原種・種から ' + mark), q + ': ' + text(d.list));
    assert.strictEqual(d.make, '', q + ': not sent to 自分の実生');
  }
  // the 図鑑 name with its mark is unchanged ('Dark Mama' self)
  assert.strictEqual(draw("'Dark Mama' self").typed.name, "Anthurium 'Dark Mama'");
});

// owner 12-20: a cross typed under 名前のある株 is a bought cross first (its own name, no 図鑑 entry), with a smaller way
// on to 自分の実生 (自分で種をまいた株)
test('6: a cross under 名前のある株 is registered by that name (no 図鑑), or goes on to 自分の実生', () => {
  for (const q of ['magnificum x crystallinum', "forgetii × 'Lucky Leaf'"]) {
    const d = draw(q);
    const x = q.replace(/ x /g, ' × ');   // an x between words is written × (12-27)
    assert.deepStrictEqual(plain(d.nrows), [{ k: 'bought', name: 'Anthurium ' + x }, { k: 'seedway', why: '×' }], q);
    assert.ok(text(d.make).startsWith('＋ ' + x + ' の名前で登録 図鑑には入れません ＋ 自分で種をまいた株なら 自分の実生へ 母・父とつなげます'), q + ': ' + text(d.make));
    assert.ok(d.make.includes('class="preg-newrow preg-make__row preg-make__row--sub" data-preg-make="1"'), 'the 自分の実生 row is the smaller one');
    assert.ok(!d.make.includes('を新しい名前で登録') && !d.make.includes('aria-expanded'), q + ': never folded');
  }
  // a 図鑑 name in ' ' then x and a name: a cross, not that name with the mark 'x crystallinum'
  const c = draw("'Dark Mama' x crystallinum");
  assert.deepStrictEqual(plain(c.nrows), [{ k: 'bought', name: "Anthurium 'Dark Mama' × crystallinum" }, { k: 'seedway', why: '×' }]);
  assert.strictEqual(c.typed, null);
  // never folded under 「…を新しい名前で登録」, also with names above it
  assert.ok(SRC.includes("open = cross || !cands") && SRC.includes('if (cands && nr.length > 1 && !cross) {'));
  const f = draw('forgetii hybrid F2');   // a mark, no ×
  assert.ok(text(f.make).includes('自分の実生として追加') && !text(f.make).includes('（交配式）'), text(f.make));
});

// owner 12-20 「そのまたselfは (〇〇×△△)×self もしくは〇〇×△△ F2。sibだと(〇〇×△△)×sib」: typed as the label says, these
// go where a cross goes today (自分の実生), and the name is kept as typed
test('name: (A × B) × self, A × B F2, (A × B) × sib are crosses: by that name, or on to 自分の実生, kept as typed', () => {
  for (const q of ['(forgetii × magnificum) × self', 'forgetii × magnificum F2', '(forgetii × magnificum) × sib', "(forgetii × 'Titanium') × sib", '(crystallinum x magnificum) x self']) {
    const d = draw(q);
    const x = q.replace(/ x /g, ' × ');
    assert.deepStrictEqual(plain(d.nrows), [{ k: 'bought', name: 'Anthurium ' + x }, { k: 'seedway', why: '×' }], q);
    assert.ok(text(d.make).includes(x + ' の名前で登録') && text(d.make).includes('自分で種をまいた株なら 自分の実生へ') && !text(d.list), q);
    const n = R._seedName(q);
    assert.deepStrictEqual([n.name, n.error], ['Anthurium ' + x, ''], q);
  }
  assert.strictEqual(R._splitTyped('(forgetii × magnificum) × self', sp), null, 'never a 原種 + 個体名');
});

test('9: a read that failed is said with 「もう一度」, and nothing leaves for another form', () => {
  const d = draw('moonlight', { loadErr: true });
  assert.ok(d.list.includes('読み込めませんでした。') && d.list.includes('data-preg-retry') && d.list.includes('もう一度'));
  assert.ok(!draw('moonlight').list.includes('読み込めませんでした'));
  const wp = SRC.slice(SRC.indexOf('function whenPlants'), SRC.indexOf('function openNew'));
  assert.ok(wp.includes('loadFailed()') && !wp.includes('goContribute') && !wp.includes('openSeedling'));
  for (const gone of ['preg-selfseed', 'openSelfSeedling', 'data-preg-back', 'plantsMissing', "_st.seedOk &&", "self は名前には入れません"]) assert.ok(!SRC.includes(gone), gone);
  // the old 実生 form only from the admin's 運営 fold (owner 12-20: 自分の実生 is the 実生 way in for everyone else)
  assert.strictEqual(SRC.split('leave(openSeedling)').length, 2);
  assert.ok(SRC.includes("else if (e.target.closest('#preg-adm-seed')) leave(openSeedling);"));
  assert.ok(read('wireframe/js/plants.js').includes('if (!_seedColOk && _seedCol === mine) _seedCol = null;'), 'a failed check is asked again');
});

test('13: sp. / aff. / cf. / var. / subsp. are a 原種\'s way of writing only — no 交配種 row', () => {
  const sh = (raw, k) => R._displayFor(raw, k, null, true);
  for (const q of ['sp. "Rio Guanche"', 'besseae aff.', 'warocqueanum var. foo', 'cf. besseae', 'warocqueanum subsp. bar', 'sp. Peru']) {
    const o = plain(R._newOptions(q, { kind: 'unknown' }, sh, sp));
    assert.ok(o.length && o.every(x => x.k !== 'other'), q + ': ' + JSON.stringify(o));
    assert.ok(!/class="preg-newrow[^"]*"[^>]*>[^]*'(?:Sp|Besseae|Warocqueanum|Cf)/.test(draw(q).make), q);
  }
  // a plain new word still has all three
  assert.deepStrictEqual(plain(R._newOptions('moonlight', { kind: 'unknown' }, sh, sp)).map(o => o.k), ['other', 'species', 'sp']);
});

test('15: a name now in another genus is that one line only', () => {
  const d = draw('gloriosum');
  assert.ok(text(d.list).includes('gloriosum は今は Philodendron gloriosum の名前です'), text(d.list));
  assert.strictEqual(d.make, '', 'no 「のまま登録」, no new name');
  assert.deepStrictEqual(plain(d.nrows), []);
});

test('16: < > [ ] { } \\ are said at once', () => {
  for (const q of ['<b>x</b>', 'crystallinum <i>', "'Dark {Mama}'"]) {
    const d = draw(q);
    assert.ok(d.list.includes('preg-chars') && text(d.list).includes('は使えません'), q + ': ' + text(d.list));
    assert.ok(!d.list.includes('図鑑にまだない名前です') && d.make === '', q);
    assert.ok(!d.list.includes('<b>x'), 'shown escaped');
  }
});

test('17・19: これにする keeps the 個体名 and the list\'s answer; focus goes to the name, not to 変える', () => {
  assert.ok(SRC.includes("setTarget({ pending: { name: tf.fix.name, kind: tf.pending.kind, dict: tf.pending.dict || '' }, mark: tf.mark, nick: tf.nick || '' })"));
  const st = SRC.slice(SRC.indexOf('  function setTarget('), SRC.indexOf('  function newRowHtml('));
  assert.ok(st.includes("$('preg-tag-name')") && !st.includes("$('preg-chip-change')"));
  assert.ok(read('wireframe/css/ao-new.css').includes('html.ao-new .preg-tag__name:focus { outline: none; }'));
});

test('7・8・11・12: the team-only forms, the origin button on a 原種, English, Kew in the admin list', () => {
  const A = read('wireframe/js/archive.js');
  assert.ok(A.includes("addLink.classList.toggle('d-none', !isSpeciesPage || aoNotTeam());") && A.includes("if (!aoNotTeam()) html += '<a href=\"' + esc(base + 'contribute') + '\" class=\"individuals__add\""));
  assert.ok(A.includes("if (a.getAttribute('data-edit') === 'true') { kept = Date.now(); return; }"), 'editing keeps the form');
  // owner 12-20: a 実生 link opens 株を追加 on 自分の実生 in the new look (the page's name offered as the 母); the admin's
  // old form is marked by its own tap (plant-register.js openSeedling)
  assert.ok(A.includes("if (!sheetOn() || Date.now() - (window._aoOldSeedForm || 0) < 1500) { kept = Date.now(); return; }"));
  assert.ok(A.includes("window.aoPlantRegister.open({ seed: true, mother: a.id === 'detail-add-seedling' ? pageName() : '' });"));
  assert.ok(SRC.includes('window._aoOldSeedForm = Date.now();'));
  assert.ok(read('wireframe/js/plants.js').includes("if (rb && ent && ent._type === 'species') rb.classList.add('pl-sp-norec');"));
  assert.ok(read('wireframe/css/ao-new.css').includes('html.ao-new #page-cultivar #detail-actions > #detail-add-record-btn.pl-sp-norec { display: none; }'));
  // 12-24: closed from the first paint, and the form itself opens for the team only
  assert.ok(read('wireframe/js/pages.js').includes("classList.toggle('is-species', !!(cData && cData._type === 'species'))"));
  assert.strictEqual(read('wireframe/js/forms.js').split('if (speciesRecordClosed()) return;').length, 3);
  for (const t of ["L('載せた名前を絞り込む', 'Filter posted names')", "L('写真が古い順', 'Oldest photo first')"]) assert.ok(A.includes(t), t);
  const F = read('wireframe/js/forms.js');
  assert.ok(F.includes("'+ Add photos'") && F.includes("'2. Photos<small>1–'") && F.includes("'Still needed: a name and one photo'"));
  const V = read('wireframe/js/admin-verify.js');
  assert.ok(V.includes("'Kew の一覧にある原種名'") && V.includes("'Kew の一覧にない'") && V.includes("src.replace('admin-verify.js', 'species-dict.js')"));
});
