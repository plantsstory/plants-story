// 12-19 個人の株ページ (js/plants.js). 12-21 opened to everyone (Yuta さん): a reader not logged in gets no plant
// tools (no plant choice in the photo sheet); a logged-in member and the admin do. The route and the version list
// know the page.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const SRC = fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8');

function load(user) {
  const calls = [];
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, remove() { calls.push('remove'); }, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, insertBefore() {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, dataset: {}, parentNode: null });
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement: el, addEventListener() {}, body: { contains() { return true; }, appendChild() {} } };
  const sbProxy = new Proxy({}, { get(_, k) { calls.push('sb.' + String(k)); return () => sbProxy; } });
  const win = { _supabaseClient: sbProxy, _currentUser: user, currentLang: 'ja' };
  const ctx = vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx);
  return { p: win.aoPlants, win, calls };
}

test('no plant tools for a reader not logged in', () => {
  const { p, win } = load(null);
  p.prepareSheet('Anthurium carlablackiae', [{}], null);
  assert.strictEqual(p.sheetChoice(), null);
  assert.strictEqual(win.aoPlantsOn(), false);
});

for (const [label, user] of [['a member', { id: 'u1', app_metadata: {} }], ['no app_metadata', { id: 'u2' }], ['the admin', { id: 'a', app_metadata: { role: 'admin' } }]]) {
  test('plant tools for ' + label + ' (12-21: everyone)', () => {
    const { win } = load(user);
    assert.strictEqual(win.aoPlantsOn(), true);
  });
}

test('month text and a missing table', () => {
  const { p } = load(null);
  assert.strictEqual(p._ymText('2025-06'), '2025年6月');
  assert.strictEqual(p._ymText('2025'), '2025年');
  assert.strictEqual(p._ymText('bad'), '');
  assert.strictEqual(p._isMissing({ code: 'PGRST205' }), true);
  assert.strictEqual(p._isMissing({ code: '42501' }), false);
});

test('route, script and offline list know the plant page', () => {
  const core = fs.readFileSync(path.join(W, 'js', 'app-core.js'), 'utf8');
  assert.ok(core.includes("if (first === 'plant')"));
  assert.ok(core.includes("return _basePath + 'plant/' + options.plantId + '/'"));
  assert.ok(/plantId: state\.plantId/.test(core));
  const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
  assert.ok(html.includes('<section id="page-plant" class="page"></section>'));
  // 12-21: on the page for everyone again, and kept ahead offline (plants-lazy.js is gone)
  assert.ok(/<script src="js\/plants\.js\?v=/.test(html));
  assert.ok(!/plants-lazy/.test(html));
  assert.ok(/<link rel="stylesheet" id="ao-new-css" href="css\/ao-new\.css\?v=/.test(html));
  const sw = fs.readFileSync(path.join(W, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./js/plants.js?v=' + ASSET_VERSION") && !sw.includes('plants-lazy'));
  assert.ok(!/\son[a-z]+="/i.test(SRC), 'no inline handlers (the page rules forbid them)');
});
