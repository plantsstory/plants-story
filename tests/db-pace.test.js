// 12-26 (Yuta さん「すすめて」: ログイン後の表示を速くする): after a quiet, the page's reads go to the database a few at a time
// (js/db-pace.js); a saving is never held back; the pages hear of a sign-in once.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const P = require('../wireframe/js/db-pace.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'wireframe', f), 'utf8');
const URL0 = 'https://x.supabase.co/rest/v1/';
const tick = () => new Promise((r) => setImmediate(r));

// a clock and a database under the test's hand
function world() {
  const w = { t: 100000, timers: [], sent: [] };
  const clock = {
    now: () => w.t,
    later: (f, ms) => { const x = { at: w.t + ms, f }; w.timers.push(x); return x; },
    stop: (x) => { w.timers = w.timers.filter((y) => y !== x); }
  };
  const send = (u) => new Promise((ok, fail) => { w.sent.push({ u: String(u).replace(URL0, ''), ok, fail, done: false }); });
  w.fetch = P.pacer(send, clock);
  w.pass = async (ms) => { w.t += ms; const due = w.timers.filter((x) => x.at <= w.t); w.timers = w.timers.filter((x) => x.at > w.t); due.forEach((x) => x.f()); await tick(); };
  w.answer = async (i, bad) => { const s = w.sent[i]; s.done = true; if (bad) s.fail(new Error('offline')); else s.ok({ status: 200 }); await tick(); };
  w.names = () => w.sent.map((s) => s.u);
  w.out = () => w.sent.filter((s) => !s.done).length;
  return w;
}
const ask = (w, n) => { const r = []; for (let i = 0; i < n; i++) r.push(w.fetch(URL0 + 'cultivars?n=' + i).catch(() => 'failed')); return r; };

test('after a quiet only a few go out; a quick answer lets the rest go at once', async () => {
  const w = world(); ask(w, 20);
  assert.strictEqual(w.sent.length, P.FIRST);
  await w.pass(200); await w.answer(0);
  assert.strictEqual(w.sent.length, 20);
});

test('a slow first answer: the rest follow a few at a time, and all of them are answered', async () => {
  const w = world(), all = ask(w, 20);
  await w.pass(2000); await w.answer(0);
  assert.ok(w.out() <= P.COLD, w.out() + ' at once');
  for (let i = 1; i < 20; i++) { assert.ok(w.sent[i], 'turn ' + i); await w.pass(50); await w.answer(i); assert.ok(w.out() <= P.COLD); }
  assert.strictEqual((await Promise.all(all)).length, 20);
  // awake now: the next page's questions go together
  ask(w, 9);
  assert.strictEqual(w.sent.length, 29);
});

test('a failed question gives its place to the next one', async () => {
  const w = world(); ask(w, 8);
  await w.pass(3000);
  for (let i = 0; i < 8; i++) await w.answer(i, true);
  assert.strictEqual(w.sent.length, 8);
});

test('nothing waits longer than PATIENCE for its turn, even if the first ones never come back', async () => {
  const w = world(); ask(w, 12);
  await w.pass(P.PATIENCE + 1);
  assert.strictEqual(w.sent.length, 12);
});

test('what the screen needs goes before what it can do without', async () => {
  const w = world();
  ask(w, P.FIRST);
  w.fetch(URL0 + 'rpc/get_genus_counts', { method: 'POST' }); w.fetch(URL0 + 'genera?select=*'); w.fetch(URL0 + 'rpc/list_plants', { method: 'POST' });
  await w.pass(2000); await w.answer(0);
  assert.strictEqual(w.names()[P.FIRST], 'rpc/list_plants');
});

test('while it wakes, one place at most goes to something the screen can do without', async () => {
  const w = world();
  for (const u of ['genera?select=*', 'affiliates?select=*', 'tool_genres?select=*']) w.fetch(URL0 + u);
  assert.strictEqual(w.sent.length, 1);
  w.fetch(URL0 + 'rpc/list_plants', { method: 'POST' });   // needed: goes at once, past the two that wait
  assert.deepStrictEqual(w.names(), ['genera?select=*', 'rpc/list_plants']);
  await w.pass(2000); await w.answer(1); await w.answer(0);
  assert.strictEqual(w.sent.length, 4);
});

test('a saving, a photo and a sign-in go at once, whatever is waiting', () => {
  const w = world(); ask(w, 20);
  const n = w.sent.length;
  w.fetch(URL0 + 'plants', { method: 'POST' }); w.fetch(URL0 + 'plants?id=eq.1', { method: 'PATCH' }); w.fetch(URL0 + 'rpc/register_plant', { method: 'POST' });
  w.fetch('https://x.supabase.co/storage/v1/object/private-images/a.jpg', { method: 'POST' }); w.fetch('https://x.supabase.co/auth/v1/token', { method: 'POST' });
  assert.strictEqual(w.sent.length, n + 5);
  for (const f of ['register_plant', 'upsert_profile', 'delete_plant', 'set_plant_links', 'block_user', 'cast_origin_vote_by_id', 'claim_sp_number', 'record_visit'])
    assert.ok(!P.isRead(URL0 + 'rpc/' + f, 'POST'), f);
  for (const f of ['get_plant', 'list_plants', 'my_block_sets', 'follow_feed']) assert.ok(P.isRead(URL0 + 'rpc/' + f, 'POST'), f);
});

test('the site and its offline copy load it before the data client is made', () => {
  const h = src('index.html');
  assert.ok(h.indexOf('<script src="js/db-pace.js') > 0 && h.indexOf('<script src="js/db-pace.js') < h.indexOf('<script src="js/app-core.js'));
  assert.ok(src('sw.js').includes("'./js/db-pace.js?v=' + ASSET_VERSION"));
  assert.match(src('js/app-core.js'), /global: window\.aoDbPace && window\.aoDbPace\.fetch \? \{ fetch: window\.aoDbPace\.fetch \} : \{\}/);
});

test('the pages hear of a sign-in once per person; one\'s own list is kept on the device and goes at sign-out', () => {
  const core = src('js/app-core.js'), plants = src('js/plants.js');
  assert.strictEqual((core.match(/new CustomEvent\('ao:auth'/g) || []).length, 1);
  assert.match(core, /if \(uid === _authSaid\) return;/);
  assert.match(plants, /var MINE_KEPT = 'ao-mine-plants:'/);
  assert.match(core, /AO_PERSONAL_PREFIX = \[[^\]]*'ao-mine-plants:'/);
});
