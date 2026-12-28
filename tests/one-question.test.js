// 12-27 (owner): 株を追加 asks for the name and the photos; 「この株は？」 comes once, on the page just made. A Clone is not
// 「the original」, a 実生 says so, and an unanswered plant is neither. Plus the three finds of the first-post walk-through.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const rd = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const P = rd('wireframe/js/plants.js'), F = rd('wireframe/js/forms.js'), A = rd('wireframe/js/app-core.js'), AR = rd('wireframe/js/archive.js'), C = rd('wireframe/css/ao-new.css');
function load(lang) {
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement() { return {}; }, addEventListener() {}, body: {} };
  const win = { currentLang: lang || 'ja' };
  const cultivarData = { "Anthurium 'Ace of Spades'": { _type: 'clone', _tags: ['parentage:unknown'] }, "Anthurium 'Red Crystallinum'": { _type: 'hybrid', _tags: [] }, 'Anthurium crystallinum': { _type: 'species' } };
  vm.runInContext(P, vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, cultivarData, currentLang: lang || 'ja', CustomEvent: function () {}, setTimeout, clearTimeout }));
  return win.aoPlants;
}
test('what is written about a plant is a line under its name, never part of it (owner 12-27, B)', () => {
  const p = load(), ace = "Anthurium 'Ace of Spades'";
  assert.strictEqual(p._wayText({ propagation: 'seed', seed_mark: 'self' }), '実生・self');
  assert.strictEqual(p._wayText({ propagation: 'seed', seed_mark: 'self・Tezula × RA10' }), '実生・self・Tezula × RA10');
  assert.strictEqual(p._wayText({ propagation: 'clone', seed_mark: 'SKG' }), 'Clone・SKG');
  assert.strictEqual(p._wayText({ propagation: 'seed' }), '実生');
  assert.strictEqual(p._wayText({ propagation: null }), '', 'not answered: nothing is said');
  assert.strictEqual(load('en')._wayText({ propagation: 'seed', seed_mark: 'self・Lot A' }), 'Seedling · self · Lot A');
  assert.strictEqual(p._fullName({ cultivar_name: ace, propagation: 'seed', seed_mark: 'self' }), ace + '（実生・self）');
  assert.strictEqual(p._fullName({ cultivar_name: ace, propagation: 'clone' }), ace);
  assert.strictEqual(p._nickMark({ cultivar_name: 'Anthurium crystallinum', nickname: 'RA10', propagation: 'seed' }), "'RA10'・実生".replace(/'/g, "'"));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._splitWay('SELF・x'))), { q: 'self', t: 'x' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._splitWay('selfish'))), { q: '', t: 'selfish' });
  // 「'Red Crystallinum' NSE」: a seller's letters are not 実生 (owner 12-27)
  for (const m of ['self', 'S2', 'F2 #3', 'sib', 'self Lot A', "'Tezula' × 'RA10'"]) assert.ok(p._seedyMark(m), m);
  for (const m of ['NSE', 'SKG', 'Lot A', 'Silver', 'selfish', '', null]) assert.ok(!p._seedyMark(m), String(m));
  assert.strictEqual(p._wayText({ propagation: null, seed_mark: 'NSE' }), 'NSE', 'わからない keeps the word');
  // a parent written into a cross keeps its self / S2 / F3; the free words do not go in
  assert.strictEqual(p._crossMark({ propagation: 'seed', seed_mark: 'self・Lot A' }), 'self');
  assert.strictEqual(p._crossMark({ propagation: 'seed', seed_mark: 'F3' }), 'F3');
  assert.strictEqual(p._crossMark({ propagation: 'clone', seed_mark: 'SKG' }), '');
  assert.ok(P.includes('<p class="pl-way">') && P.includes('pl-card__way') && P.includes('way: p.seed_mark ? wayText(p)'), 'the page, the lists and the shared picture');
});
test('Clone is an answer for a name in quotes, and for a 原種 only with its 個体名', () => {
  const p = load();
  assert.ok(p._cloneOk('always', '') && p._cloneOk('nick', 'RA10') && !p._cloneOk('nick', ''));
});
test('a photo in the 図鑑 is called 実生, never オリジナル由来, from the answer', () => {
  assert.ok(!/specimen_kind: 'original'/.test(P) && !/\? 'original'/.test(P));
  assert.ok(/update\(\{ specimen_kind: null \}\)\.in\('id', ids\)\.eq\('specimen_kind', 'f_seedling'\)/.test(P), 'a mark set by the team stays');
});
test('the question comes before the photos\' parts, and × or わからない lets the parts come', () => {
  assert.ok(P.includes('(kabuAskHtml(p) || partAskHtml(p, true))'));
  assert.ok(P.includes("if (a === 'ask-off' && $('pl-kabu')) { kabuDone(p); return; }"));
  assert.ok(!P.includes('買ったお店'), 'the shop goes in ルーツ, not under the name (12-27)');
  assert.ok(P.includes('オリジナルの株でなくても選べます'));
  // one place to type (owner 12-27 「入口が多くならない？」): the card has buttons only, 編集 has the field
  const ask = P.slice(P.indexOf('function kabuAskHtml'), P.indexOf('function kabuSave'));
  assert.ok(!/<input/.test(ask) && !ask.includes('wayFields') && ask.includes('kabu-way'));
  // where one of your plants is chosen, its line is there with or without a 個体名 (owner 12-28)
  assert.ok(P.includes("function plantRowTitle(p) { return nickMark(p) || L('個体名なし', 'No plant name'); }"));
  // 「株を追加」 comes first in 「どの株に入れますか」, with the place for its 個体名 and 「この株は？」 right under it (owner 12-28)
  assert.ok(/var rows = \[row\('new'[^\n]+id="pl-new-slot"[^\n]+\];\s+plants\.forEach/.test(P));
  assert.ok(/var rows = newSlot\(\) \|\| \$\('preg-tag-rows'\)/.test(P) && /var hem = newSlot\(\) \|\| \$\('preg-tag-hem'\)/.test(P));
  assert.ok(/function parkPick\(\) \{\s+nickHome\(\);/.test(P), 'what was typed is taken out before the list is written again');
  assert.equal(P.split("select('id,nickname,propagation,seed_mark,").length - 1, 2);
  // the form: buttons only, in sight, and not there when the name typed says 実生 (owner 12-27 「selfなどなら表示しない。分からない時は表示する」)
  const row = P.slice(P.indexOf('function drawKabuRow'), P.indexOf('// the 名札 (plant-register.js drawChip)'));
  assert.ok(row.includes('|| _pick.kabuTyped) { if (box) box.remove(); return; }') && !/<input|details/.test(row) && row.includes('KABU_Q()'));
  assert.ok(!P.includes("'pl-mark'") && (P.match(/wayFields\(/g) || []).length === 2, 'its definition and 編集');
});
test('the short form: optional fields are folded, 見せる相手 and the photo\'s 図鑑 tick are not; a wrong field opens the rest', () => {
  const css = C.slice(C.indexOf('/* 12-27 (owner 「項目が増えて離脱が増える」)'));
  assert.ok(!/is-brief[^{]*photo-sheet__tune/.test(css), '位置と大きさ is not an optional field (owner 12-27)');
  assert.ok(!/is-brief[^{]*\.ph-part[ ,{]/.test(css) && !/is-brief \.ph-pin\.is-one[,{ ]*\{ display: none/.test(css), '部位 is asked from the start (owner 12-27)');
  assert.ok(!/is-brief[^{]*#pl-indiv/.test(css), '個体名 of a 原種 is in sight from the start (owner 12-27)');
  for (const id of ['#pl-roots', '#pl-lin', '#pl-quick-origin', '#photo-sheet-ig-row', '.photo-sheet__meta']) assert.ok(css.includes(id), id);
  assert.ok(!/is-brief[^{]*\.pl-pub/.test(css) && !/is-brief[^{]*#pl-quick[ ,)]/.test(css) && !/is-brief[^{]*own-row/.test(css));
  assert.ok(F.includes('detailBtn(dlg, on && !_edit);') && F.includes('setDetail(false);'), 'closed each time it opens; 編集 has every field');
  assert.ok(P.includes('window.aoPhotoSheet.detail(true);'));
});
test('the link from an in-app browser keeps the name chosen; LINE is asked for the phone\'s own browser', () => {
  const src = A.slice(A.indexOf('  function resumeUrl(intent) {'), A.indexOf('  window.resumeLoginIntentPublic'));
  const f = vm.runInNewContext('(function(){' + src + ';return resumeUrl})()', { window: { location: { href: 'https://x.test/anthurium/a/?openExternalBrowser=1' } }, URL });
  assert.strictEqual(f({ a: 'plant-add', name: "Anthurium 'Ace of Spades'" }), 'https://x.test/anthurium/a/?do=plant&k=Anthurium+%27Ace+of+Spades%27');
  assert.strictEqual(f({ a: 'plant-add', seed: true }), 'https://x.test/anthurium/a/?do=plant&seed=1');
  assert.strictEqual(f({ a: 'photo', k: 'Anthurium regale' }), 'https://x.test/anthurium/a/?do=photo&k=Anthurium+regale');
  assert.ok(A.includes("lu.searchParams.set('openExternalBrowser', '1')"));
  assert.ok(AR.includes("{ a: 'plant-add', name: k, seed: seed"));
});
test('「あとで」 on the name with something waiting says how to go on', () => {
  assert.ok(/if \(after\) showToast\(en \? 'Choose a name to go on/.test(A) && A.includes("'名前を決める', fn: function () { aoNameSheet(after); }"));
});
