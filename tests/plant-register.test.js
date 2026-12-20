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

function load(win, globals) {
  const calls = [];
  const document = { getElementById() { calls.push('dom'); return null; }, createElement() { calls.push('dom'); return {}; }, addEventListener() {}, body: { appendChild() { calls.push('dom'); } } };
  const w = Object.assign({ currentLang: 'ja' }, win || {});
  const ctx = vm.createContext(Object.assign({ window: w, document, console, Promise, Date, String, Math, Object, Array, JSON, setTimeout, clearTimeout }, globals || {}));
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
  assert.strictEqual(d.name, "Anthurium 'Dark night'"); assert.strictEqual(d.fix.name, "Anthurium 'Dark Night'");   // owner 12-20: the first letter inside ' ' is always a capital
  assert.strictEqual(r._displayFor('“Dark Night”', 'other').name, "Anthurium 'Dark Night'");
  assert.strictEqual(r._displayFor('Dark Night', 'other').fix, null);
  assert.strictEqual(r._displayFor("crystallinum 'Silver'", 'other').name, "Anthurium crystallinum 'Silver'");
  // before the 実生 entrance (SQL 20261220120000) それ以外 still takes a cross (crossOk)
  assert.strictEqual(r._displayFor('crystallinum x Dark Mama', 'other', null, true).name, "Anthurium crystallinum × 'Dark Mama'");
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
  assert.strictEqual(r._displayFor('Crystallinum × Magnificum', 'other', sp, true).name, 'Anthurium crystallinum × magnificum');
  assert.strictEqual(r._displayFor('Crystallinum × Dark Mama', 'other', sp, true).name, "Anthurium crystallinum × 'Dark Mama'");
  assert.strictEqual(r._displayFor('Crystallinum × Magnificum', 'other', null, true).name, "Anthurium 'Crystallinum' × 'Magnificum'", 'without the 図鑑, as the posting form does');
  assert.strictEqual(r._displayFor('sp. "Peru"', 'species').fix, null, 'a place in quotes keeps its capital');
  assert.strictEqual(r._displayFor('Sp. "Peru"', 'species').fix.name, 'Anthurium sp. "Peru"');
  assert.strictEqual(r._displayFor('lord of the rings', 'other').fix.name, "Anthurium 'Lord of the Rings'");
  assert.strictEqual(r._displayFor('the king', 'other').fix.name, "Anthurium 'The King'");
});

// QA 12-19: 「KOS」 (for 'King of Spades') is a short form; the 図鑑 finds it through its other names, and one it does
// not know is not offered as a new name straight away
test('short forms in capitals are told apart', () => {
  const { r } = load();
  for (const q of ['KOS', 'BVEP', 'A. KOS', 'Anthurium DMR', "'KOS'"]) assert.strictEqual(r._isAbbr(q), true, q);
  for (const q of ['kos', 'Kos', 'K', 'ABCDEF', 'KOS 2', 'crystallinum', "'King of Spades'", 'K.O.S.']) assert.strictEqual(r._isAbbr(q), false, q);
  // an alias written as a short form is found exactly, from three letters
  const data = {
    "Anthurium 'King of Spades'": { _id: 1, _type: 'hybrid', _aliases: ['KOS'] },
    'Anthurium antolakii': { _id: 2, _type: 'species', _aliases: ['BVEP'] },
    'Anthurium kostaricense': { _id: 3, _type: 'species' }
  };
  const idx = r._buildIndex(data, null);
  const hit = r._search(idx, 'kos', 5);
  assert.strictEqual(hit[0].name, "Anthurium 'King of Spades'");
  assert.strictEqual(hit[0].rank, 0);
  assert.strictEqual(hit[0].alias, 'KOS');
  assert.strictEqual(r._search(idx, 'BVEP', 5)[0].name, 'Anthurium antolakii');
  // the sheet hides the new-name button for an unknown short form until 略していない、この名前です
  assert.ok(SRC.includes("var abbr = !exact && isAbbr(q) && _st.abbrOk !== fq;"));
  assert.ok(SRC.includes("nb.classList.toggle('d-none', fq.length < 2 || !latin || exact || abbr);"));
});

test('the last name typed comes back for a few minutes', () => {
  const store = {};
  const sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const { r } = load({}, { sessionStorage });
  r._saveDraft('  King of Spades ');
  assert.strictEqual(r._readDraft(), '  King of Spades ');
  const at = JSON.parse(store['ao-preg-draft']).at;
  assert.strictEqual(r._readDraft(at + 4 * 60 * 1000), '  King of Spades ');
  assert.strictEqual(r._readDraft(at + 6 * 60 * 1000), '');
  assert.ok(!('ao-preg-draft' in store), 'an old one is dropped');
  r._saveDraft('KOS'); r._saveDraft('');
  assert.ok(!('ao-preg-draft' in store), 'emptied box: nothing kept');
  r._saveDraft('KOS'); r.clearDraft();
  assert.strictEqual(r._readDraft(), '');
  // no sessionStorage (private mode): nothing breaks
  const bare = load().r;
  bare._saveDraft('x'); assert.strictEqual(bare._readDraft(), ''); bare.clearDraft();
  // plants.js clears it once registered
  const PL = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok((PL.match(/clearRegDraft\(\);/g) || []).length >= 3);
});

test('one request key per sheet, sent again on retry', () => {
  const PL = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(PL.includes("key: pending.key || reqKey()"));
  assert.ok(PL.includes("if (!pd.key) pd.key = reqKey();"));
  assert.ok(PL.includes("p_request_key: pd.key"));
  // the key looks like a uuid with or without crypto.randomUUID
  const m = PL.match(/  function reqKey\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(m);
  for (const crypto of [undefined, { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = (i * 37) & 255; return a; } }, { randomUUID: () => '0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9' }]) {
    const ctx = vm.createContext({ window: { crypto }, Math, Array, Uint8Array });
    vm.runInContext(m[0] + ';this.k = reqKey();', ctx);
    assert.match(ctx.k, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
  // the database takes 16–64 of A-Z a-z 0-9 -
  const SQL = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261219800000_plants_register.sql'), 'utf8');
  assert.ok(SQL.includes("v_key_in !~ '^[A-Za-z0-9-]{16,64}$'"));
});

// 12-19 one entrance (Yuta 「では入口を一緒にして欲しい」): ＋投稿 opens this sheet in the new look; the team's full forms
// fold at its foot and start with the typed name where the form can take it
test('the admin forms start with the typed name only where the kind is clear', () => {
  const { r } = load();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._contributeSeed('A. crystallinum'))), { type: 'species', epithet: 'crystallinum', infra: '' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._contributeSeed('crystallinum var. variegatum'))), { type: 'species', epithet: 'crystallinum', infra: 'variegatum' });
  assert.strictEqual(r._contributeSeed('crystallinum × magnificum').type, 'hybrid');
  // one cultivar name may be a Clone or a Hybrid: the name only
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._contributeSeed("'Dark Mama'"))), { type: '', cultivar: 'Dark Mama' });
  assert.strictEqual(r._contributeSeed('Dark Mama').type, '');
  for (const q of ['', 'クリスタ', "sp. 'Peru'", 'sp. "Peru"']) assert.strictEqual(r._contributeSeed(q), null, q);
});

test('＋投稿 is one entrance in the new look, the old sheet stays for everyone else', () => {
  const AR = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8');
  const m = AR.match(/  function oneEntrance\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(m);
  // new look + plant pages on + not 運営として投稿, and only then
  assert.ok(m[0].includes("if (!(window.aoNewUi && window.aoNewUi()) || !window.aoPlantRegister || !window.aoPlantRegister.wanted() || !window.aoOpenPhotoPick) return false;"));
  assert.ok(m[0].includes('if (!(window.aoPlantsOn && window.aoPlantsOn())) return false;'));
  assert.ok(m[0].includes('if (window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()) return false;'));
  assert.ok(AR.includes('    if (oneEntrance()) return;\n    var lz = window.aoPlantsLazy;'));
  // 12-20: the first tap before the plant files are here waits for them, so the same form opens every time
  assert.ok(AR.includes('lz.load().then(function () { openPostSheet._waiting = false; openPostSheet(); }'));
  // the admin's fold is hidden unless the account is the admin's
  assert.ok(SRC.includes("adm.hidden = !(u && u.app_metadata && u.app_metadata.role === 'admin')"));
  assert.ok(SRC.includes('<details class="preg-admin" id="preg-admin" hidden>'));
});

test('self is how a plant was made, not a name (owner 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  for (const q of ["'Dark Mama' self", 'Dark Mama self', 'crystallinum self', 'crystallinum x self', "'Dark Mama' × 'Dark Mama'", 'dark mama selfing']) {
    assert.strictEqual(r._displayFor(q, 'other').error, 'self', q);
  }
  assert.strictEqual(r._displayFor('Selfish', 'other').error, '');
});

test('the parent of a self, for the 実生 form (owner 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  assert.strictEqual(r._selfParent('Angels dream self'), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Angels dream' self"), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Angels dream' x self"), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Dark Mama' × 'Dark Mama'"), "'Dark Mama'");
  assert.strictEqual(r._selfParent('(Dark Mama x self)'), "'Dark Mama'");
});

// owner 12-20 「それ以外←交配種(名前がついたもの)」「実生←交配式で管理しているもの」: a cross is not a それ以外 name any more
test('a cross is a 実生, not a それ以外 name (owner 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  for (const q of ['crystallinum x Dark Mama', "forgetii × 'Titanium'", 'A. crystallinum × A. magnificum', 'Dark Mama x Ace of Spades'])
    assert.strictEqual(r._displayFor(q, 'other').error, 'cross', q);
  assert.strictEqual(r._displayFor('forgetii × Titanium', 'species').error, 'species_marks');
  // a named plant stays それ以外, whatever it began as
  assert.strictEqual(r._displayFor('Galaxy', 'other').name, "Anthurium 'Galaxy'");
  assert.strictEqual(r._displayFor("crystallinum 'Silver'", 'other').name, "Anthurium crystallinum 'Silver'");
  // self is still said as self, before the cross
  assert.strictEqual(r._displayFor("'Dark Mama' × 'Dark Mama'", 'other').error, 'self');
});

// owner 12-20 「実生は書き方が自由なので Anthurium の後ろに項目が1つあれば自由にかける」
test('the 実生 field is kept as written (owner 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  let d = r._seedName("forgetii × 'Titanium'");
  assert.strictEqual(d.error, ''); assert.strictEqual(d.name, "Anthurium forgetii × 'Titanium'");
  assert.strictEqual(r._seedName("  ‘Ralph Lynam’   self ").name, "Anthurium 'Ralph Lynam' self", 'curly quotes and spaces only');
  assert.strictEqual(r._seedName('友人の種子 2026 #3').name, 'Anthurium 友人の種子 2026 #3', 'any letters');
  assert.strictEqual(r._seedName('ＦＯＲＧＥＴＩＩ x titanium').name, 'Anthurium FORGETII x titanium', 'width only, no case or × changes');
  assert.strictEqual(r._seedName('Anthurium forgetii x Lot A').name, 'Anthurium forgetii x Lot A', 'the genus is not doubled');
  assert.strictEqual(r._seedName('A. forgetii').name, 'Anthurium forgetii');
  assert.strictEqual(r._seedName('   ').error, 'empty');
  assert.strictEqual(r._seedName('Anthurium').error, 'empty');
  assert.strictEqual(r._seedName('<b>x</b>').error, 'chars');
  assert.strictEqual(r._seedName('x [Seedling]').error, 'chars');
  assert.strictEqual(r._seedName('a'.repeat(121)).error, 'long');
  assert.strictEqual(r._seedName('a'.repeat(120)).error, '');
});

test('「この株は」: the name with its mark (owner 12-20)', () => {
  const SRCP = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement() { return {}; }, addEventListener() {}, body: {} };
  const win = { currentLang: 'ja' };
  vm.runInContext(SRCP, vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout }));
  const p = win.aoPlants;
  assert.strictEqual(p._plantName('Anthurium papillilaminum', 'Ralph Lynam', 'self'), "Anthurium papillilaminum 'Ralph Lynam' self");
  assert.strictEqual(p._plantName("Anthurium 'Angels dream'", '', 'self'), "Anthurium 'Angels dream' self");
  assert.strictEqual(p._plantName('Anthurium papillilaminum', "'Ralph Lynam'", 'S2'), "Anthurium papillilaminum 'Ralph Lynam' S2");
  assert.strictEqual(p._plantName('Anthurium crystallinum', '', ''), 'Anthurium crystallinum');
  assert.strictEqual(p._cleanMark('  Ｓ２ '), 'S2');
  assert.strictEqual(p._cleanMark('S1'), 'self', 'self and S1 are the same (owner 12-20)');
  assert.strictEqual(p._cleanMark('<Lot A>'), 'Lot A');
  assert.strictEqual(p._cleanMark('x'.repeat(30)).length, 20);
  // UX review 12-20: the hints name the ' ' part
  assert.strictEqual(p._markHint(false, 'Dark Mama'), "'Dark Mama' そのもの（株分け・挿し木で増やした株も）");
  assert.strictEqual(p._markHint(true, '#3'), "'#3' を親にして、種から育てた株（self・S2 など）");
  assert.strictEqual(p._quotedPart("Anthurium 'Angels dream'"), 'Angels dream');
  assert.strictEqual(p._quotedPart('Anthurium papillilaminum'), '');
  assert.ok(!/TC/.test(p._markHint(true, 'X') + p._markHint(false, 'X')), 'no TC (owner 12-20)');
  // the mark waits for its column; the old radio stays for the old look
  assert.ok(SRCP.includes("if (q.mark && prop === 'seed' && _seedColOk) v.seed_mark = q.mark;"));
  assert.ok(SRCP.includes("c.from('plants').select('seed_mark').limit(1)"));
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261220120000_plant_seed_mark.sql'), 'utf8');
  for (const fn of ['get_plant', 'list_plants', 'plant_card', 'plants_set_name']) assert.ok(sql.includes('FUNCTION public.' + fn + '('), fn);
  assert.ok(/'seed_mark', v\.seed_mark/.test(sql) && /pl\.seed_mark/.test(sql));
});

// owner 12-20 round 2: one road for a seedling of a named plant — a 図鑑 name then a mark goes to that name (実生),
// anything else in the 実生 field stays free text
test('the 実生 field sends a named plant\'s seedling to its name (owner 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  const names = { "'angels dream'": "Anthurium 'Angels dream'", "papillilaminum 'ralph lynam'": "Anthurium papillilaminum 'Ralph Lynam'" };
  const exact = t => names[r._stripGenus(t).toLowerCase()] || '';
  const sp = w => ({ papillilaminum: 'papillilaminum', crystallinum: 'crystallinum' })[w] || '';
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._seedRedirect("'Angels dream' self", exact, sp))), { name: "Anthurium 'Angels dream'", nick: '', mark: 'self' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._seedRedirect("Anthurium ‘Angels dream’ S1", exact, sp))), { name: "Anthurium 'Angels dream'", nick: '', mark: 'self' });
  // the 図鑑 has a named individual of that species: that name
  assert.strictEqual(r._seedRedirect("papillilaminum 'Ralph Lynam' S2", exact, sp).name, "Anthurium papillilaminum 'Ralph Lynam'");
  // not in the 図鑑 as a name: the species, with the 個体名
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._seedRedirect("crystallinum 'Big Leaf' sib", exact, sp))), { name: 'Anthurium crystallinum', nick: 'Big Leaf', mark: 'sib' });
  assert.strictEqual(r._seedRedirect("crystallinum 'Big Leaf' Lot A", exact, sp).mark, 'Lot A');
  // free text: a cross, an unknown name, a plain species, nothing after the name, a long note
  for (const q of ["forgetii × 'Titanium'", "forgetii × 'Titanium' Lot A", "'Unknown One' self", 'crystallinum self', "'Angels dream'", "'Angels dream' seedlings from a friend in 2026", '友人の種子 2026 #3', "warocqueanum 'X' self"])
    assert.strictEqual(r._seedRedirect(q, exact, sp), null, q);
});

test('「この株は」: only for a name with a \' \' part, Clone or 実生 (owner 12-20)', () => {
  const P = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(P.includes("return /['‘’]/.test(_pick.name) || !!(nk && bareName(nk.value));"), 'a quoted name, or a 個体名 typed');
  assert.ok(P.includes("[['clone', 'Clone'], ['seed', L('実生', 'Seedling')]]"), 'two chips');
  assert.ok(P.includes("nickname: _pick.namedClone || _pick.loose ? '' :"), "a name with its own ' ' has no second one, also as 実生 (UX review 12-20)");
  assert.ok(P.includes("L('例: self、self #3、S2、sib、Lot A'"));
  assert.ok(!/TC/.test(P.slice(P.indexOf('function ensureMark'), P.indexOf('function syncPreview'))), 'no TC (owner 12-20)');
  assert.ok(P.includes("o.value = _pick.markPreset != null ? _pick.markPreset : 'self';"), '実生 starts with self');
});

// UX review 12-20: a named plant's seedling that is not in the 図鑑 as written is not kept as free text silently
test('the 実生 field: a named seedling not in the 図鑑 is not free text (UX review 12-20)', () => {
  const { r } = load({ aoNewUi: () => true });
  for (const q of ["'Ralph Lynam' self", 'Ralph Lynam self', "‘Unknown One’ S2", "Anthurium 'Ralph Lynam' self #3", 'Ralph Lynam sib'])
    assert.strictEqual(r._namedSeedText(q), true, q);
  for (const q of ["forgetii × 'Titanium'", "forgetii x 'Titanium' self", 'crystallinum self', 'Lot A', '友人の種子 2026 #3', "'Angels dream'", ''])
    assert.strictEqual(r._namedSeedText(q), false, q);
  // without the quotes, a 図鑑 name still goes to that name
  const exact = t => (r._stripGenus(t).toLowerCase() === "'angels dream'" ? "Anthurium 'Angels dream'" : '');
  assert.strictEqual(r._seedRedirect('Angels dream self', exact, () => '').name, "Anthurium 'Angels dream'");
  assert.strictEqual(r._seedRedirect('Ralph Lynam self', exact, () => ''), null);
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  assert.ok(R.includes("L('名前のある株', 'A named plant')") && R.includes("L('名前のない実生', 'An unnamed seedling')"), 'the top tabs');
  assert.ok(R.includes("（ラベルのとおりで大丈夫です。x でも可）"));
});
