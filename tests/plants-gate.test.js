// 12-19 個人の株ページ (js/plants.js): during the trial nobody but the admin account gets anything new — no calls to
// the database, no plant choice in the photo sheet — and the route and the version list know the page.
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

for (const [label, user] of [['logged out', null], ['a member', { id: 'u1', app_metadata: {} }], ['no app_metadata', { id: 'u2' }]]) {
  test('nothing for ' + label, () => {
    const { p, win, calls } = load(user);
    p.prepareSheet('Anthurium carlablackiae', [{}], null);
    p.drawEntrySection('Anthurium carlablackiae');
    p.drawProfileSection('u1');
    assert.strictEqual(p.sheetChoice(), null);
    assert.strictEqual(win.aoPlantsOn(), false);
    assert.deepStrictEqual(calls.filter(c => c.startsWith('sb.')), []);
  });
}

test('the admin account is the one let in', () => {
  const { win } = load({ id: 'a', app_metadata: { role: 'admin' } });
  assert.strictEqual(win.aoPlantsOn(), true);
});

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
  // 12-19: plants.js comes through js/plants-lazy.js for the admin account only (not on the page, not kept ahead)
  assert.ok(!/<script src="js\/plants\.js/.test(html));
  assert.ok(/<script src="js\/plants-lazy\.js\?v=/.test(html));
  const sw = fs.readFileSync(path.join(W, 'sw.js'), 'utf8');
  assert.ok(!sw.includes("'./js/plants.js?v=' + ASSET_VERSION") && sw.includes("'./js/plants-lazy.js?v=' + ASSET_VERSION"));
  assert.ok(!/\son[a-z]+="/i.test(SRC), 'no inline handlers (the page rules forbid them)');
});
