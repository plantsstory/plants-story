// 12-19 自分の株を登録 (js/plant-register.js): the typed name made plain, the 図鑑's names found from it (exact →
// starts with → contains → a letter off; other names, synonyms, a cross written the other way), how a new name will
// be shown, and nothing for anyone but the admin's new look.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const SRC = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');

function load(win) {
  const calls = [];
  const document = { getElementById() { calls.push('dom'); return null; }, createElement() { calls.push('dom'); return {}; }, addEventListener() {}, body: { appendChild() { calls.push('dom'); } } };
  const w = Object.assign({ currentLang: 'ja' }, win || {});
  const ctx = vm.createContext({ window: w, document, console, Promise, Date, String, Math, Object, Array, JSON, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx);
  return { r: w.aoPlantRegister, calls };
}

test('nothing for anyone but the new look', () => {
  for (const ui of [undefined, () => false]) {
    const { r, calls } = load({ aoNewUi: ui });
    assert.strictEqual(r.wanted(), false);
    assert.deepStrictEqual(calls, []);
  }
  assert.strictEqual(load({ aoNewUi: () => true }).r.wanted(), true);
  // photo-pick.js hands over only when wanted
  const pick = fs.readFileSync(path.join(W, 'js', 'photo-pick.js'), 'utf8');
  assert.ok(pick.includes('if (window.aoPlantRegister && window.aoPlantRegister.wanted()) { window.aoPlantRegister.open(); return; }'));
});

test('the genus and its short forms are dropped', () => {
  const { r } = load();
  for (const q of ['A. crystallinum', 'a. crystallinum', 'Anth. crystallinum', 'Anthurium crystallinum', 'ANTHURIUM  crystallinum', 'Ａ． crystallinum', 'アンスリウム crystallinum'])
    assert.strictEqual(r._stripGenus(q), 'crystallinum', q);
  assert.strictEqual(r._stripGenus("Anthurium‘Dark Mama’"), "'Dark Mama'");
  assert.strictEqual(r._stripGenus('Andreanum'), 'Andreanum');
});

const DATA = {
  'Anthurium crystallinum': { _id: 20, _type: 'species', _aliases: ['クリスタリナム'] },
  'Anthurium magnificum': { _id: 21, _type: 'species' },
  "Anthurium 'Dark Mama'": { _id: 23, _type: 'hybrid', _tags: ['parentage:hybrid'], _aliases: ['Darkmama'] },
  'Anthurium crystallinum × magnificum': { _id: 24, _type: 'hybrid' },
  'Anthurium crystalinum': { _id: 27, _type: 'species', _tags: ['synonym', 'synonym_of:20'] },
  'Anthurium warocqueanum': { _id: 22, _type: 'species' },
  'Anthurium Secret [Seedling]': { _id: 40, _type: 'seedling', _isPrivate: true, _userId: 'other' }
};
function find(r, q) { return r._search(r._buildIndex(DATA, 'me'), q, 20); }

test('the 図鑑 names, however the name is written', () => {
  const { r } = load();
  let h = find(r, "anth. ‘dark  mama’");
  assert.strictEqual(h[0].name, "Anthurium 'Dark Mama'"); assert.strictEqual(h[0].rank, 0);
  h = find(r, 'ＤＡＲＫＭＡＭＡ');
  assert.strictEqual(h[0].name, "Anthurium 'Dark Mama'"); assert.strictEqual(h[0].rank, 0);
  h = find(r, 'crysta');
  assert.strictEqual(JSON.stringify(h.map(x => x.name).slice(0, 2)), JSON.stringify(['Anthurium crystallinum', 'Anthurium crystallinum × magnificum']));
  assert.ok(h.findIndex(x => x.name === 'Anthurium crystalinum') > 0, 'the synonym comes after the current name');
  h = find(r, 'crystalinum');
  const syn = h.find(x => x.name === 'Anthurium crystalinum');
  assert.strictEqual(syn.rank, 0); assert.strictEqual(syn.accepted, 'Anthurium crystallinum');
  h = find(r, 'warocquenum');   // one letter left out
  assert.strictEqual(h[0].name, 'Anthurium warocqueanum'); assert.strictEqual(h[0].rank, 3);
  h = find(r, 'crystallinum x magnificum');
  assert.strictEqual(h[0].name, 'Anthurium crystallinum × magnificum'); assert.strictEqual(h[0].rank, 0);
  h = find(r, 'magnificum × crystallinum');   // the other way round: asked about, never taken as it
  assert.ok(h.some(x => x.name === 'Anthurium crystallinum × magnificum' && x.rank === 3));
  assert.ok(!find(r, 'secret').length, "another person's private seedling is not found");
  assert.strictEqual(find(r, 'Darkmama')[0].alias, '', 'its own name first when the name matches too');
});

test('how a new name will be shown', () => {
  const { r } = load();
  let d = r._displayFor('A. Newspecies', 'species');
  assert.strictEqual(d.name, 'Anthurium Newspecies'); assert.strictEqual(d.fix.name, 'Anthurium newspecies');
  assert.strictEqual(r._displayFor('newspecies var. alba', 'species').name, 'Anthurium newspecies var. alba');
  assert.strictEqual(r._displayFor('dark night', 'species').error, 'species_form');
  assert.strictEqual(r._displayFor("'Blue'", 'species').name, 'Anthurium Blue');
  assert.strictEqual(r._displayFor('a × b', 'species').error, 'species_marks');
  assert.strictEqual(r._displayFor('sp. "Peru"', 'species').name, 'Anthurium sp. "Peru"');
  d = r._displayFor('dark night', 'other');
  assert.strictEqual(d.name, "Anthurium 'dark night'"); assert.strictEqual(d.fix.name, "Anthurium 'Dark Night'");
  assert.strictEqual(r._displayFor('“Dark Night”', 'other').name, "Anthurium 'Dark Night'");
  assert.strictEqual(r._displayFor('Dark Night', 'other').fix, null);
  assert.strictEqual(r._displayFor("crystallinum 'Silver'", 'other').name, "Anthurium crystallinum 'Silver'");
  assert.strictEqual(r._displayFor('crystallinum x Dark Mama', 'other').name, "Anthurium crystallinum × 'Dark Mama'");
  assert.strictEqual(r._displayFor('クリスタ', 'other').error, 'latin');
  assert.strictEqual(r._displayFor('x [Seedling]', 'other').error, 'chars');
  assert.strictEqual(r._displayFor('<b>', 'other').error, 'chars');
  assert.strictEqual(r._gbifWord('A. Crystallinum'), 'crystallinum');
  assert.strictEqual(r._gbifWord("'Dark Mama'"), '');
});

test('script, offline list and page rules', () => {
  const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
  // 12-19: loaded for the admin account only, after plants.js (js/plants-lazy.js), and not kept ahead offline
  assert.ok(!/<script src="js\/plant-register\.js/.test(html));
  const lazy = fs.readFileSync(path.join(W, 'js', 'plants-lazy.js'), 'utf8');
  assert.ok(lazy.includes("addScript(url('plants.js')), addScript(url('plant-register.js'))"));
  assert.ok(lazy.includes('s.async = false;'));
  assert.ok(!fs.readFileSync(path.join(W, 'sw.js'), 'utf8').includes("'./js/plant-register.js?v=' + ASSET_VERSION"));
  assert.ok(!/\son[a-z]+="/i.test(SRC), 'no inline handlers (the page rules forbid them)');
  // a new name never starts the AI research (no addUserCultivar): register_plant, else the plain insert
  const plants = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(plants.includes("c.rpc('register_plant'"));
  assert.ok(!/addUserCultivar/.test(plants));
});

// 28 見直し (確認役): the genus after ×, a cross typed with capitals, capitals inside quotes, small words
test('more ways of writing a name', () => {
  const { r } = load();
  let h = find(r, 'A. crystallinum × A. magnificum');
  assert.strictEqual(h[0].name, 'Anthurium crystallinum × magnificum'); assert.strictEqual(h[0].rank, 0);
  h = find(r, 'Anthurium crystallinum x Anthurium magnificum');
  assert.strictEqual(h[0].rank, 0);
  assert.strictEqual(r._foldQ('Anthurium '), '', 'the genus alone is not a name yet');
  const sp = w => ({ crystallinum: 'crystallinum', magnificum: 'magnificum' })[w.toLowerCase()] || '';
  assert.strictEqual(r._displayFor('Crystallinum × Magnificum', 'other', sp).name, 'Anthurium crystallinum × magnificum');
  assert.strictEqual(r._displayFor('Crystallinum × Dark Mama', 'other', sp).name, "Anthurium crystallinum × 'Dark Mama'");
  assert.strictEqual(r._displayFor('Crystallinum × Magnificum', 'other').name, "Anthurium 'Crystallinum' × 'Magnificum'", 'without the 図鑑, as the posting form does');
  assert.strictEqual(r._displayFor('sp. "Peru"', 'species').fix, null, 'a place in quotes keeps its capital');
  assert.strictEqual(r._displayFor('Sp. "Peru"', 'species').fix.name, 'Anthurium sp. "Peru"');
  assert.strictEqual(r._displayFor('lord of the rings', 'other').fix.name, "Anthurium 'Lord of the Rings'");
  assert.strictEqual(r._displayFor('the king', 'other').fix.name, "Anthurium 'The King'");
});
