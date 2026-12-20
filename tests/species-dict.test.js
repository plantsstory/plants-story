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

// what the new-name step does with an answer (plant-register.js dictAdvice)
function reg() {
  const w = { currentLang: 'ja' };
  const document = { getElementById() { return null; }, createElement() { return {}; }, addEventListener() {}, body: { appendChild() {} } };
  vm.runInContext(read('wireframe/js/plant-register.js'), vm.createContext({ window: w, document, console, Promise, Date, String, Math, Object, Array, JSON, setTimeout, clearTimeout }));
  return w.aoPlantRegister;
}
test('the new-name step: 原種 recommended, a synonym, a near miss, a hybrid, not in the list', () => {
  const r = reg(), A = q => JSON.parse(JSON.stringify(r._dictAdvice(D.lookup(IX, q))));
  assert.deepStrictEqual(A('pedatoradiatum'), { rec: 'species', name: 'pedatoradiatum', note: 'in' });
  assert.deepStrictEqual(A('acutifolium var herrerae'), { rec: 'species', name: 'acutifolium var. herrerae', note: 'in' }, 'written as the list writes it');
  assert.deepStrictEqual(A('olim'), { rec: 'species', name: 'olim', note: 'in' }, 'held: still a 原種');
  assert.deepStrictEqual(A('ambirubrum'), { rec: 'species', name: 'ambirubrum', note: 'in' }, 'IPNI new');
  assert.deepStrictEqual(A('angamarcanum'), { to: 'dolichostachyum', toName: 'Anthurium dolichostachyum' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r._dictAdvice({ kind: 'synonym', n: 'gloriosum', to: 'Philodendron gloriosum' }))), { to: '', toName: 'Philodendron gloriosum' }, 'now in another genus: said, not offered');
  assert.deepStrictEqual(A('crystalinum'), { suggest: ['crystallinum', 'crystallinus'], note: 'out' });
  assert.deepStrictEqual(A('× hero'), { rec: 'other', hybrid: 'hero', formula: 'A. crystallinum × A. veitchii' });
  assert.deepStrictEqual(A('moonlight'), { note: 'out' }, 'not in the list: said, not blocked');
  assert.deepStrictEqual(A('sp. Peru'), {}, 'sp. / aff. / cf.: nothing said');
  assert.deepStrictEqual(A('albanense'), {}, 'unplaced: nothing said');
  assert.strictEqual(r._dictAdvice(null), null, 'no dictionary');
  const R = read('wireframe/js/plant-register.js');
  for (const s of ["L('Kew の一覧にある原種名'", "L('Kew の一覧にない名前です'", "L('今の正しい名前は ' + sci(syn) + ' です'", "L('Kew の一覧では交配種です'", "L('これにする'", "'」のまま登録'"])
    assert.ok(R.includes(s), s);
  // a hybrid is a 交配種 written with ×, never a 原種 and never moved to 自分の実生 as a cross
  assert.ok(R.includes("if (adv && adv.hybrid) { _st.kind = ''; drawNew(); show('s3'); return; }"));
  assert.ok(R.includes("var d = hy ? { name: GENUS + ' × ' + hy } : shownAs(_st.newRaw, k);") && R.includes("if (hy && k === 'species') return;"));
  // GBIF only when the list could not be read
  assert.ok(R.includes("if (w && !exact && _dictState === 'failed') _st.gt = setTimeout"));
  assert.ok(R.includes("if (_dictState === 'ok') { go(null, dictAdvice(dictFind(q))); return; }"));
  // read when the sheet opens, with the build's ?v=, never kept ahead by the service worker
  assert.ok(R.includes("    dictLoad();\n"));
  assert.ok(R.includes("src.replace('plant-register.js', 'species-dict.js')"));
  const S = read('wireframe/js/species-dict.js');
  assert.ok(S.includes("new URL('../data/anthurium-species.json' + ver, me)"));
  assert.ok(!read('wireframe/sw.js').includes('anthurium-species') && !read('wireframe/sw.js').includes('species-dict'));
  assert.ok(!read('wireframe/index.html').includes('species-dict.js'), 'not loaded for every visitor');
  // the marked card's style, new look only
  const css = read('wireframe/css/ao-new.css');
  assert.ok(css.includes('html.ao-new .preg-kind.is-rec {') && css.includes('html.ao-new .preg-kind__note {'));
});

test('a 原種 name not in the Kew list: asked once, with sp. "…" offered (owner 12-20)', () => {
  const r = reg(), W = (raw, q) => r._spConfirmWord(raw, r._dictAdvice(D.lookup(IX, q || raw)));
  assert.strictEqual(W('moonglow'), 'moonglow');
  assert.strictEqual(W('crystalinum'), 'crystalinum', 'a near miss kept as typed is asked too');
  assert.strictEqual(W('pedatoradiatum'), '', 'in the list: no question');
  assert.strictEqual(W('acutifolium var. herrerae', 'acutifolium var herrerae'), '', 'infraspecific: no question');
  assert.strictEqual(W('ambirubrum'), '', 'IPNI new: no question');
  assert.strictEqual(W('olim'), '', 'held: no question');
  assert.strictEqual(W('angamarcanum'), '', 'a synonym: the notice came before, no second question');
  assert.strictEqual(W('hero'), '', 'a hybrid is not a 原種');
  assert.strictEqual(W('Moon Glow'), '', 'not a 原種 form at all');
  assert.strictEqual(r._spConfirmWord('moonglow', null), '', 'no dictionary: as before');
  const R = read('wireframe/js/plant-register.js');
  for (const s of ["</i> は原種名の一覧（Kew）にない名前です。原種として登録しますか？'", "L('原種として登録する'", "L('名前を直す'", "L('まだ発表されていない種なら sp. \"○○\" の形も使えます'", "L(sp + ' にする'"])
    assert.ok(R.includes(s), s);
  assert.ok(R.includes("if (k === 'species' && !sure && spConfirmWord()) { _st.spConfirm = true; drawNew(); show('s3'); return; }"));
  assert.ok(R.includes("if (t.closest('[data-preg-spyes]')) { chooseKind('species', true); return; }"));
  assert.ok(R.includes("_st.newRaw = 'sp. \"' + spw + '\"'; _st.adv = {}; chooseKind('species', true);"));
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
  assert.ok(h.includes("Ralph Lynam' S2</span>"), h);
  assert.ok(h.includes('Galaxy&#39; self</span>'), h);
});
