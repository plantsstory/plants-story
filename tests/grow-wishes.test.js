// 12-19 「育ててみたい」 (js/plants.js + SQL 20261219960000_grow_wishes.sql): nothing for anyone but the admin's new
// look, the parts' shape (no inline handlers, 44px taps, aria-pressed), and the SQL's privacy shape (the scenarios
// themselves run against Postgres in tests/sql/grow-wishes-run.sh).
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe', 'js', 'plants.js'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261219960000_grow_wishes.sql'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'wireframe', 'css', 'ao-new.css'), 'utf8');

function load(user) {
  const calls = [];
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, remove() {}, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, insertBefore() {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, dataset: {}, parentNode: null });
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement: el, addEventListener() {}, body: { contains() { return true; }, appendChild() {} } };
  const sbProxy = new Proxy({}, { get(_, k) { calls.push('sb.' + String(k)); return () => sbProxy; } });
  const win = { _supabaseClient: sbProxy, _currentUser: user, currentLang: 'ja' };
  const ctx = vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx);
  return { p: win.aoPlants, calls };
}

for (const [label, user] of [['logged out', null], ['a member', { id: 'u1', app_metadata: {} }], ['the admin in the old look', { id: 'a', app_metadata: { role: 'admin' } }]]) {
  test('no 育ててみたい calls for ' + label, () => {
    const { p, calls } = load(user);
    p.drawWishSection();
    p.drawMineSection();
    assert.deepStrictEqual(calls.filter(c => /sb\.(rpc|from)/.test(c)), []);
  });
}

test('the 育ててみたい parts: no inline handlers, quiet until the SQL is in, a toggle with aria-pressed, taps of 44px', () => {
  const block = SRC.slice(SRC.indexOf('「育ててみたい」 (12-19, roles'), SRC.indexOf('5. 図鑑に載せた写真から選ぶ'));
  assert.ok(block.length > 3000);
  assert.ok(!/\son[a-z]+=["']/.test(block), 'no onclick= in markup');
  assert.ok(block.includes("c.rpc('list_grow_wishes'") && block.includes("c.from('grow_wishes')"));
  assert.ok(block.includes("noteMissing(r.error) || r.error.code === '42703'"), 'a missing table, function or column is quiet');
  assert.ok(block.includes('aria-pressed="false" hidden>'), 'the button starts hidden and unpressed');
  assert.ok(block.includes("btn.setAttribute('aria-pressed', String(on))"));
  assert.ok(/L\('育ててみたい', 'Want to grow'\)/.test(block));
  // the list's names, owners and labels go through esc() / sci()
  assert.ok(block.includes('esc(owner)') && block.includes('sci(name)') && block.includes("esc(L(name + ' を「育ててみたい」から外す'"));
  // recording one's own plant takes the name off, at every place a plant is made
  assert.strictEqual((SRC.match(/wishAfterRecord\(/g) || []).length, 4, 'defined once, called at the 3 places a plant is made (the second sheet is gone, 12-21)');
  assert.ok(CSS.includes('html.ao-new .pl-wish[hidden] { display: none; }'));
  for (const sel of ['.pl-wish {', '.pl-wish-row__hit {', '.pl-wish-row__from {']) {
    const at = CSS.indexOf('html.ao-new ' + sel);
    assert.ok(at !== -1, sel);
    assert.ok(CSS.slice(at, CSS.indexOf('}', at)).includes('min-height: var(--ao-tap)'), sel + ' 44px');
  }
  const x = CSS.slice(CSS.indexOf('html.ao-new .pl-wish-row__x {'));
  assert.ok(x.slice(0, x.indexOf('}')).includes('width: var(--ao-tap); height: var(--ao-tap)'));
});

test('SQL: the list stays the person\'s own', () => {
  // the browser writes only the name and the plant; never the owner, the time, or an update
  assert.match(SQL, /grant insert \(cultivar_id, plant_id\) on public\.grow_wishes to authenticated;/);
  assert.ok(!/grant[^;]*update[^;]*on public\.grow_wishes/.test(SQL));
  assert.match(SQL, /for select to authenticated\s+using \(user_id = auth\.uid\(\)\);/);
  assert.match(SQL, /for delete to authenticated\s+using \(user_id = auth\.uid\(\)\);/);
  assert.match(SQL, /with check \(user_id = auth\.uid\(\) and \(public\.plants_open\(\) or public\.is_admin\(\)\)\);/);
  // no function answers about anyone else: the one list reads auth.uid()'s own rows, nothing is counted for others
  assert.strictEqual((SQL.match(/create or replace function/g) || []).length, 2);
  assert.ok(SQL.includes('where w.user_id = v_me'));
  assert.ok(!/count\(\*\)[^;]*cultivar_id\s*=/.test(SQL), 'no per-name counts');
  // another person's private seedling is never referenced; a plant only when someone else's and public
  assert.ok(SQL.includes("coalesce(c.is_private, false) = false or c.user_id = new.user_id"));
  assert.ok(SQL.includes("pl.user_id <> new.user_id") && SQL.includes("pl.visibility = 'public'"));
  // limits, 利用停止, safe to run twice
  assert.ok(SQL.includes('>= 500') && SQL.includes('>= 120'));
  assert.ok(SQL.includes('execute function public.block_suspended_writer()'));
  assert.ok(/create table if not exists/.test(SQL) && /drop policy if exists/.test(SQL) && /drop trigger if exists/.test(SQL));
  assert.ok(SQL.includes('revoke all on function public.list_grow_wishes(int) from public, anon;'));
});
