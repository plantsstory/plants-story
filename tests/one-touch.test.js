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

test('search: one letter offers only names that begin with it, and a half-typed genus is not "nothing found" (12-25)', () => {
  const A = read('wireframe/js/archive.js');
  const i = A.indexOf('  window.aoFind = function (q) {'), src = A.slice(i, A.indexOf('\n  };', i) + 5);
  const all = ['crystallinum', "'Red Crystallinum'", 'Anthurium sp. "Peru"', 'aff. besseae', 'clarinervium'].map(n => ({ type: 'x', displayName: n, shownName: n, fullName: n }));
  const w = { _dataFullyLoaded: true, cultivarData: { clarinervium: { _aliases: ['クラリネルビウム'] } } };
  const ctx = { window: w, lang: () => 'ja', findPlant: (d, a) => d.fullName + (a ? '=' + a : ''), findExtra: x => x.n,
    searchIndex: () => ({ all, people: [{ n: 'Croat', keys: ['croat'] }], places: [] }) };
  vm.runInNewContext(cut(C, 'foldName') + '; var fold = foldName;' + src, ctx);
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
  const ctx = {}; vm.runInNewContext(cut(A, 'swipeWay') + '; this.f = swipeWay;', ctx);
  assert.deepStrictEqual([[2, 3], [4, 10], [8, 10], [10, 10], [-9, 12], [12, 3], [-12, 5], [10, 8], [18, 13], [15, 14]].map(p => ctx.f(...p)),
    ['', 'page', 'page', 'page', 'page', 'side', 'side', '', 'side', 'page']);
  assert.ok(/gallery--snap \{ touch-action: pan-y;/.test(read('wireframe/css/archive.css')));
});
