// 12-20 (owner-approved): the Anthurium species-name dictionary in 株を追加 — js/species-dict.js (the lookup),
// js/plant-register.js (what the new-name step does with it), the credit line, the monthly refresh, the admin card.
// The lookup is tested on a small fixture, so the monthly refresh cannot break the deploy's tests.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const W = path.join(ROOT, 'wireframe');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const D = require('../wireframe/js/species-dict.js');

const FIX = {
  accepted: [
    { n: 'crystallinum', a: 'Linden & André', y: 1873 }, { n: 'crystallinus', a: 'X', y: 1900 }, { n: 'pedatoradiatum', a: 'Schott', y: 1859 },
    { n: 'dolichostachyum', a: 'Sodiro', y: 1905 }, { n: 'acutifolium var. herrerae', a: 'Croat', y: 1991 },
    { n: 'ernesti subsp. ernestii', a: 'Engl.', y: 1898 }, { n: 'olim', a: 'A', y: 1900, hold: { s: 'synonym', to: 'Anthurium x', since: '2026-12-05' } },
  ],
  ipniNew: [{ n: 'ambirubrum', a: 'Croat & P.Barbour', y: 2026 }],
  hybrids: [{ n: 'hero', a: 'N.E.Br.', y: 1890, f: 'A. crystallinum × A. veitchii' }],
  synonyms: [{ n: 'angamarcanum', a: 'Sodiro', y: 1901, to: 'Anthurium dolichostachyum' }, { n: 'pedatoradiatum', a: 'Other', y: 1800, to: 'Anthurium z' }],
  unplaced: [{ n: 'albanense', a: 'Sander', y: 1892, s: 'unplaced' }],
};
const IX = D.makeIndex(FIX);
const kind = q => D.lookup(IX, q).kind;

test('lookup: accepted, held, new, synonym → its current name, hybrid, unplaced', () => {
  assert.strictEqual(kind('crystallinum'), 'accepted');
  assert.strictEqual(kind('Anthurium Crystallinum'), 'accepted', 'genus and capitals');
  assert.strictEqual(kind('A. crystallinum'), 'accepted');
  assert.strictEqual(kind('pedatoradiatum'), 'accepted', 'an accepted name wins over a homonym that is a synonym');
  assert.strictEqual(kind('olim'), 'held');
  assert.strictEqual(kind('ambirubrum'), 'new');
  const s = D.lookup(IX, 'angamarcanum');
  assert.strictEqual(s.kind, 'synonym'); assert.strictEqual(s.to, 'Anthurium dolichostachyum');
  assert.strictEqual(kind('albanense'), 'unplaced');
  for (const q of ['hero', 'Hero', '× hero', '×hero', 'x hero', 'Anthurium × hero', 'Anthurium x hero']) assert.strictEqual(kind(q), 'hybrid', q);
  assert.strictEqual(D.lookup(IX, 'hero').f, 'A. crystallinum × A. veitchii');
});

test("lookup: 'var' / 'ssp' without a dot, and a dot with no space", () => {
  for (const q of ['acutifolium var herrerae', 'acutifolium var. herrerae', 'acutifolium Var.herrerae', 'Anthurium acutifolium  var   herrerae'])
    assert.strictEqual(D.lookup(IX, q).n, 'acutifolium var. herrerae', q);
  assert.strictEqual(D.lookup(IX, 'ernesti ssp ernestii').n, 'ernesti subsp. ernestii');
  assert.strictEqual(D.lookup(IX, 'ernesti subsp ernestii').n, 'ernesti subsp. ernestii');
  assert.strictEqual(D.norm('acutifolium var herrerae'), 'acutifolium var. herrerae');
  assert.strictEqual(D.norm('variegatum'), 'variegatum', 'a word starting with var is not a rank');
});

test('lookup: a near spelling, and nothing', () => {
  assert.deepStrictEqual(D.lookup(IX, 'crystalinum'), { kind: 'maybe', suggest: ['crystallinum', 'crystallinus'] });
  assert.deepStrictEqual(D.lookup(IX, 'pedatoradiatun').suggest, ['pedatoradiatum']);
  assert.strictEqual(kind('moonlight'), 'unknown');
  assert.strictEqual(kind('Moon Glow'), 'unknown');
  assert.strictEqual(kind(''), 'unknown');
});

test("lookup: sp. / aff. / cf., a ' ' name, a cross and numbers are not looked up", () => {
  for (const q of ['sp. Peru', 'sp. "Peru"', 'aff. crystallinum', 'cf. crystallinum', 'Anthurium sp', "'Galaxy'", "crystallinum 'Ralph Lynam'", 'crystallinum × magnificum', 'crystallinum x magnificum', 'crystallinum F2', 'No.2'])
    assert.strictEqual(kind(q), 'skip', q);
});

test('the list itself: names only, the shape the page reads, the credit date from it', () => {
  const j = JSON.parse(read('wireframe/data/anthurium-species.json'));
  assert.ok(j.accepted.length > 1000 && j.synonyms.length > 100 && Array.isArray(j.hybrids) && Array.isArray(j.unplaced) && Array.isArray(j.ipniNew));
  assert.match(j.meta.wcvp.released, /^\d{4}-\d{2}-\d{2}$/);
  const ix = D.makeIndex(j);
  assert.strictEqual(D.lookup(ix, 'crystallinum').kind, 'accepted');
  assert.strictEqual(D.lookup(ix, 'hero').kind, 'hybrid');
  // the about page says which release (refresh-species-dict.mjs keeps it in step)
  const want = '<span data-spd-released>' + j.meta.wcvp.released + '</span>';
  assert.ok(read('wireframe/index.html').includes(want));
  const tr = JSON.parse(read('wireframe/i18n/translations.json')).about_species_credit;
  assert.ok(tr && tr.html && tr.jp.includes(want) && tr.en.includes(want));
  for (const s of [tr.jp, tr.en]) for (const u of ['https://doi.org/10.34885/egs6-cp24', 'https://www.ipni.org', 'https://creativecommons.org/licenses/by/3.0/', 'https://www.ipni.org/terms-and-conditions']) assert.ok(s.includes('href="' + u + '"'), u);
  assert.ok(tr.jp.includes('名前の一覧を抜き出して加工しています。'));
  const ch = JSON.parse(read('wireframe/data/species-dict-changes.json'));
  assert.ok(Array.isArray(ch.pending) && Array.isArray(ch.runs));
});

test('the English about page gets the English credit line (its links kept)', () => {
  const En = require('../scripts/lib/en-pages');
  const tpl = '<html lang="ja"><head><title>x</title></head><body><p class="about-credit" data-i18n="about_species_credit">種名の照合: <a href="https://www.ipni.org">IPNI</a></p></body></html>';
  const html = En.toEnglish(tpl, { url: 'https://aroidorigins.com/about/', title: 'About', description: 'About.' }, En.loadWords());
  assert.ok(html.includes('Species names are checked against <a href="https://doi.org/10.34885/egs6-cp24"'));
  assert.ok(!html.includes('種名の照合'));
});

// 株を追加 第2版 (Fable 5.2 SPEC2, owner 12-20 「全部それでお願いします」): one list, each row the name it registers
function reg() {
  const w = { currentLang: 'ja' };
  const document = { getElementById() { return null; }, createElement() { return {}; }, addEventListener() {}, body: { appendChild() {} } };
  vm.runInContext(read('wireframe/js/plant-register.js'), vm.createContext({ window: w, document, console, Promise, Date, String, Math, Object, Array, JSON, setTimeout, clearTimeout }));
  return w.aoPlantRegister;
}
const plain = x => JSON.parse(JSON.stringify(x));

test('search: names starting with what was typed — 原種 first, a hybrid from 3 letters, an old name from 4', () => {
  const S = (q, n) => plain(D.search(IX, q, n || 9));
  assert.deepStrictEqual(S('cr').rows.map(r => r.n), ['crystallinum', 'crystallinus']);
  assert.deepStrictEqual(S('crystallinus').rows.map(r => [r.n, r.exact]), [['crystallinus', true]]);
  assert.deepStrictEqual(S('crystallin').rows.map(r => [r.n, r.exact]), [['crystallinum', false], ['crystallinus', false]], 'in name order');
  assert.deepStrictEqual(S('he').rows, [], 'a hybrid from 3 letters');
  assert.deepStrictEqual(S('her').rows.map(r => [r.kind, r.n, r.f]), [['hybrid', 'hero', 'A. crystallinum × A. veitchii']]);
  assert.deepStrictEqual(S('ang').rows, [], 'an old name from 4 letters');
  assert.deepStrictEqual(S('anga').rows.map(r => [r.kind, r.to]), [['synonym', 'Anthurium dolichostachyum']]);
  assert.deepStrictEqual(S('pedatoradiatum').rows.map(r => r.kind), ['accepted'], 'a synonym that is also an accepted name is left out');
  assert.deepStrictEqual(S('acutifolium var herrerae').rows.map(r => r.n), ['acutifolium var. herrerae'], 'var. as the list writes it');
  assert.deepStrictEqual(S('albanense').rows, [], 'unplaced: nothing');
  assert.deepStrictEqual(S("'Galaxy'").rows, [], "a ' ' name is not looked up");
  assert.ok(S('a').rows.every(r => r.kind !== 'synonym' && r.kind !== 'hybrid'), 'one letter: 原種 only');
  const lim = plain(D.search(IX, 'cr', 1)); assert.deepStrictEqual([lim.rows.length, lim.more], [1, 1], '「ほか n 件」');
});

test('kana: the consonants of a katakana name meet the Latin ones (SPEC2 3-4)', () => {
  assert.strictEqual(D.kanaKey('クリスタリナム'), 'krstrnm'); assert.strictEqual(D.latinKey('crystallinum'), 'krstrnm');
  assert.strictEqual(D.kanaKey('くりすたりなむ'), 'krstrnm', 'hiragana too');
  assert.strictEqual(D.latinKey('warocqueanum'), D.kanaKey('ワロッキアナム'));
  assert.deepStrictEqual(D.kana(IX, 'クリスタリナム', 3), ['crystallinum'], 'crystallinus reads krstrns');
  assert.deepStrictEqual(D.kana(IX, 'crystallinum', 3), [], 'Latin letters: not this way');
  // the real list: the owner's test words (Fable's trial, 18 words / 16 hits)
  const ix = D.makeIndex(JSON.parse(read('wireframe/data/anthurium-species.json')));
  for (const [k, n] of [['クリスタリナム', 'crystallinum'], ['マグニフィカム', 'magnificum'], ['パピリラミナム', 'papillilaminum'], ['ワロクアナム', 'warocqueanum'], ['ワロッキアナム', 'warocqueanum'],
    ['クラリネルビウム', 'clarinervium'], ['ルクスリアンス', 'luxurians'], ['ペダトラディアタム', 'pedatoradiatum'], ['ルグロサム', 'rugulosum']]) assert.ok(D.kana(ix, k, 3).includes(n), k);
  const re = D.kana(ix, 'レガレ', 3); assert.ok(re.includes('regale') && re.length <= 3, re.join());
});

test('newOptions: the names a new name can become, in order (SPEC2 3-5・3-6・3-9)', () => {
  const r = reg(), sh = (raw, k) => r._displayFor(raw, k, null, true);
  const O = (q, look) => plain(r._newOptions(q, look === undefined ? D.lookup(IX, q) : look, sh)).map(o => o.k + ':' + o.name + (o.dict ? ':' + o.dict : ''));
  assert.deepStrictEqual(O('moonlight'), ["other:Anthurium 'Moonlight'", 'species:Anthurium moonlight:out', 'sp:Anthurium sp. "moonlight"'], '交配種 first, 原種, sp. "…"');
  assert.deepStrictEqual(O('crystalinum'), ["other:Anthurium 'Crystalinum'", 'species:Anthurium crystalinum:out', 'sp:Anthurium sp. "crystalinum"'], 'a near miss kept as typed');
  assert.deepStrictEqual(O('moonlight', null), ["other:Anthurium 'Moonlight'", 'species:Anthurium moonlight'], 'no list: two rows, no sp.');
  assert.deepStrictEqual(O('luna verde'), ["other:Anthurium 'Luna verde'"], 'two words: a 交配種 name only (its capitals offered on the 名札)');
  assert.strictEqual(r._newOptions('luna verde', null, sh)[0].fix.name, "Anthurium 'Luna Verde'");
  assert.deepStrictEqual(O('Moonlight'), ["other:Anthurium 'Moonlight'"], 'a capital: 交配種 only');
  assert.deepStrictEqual(O("'Ralph Lynam'"), ["other:Anthurium 'Ralph Lynam'"]);
  assert.deepStrictEqual(O('sp. Peru'), ['species:Anthurium sp. peru'], "sp.: a 原種's way only (gap review 12-20: no 交配種 row for sp. / aff. / var.)");
  for (const q of ['pedatoradiatum', 'ambirubrum', 'olim', 'hero', '× hero', 'acutifolium var herrerae']) assert.deepStrictEqual(O(q), [], q + ': the list has it, its own row');
  assert.deepStrictEqual(O('クリスタ'), [], 'kana: no new name');
  assert.deepStrictEqual(O('m'), [], 'too short');
  assert.deepStrictEqual(O('angamarcanum'), ["other:Anthurium 'Angamarcanum'", 'species:Anthurium angamarcanum:out', 'sp:Anthurium sp. "angamarcanum"'], 'an old name kept as typed: the three rows (「のまま登録」)');
});

test('splitTyped and dictRows (SPEC2 3-7・3-2)', () => {
  const r = reg(), sp = h => ({ papillilaminum: 'papillilaminum', crystallinum: 'crystallinum', rugulosum: 'rugulosum' })[h] || '';
  assert.deepStrictEqual(plain(r._splitTyped("papillilaminum 'Ralph Lynam' self", sp)), { head: 'papillilaminum', ep: 'papillilaminum', nick: 'Ralph Lynam', mark: 'self' });
  assert.deepStrictEqual(plain(r._splitTyped('crystallinum No.3', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: 'No.3', mark: '' });
  assert.deepStrictEqual(plain(r._splitTyped("Anthurium rugulosum ‘Big’ S1", sp)), { head: 'rugulosum', ep: 'rugulosum', nick: 'Big', mark: 'self' });
  for (const q of ["'Ralph Lynam' self", "moonlight 'Big'", 'crystallinum', "crystallinum × 'Ace'"]) assert.strictEqual(r._splitTyped(q, sp), null, q);
  // gap review 12-20: a mark alone is the 原種 種から + the mark
  assert.deepStrictEqual(plain(r._splitTyped('crystallinum self', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: '', mark: 'self' });
  assert.deepStrictEqual(plain(r._splitTyped('crystallinum F2', sp)), { head: 'crystallinum', ep: 'crystallinum', nick: '', mark: 'F2' });
  const zuk = n => (n === 'Anthurium crystallinum' ? { key: 'Anthurium crystallinum' } : null);
  const d = plain(r._dictRows(D.search(IX, 'cr', 9), zuk));
  assert.deepStrictEqual(d.sp.map(e => e.n), ['crystallinus'], 'the 図鑑 has crystallinum: its own row says it');
  assert.strictEqual(plain(r._dictRows(D.search(IX, 'crystallinum', 9), zuk)).exact, 'zukan');
  assert.strictEqual(plain(r._dictRows(D.search(IX, 'pedatoradiatum', 9), zuk)).exact, 'species');
  assert.strictEqual(plain(r._dictRows(D.search(IX, 'hero', 9), zuk)).exact, 'hybrid');
  const syn = plain(r._dictRows(D.search(IX, 'angamarcanum', 9), n => (n === 'Anthurium dolichostachyum' ? { key: 'd' } : null)));
  assert.deepStrictEqual([syn.exact, syn.syn[0].ep, !!syn.syn[0].hit], ['synonym', 'dolichostachyum', true]);
  assert.deepStrictEqual(plain(r._dictRows(null, zuk)), { sp: [], spMore: 0, hy: [], syn: [], exact: '' }, 'no list');
});

test('自分の実生: 続きの候補 and 綴り (SPEC2 4-A・B)', () => {
  const r = reg(), src = { mine: ['magnificum', "'Galaxy'"], zukan: ['magnificum', 'crystallinum', "'Galaxy'", "'Gala Night'"], dict: p => ['magdae', 'magnificum', 'magnifolium'].filter(n => n.indexOf(p) === 0) };
  const G = (t, c) => plain(r._seedSuggest(t, c, src));
  assert.deepStrictEqual(G('crystallinum × mag'), { start: 15, end: 18, word: 'mag', items: [{ ins: 'magnificum', mine: true }, { ins: 'magdae', mine: false }, { ins: 'magnifolium', mine: false }] }, 'mine first, no repeats');
  assert.deepStrictEqual(G('gal').items.map(i => i.ins), ["'Galaxy'", "'Gala Night'"], "a 交配種 in ' '");
  assert.strictEqual(G('crystallinum F'), null, 'one letter');
  assert.strictEqual(G('crystallinum self'), null, 'a mark');
  assert.strictEqual(G('crystallinum F2'), null);
  assert.strictEqual(G('magnificum'), null, 'the word is a name already');
  assert.strictEqual(G("'Galaxy' "), null, 'nothing at the caret');
  assert.deepStrictEqual(plain(r._seedWordAt('ab cd', 4)), { start: 3, end: 5, word: 'cd' }, 'the whole word at the caret');
  const known = w => ['crystallinum', 'magnificum'].includes(w), near = w => ({ magnifcum: 'magnificum', crystalinum: 'crystallinum' })[w] || '';
  assert.deepStrictEqual(plain(r._seedFix('crystallinum × magnifcum', known, near)), { start: 15, end: 24, word: 'magnifcum', to: 'magnificum' });
  assert.strictEqual(r._seedFix("crystallinum × 'Magnifcum'", known, near), null, "not inside ' '");
  assert.strictEqual(r._seedFix('crystallinum self', known, near), null);
  assert.strictEqual(r._seedFix('crystalinum × magnifcum', known, near).word, 'crystalinum', 'one word at a time');
});

test('the sheet: one list, no second step, no GBIF, no Kew box (SPEC2 2)', () => {
  const R = read('wireframe/js/plant-register.js');
  for (const gone of ['preg-s2', 'drawNear', 'startNew', 'api.gbif.org', 'gbifWord', 'kindCard', 'spConfirm', 'data-preg-spyes', 'data-preg-spsp', 'preg-back2', 'preg-back3', 'dictAdvice', "L('名前を確かめています…'", "L('もしかして、これですか？'", "L('ちがう・「'", "show('s2')"])
    assert.ok(!R.includes(gone), gone);
  for (const t of ["L('図鑑の名前', 'Names in the archive')", "L('図鑑にまだない原種', 'Species not in the archive yet')", "L('図鑑にまだない名前', 'Names not in the archive yet')", "L('もしかして', 'Did you mean')", "L('今の正しい名前', 'The current name')",
    "L(' は図鑑にも原種名の一覧（Kew）にもない名前です'", "L('交配種の名前として登録'", "L('原種として登録'", "L('まだ発表されていない種として登録'", "L('新しい交配種の名前で登録・運営が確かめます'", "L('この中にないとき・新しい交配種の名前'",
    "L('前に登録した名前', 'Names you added before')", "L('ないときは、ラベルのアルファベットで打ってください'", "L('原種名（例 papillilaminum）'", "L('原種・図鑑にはまだページがありません'", "L('父に自分の ' + sci(stripGenus(hn)) + ' を選びますか？'",
    'data-preg-dict="', 'data-preg-make="', 'data-preg-open aria-expanded="', 'data-preg-recent="', 'data-preg-typed', 'data-preg-sug="', 'data-preg-segfix', 'data-preg-father'])
    assert.ok(R.includes(t), t);
  // a 原種 from the list: chosen as it is, not asked; a hybrid of the list a 交配種
  assert.ok(R.includes("var spTarget = function (n) { return { pending: { name: GENUS + ' ' + n, kind: 'species', dict: 'in' } }; };"));
  assert.ok(R.includes("return dRow({ pending: { name: GENUS + ' × ' + e.n, kind: 'other', dict: 'in' } }"));
  // read when the sheet opens, with the build's ?v=, never kept ahead by the service worker
  assert.ok(R.includes("    dictLoad();\n") && R.includes("src.replace('plant-register.js', 'species-dict.js')"));
  assert.ok(read('wireframe/js/species-dict.js').includes("new URL('../data/anthurium-species.json' + ver, me)"));
  assert.ok(!read('wireframe/sw.js').includes('anthurium-species') && !read('wireframe/sw.js').includes('species-dict'));
  assert.ok(!read('wireframe/index.html').includes('species-dict.js'), 'not loaded for every visitor');
  // plants.js: 父 as 母, a 個体名 for a 原種 only in the list
  const P = read('wireframe/js/plants.js');
  assert.ok(P.includes("seedPickFather: function (name) { seedPickParent('father', name); },") && P.includes("'<div data-sdl-hint-f></div></div>'"));
  assert.ok(P.includes('preparePending(cultivarName, files, opts.pending, opts.mark, opts.nick)'));
  // the look: new look only, the cards and the Kew box gone
  const css = read('wireframe/css/ao-new.css');
  assert.ok(!/\.preg-kind|\.preg-spconf|\.preg-cand\b/.test(css));
  for (const t of ['html.ao-new .preg .preg-by {', 'html.ao-new .preg #preg-list .preg-more {', 'html.ao-new .preg .preg-make {', 'html.ao-new .preg .preg-recent {', 'html.ao-new .preg .preg-sug {', 'html.ao-new .preg .preg-fixline {']) assert.ok(css.includes(t), t);
  const block = css.slice(css.indexOf('/* 株を追加 第2版'), css.indexOf('/* ==== ONE LOOK'));
  for (const line of block.split('\n')) if (/\{/.test(line)) { assert.ok(/^html\.ao-new /.test(line), line); assert.ok(!/font-size:\s*\d/.test(line), line); }
});

test('the monthly refresh: script, workflow, admin card', () => {
  const sc = read('scripts/refresh-species-dict.mjs');
  assert.ok(sc.includes("opt('--out', 'wireframe/data')") && sc.includes("'species-dict-changes.json'") && sc.includes("'scripts/species-dict/overrides.json'"));
  assert.ok(sc.includes('<span data-spd-released>'));
  assert.deepStrictEqual(JSON.parse(read('scripts/species-dict/overrides.json')), { acceptUpstream: [] });
  const y = read('.github/workflows/species-dict.yml');
  assert.match(y, /cron: '\d+ \d+ 5 \* \*'/);
  assert.ok(y.includes('workflow_dispatch:') && y.includes('contents: write') && y.includes('actions: write'));
  assert.ok(y.includes('run: node scripts/refresh-species-dict.mjs'));
  assert.ok(y.includes('if git diff --cached --quiet; then'), 'commits only on a change');
  assert.ok(y.includes('gh workflow run deploy.yml -R "${{ github.repository }}" --ref master'));
  assert.ok(y.includes("if: steps.commit.outputs.changed == 'true'"));
  const a = read('wireframe/js/admin-checks.js');
  assert.ok(a.includes("fetch('data/species-dict-changes.json?t='") && a.includes('名前が変わった原種'));
  assert.ok(read('wireframe/admin.html').includes('<div id="species-dict-card"'));
});

// SQL 20261220150000: list_plants and follow_feed return propagation and seed_mark
function plants() {
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement() { return {}; }, addEventListener() {}, body: {} };
  const win = { currentLang: 'ja' };
  vm.runInContext(read('wireframe/js/plants.js'), vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout }));
  return win.aoPlants;
}
test('株／実生 shelves follow propagation when it is there; follow_feed cards carry the mark', () => {
  const p = plants();
  assert.strictEqual(p._isSeedPlant({ propagation: null, cultivar_id: 5, seed_mark: null }), false);
  assert.strictEqual(p._isSeedPlant({ propagation: 'seed', cultivar_id: 5, seed_mark: null }), true);
  assert.strictEqual(p._isSeedPlant({ propagation: 'clone', cultivar_id: null }), false);
  assert.strictEqual(p._isSeedPlant({ cultivar_id: null }), true, 'no field (an older reader): the stand-in');
  const h = p._feedCardsHtml([{ id: 9, cultivar_name: 'Anthurium papillilaminum', nickname: 'Ralph Lynam', seed_mark: 'S2', user_id: 'u', activity_at: '' },
    { id: 10, cultivar_name: "Anthurium 'Galaxy'", nickname: null, seed_mark: 'self', user_id: 'u', activity_at: '' }], '');
  assert.ok(h.includes('<span class="pl-card__way">S2</span>'), h);   // a line under the name (12-27)
  assert.ok(h.includes('Galaxy&#39;</span>') && h.includes('<span class="pl-card__way">self</span>'), h);
});
