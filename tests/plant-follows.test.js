// 12-19 フォロー と 「フォロー中の人の株」 (js/plants.js + SQL 20261219900000_plant_follows.sql): nothing for anyone but
// the admin's new look, the feed's words, and the SQL's privacy shape (the scenarios themselves run against Postgres
// in tests/sql/plant-follows-run.sh).
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe', 'js', 'plants.js'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261219900000_plant_follows.sql'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'wireframe', 'css', 'ao-new.css'), 'utf8');

function load(user, lang) {
  const calls = [];
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, remove() { calls.push('remove'); }, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, insertBefore() {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, dataset: {}, parentNode: null });
  const document = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return { forEach() {} }; }, createElement: el, addEventListener() {}, body: { contains() { return true; }, appendChild() {} } };
  const sbProxy = new Proxy({}, { get(_, k) { calls.push('sb.' + String(k)); return () => sbProxy; } });
  const win = { _supabaseClient: sbProxy, _currentUser: user, currentLang: lang || 'ja' };
  const ctx = vm.createContext({ window: win, document, console, Promise, Date, String, Math, Object, Array, CustomEvent: function () {}, setTimeout, clearTimeout });
  vm.runInContext(SRC, ctx);
  return { p: win.aoPlants, calls };
}

for (const [label, user] of [['logged out', null], ['a member', { id: 'u1', app_metadata: {} }], ['the admin in the old look', { id: 'a', app_metadata: { role: 'admin' } }]]) {
  test('no follow calls for ' + label, () => {
    const { p, calls } = load(user);
    p.drawProfileSection('u1');
    p.drawFeedSection();
    p.drawMineSection();
    assert.deepStrictEqual(calls.filter(c => /sb\.(rpc|from)/.test(c)), []);
  });
}

test('the feed says what happened, in both languages', () => {
  const ja = load(null).p, en = load(null, 'en').p;
  assert.strictEqual(ja._feedActText({ kind: 'new' }), '株を追加');
  assert.strictEqual(ja._feedActText({ kind: 'photo', new_photos: 3 }), '写真を 3 枚追加');
  assert.strictEqual(ja._feedActText({ kind: 'photo', new_photos: null }), '写真を 1 枚追加');
  assert.strictEqual(ja._feedActText({ kind: 'event', event_kind: 'flower' }), '開花を記録');
  assert.strictEqual(en._feedActText({ kind: 'photo', new_photos: 1 }), 'Added 1 photo');
  assert.strictEqual(en._feedActText({ kind: 'event', event_kind: 'repot' }), 'Repotted');
  const ago = m => new Date(Date.now() - m * 60000).toISOString();
  assert.strictEqual(ja._agoText(ago(0)), 'たった今');
  assert.strictEqual(ja._agoText(ago(40)), '40 分前');
  assert.strictEqual(ja._agoText(ago(60 * 5)), '5 時間前');
  assert.strictEqual(ja._agoText(ago(60 * 24 * 3)), '3 日前');
  assert.match(ja._agoText(ago(60 * 24 * 30)), /^\d{4}\.\d{1,2}\.\d{1,2}$/);
  assert.strictEqual(ja._agoText('x'), '');
});

test('the follow parts: no inline handlers, a hidden button stays hidden, taps of 44px', () => {
  const block = SRC.slice(SRC.indexOf('フォロー と 「フォロー中の人の株」'), SRC.indexOf('5. 図鑑に載せた写真から選ぶ'));
  assert.ok(block.length > 2000);
  assert.ok(!/\son[a-z]+=["']/.test(block), 'no onclick= in markup');
  assert.ok(block.includes("c.rpc('get_follow'") && block.includes("c.rpc('follow_feed'") && block.includes("c.rpc('list_following'") && block.includes("c.rpc('list_followers'"));
  assert.ok((block.match(/noteMissing\(r\.error\)/g) || []).length >= 4, 'a missing function or table is noted, not shown');
  assert.ok(CSS.includes('.pl-follow[hidden] { display: none; }'));
  for (const sel of ['.pl-follow {', '.pl-follow-stat {', '.pl-fl-who {']) {
    const at = CSS.indexOf('html.ao-new ' + sel);
    assert.ok(at !== -1, sel);
    assert.ok(CSS.slice(at, CSS.indexOf('}', at)).includes('min-height: var(--ao-tap)'), sel + ' 44px');
  }
});

test('SQL: who sees whom stays private', () => {
  // the browser writes only the person followed; never the follower, the time, or an update
  assert.match(SQL, /grant insert \(followee_id\) on public\.follows to authenticated;/);
  assert.ok(!/grant[^;]*update[^;]*on public\.follows/.test(SQL));
  // a row is read only by its follower
  assert.match(SQL, /for select to authenticated\s+using \(follower_id = auth\.uid\(\)\);/);
  // the follower count goes only to the person themselves
  const gf = SQL.slice(SQL.indexOf('create or replace function public.get_follow'), SQL.indexOf('create or replace function public.list_following'));
  const selfPart = gf.slice(gf.indexOf('if p_user = v_me then'), gf.indexOf('end if;', gf.indexOf('if p_user = v_me then')));
  assert.ok(selfPart.includes('follower_count'));
  assert.strictEqual((gf.match(/follower_count/g) || []).length, 1);
  // the feed: public, still grown, the trial gate
  const feed = SQL.slice(SQL.indexOf('create or replace function public.follow_feed'));
  assert.ok(feed.includes("pl.visibility = 'public'") && feed.includes("pl.status <> 'gone'") && feed.includes('public.plants_open() or public.is_admin()'));
  // limits, 利用停止, safe to run twice
  assert.ok(SQL.includes("hint = 'follow_rate'") && SQL.includes("hint = 'follow_limit'") && SQL.includes('block_suspended_writer'));
  assert.ok(SQL.includes('create table if not exists public.follows') && SQL.includes('drop policy if exists') && SQL.includes('drop trigger if exists'));
});

test('フォロワー: the list is for oneself only, and the page says the name is shown (owner 12-27)', () => {
  const q = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261227220000_list_followers.sql'), 'utf8');
  assert.ok(/list_followers\(p_limit int default 200\)/.test(q), 'it takes no person: always auth.uid()');
  assert.ok(q.includes('where f.followee_id = v_me and f.created_at >= v_from') && q.includes("'unnamed'"));
  assert.match(q, /revoke all on function public\.list_followers\(int\) from public, anon;/);
  assert.ok(!/create policy|grant select/i.test(q), 'the table keeps its own rule');
  assert.ok(!SRC.includes('相手に知らせは届きません'), 'the old promise is gone');
  assert.ok(SRC.includes('相手のフォロワーの一覧に、あなたの名前が出ます'));
});
