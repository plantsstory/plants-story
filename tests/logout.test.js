// 12-11: every logout button clears the same things through one function (aoSignOut in app-core.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const J = path.join(__dirname, '..', 'wireframe', 'js');
const core = fs.readFileSync(path.join(J, 'app-core.js'), 'utf8');
const pages = fs.readFileSync(path.join(J, 'pages.js'), 'utf8');

test('only aoSignOut calls signOut on the public site', () => {
  const coreCalls = core.split('\n').filter(l => /auth\.signOut\(/.test(l));
  assert.strictEqual(coreCalls.length, 1, coreCalls.join('\n'));
  assert.match(core, /function aoSignOut[\s\S]{0,900}supabase\.auth\.signOut\(\{ scope: 'local' \}\)\.then\(done, done\)/);
  // the profile page's two buttons hand over to aoSignOut (the old code stays only as a fallback)
  assert.strictEqual((pages.match(/window\.aoSignOut\(\{ toTop: true \}\)/g) || []).length, 2);
});

test('the person\'s things are on the list that a logout clears', () => {
  for (const k of ['plants-story-favorites', 'ao-draft:contribute', 'ao-photo-own-ok', 'ao-ig-asked', 'plants-story-user-cultivars'])
    assert.ok(core.includes("'" + k + "'"), k);
  for (const k of ['ao-last-mypost:', 'ao-as-official', 'pending_checkout_plan', 'login_return_intent'])
    assert.ok(core.includes("'" + k + "'"), k);
  assert.match(core, /window\._isSubscribed = false;\s*window\._subscriptionPlan = 'free';/);
  // 12-14: the draft's photos kept on the device (IndexedDB) go too
  assert.match(core, /indexedDB\.deleteDatabase\('ao-draft-photos'\)/);
  const post = fs.readFileSync(path.join(J, 'forms-post.js'), 'utf8');
  assert.match(post, /var PDB = 'ao-draft-photos'/);
  // device settings stay
  const list = core.match(/var AO_PERSONAL_LOCAL = \[[^\]]+\]/)[0];
  for (const k of ['plants-story-lang', 'plants-story-textsize', 'ao-visits', 'ao_vid']) assert.ok(!list.includes(k), k);
});

test('a logout ends only the device it is pressed on (12-27, owner: 押した端末だけ)', () => {
  const admin = fs.readFileSync(path.join(J, 'admin-main.js'), 'utf8');
  for (const [n, src] of [['app-core', core], ['pages', pages], ['admin-main', admin]]) {
    const calls = src.match(/auth\.signOut\([^)]*\)/g) || [];
    assert.ok(calls.length, n);
    for (const c of calls) assert.strictEqual(c, "auth.signOut({ scope: 'local' })", n);
  }
});
