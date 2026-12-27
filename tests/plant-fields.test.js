// 12-21 one plant form (Yuta さん「株を追加と編集は同じフォーム」, js/plants.js): 入手日 / 播種日 as year + month, the
// 由来 block only for Clone / Hybrid names, the 播種 words for a plant the person sowed, and 編集 never sends 入手元.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const SRC = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');

function load(lang) {
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, remove() {}, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, insertBefore() {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, dataset: {}, parentNode: null });
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement: el, addEventListener() {}, body: { contains() { return true; }, appendChild() {} } };
  const win = { _supabaseClient: null, _currentUser: null, currentLang: lang || 'ja' };
  const ctx = vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx);
  return win.aoPlants;
}

test('入手日 / 播種日: year, or year and month; a month alone or a date ahead is refused', () => {
  const p = load();
  assert.strictEqual(p._ymOf('', '', 2026, 12), null);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('2024', '', 2026, 12))), { ym: '2024' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('2024', '05', 2026, 12))), { ym: '2024-05' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('', '05', 2026, 12))), { error: 'month_only' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('2026', '07', 2026, 6))), { error: 'future' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('2027', '', 2026, 6))), { error: 'future' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p._ymOf('2026', '06', 2026, 6))), { ym: '2026-06' }, 'this month is fine');
});

test('the 由来 block: Clone and Hybrid names and a new 交配種 name; never a 原種, 自分の実生, a private or seedling record', () => {
  const p = load();
  assert.strictEqual(p._originWanted({ entry: { _type: 'clone' } }), true);
  assert.strictEqual(p._originWanted({ entry: { _type: 'hybrid' } }), true);
  assert.strictEqual(p._originWanted({ entry: { _type: 'species' } }), false);
  assert.strictEqual(p._originWanted({ pending: { kind: 'other' } }), true);
  assert.strictEqual(p._originWanted({ pending: { kind: 'species' } }), false);
  assert.strictEqual(p._originWanted({ loose: true }), false);
  assert.strictEqual(p._originWanted({ entry: { _type: 'clone', _isPrivate: true } }), false);
  assert.strictEqual(p._originWanted({ entry: { _type: 'clone' }, isPrivate: true }), false);
  assert.strictEqual(p._originWanted({ entry: { _type: 'seedling' } }), false);
  assert.strictEqual(p._originWanted(null), false);
});

test('a plant the person sowed says 播種日 and 播種から…; any other plant 入手日 and 入手から…', () => {
  const p = load();
  const sown = { cultivar_id: null, propagation: 'seed' };
  assert.strictEqual(p._dateLabel(sown), '播種日');
  assert.strictEqual(p._dateLabel({ cultivar_id: 5, propagation: 'seed' }), '入手日');
  assert.strictEqual(p._dateLabel({ cultivar_id: null, propagation: null }), '入手日');
  assert.strictEqual(p._sinceText('2026-01', '2026-04-02', true), '播種から3か月');
  assert.strictEqual(p._sinceText('2026-01', '2026-04-02', false), '入手から3か月');
  assert.strictEqual(p._sinceText('2024-01', '2025-03-02', true), '播種から1年2か月');
  assert.strictEqual(p._sinceText('2026-05', '2026-04-02', true), '播種前');
  assert.strictEqual(p._sinceText('2026-04', '2026-04-02', true), '播種');
  assert.strictEqual(p._sinceText('2026', '2026-04-02', true), '', 'no month: nothing guessed');
  assert.strictEqual(load('en')._sinceText('2026-01', '2026-04-02', true), '3 months after sowing');
});

test('編集 never sends 入手元 (source, source_hidden); the mark only where the chips are', () => {
  const p = load();
  const row = p._editRow({ nick: 'No.1', fields: { acquired_ym: '2024-05', memo: 'from a friend', link_url: null }, prop: 'seed', vis: 'private', kabu: true, mark: 'S1', markOk: true, state: { st: 'growing', count: 2 } });
  assert.ok(!('source' in row) && !('source_hidden' in row));
  assert.strictEqual(row.acquired_ym, '2024-05');
  assert.strictEqual(row.memo, 'from a friend');
  assert.strictEqual(row.propagation, 'seed');
  assert.strictEqual(row.seed_mark, 'self');
  assert.strictEqual(row.count, 2);
  const clone = p._editRow({ fields: {}, prop: 'clone', vis: 'public', kabu: true, mark: 'SKG', markOk: true });
  assert.strictEqual(clone.seed_mark, 'SKG', 'a Clone keeps what its label says (owner 12-27)');
  const no = p._editRow({ fields: {}, prop: null, vis: 'public', kabu: true, mark: 'SKG', markOk: true });
  assert.strictEqual(no.seed_mark, 'SKG', 'わからない keeps the words too (owner 12-27)');
  const none = p._editRow({ fields: {}, prop: null, vis: 'public', kabu: false, mark: 'self', markOk: true });
  assert.ok(!('seed_mark' in none), 'no chips: the mark is left as it is');
  assert.ok(!('link_url' in none), 'no link field: the link is left as it is');
  assert.ok(!('source' in none) && !('source_hidden' in none));
});

test('the old fields and words are gone from the forms', () => {
  for (const gone of ['plant-sheet-source', 'plant-sheet-more', '写真を選ぶと、この名前であなたの株のページができます', '入手元は自分だけに表示する', '入手の記録を書く', '入手の記録を書きますか', '増え方を選ぶと、元の株や親株をつなげられます', '月がわからなければ年だけで大丈夫です', '入手したときの話など。あとから直せます'])
    assert.ok(!SRC.includes(gone), gone);
  assert.ok(SRC.includes("L('あなたの株のルーツ（任意）', 'Your plant\\'s roots (optional)')"));
  assert.ok(SRC.includes("plantFieldsHtml('pl-edit', {})"), '編集 uses the same block');
  assert.ok(SRC.includes("d.innerHTML = plantFieldsHtml('pl-quick'"), '＋投稿 uses the same block');
});

test('the 由来 block sends what the 図鑑 form sends (forms-post.js originPayload)', () => {
  const FP = fs.readFileSync(path.join(W, 'js', 'forms-post.js'), 'utf8');
  const block = FP.slice(FP.indexOf('  // --- origin payload'), FP.indexOf('  // --- end origin payload'));
  const originPayload = new Function(block + '\n; return originPayload;')();
  const o = originPayload({ body: '1990 年代にタイで', bodyGenerated: false, structured: { origin_type: 'clone', notes: '1990 年代にタイで', citation_links: [{ url: 'https://example.org/a' }] }, sources: ['https://example.org/a'] }, { id: 'u1', name: 'てすと' }, '2026-12-21');
  assert.deepStrictEqual(Object.keys(o).sort(), ['author', 'body', 'body_generated', 'source_type', 'sources', 'structured', 'trust', 'trustClass', 'votes']);
  assert.strictEqual(o.trust, 25);
  assert.strictEqual(o.trustClass, 'trust--low');
  assert.strictEqual(o.source_type, 'manual');
  assert.strictEqual(o.body_generated, false);
  assert.deepStrictEqual(o.sources, [{ icon: '\u{1F310}', text: 'https://example.org/a' }]);
  assert.deepStrictEqual(o.author, { isAI: false, name: 'てすと', user_id: 'u1', date: '2026-12-21' });
  assert.deepStrictEqual(o.votes, { agree: 0, disagree: 0 });
  // the 図鑑 form's handler goes through the same save
  assert.ok(FP.includes('window.aoSaveOrigin(cultivarName, { body: autoBody, bodyGenerated: aoBodyGenerated, structured: aoStructured, sources: originSources.slice() })'));
  // the plant form: only with text, only after the plant was written, the gates before
  assert.ok(SRC.includes("if (q.origin) saveOriginFor(job.choice.name, q.origin, r.data.id);"));
  assert.ok(SRC.includes("if (q.origin) saveOriginFor(d.cultivar_name, q.origin, d.plant_id);"));
  assert.ok(SRC.includes("if (window.aoNameGate && window.aoNameGate()) return false;"));
  assert.ok(SRC.includes("rateLimit('add_origin', 15000)"));
});

test('5a: 親株・元の株 in the add form, linked after the plant is made', () => {
  // the edit sheet's slot and picker, the add form's own list of links; 元の株 keeps to the name being added
  assert.ok(SRC.includes('function linSlotHtml(role, lin) {\n    var x = (lin || _form.lin)[role];'));
  assert.ok(SRC.includes("selfCid = f.plant ? f.plant.cultivar_id : (ctx && ctx.cultivarId != null ? ctx.cultivarId : null)"));
  assert.ok(SRC.includes("openLinkPicker(lp.getAttribute('data-lin-pick'), { lin: _pick.lin, name: _pick.name, cultivarId: _pick.cultivarId, done: drawAddLin })"));
  // after the fields, before 見せる相手 (as in 編集)
  assert.ok(SRC.includes("var r = $('pl-roots'); if (!r || !r.parentNode) return;"));
  assert.ok(SRC.includes('r.parentNode.insertBefore(box, r.nextSibling);'));
  // set_plant_links once the plant is there (both ways of making it), with 元の株
  assert.ok(SRC.includes("if (q.links) linkSeedParents(r.data.id, q.links);"));
  assert.ok(SRC.includes("if (q.links) linkSeedParents(d.plant_id, q.links);"));
  assert.ok(SRC.includes("p_from: par.from || null, p_mother: par.mother || null, p_father: par.father || null"));
});

test('step 5: one sheet — 編集 opens the 株を追加 sheet; #plant-sheet is gone', () => {
  const FO = fs.readFileSync(path.join(W, 'js', 'forms.js'), 'utf8');
  const PR = fs.readFileSync(path.join(W, 'js', 'plant-register.js'), 'utf8');
  const AC = fs.readFileSync(path.join(W, 'js', 'app-core.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(W, 'css', 'ao-new.css'), 'utf8');
  // no second sheet anywhere
  for (const [n, t] of [['plants.js', SRC], ['forms.js', FO], ['app-core.js', AC], ['ao-new.css', CSS]]) {
    assert.ok(!/#plant-sheet\b|'plant-sheet'|plant-sheet-/.test(t), n + ' still names #plant-sheet');
  }
  for (const gone of ['function sheetEl(', 'function openPlantSheet(', 'function backFromSheet(', 'function draftOf(']) assert.ok(!SRC.includes(gone), gone);
  // the plant page's 編集 goes through plant-register.js into the same sheet, the 名札 without 変える
  assert.ok(SRC.includes("if (a === 'edit') { openEdit(p); return; }"));
  assert.ok(SRC.includes('window.aoPlantRegister.open({ edit: p });'));
  assert.ok(PR.includes("if (o.edit) { openEdit(o.edit); return; }"));
  assert.ok(PR.includes("window.openPhotoSheet('', [], { register: true, edit: true });"));
  assert.ok(PR.includes("(t.edit ? '' : '<button type=\"button\" class=\"preg-link preg-chip__change\""));
  // forms.js: the same form, its button 保存する; no photo needed; the photos added go after the plant is saved
  assert.ok(FO.includes("_edit = !!(reg && opts && opts.edit)"));
  assert.ok(FO.includes("if (_compose && _edit) { sendEdit(); return; }"));
  assert.ok(FO.includes("window.aoPlants.saveEdit(photos)"));
  assert.ok(SRC.includes('sendToPlant(f.plant.id, job, false);'));
  // Back: 「続ける」 opens the same sheet again with what was typed
  assert.ok(AC.includes('window.aoPhotoSheet.editing()') && AC.includes('window.aoReopenPlantSheet'));
  assert.ok(SRC.includes('window.aoReopenPlantSheet = function () { if (_form && window.aoReopenPhotoSheet) window.aoReopenPhotoSheet(); };'));
  // the old look: a new plant is made at once (no second form)
  assert.ok(SRC.includes("if (job.choice.value === 'new') { job.choice = Object.assign({}, job.choice, { quick: { nickname: '', vis: 'public', prop: null } }); quickCreate(job); return; }"));
  // 「下に続きます ↓」 on the one sheet
  assert.ok(SRC.includes("var IDS = ['photo-sheet'];"));
});
