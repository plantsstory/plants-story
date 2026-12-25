// 12-26 security review: what a person saves in a record is data. It must not become HTML on a page, change the
// pages made at the deploy, or take over another page's address.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const fn = (src, name) => {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  return src.slice(at, src.indexOf('\n}', at) + 2);
};
const BAD = '0)"><a href="https://evil.example/" style="position:fixed;inset:0">x</a><i a="';

test('vote counts are drawn as numbers', () => {
  const draw = new Function('escHtml', 't', fn(read('wireframe/js/pages.js'), 'renderVoteButtons') + '; return renderVoteButtons;')(s => s, k => k);
  const h = draw(0, { agree: BAD, disagree: BAD }, null, null);
  assert.ok(!h.includes('evil.example'));
  assert.match(draw(0, { agree: 3, disagree: '2' }, null, null), /\(3\)[\s\S]*\(2\)/);
  assert.match(draw(0, null, null, null), /\(0\)/);
  for (const f of ['wireframe/js/admin-main.js', 'wireframe/js/admin-record-edit.js']) assert.doesNotMatch(read(f), /\+ \(votes\.(dis)?agree \|\| 0\)/, f);
});

test('admin: the source tier and the genus of a record are escaped', () => {
  const src = read('wireframe/js/admin-main.js');
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const badge = new Function('escapeHtml', fn(src, 'tierBadge') + '; return tierBadge;')(esc);
  assert.strictEqual(badge('S'), '<span class="badge badge-s">Tier S</span>');
  assert.strictEqual((badge('S"><div data-act="x">').match(/</g) || []).length, 2);
  assert.doesNotMatch(src, /' \+ x\.r\.genus \+ '/);
});

test('admin does not show inside another page, and forms go to the site only', () => {
  assert.match(read('wireframe/js/admin-boot.js'), /window\.top !== window\.self/);
  for (const f of ['wireframe/admin.html', 'wireframe/index.html']) assert.match((read(f).match(/Content-Security-Policy" content="([^"]+)"/) || [])[1], /form-action 'self'/, f);
});

test('the address sent to the error log and to Analytics has no sign-in part', () => {
  const src = read('wireframe/js/app-core.js');
  assert.doesNotMatch(src, /url: location\.href,/);
  assert.doesNotMatch(src, /page_location: location\.href,/);
  const run = hash => {
    const w = {}, calls = [];
    const cfg = read('wireframe/js/gtag-init.js').match(/gtag\('config'[\s\S]*?\);/)[0];
    new Function('gtag', 'location', cfg)((...a) => calls.push(a), { hash, href: 'https://aroidorigins.com/mine/' + hash });
    return calls[0][2];
  };
  assert.strictEqual(run('#access_token=abc&x=1').page_location, 'https://aroidorigins.com/mine/');
  assert.strictEqual(run('').page_location, undefined);
});

test('made pages: a name with $ stays as it is, and a name cannot take the list page', () => {
  const src = read('scripts/generate-static-pages.js');
  const safe = new Function(fn(src, 'safeDirName') + '; return safeDirName;')();
  for (const bad of ['.', '..', '.git', 'a/b', 'a\\b', '']) assert.strictEqual(safe(bad), null, bad);
  assert.strictEqual(safe('luxurians'), 'luxurians');
  // a replacement text with data in it is a function, so $& and $1 in the data are not patterns
  assert.doesNotMatch(src, /'\$1' \+/);
  assert.doesNotMatch(src, /\(<main\[\^>\]\*>\)\/, '/);
  const build = new Function('escAttr', 'jsonLd', fn(src, 'buildStub') + '; return buildStub;')(s => String(s), o => JSON.stringify(o));
  const meta = { title: "a $& $1 $' b", description: "d $& $2 $` e", url: 'https://x/', jsonLd: [{ name: "$& $'" }] };
  const h = build('<head><title>T</title><meta name="description" content="D"></head><main></main>', meta);
  assert.ok(h.includes("<title>a $& $1 $' b</title>"));
  assert.ok(h.includes('content="d $& $2 $` e"'));
  assert.ok(h.includes("{\"name\":\"$& $'\"}"));
});
