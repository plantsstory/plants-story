// 12-19 自分の株を登録 (js/plant-register.js): the typed name made plain, the 図鑑's names found from it (exact →
// starts with → contains → a letter off; other names, synonyms, a cross written the other way), how a new name will
// be shown, and nothing while 運営として投稿 is on.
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

test('for everyone, except while 運営として投稿 is on', () => {
  const { r, calls } = load({ aoOfficial: { on: () => true } });
  assert.strictEqual(r.wanted(), false);
  assert.deepStrictEqual(calls, []);
  assert.strictEqual(load().r.wanted(), true);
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
  assert.strictEqual(r._epithetWord('A. Crystallinum'), 'crystallinum');
  assert.strictEqual(r._epithetWord("'Dark Mama'"), '');
});

test('script, offline list and page rules', () => {
  const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
  // 12-21: on the page for everyone, right after plants.js, and kept ahead offline
  const ip = html.indexOf('<script src="js/plants.js?v='), ir = html.indexOf('<script src="js/plant-register.js?v=');
  assert.ok(ip > 0 && ir > ip);
  assert.ok(fs.readFileSync(path.join(W, 'sw.js'), 'utf8').includes("'./js/plant-register.js?v=' + ASSET_VERSION"));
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
  assert.ok(SRC.includes("var abbr = !exact && isAbbr(q) && _st.abbrOk !== fq, "));
  assert.ok(SRC.includes("if (latin && fq.length >= 2 && !exact && !abbr && (!typed || typed.more) && !notice && dr.exact !== 'species' && dr.exact !== 'hybrid') {"), 'no new name for it either');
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

// 12-19 one entrance (Yuta 「では入口を一緒にして欲しい」): ＋投稿 opens this sheet; the team's full forms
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

test('＋投稿 is one entrance, the sheet stays for 運営として投稿', () => {
  const AR = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8');
  const m = AR.match(/  function oneEntrance\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(m);
  // plant pages on (or logged out: the login first) + not 運営として投稿, and only then
  assert.ok(m[0].includes("if (!window.aoPlantRegister || !window.aoPlantRegister.wanted()) return false;"));
  assert.ok(m[0].includes('if (window._currentUser && !(window.aoPlantsOn && window.aoPlantsOn())) return false;'));
  assert.ok(m[0].includes('if (window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()) return false;'));
  // owner 12-20: no 「何を追加しますか」 chooser — 株を追加 itself, on the page's name
  assert.ok(m[0].includes('openPlantForm();') && !AR.includes('openWayChooser') && !AR.includes('ao-way'));
  assert.ok(AR.includes("if (window.aoPlantRegister && window.aoPlantRegister.wanted()) { window.aoPlantRegister.open({ q: q, name: o && o.choose && q ? q : '' }); return; }"));
  // 12-21: the 図鑑's own 株を追加 (the tile, the relabelled photo button) opens the form with the name chosen, signed in or not
  assert.ok(AR.includes("if (!off && window.aoPlantRegister && window.aoPlantRegister.wanted()) { openPlantForm({ choose: true }); return; }"));
  const FM = fs.readFileSync(path.join(W, 'js', 'forms.js'), 'utf8');
  assert.ok(FM.includes("window.aoOpenPlantForm({ choose: true }); return; }"));
  // logged out: the login sheet, then 株を追加 again (app-core.js 'plant-add')
  assert.ok(SRC.includes("if (window.requireLogin && !window.requireLogin({ a: 'plant-add', q: o.q || '', seed: !!o.seed, mother: o.mother || '', name: o.name || '', path: location.pathname })) return;"));
  const AC = fs.readFileSync(path.join(W, 'js', 'app-core.js'), 'utf8');
  assert.ok(AC.includes("reg.open({ q: ri.q || '', seed: !!ri.seed, mother: ri.mother || '', name: ri.name || '' });") && AC.includes("ri.a !== 'mypost' && ri.a !== 'plant-add'"));
  assert.ok(AR.includes('    if (oneEntrance()) return;'));
  // the admin's fold is hidden unless the account is the admin's
  assert.ok(SRC.includes("adm.hidden = !(u && u.app_metadata && u.app_metadata.role === 'admin')"));
  assert.ok(SRC.includes('<details class="preg-admin" id="preg-admin" hidden>'));
});

test('self is how a plant was made, not a name (owner 12-20)', () => {
  const { r } = load();
  for (const q of ["'Dark Mama' self", 'Dark Mama self', 'crystallinum self', 'crystallinum x self', "'Dark Mama' × 'Dark Mama'", 'dark mama selfing']) {
    assert.strictEqual(r._displayFor(q, 'other').error, 'self', q);
  }
  assert.strictEqual(r._displayFor('Selfish', 'other').error, '');
});

test('the parent of a self, for the 実生 form (owner 12-20)', () => {
  const { r } = load();
  assert.strictEqual(r._selfParent('Angels dream self'), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Angels dream' self"), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Angels dream' x self"), "'Angels dream'");
  assert.strictEqual(r._selfParent("'Dark Mama' × 'Dark Mama'"), "'Dark Mama'");
  assert.strictEqual(r._selfParent('(Dark Mama x self)'), "'Dark Mama'");
});

// owner 12-20 「それ以外←交配種(名前がついたもの)」「実生←交配式で管理しているもの」: a cross is not a それ以外 name any more
test('a cross is a 実生, not a それ以外 name (owner 12-20)', () => {
  const { r } = load();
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
  const { r } = load();
  let d = r._seedName("forgetii × 'Titanium'");
  assert.strictEqual(d.error, ''); assert.strictEqual(d.name, "Anthurium forgetii × 'Titanium'");
  assert.strictEqual(r._seedName("  ‘Ralph Lynam’   self ").name, "Anthurium 'Ralph Lynam' self", 'curly quotes and spaces only');
  assert.strictEqual(r._seedName('友人の種子 2026 #3').name, 'Anthurium 友人の種子 2026 #3', 'any letters');
  assert.strictEqual(r._seedName('ＦＯＲＧＥＴＩＩ x titanium').name, 'Anthurium FORGETII × titanium', 'the width, and an x between words is × (12-27); no case changes');
  assert.strictEqual(r._seedName('Anthurium forgetii x Lot A').name, 'Anthurium forgetii × Lot A', 'the genus is not doubled');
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
  assert.strictEqual(p._cleanMark('x'.repeat(50)).length, 40, 'as long as the database takes (12-27)');
  assert.strictEqual(p._cleanMark('Tezula x RA10'), 'Tezula × RA10');
  assert.strictEqual(p._cleanMark('Lot X'), 'Lot X');
  // the mark waits for its column; the old radio stays for the old look
  assert.ok(SRCP.includes('if (q.mark && _seedColOk) v.seed_mark = q.mark;'));
  assert.ok(SRCP.includes("c.from('plants').select('seed_mark').limit(1)"));
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261220120000_plant_seed_mark.sql'), 'utf8');
  for (const fn of ['get_plant', 'list_plants', 'plant_card', 'plants_set_name']) assert.ok(sql.includes('FUNCTION public.' + fn + '('), fn);
  assert.ok(/'seed_mark', v\.seed_mark/.test(sql) && /pl\.seed_mark/.test(sql));
});

// owner 12-20 round 2: one road for a seedling of a named plant — a 図鑑 name then a mark goes to that name (実生),
// anything else in the 実生 field stays free text
test('the 実生 field sends a named plant\'s seedling to its name (owner 12-20)', () => {
  const { r } = load();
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

test('「この株は？」: nothing chosen beforehand, Clone / 実生 / わからない and one line (owner 12-27)', () => {
  const P = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(P.includes("return _pick.markPreset != null || _pick.ask !== 'never';"), "every name; 'Galaxy' self is 実生 + self");
  assert.ok(P.includes("return _pick.kabu === 'clone' || _pick.kabu === 'seed' ? _pick.kabu : null;"), 'not answered is not a Clone');
  assert.ok(P.includes('nickPreset: opts.nick || \'\', ask: askOf(e) };') && P.includes("ask: askOf(null, pending.kind === 'species' ? 'species' : 'other'), kabu: seedyMark(mark) ? 'seed' : '', markPreset: mark != null ? String(mark) : null, nickPreset: nick || '' };"));
  assert.ok(P.includes("[['clone', 'Clone'], ['seed', L('実生', 'Seedling')], ['none', L('わからない', 'Not sure')]]"), 'three chips');
  assert.ok(P.includes("L('この株は？', 'Is this plant a …?')") && !P.includes('その株そのもの'), 'the question');
  assert.ok(P.includes("nickname: _pick.namedClone || _pick.loose ? '' :"), "a name with its own ' ' has no second one, also as 実生 (UX review 12-20)");
  // owner 12-20 「例や説明も一々多い」: the chips and the one line, no hint sentence
  assert.ok(!P.includes('pl-mark-hint'), 'no hint under the chips');
  assert.ok(P.includes("L('その他（短い言葉で自由に・任意）'") && P.includes("var WAY_Q = ['self', 'sib', 'S2', 'F2'];") && !P.includes('ラベルに書いてあること（任意）'));
  assert.ok(!/TC/.test(P.slice(P.indexOf('function wayFields'), P.indexOf('function syncPreview'))), 'no TC (owner 12-20)');
  assert.ok(P.includes("return markWanted() ? cleanMark(_pick.markPreset || '') : '';"), 'nothing is written for the person: a 実生 is not always self');
});

// UX review 12-20: a named plant's seedling that is not in the 図鑑 as written is not kept as free text silently
test('the 実生 field: a named seedling not in the 図鑑 is not free text (UX review 12-20)', () => {
  const { r } = load();
  for (const q of ["'Ralph Lynam' self", 'Ralph Lynam self', "‘Unknown One’ S2", "Anthurium 'Ralph Lynam' self #3", 'Ralph Lynam sib'])
    assert.strictEqual(r._namedSeedText(q), true, q);
  for (const q of ["forgetii × 'Titanium'", "forgetii x 'Titanium' self", 'crystallinum self', 'Lot A', '友人の種子 2026 #3', "'Angels dream'", ''])
    assert.strictEqual(r._namedSeedText(q), false, q);
  // without the quotes, a 図鑑 name still goes to that name
  const exact = t => (r._stripGenus(t).toLowerCase() === "'angels dream'" ? "Anthurium 'Angels dream'" : '');
  // a 種 of the 図鑑 and a cross of two of its plants (owner 12-27)
  const spx = t => ({ 'sp. antolakii': 'Anthurium sp. "antolakii"', crystallinum: 'Anthurium crystallinum' })[t] || '', ex = t => /Dark Mama/.test(t) ? "Anthurium 'Dark Mama'" : '';
  const cu = q => { const x = r._crossUnder(q, spx, ex); return x && x.name + '|' + x.mark; };
  assert.strictEqual(cu("Anthurium sp.antolakii 'Tezula'×'RA10'"), "Anthurium sp. \"antolakii\"|'Tezula' × 'RA10'");
  assert.strictEqual(cu('sp. antolakii Tezula x RA10'), 'Anthurium sp. "antolakii"|Tezula × RA10');
  for (const q of ["crystallinum 'Big' × magnificum", "crystallinum 'Big' × 'Dark Mama'", 'crystallinum × magnificum', "'Tezula' × 'RA10'", "forgetii 'A' × 'B'", "crystallinum 'A' × 'B' × 'C'"]) assert.strictEqual(cu(q), null, q);
  assert.strictEqual(r._lettersUnder('Dark Mama NSE', ex).mark, 'NSE');
  assert.strictEqual(r._lettersUnder('sp. antolakii NSE', spx).mark, 'NSE');
  assert.strictEqual(r._lettersUnder('sp. antolakii RA10', spx), null, 'RA10 is a plant');
  for (const q of ['Dark Mama Silver', 'Dark Mama', 'crystallinum NSE']) assert.strictEqual(r._lettersUnder(q, t => t === 'Dark Mama' ? "Anthurium 'Dark Mama'" : ''), null, q);
  assert.strictEqual(r._seedRedirect('Angels dream self', exact, () => '').name, "Anthurium 'Angels dream'");
  assert.strictEqual(r._seedRedirect('Ralph Lynam self', exact, () => ''), null);
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  // plan B (owner 12-20 「自分の実生は分けたい」); SPEC 3-1: two ways in as the shelves' pill, one line for the side chosen
  assert.ok(R.includes("id=\"preg-way-plant\">' + L('名前のある株', 'A named plant') + '</button>'") && R.includes("id=\"preg-seed\">' + L('自分の実生', 'My seedling') + '</button></div>'"), 'no small text in the ways');
  assert.ok(R.includes("L('手に入れた株。ラベルの名前で登録します'") && R.includes("L('自分で種をまいた株。母・父の株とつなげます'"), 'the line under them');
  assert.ok(!R.includes("L('名前のない実生'"), 'the old tab is gone');
  // SPEC2: a new name is a row with the name it becomes, no cards, no 「どちらですか？」, no 「名前を打ち直す」
  assert.ok(!R.includes('kindCard') && !R.includes("L('図鑑にない名前です。どちらですか？'") && !R.includes("L('名前を打ち直す'"));
  assert.ok(!R.includes("L('実生（名前なし）'") && !R.includes('preg-kchip'), 'no third card, no chips');
  assert.ok(R.includes("placeholder=\"forgetii × \\'Titanium\\'\""));
  assert.ok(!/L\('[^']*それ以外/.test(R), 'no それ以外 on screen');
  assert.ok(!/例: /.test(R.slice(R.indexOf('function drawNew'), R.indexOf('function seedErr'))), 'no 例: lines');
});

// plan B (owner 12-20): what is typed under 名前のある株 is sorted — a 図鑑 name, a cross / a seedling's mark, or one question
test('plan B: a cross or a seedling mark is told apart from a name (owner 12-20)', () => {
  const { r } = load();
  const names = { "'galaxy'": "Anthurium 'Galaxy'", "'angels dream' self": '', 'crystallinum': 'Anthurium crystallinum', "'f1 hybrid'": "Anthurium 'F1 Hybrid'" };
  const exact = t => names[r._stripGenus(t).toLowerCase()] || '';
  for (const q of ["forgetii × 'Titanium'", "forgetii x 'Titanium'", 'forgetii X crystallinum', 'crystallinum F2', "'Ace' S2", 'papillilaminum self', "'Angels dream' self", 'warocqueanum sib', "'Ralph Lynam' self #3", 'Anthurium crystallinum f1', "regale 'Big' selfing", '(forgetii × regale) sibs'])
    assert.strictEqual(r._crossText(q, exact), true, q);
  // a name, as typed: not a cross (an exact 図鑑 name that looks like one stays a name)
  for (const q of ["'Galaxy'", 'Galaxy', 'crystallinum', "'F1 Hybrid'", 'Anthurium crystallinum', "papillilaminum 'Ralph Lynam'", "'Xavier'", 'Lot A', 'Silver Fox', "'Dark Mama'", 'luxurians', "'Sefton'", "'Sibyl'", '', '   '])
    assert.strictEqual(r._crossText(q, exact), false, q);
  assert.strictEqual(r._crossText('crystallinum F2', () => ''), true, 'no 図鑑 lookup needed');
});

test('plan B: 書き方の例, 「こう登録します」 with 直す, 自分の実生\'s 母・父 (owner 12-20)', () => {
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  // SPEC 3-2: ① in the question, the label's words in the field (the old line is for screen readers only)
  assert.ok(R.includes("L('① この株を何と呼んでいますか？', '1. What do you call this plant?')") && R.includes("<p class=\"pl-sr\" id=\"preg-q-d\">' + L('ラベルのとおりに打ってください', 'Type it as on the label')"));
  assert.ok(R.includes("L('ラベルのとおりに（例 crystallinum）', 'As on the label (e.g. crystallinum)')"));
  const H = R.slice(R.indexOf('function howtoHtml'), R.indexOf('function build()'));
  // SPEC 3-3: 「書き方の例」, four folded rows, each the example then two sentences (the second on its own line)
  assert.ok(H.includes('<details class="preg-howto"') && (H.match(/class="preg-howto__case"/g) || []).length === 1 && (H.match(/row\(L\(/g) || []).length === 7, 'seven folded rows');
  assert.ok(H.includes("<span class=\"preg-howto__ex\">' + esc(ex) + '</span><br>"), 'the example, then the sentences');
  for (const t of ["L('書き方の例', 'Examples')", "L('原種の場合', 'A species'), 'crystallinum'", "L('交配種・Clone 名の場合', 'A hybrid or clone name'), 'Galaxy'", "L('名前のある株の実生（self など）', 'A seedling of a named plant (self …)'), \"papillilaminum 'Ralph Lynam' self\"", "L('交配式・名前のない実生', 'A cross, a seedling with no name'), \"forgetii × 'Titanium'\"",
    '原種名を打って選びます。<br>番号や個体名は、選んだあとの欄に。', '名前だけ打ちます。<br>\\\' \\\' は自動で付きます。', 'ラベルのとおりに続けて打ちます。<br>self・S2 などは、名前の下に出ます。', '「自分の実生」から入ります。<br>母・父を選ぶと「母 × 父」の名前が入ります。',
    // owner 12-20 「そのまたselfは (〇〇×△△)×self もしくは〇〇×△△ F2。sibだと(〇〇×△△)×sib」: one cross-self example; F1 is not shown as the way
    "L('交配式の実生の self・sib', 'Self or sib of a cross'), '(forgetii × magnificum) × self'", '( ) でくくって × self・× sib と続けます。<br>F2 なら forgetii × magnificum F2 とも書けます。']) assert.ok(H.includes(t), t);
  assert.ok(!/F1/.test(H), '書き方の例 does not offer F1');
  assert.ok(!H.includes('図鑑には載'), 'the 実生 card says it');
  // SPEC 3-9: the band says why it moved, and can be undone
  assert.ok(R.includes("L('× があるので「自分の実生」に移しました'") && R.includes("' は実生の書き方なので「自分の実生」に移しました'") && R.includes('data-preg-unauto'));
  assert.ok(R.includes('fix: fixName,'), '直す');
  const SRCP = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(SRCP.includes("L('こう登録します', 'Saved as')") && SRCP.includes('data-pl-fix'));
  assert.ok(SRCP.includes("c.rpc('set_plant_links', { p_plant_id: id, p_from: par.from || null, p_mother: par.mother || null, p_father: par.father || null })"), 'linked once made');
  assert.ok(SRCP.includes("if (job.choice.parents) { linkSeedParents(r.data.id, job.choice.parents); seedParentsReset(); }"));
  // the name from the parents, and the shelves
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement() { return {}; }, addEventListener() {}, body: {} };
  const win = { currentLang: 'ja' };
  vm.runInContext(SRCP, vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout }));
  const p = win.aoPlants;
  // owner 12-20 (2): the name the parents give
  const m = { id: 1, card: { cultivar_id: 9, cultivar_name: 'Anthurium crystallinum', nickname: '' } }, fa = { id: 2, card: { cultivar_id: 77, cultivar_name: "Anthurium 'Ace'", nickname: '' } };
  const m2 = { id: 5, card: { cultivar_id: 9, cultivar_name: 'Anthurium crystallinum', nickname: '' } };
  // the same plant: self (what 「父も同じ株」 sets)
  p._sdlSet(m, m); assert.strictEqual(p._seedFormula(), 'crystallinum self'); assert.strictEqual(p._seedFormulaAlt(), ''); assert.strictEqual(p._seedWays(), null);
  // owner 12-20 「F1表記の優先度は低めです。実際は〇〇×△△がいい」: two plants of one name are 母 × 父 first, F1 the second way
  p._sdlSet(m, m2); assert.strictEqual(p._seedFormula(), 'crystallinum × crystallinum'); assert.strictEqual(p._seedFormulaAlt(), 'f1');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._seedWays())), { on: 'cross', ways: [{ k: 'cross', name: 'crystallinum × crystallinum' }, { k: 'f1', name: 'crystallinum F1' }] });
  p._sdlSet(m, m2, 'f1'); assert.strictEqual(p._seedFormula(), 'crystallinum F1'); assert.strictEqual(p._seedFormulaAlt(), 'cross');
  p._sdlSet(m, m2); p.seedToggleF1(); assert.strictEqual(p._seedFormula(), 'crystallinum F1', 'the switch'); p.seedToggleF1(); assert.strictEqual(p._seedFormula(), 'crystallinum × crystallinum');
  p._sdlSet(m, { id: 6, card: { cultivar_name: 'Anthurium crystallinum' } }, 'f1'); assert.strictEqual(p._seedFormula(), 'crystallinum F1', 'the same name as text');
  // each parent's full label, with its 個体名
  const nk = (id, nick) => ({ id, card: { cultivar_id: 9, cultivar_name: 'Anthurium crystallinum', nickname: nick } });
  p._sdlSet(nk(11, 'No.1'), nk(12, 'No.2')); assert.strictEqual(p._seedFormula(), "crystallinum 'No.1' × crystallinum 'No.2'");
  p._sdlSet(nk(11, 'No.1'), nk(12, 'No.2'), 'f1'); assert.strictEqual(p._seedFormula(), 'crystallinum F1', 'two 個体名 of one name: the name');
  p._sdlSet({ id: 7, card: { cultivar_id: 32, cultivar_name: 'Anthurium papillilaminum', nickname: 'Ralph Lynam' } }, { id: 8, card: { cultivar_id: 32, cultivar_name: 'Anthurium papillilaminum', nickname: 'Ralph Lynam' } }, 'f1');
  assert.strictEqual(p._seedFormula(), "papillilaminum 'Ralph Lynam' F1");
  // owner 12-20 「そのまたselfは (〇〇×△△)×self もしくは〇〇×△△ F2」: the self of a cross
  const cr = (id, extra) => ({ id, card: Object.assign({ cultivar_id: null, cultivar_name: 'Anthurium forgetii × magnificum', nickname: '' }, extra || {}) });
  p._sdlSet(cr(21), cr(21)); assert.strictEqual(p._seedFormula(), '(forgetii × magnificum) × self');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._seedWays())), { on: 'self', ways: [{ k: 'self', name: '(forgetii × magnificum) × self' }, { k: 'f2', name: 'forgetii × magnificum F2' }] });
  p._sdlSet(cr(21), cr(21), 'f2'); assert.strictEqual(p._seedFormula(), 'forgetii × magnificum F2');
  p._sdlSet(cr(21, { nickname: 'Big' }), cr(21, { nickname: 'Big' })); assert.strictEqual(p._seedFormula(), "(forgetii × magnificum 'Big') × self", 'a cross with a 個体名: × self, no F2');
  assert.strictEqual(p._seedWays(), null);
  p._sdlSet(cr(21, { seed_mark: 'F2' }), cr(21, { seed_mark: 'F2' })); assert.strictEqual(p._seedFormula(), '(forgetii × magnificum F2) × self', 'already F2: no second F2');
  const hy = { id: 22, card: { cultivar_id: 40, cultivar_name: "Anthurium forgetii × 'Titanium'", nickname: '' } };
  p._sdlSet(hy, hy); assert.strictEqual(p._seedFormula(), "(forgetii × 'Titanium') × self"); assert.strictEqual(p._seedFormulaAlt(), 'f2');
  p._sdlSet(hy, hy, 'f2'); assert.strictEqual(p._seedFormula(), "forgetii × 'Titanium' F2");
  // a single name stays 「X self」 (原種, ' ' name)
  const ace = { id: 2, card: { cultivar_id: 77, cultivar_name: "Anthurium 'Ace'", nickname: '' } };
  p._sdlSet(ace, ace); assert.strictEqual(p._seedFormula(), "'Ace' self"); assert.strictEqual(p._seedWays(), null);
  // 「sibだと(〇〇×△△)×sib」: two plants of one cross name
  p._sdlSet(cr(21), cr(23)); assert.strictEqual(p._seedFormula(), '(forgetii × magnificum) × sib');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._seedWays())), { on: 'sib', ways: [{ k: 'sib', name: '(forgetii × magnificum) × sib' }, { k: 'cross', name: '(forgetii × magnificum) × (forgetii × magnificum)' }] });
  p._sdlSet(cr(21, { nickname: 'A' }), cr(23, { nickname: 'B' })); assert.strictEqual(p._seedFormula(), '(forgetii × magnificum) × sib', 'their 個体名 do not change the sib');
  p._sdlSet(cr(21, { nickname: 'A' }), cr(23, { nickname: 'B' }), 'cross'); assert.strictEqual(p._seedFormula(), "(forgetii × magnificum 'A') × (forgetii × magnificum 'B')", '母 × 父 with the full labels');
  // a way chosen that the new pair does not have: the first
  p._sdlSet(m, fa, 'sib'); assert.strictEqual(p._seedFormula(), "crystallinum × 'Ace'");
  // two names: 母 × 父
  p._sdlSet(m, fa); assert.strictEqual(p._seedFormula(), "crystallinum × 'Ace'"); assert.strictEqual(p._seedFormulaAlt(), '');
  p._sdlSet({ id: 3, card: { cultivar_name: "Anthurium forgetii × 'Titanium'", nickname: '' } }, fa); assert.strictEqual(p._seedFormula(), "(forgetii × 'Titanium') × 'Ace'");
  // one parent: nothing filled
  p._sdlSet(m, null); assert.strictEqual(p._seedFormula(), '', 'one parent: the person writes the rest');
  p._sdlSet(null, fa); assert.strictEqual(p._seedFormula(), '');
  p._sdlSet(null, null);
  assert.strictEqual(p._isSeedPlant({ propagation: 'seed', cultivar_id: 5 }), true);
  assert.strictEqual(p._isSeedPlant({ propagation: 'clone', cultivar_id: null }), false, 'propagation wins when it is there');
  assert.strictEqual(p._isSeedPlant({ cultivar_id: null, cultivar_name: "Anthurium forgetii × 'Titanium'" }), true, 'no 図鑑 name');
  assert.strictEqual(p._isSeedPlant({ cultivar_id: 53, seed_mark: 'self', cultivar_name: "Anthurium 'Angels dream'" }), true, 'a mark');
  assert.strictEqual(p._isSeedPlant({ cultivar_id: 53, seed_mark: null, cultivar_name: "Anthurium 'Angels dream'" }), false);
});

// owner 12-20 (2): 自分の実生 is what the person sowed: what is typed there stays there (no move to 名前のある株); a 図鑑
// name at its start that the person has a plant of is offered as the 母
test('自分の実生 keeps what is typed; 母に自分の … を選びますか？ (owner 12-20)', () => {
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  const D = R.slice(R.indexOf('function drawNew'), R.indexOf('function seedErr'));
  assert.ok(!/seedBlocked|redirectHtml|data-preg-redirect/.test(R), 'no move from 自分の実生');
  assert.ok(R.includes("L('母に自分の ' + sci(stripGenus(hn)) + ' を選びますか？'") && R.includes('data-preg-mother'));
  // SPEC 3-9: both ways in view; owner 12-20: 母 × 父 first (the order plants.js seedWays gives), F1 second
  assert.ok(R.includes("var lab = { cross: L('母 × 父', 'Mother × father'), f1: 'F1', self: 'self', f2: 'F2', sib: 'sib' };") && R.includes('data-preg-way="') && R.includes('window.aoPlants.seedSetWay(b.getAttribute(\'data-preg-way\'))') && !R.includes('data-preg-f1') && !R.includes("L('F1 で書く'"));
  // design pass 12-20: no 「この名前にする」 — the field is the name as it is typed (only the name changes below)
  assert.ok(!R.includes("L('この名前にする'") && !R.includes('preg-photos'));
  assert.ok(R.includes("window.aoPhotoSheet.setName(want, { seedling: true, rename: !!cur });"));
  assert.ok(R.includes("e.preventDefault();\n      e.target.blur();"), 'Enter closes the keyboard only');
  assert.ok(D.includes('seedAux();'));
  // 名前のある株 still sends a cross to 自分の実生 and a 図鑑 name + mark to that name
  assert.ok(R.includes('if (rd) return { name: rd.name, nick: rd.nick, mark: rd.mark, e: data()[rd.name] || null };') && R.includes('openSeedWay(_st.newRaw, true);'));
});

// owner 12-20 「交配種 ' ' の中の最初の文字を大文字」: in the 自分の実生 name, the first letter in each ' ', the rest as written
test('自分の実生: the first letter inside \' \' is a capital (owner 12-20)', () => {
  const { r } = load();
  assert.strictEqual(r._seedName("forgetii × 'titanium'").name, "Anthurium forgetii × 'Titanium'");
  assert.strictEqual(r._seedName("'ace of spades' self").name, "Anthurium 'Ace of spades' self", 'only the first letter');
  assert.strictEqual(r._seedName("crystallinum × 'dark Mama' F2").name, "Anthurium crystallinum × 'Dark Mama' F2");
  assert.strictEqual(r._seedName("‘titanium’ × 'luxurians x'").name, "Anthurium 'Titanium' × 'Luxurians x'", 'curly quotes too');
  assert.strictEqual(r._seedName('crystallinum F2').name, 'Anthurium crystallinum F2', 'nothing outside \' \'');
  assert.strictEqual(r._seedName("'Galaxy' S2").name, "Anthurium 'Galaxy' S2");
});

// SPEC (Fable 5.2, 12-20): ① in place, the 名札 (name → 個体名・番号 → the hem), 「こう登録します」 = the name and 直す,
// 自分の実生 as one card of rows
test('株を追加 (Fable 5.2 design): the 名札, the footer, the 実生 card (owner 12-20)', () => {
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  assert.ok(R.includes("'<p class=\"photo-sheet__sec preg-step\" id=\"preg-step\" hidden>' + L('① 名前', '1. Name')") && R.includes("L('① 親と名前', '1. Parents and name')"));
  // the 名札: its name, a small line, 変える; the rows and the hem plants.js fills
  const C0 = R.slice(R.indexOf('function drawChip'), R.indexOf('function dropTarget'));
  for (const t of ['id="preg-tag-name"', "L('図鑑の名前・', 'In the archive · ') + kindText(e)", "L('新しい名前・運営が確かめます', 'A new name · the team checks it')", "L('これにする', 'Use this')", '<div id="preg-tag-rows"></div><div id="preg-tag-hem"></div>']) assert.ok(C0.includes(t), t);
  assert.ok(!C0.includes('markHtml'), 'no 図鑑 / 新 mark on it');
  assert.ok(!R.slice(R.indexOf('function nameRow'), R.indexOf('function markHtml')).includes("markHtml('zukan')"), 'no 図鑑 mark per row');
  assert.ok(R.includes("L('図鑑にまだない名前です', 'Not in the archive yet')") && R.includes("L('この中にないとき', 'Not in this list')"));
  const P = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');
  assert.ok(P.includes("if (opts && opts.seedling && opts.rename && _pick && _pick.loose && _pick.seedEntry) { _pick.name = shown(cultivarName); syncPreview(); return; }"), 'typing keeps what was chosen below');
  assert.ok(P.includes("L('個体名・番号（任意）', 'Plant name or number (optional)')"));
  assert.ok(P.includes('mountTag: mountTag,') && P.includes('parkTag: parkTag,'));
  // こう登録します: the name and 直す only
  const F = P.slice(P.indexOf('function syncPreview'), P.indexOf("// ---------- 自分の実生's 母・父"));
  assert.ok(F.includes("L('こう登録します', 'Saved as')") && F.includes('data-pl-fix') && !F.includes('pl-final__how') && !F.includes('pl-zukan'));
  // 自分の実生: 母／種子親 and 父／花粉親 as rows, 「母と同じ株（self）」 in 父's row, the 母 hint between them, no ×
  const S = P.slice(P.indexOf('function sdlRowHtml'), P.indexOf('function mountSeedParents'));
  for (const t of ["L('種子親', 'seed parent')", "L('花粉親', 'pollen parent')", "L('＋ 選ぶ', '+ Choose')", "L('母と同じ株（self）'", "L('母と同じ株', 'The mother\\'s plant')", '<div data-sdl-hint></div>', 'data-lin-pick', 'data-lin-x', 'data-sdl-self']) assert.ok(S.includes(t), t);
  assert.ok(!S.includes('pl-lin__x-sign'), 'no × between the rows');
  const Fo = fs.readFileSync(path.join(W, 'js', 'forms.js'), 'utf8');
  assert.ok(Fo.includes("'② 写真<small>1〜' + REG_MAX + ' 枚</small>'") && Fo.includes("'あとは名前と写真 1 枚') : noPhoto ? (enW ? 'Still needed: one photo' : 'あとは写真 1 枚') : noName ? (enW ? 'Still needed: a name' : 'あとは名前')"));
  const C = fs.readFileSync(path.join(W, 'css', 'ao-new.css'), 'utf8');
  const block = C.slice(C.indexOf('/* 株を追加 (Fable 5.2 design'), C.indexOf('/* ==== ONE LOOK'));   // ONE LOOK (12-25) has its own test: one-look.test.js
  assert.ok(block.length > 100, 'the block');
  for (const line of block.split('\n')) {
    if (/font-size:\s*\d/.test(line)) assert.ok(/\.form-input/.test(line) && /font-size: 16px/.test(line), 'sizes from the tokens (a field may be 16px): ' + line.slice(0, 60));
    if (/\{/.test(line) && !/^\s*(@media|\/\*)/.test(line)) assert.ok(/^\s*html\.ao-new /.test(line), line.slice(0, 60));
  }
});

// owner 12-20 fixes A and B
test('「この株は？」: which names are asked, and whether Clone is an answer (owner 12-27)', () => {
  const { r } = load();
  // a 図鑑 Clone: Hybrid・Clone ('Angels dream'), 不明 ('Ace of Spades', always Clone), 原種Clone (a named species plant)
  assert.strictEqual(r.kabuAsk({ _type: 'clone', _tags: ['parentage:hybrid'] }), 'always');
  assert.strictEqual(r.kabuAsk({ _type: 'clone', _tags: ['parentage:unknown'] }), 'always');
  assert.strictEqual(r.kabuAsk({ _type: 'clone', _tags: ['individual'], _selectedFrom: 32 }), 'always');
  assert.strictEqual(r.kabuAsk({ _type: 'clone', _tags: null }), 'always');
  // a 原種 or sp.: 実生 / わからない, and Clone once its 個体名 is typed (a new 原種 too)
  assert.strictEqual(r.kabuAsk({ _type: 'species', _tags: null }), 'nick');
  assert.strictEqual(r.kabuAsk(null, 'species'), 'nick');
  // a Hybrid ('Red Crystallinum' is sold as clones and as seedlings) and a new 交配種 too; a 実生 record never
  assert.strictEqual(r.kabuAsk({ _type: 'hybrid', _tags: ['parentage:hybrid'] }), 'always');
  assert.strictEqual(r.kabuAsk({ _type: 'seedling', _tags: [] }), 'never');
  assert.strictEqual(r.kabuAsk(null, 'other'), 'always');
  assert.strictEqual(r.kabuAsk(null), 'never');
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  assert.ok(R.includes("setTarget(c && kabuAsk(e) === 'nick' ? { name: name, nick: c.nick, mark: c.mark } : { name: name });"), 'a waiting 個体名 goes to a 原種 only');
});

test('fix B: a named seedling the 図鑑 does not have is asked 原種の個体名 or 交配種の名前 (owner 12-20)', () => {
  const { r } = load();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._namedSeedParts("'Ralph Lynam' self"))), { nick: 'Ralph Lynam', mark: 'self' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._namedSeedParts('Ralph Lynam S2'))), { nick: 'Ralph Lynam', mark: 'S2' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._namedSeedParts("Anthurium ‘Unknown One’ S1"))), { nick: 'Unknown One', mark: 'self' });
  assert.strictEqual(r._namedSeedParts("'Ralph Lynam' self #3").mark, 'self #3');
  for (const q of ["forgetii × 'Titanium'", 'crystallinum self', "'Angels dream'", 'Lot A', '']) assert.strictEqual(r._namedSeedParts(q), null, q);
  // the band's reason when 名前のある株 sends a name to 自分の実生
  for (const [q, w] of [["forgetii × 'Titanium'", '×'], ['forgetii x crystallinum', '×'], ['crystallinum F2', 'F2'], ["'Ace' S2", 'S2'], ['warocqueanum sib', 'sib'], ['papillilaminum self', 'self'], ['Lot A', '']]) assert.strictEqual(r._autoWhy(q), w, q);
  const R = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  for (const t of ["L(' は図鑑にない名前です', ' is not in the archive')", 'data-preg-named="species"', 'data-preg-named="other"', "L('原種の個体名', ", "L('原種名を足す', ", "L('交配種の名前として登録', ",
    "{ pending: { name: hy.name, kind: 'other' }, mark: np.mark }", '_st.carry = { nick: np.nick, mark: np.mark };']) assert.ok(R.includes(t), t);
  // only what is already loaded is used for 「これですか？」 (the 図鑑, the person's own plants): nothing new is asked of the server
  const G = R.slice(R.indexOf('function namedGuess'), R.indexOf('function namedChoose'));
  assert.ok(!/\.rpc\(|\.from\(|fetch\(/.test(G));
  // a new name chosen there keeps its mark (plants.js preparePending)
  assert.ok(R.includes("var opts = t.pending ? { pending: t.pending, mark: t.mark ? t.mark : null, nick: t.nick || '' }"));
});

test('12-21: the 図鑑 page\'s 株を追加 opens the form on that one name (open({ name }))', () => {
  const { r } = load();
  const data = {
    "Anthurium 'Ace of Spades'": { _type: 'clone', _id: 1 },
    'Anthurium regale': { _type: 'species', _id: 2 },
    'Anthurium oldname': { _type: 'species', _id: 3, _tags: ['synonym', 'synonym_of:2'] },
    "Anthurium 'Mine' [Seedling]": { _type: 'seedling', _id: 4 }
  };
  const idx = r._buildIndex(data, null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._pageNamePick(idx, "Anthurium 'Ace of Spades'"))), { name: "Anthurium 'Ace of Spades'" });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._pageNamePick(idx, 'Anthurium regale'))), { name: 'Anthurium regale' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._pageNamePick(idx, 'Anthurium oldname'))), { name: 'Anthurium regale' }, 'a synonym: its accepted name');
  assert.strictEqual(r._pageNamePick(idx, "Anthurium 'Mine' [Seedling]"), null, 'a seedling record: not chosen');
  assert.strictEqual(r._pageNamePick(idx, 'Anthurium nothere'), null);
  assert.strictEqual(r._pageNamePick(idx, ''), null);
});
