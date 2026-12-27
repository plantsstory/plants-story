// 12-25 「全部して」 (docs/design-rules.md 8): the search screen, notices on one another, the photo out of its place,
// the strip of sections, sheets pulled down.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const A = read('wireframe/js/archive.js'), C = read('wireframe/js/app-core.js'), M = read('wireframe/js/moves.js'), F = read('wireframe/js/find.js');
const cut = (src, name) => { const at = src.indexOf('function ' + name + '('); const end = src.indexOf('\n' + src.slice(src.lastIndexOf('\n', at) + 1, at) + '}', at); return src.slice(at, end + 1 + (at - src.lastIndexOf('\n', at))); };

test('both files load after archive.js and are kept for offline use', () => {
  const h = read('wireframe/index.html'), sw = read('wireframe/sw.js');
  const at = f => h.indexOf('src="js/' + f + '.js?v=');
  assert.ok(at('archive') > 0 && at('archive') < at('find') && at('find') < at('moves') && at('moves') < at('plants'));
  for (const f of ['find', 'moves']) assert.ok(sw.includes("'./js/" + f + ".js?v=' + ASSET_VERSION"));
});

test('search: names come by window.aoFind; private names and unfinished loading never show as results', () => {
  const at = A.indexOf('window.aoFind = function'), fn = A.slice(at, A.indexOf('window.aoFindReady', at));
  assert.ok(/if \(!window\._dataFullyLoaded\) return null;/.test(fn));
  assert.ok(/var ix = searchIndex\(\)/.test(fn));   // searchIndex takes only shown, finished entries
  assert.ok(/if \(!e \|\| e\._isPrivate\) return null;/.test(cut(A, 'recentShown')));
  // what is typed is escaped before it is drawn
  assert.ok(F.includes("esc(L('「' + q + '」をすべて検索'") && F.includes("esc(L('「' + q + '」に合う名前が見つかりません。'"));
  assert.ok(!/wireSuggest|suggestRows/.test(A));
});

test('notices: the newest in front, one that waits keeps its time', () => {
  const mk = (n, err) => ({ n, style: {}, attrs: {}, classList: { contains: c => c === 'toast-error' && !!err }, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, offsetWidth: 100, offsetHeight: 48, _left: 3500, _close() {} });
  const kids = [mk('a'), mk('b', true), mk('c')];
  const box = { children: kids, style: { setProperty() {} }, addEventListener() {} };
  const timers = [];
  const ctx = { window: {}, setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, clearTimeout() {}, Date: { now: () => 1000 } };
  vm.runInNewContext(cut(C, 'toastStack') + '; this.f = toastStack;', ctx);
  ctx.f(box).lay();
  assert.deepStrictEqual(kids.map(k => k.attrs['data-depth']), [2, 1, 0]);
  assert.deepStrictEqual(kids.map(k => k.inert), [true, true, false]);
  assert.deepStrictEqual(timers, [3500]);
  kids[2]._gone = true; box._stack.lay();
  assert.deepStrictEqual([kids[1].attrs['data-depth'], kids[0].attrs['data-depth']], [0, 1]);
  assert.strictEqual(timers.length, 2);
});

test('photo: the picture inside its box, whole or cropped', () => {
  const ctx = {}; vm.runInNewContext(cut(M, 'painted') + '; this.f = painted;', ctx);
  const box = { left: 10, top: 20, width: 300, height: 400 };
  assert.deepStrictEqual({ ...ctx.f(box, 600, 600, false) }, { x: 10, y: 70, w: 300, h: 300 });
  assert.deepStrictEqual({ ...ctx.f(box, 600, 600, true) }, { x: -40, y: 20, w: 400, h: 400 });
});

test('sheets: one that fills the screen is never pulled away, and nothing moves by itself with reduced motion', () => {
  assert.ok(M.includes("'dialog.sheet-dialog[open]:not(.sheet-dialog--full)'"));
  assert.ok(M.includes("closest('input, textarea, select, [contenteditable], .framer, .avatar-crop__stage')"));
  assert.ok(/if \(still\(\) \|\| !big \|\| !small/.test(M));
});

const FIND = (() => { const i = A.indexOf('  window.aoFind = function (q) {'); return A.slice(A.indexOf('  function ownKeys(d) {'), A.indexOf('\n  };', i) + 5); })();

test('search: a name typed a letter wrong offers the near ones, and only when nothing matches (12-25)', () => {
  const all = [['species', 'crystallinum'], ['species', 'clarinervium'], ['species', 'warocqueanum'], ['species', 'luxurians'], ['species', 'regale'], ['clone', "'Red Crystallinum'"], ['seedling', 'crystalinum']]
    .map(([type, n]) => ({ type, displayName: n, shownName: n, fullName: n }));
  const w = { _dataFullyLoaded: true, cultivarData: { crystallinum: { _aliases: ['クリスタリナム'] }, warocqueanum: { _aliases: ['ワロクアナム', 'クイーンアンスリウム'] } } };
  const ctx = { window: w, lang: () => 'ja', findPlant: (d, a) => d.fullName + (a ? '=' + a : ''), findExtra: x => x.label,
    searchIndex: () => ({ all, people: [{ label: 'Croat', keys: ['croat'] }], places: [{ label: 'コロンビア', keys: ['colombia', 'コロンビア'] }] }) };
  vm.runInNewContext(cut(C, 'foldName') + cut(C, 'editDistance') + '; var fold = foldName;' + FIND, ctx);
  const near = q => [...w.aoFind(q).near];
  assert.strictEqual(near('cristallinum')[0], 'crystallinum');
  assert.ok(!near('crystalinun').includes('crystalinum'), 'a seedling is never offered');
  assert.deepStrictEqual(near('warocqueanam'), ['warocqueanum']);
  assert.deepStrictEqual(near('Anthurium regalle'), ['regale']);
  assert.deepStrictEqual(near('クリスタリナス'), ['crystallinum=クリスタリナム']);
  assert.deepStrictEqual(near('columbia'), ['コロンビア']);
  assert.deepStrictEqual(near('cristal'), ['crystallinum'], 'still being typed');
  assert.deepStrictEqual(near('crystal'), [], 'names match, so none are guessed');
  for (const q of ['zzzzzz', 'reg', 'rxg', 'monkey', 'philippines']) assert.deepStrictEqual(near(q), [], q);
  // find.js shows them under もしかして
  assert.ok(F.includes("group(L('もしかして', 'Did you mean'), near)"));
});

test('出来事を追加: every way out asks first when something is written (12-25)', () => {
  const P = read('wireframe/js/plants.js');
  const el = () => { const cls = new Set(); return { value: '', hidden: false, focus() {}, classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c), remove: c => cls.delete(c), contains: c => cls.has(c) } }; };
  const open = (cur) => {
    const ids = {}, $ = id => ids[id] || (ids[id] = el());
    const d = Object.assign(el(), { open: false, showModal() { this.open = true; }, close() { this.open = false; }, querySelector: () => el(), querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, right: 100, top: 50, bottom: 200 }) });
    Object.defineProperty(d, 'innerHTML', { set(h) { d.html = h; const v = id => (h.match(new RegExp('id="' + id + '"[^>]*value="([^"]*)"')) || [])[1]; $('plant-ev-note').value = v('plant-ev-note'); $('plant-ev-date').value = v('plant-ev-date'); $('plant-ev-ask').hidden = true; } });
    const ctx = { $, L: ja => ja, esc: s => String(s), sci: s => s, nickMark: () => '', nickOwn: () => '', EV_KINDS: [{ v: 'repot', ja: '植え替え', ph: ['', ''] }], evKindOf: () => null, evReady: () => true,
      evList: () => cur ? [cur] : [], evSheetEl: () => d, todayIso: () => '2026-12-25' };
    vm.runInNewContext(cut(P, 'openEventSheet') + '; this.f = openEventSheet;', ctx);
    ctx.f({ id: 1, mine: true, cultivar_name: 'x' }, cur ? cur.id : null);
    const press = a => d.onclick({ target: { closest: s => s === '[data-ev]' ? { getAttribute: () => a } : null } });
    return { d, note: $('plant-ev-note'), ask: $('plant-ev-ask'), press, outside: y => d.onclick({ target: d, clientX: 10, clientY: y }) };
  };
  // nothing written: closes at once
  let s = open(); s.press('close'); assert.ok(!s.d.open); assert.strictEqual(s.d._aoHold(), false);
  s = open(); s.outside(10); assert.ok(!s.d.open);
  // written: asks, 続ける keeps it, 閉じる closes it
  s = open(); s.note.value = '新しい鉢へ';
  s.outside(100); assert.ok(s.d.open && s.ask.hidden, 'its own blank edge is not outside');
  s.outside(10); assert.ok(s.d.open && !s.ask.hidden && s.d.classList.contains('is-asking'));
  s.press('ask-no'); assert.ok(s.d.open && s.ask.hidden && !s.d.classList.contains('is-asking'));
  s.press('close'); assert.ok(s.d.open && !s.ask.hidden);
  s.note.oninput(); assert.ok(s.ask.hidden, 'writing on puts the question away');
  let stopped = 0; s.d.oncancel({ target: s.d, preventDefault() { stopped++; } }); assert.strictEqual(stopped, 1);
  s.press('ask-yes'); assert.ok(!s.d.open);
  // an event being corrected: unchanged closes, changed asks
  const cur = { id: 5, kind: 'repot', on_date: '2026-12-01', note: 'メモ' };
  s = open(cur); s.press('close'); assert.ok(!s.d.open);
  s = open(cur); s.note.value = ''; s.press('close'); assert.ok(s.d.open && !s.ask.hidden && s.d.html.includes('変えた内容を保存せずに閉じますか'));
  // the pull downwards and Back ask through the same function
  assert.ok(M.includes('if (away && s._aoHold && s._aoHold()) away = false;'));
  assert.ok(cut(C, 'aoCloseSheetOnBack').includes('if (open._aoHold && open._aoHold()) return true;'));
});

test('search: one letter offers only names that begin with it, and a half-typed genus is not "nothing found" (12-25)', () => {
  const A = read('wireframe/js/archive.js');
  const all = ['crystallinum', "'Red Crystallinum'", 'Anthurium sp. "Peru"', 'aff. besseae', 'clarinervium'].map(n => ({ type: 'x', displayName: n, shownName: n, fullName: n }));
  const w = { _dataFullyLoaded: true, cultivarData: { clarinervium: { _aliases: ['クラリネルビウム'] } } };
  const ctx = { window: w, lang: () => 'ja', findPlant: (d, a) => d.fullName + (a ? '=' + a : ''), findExtra: x => x.n,
    searchIndex: () => ({ all, people: [{ n: 'Croat', keys: ['croat'] }], places: [] }) };
  vm.runInNewContext(cut(C, 'foldName') + '; var fold = foldName;' + FIND, ctx);
  const names = q => [...w.aoFind(q).plants];
  assert.deepStrictEqual(names('c'), ['clarinervium', 'crystallinum']);
  assert.deepStrictEqual([...w.aoFind('c').people], []);
  assert.deepStrictEqual([...w.aoFind('cr').people], ['Croat']);
  assert.deepStrictEqual(names('cr'), ['crystallinum', "'Red Crystallinum'"]);
  assert.deepStrictEqual(names('ク'), ['clarinervium=クラリネルビウム']);
  assert.deepStrictEqual(names('p'), ['Anthurium sp. "Peru"']);
  assert.deepStrictEqual(names('b'), ['aff. besseae']);
  assert.deepStrictEqual(names('Anthurium c'), names('c'));
  for (const q of ['Anth', 'Anthurium', 'Anthurium ', 'アンスリ']) assert.ok(w.aoFind(q).genus, q);
  assert.ok(!w.aoFind('zz').genus);
});

test('photos on the page: a slanted finger scrolls the page, a clearly sideways one moves the photo (12-25)', () => {
  const ctx = {}; vm.runInNewContext(cut(C, 'swipeWay') + '; this.f = swipeWay;', ctx);
  assert.deepStrictEqual([[2, 3], [4, 10], [8, 10], [10, 10], [-9, 12], [12, 3], [-12, 5], [10, 8], [18, 13], [15, 14]].map(p => ctx.f(...p)),
    ['', 'page', 'page', 'page', 'page', 'side', 'side', '', 'side', 'page']);
  assert.ok(/gallery--snap \{ touch-action: pan-y;/.test(read('wireframe/css/archive.css')));
});
