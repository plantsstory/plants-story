// 今日の一葉 decided at deploy (scripts/build-story-plan.js, 12-13): same pick as archive.js renderStory, the day's
// leaf kept through later deploys, and only public, shown entries
// Run: node --test tests/story-plan.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var S = require('../scripts/build-story-plan.js');

var long = 'x'.repeat(80);
function row(name, o) {
  o = o || {};
  return { id: o.id || 1, cultivar_name: name, genus: name.split(' ')[0], type: o.type || 'species', is_private: !!o.private,
    origins: [{ trust: o.trust == null ? 90 : o.trust, body: o.body == null ? long : o.body, body_en: o.en == null ? long : o.en, author: { isAI: true } }] };
}
var NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
var DAY = S.storyDay(NOW);

test('storyDay turns at 0 時 in Japan', () => {
  assert.equal(S.storyDay(Date.UTC(2026, 11, 13, 14, 59)), S.storyDay(Date.UTC(2026, 11, 13, 0, 0)));
  assert.equal(S.storyDay(Date.UTC(2026, 11, 13, 15, 0)), S.storyDay(Date.UTC(2026, 11, 13, 0, 0)) + 1);
});

test('the pool: species with trust ≥ 70 and a photo first, by name, a leaf a day in turn', () => {
  var rows = [row('Anthurium b'), row('Anthurium a'), row('Anthurium c', { trust: 50 }), row('Anthurium d', { type: 'Hybrid' }), row('Anthurium e')];
  var thumbs = { 'Anthurium a': 'u/a.jpg', 'Anthurium b': 'u/b.jpg', 'Anthurium c': 'u/c.jpg', 'Anthurium d': 'u/d.jpg' };
  var plan = S.buildPlan(rows, { now: NOW, thumbs: thumbs, manifest: { 'u/a.jpg': 'aaaa' }, ahead: 3 });
  var names = [DAY - 1, DAY, DAY + 1, DAY + 2, DAY + 3].map(function (d) { return plan.days[d].jp.name; });
  // pool = [a, b] (e has no photo, c too little trust, d a Hybrid)
  names.forEach(function (n, i) { assert.equal(n, ['Anthurium a', 'Anthurium b'][((DAY - 1 + i) % 2)]); });
  var a = [DAY - 1, DAY, DAY + 1].map(function (d) { return plan.days[d].jp; }).filter(function (t) { return t.name === 'Anthurium a'; })[0];
  assert.equal(a.img, '/p/aaaa-800.webp');
  var b = [DAY - 1, DAY, DAY + 1].map(function (d) { return plan.days[d].jp; }).filter(function (t) { return t.name === 'Anthurium b'; })[0];
  assert.match(b.img, /^https:\/\/jpgbehsrglsiwijglhjo\.supabase\.co\/storage\/v1\/render\/image\/public\/gallery-images\/u\/b\.jpg\?width=800/);
});

test('each language has its own pool: an entry without English text is not an English leaf', () => {
  var ja = row('Anthurium a');
  ja.origins = [{ trust: 90, source_type: 'manual', body: 'これは日本語で書かれた由来の文章です。'.repeat(4) }];   // its English waits for approval
  var rows = [ja, row('Anthurium b')];
  var plan = S.buildPlan(rows, { now: NOW, thumbs: { 'Anthurium a': 'a', 'Anthurium b': 'b' }, ahead: 4 });
  Object.keys(plan.days).forEach(function (d) { assert.equal(plan.days[d].en.name, 'Anthurium b'); });
});

test('yesterday and today stay as the live plan had them; later days follow the pool', () => {
  var rows = [row('Anthurium a'), row('Anthurium b'), row('Anthurium c')];
  var thumbs = { 'Anthurium a': 'a', 'Anthurium b': 'b', 'Anthurium c': 'c' };
  var live = { days: {} };
  live.days[DAY] = { jp: { name: 'Anthurium c', img: 'old' }, en: { name: 'Anthurium gone', img: 'x' } };
  live.days[DAY + 1] = { jp: { name: 'Anthurium c', img: 'old' } };
  var plan = S.buildPlan(rows, { now: NOW, thumbs: thumbs, live: live, ahead: 2 });
  assert.equal(plan.days[DAY].jp.name, 'Anthurium c');
  assert.notEqual(plan.days[DAY].jp.img, 'old');           // the photo is looked up again
  assert.notEqual(plan.days[DAY].en.name, 'Anthurium gone'); // an entry no longer in the pool is not kept
  var pool = ['Anthurium a', 'Anthurium b', 'Anthurium c'];
  assert.equal(plan.days[DAY + 1].jp.name, pool[(DAY + 1) % 3]);
});

test('private entries and hidden genera are never the leaf', () => {
  var rows = [row('Anthurium a', { private: true }), row('Philodendron b'), row('Anthurium c')];
  var plan = S.buildPlan(rows, { now: NOW, thumbs: { 'Anthurium a': 'a', 'Philodendron b': 'b', 'Anthurium c': 'c' }, visibleGenera: new Set(['anthurium']), ahead: 2 });
  Object.keys(plan.days).forEach(function (d) { assert.equal(plan.days[d].jp.name, 'Anthurium c'); });
});

test("a contributor's record waits for its approved translation", () => {
  var o = { trust: 90, source_type: 'manual', body: 'これは日本語で書かれた由来の文章です。'.repeat(4) };
  var d = S.describeRow({ cultivar_name: 'Anthurium a', type: 'species', origins: [o] });
  assert.ok(d.text.length >= 60);
  assert.equal(d.textEn, '');
});

// 12-13 (3): the card drawn before the scripts (js/story-early.js) uses copies of the page's own functions
function browserFn(file, name, extra) {
  var vm = require('vm'), fs = require('fs');
  var src = fs.readFileSync(require('path').join(__dirname, '..', 'wireframe', 'js', file), 'utf8');
  var at = src.indexOf('function ' + name + '(');
  var depth = 0, i = src.indexOf('{', at);
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  var ctx = {};
  vm.runInNewContext((extra || '') + src.slice(at, i + 1) + '; this.f = ' + name + ';', ctx);
  return ctx.f;
}
test('the card copies match archive.js excerpt and app-core.js sciNameHtml / italicizeSciNames', () => {
  var ex = browserFn('archive.js', 'excerpt');
  var sci = browserFn('app-core.js', 'sciNameHtml');
  var ita = browserFn('app-core.js', 'italicizeSciNames', "var SCI_GENERA = 'Anthurium|Monstera|Philodendron|Platycerium|Alocasia|Syngonium|Rhaphidophora|Amydrium|Epipremnum';");
  var texts = ['これは A. warocqueanum の話です。R. L. Dressler が 1980 年に記載した。'.repeat(5), 'Anthurium crystallinum was described by Linden and André in 1873. It grows in the forests of Colombia and Peru. '.repeat(6), 'short'];
  texts.forEach(function (t) { [120, 170, 320].forEach(function (m) { assert.equal(S.excerpt(t, m), ex(t, m)); }); });
  ["Anthurium 'Ace of Spades'", 'Anthurium sp. "Silver"', 'Anthurium crystallinum × warocqueanum', "Anthurium 'Ree garden's'"].forEach(function (n) { assert.equal(S.sciNameHtml(n), sci(n)); });
  texts.forEach(function (t) { assert.equal(S.italicizeSciNames(t), ita(t)); });
});

test('the plan carries the card, and index.html carries its words for the next few days only', () => {
  var plan = S.buildPlan([row('Anthurium a'), row('Anthurium b')], { now: NOW, thumbs: { 'Anthurium a': 'a', 'Anthurium b': 'b' }, ahead: 10 });
  var t = plan.days[DAY].jp;
  assert.equal(t.href, '/anthurium/' + t.name.split(' ')[1] + '/');
  assert.equal(t.title, '<i>' + t.name + '</i>');
  assert.equal(t.text, long.slice(0, 80));
  var inl = S.inlinePlan(plan, NOW);
  assert.ok(inl.days[DAY - 1].jp.text && inl.days[DAY + 3].en.text);
  assert.equal(inl.days[DAY + 4].jp.text, undefined);
  assert.equal(inl.days[DAY + 4].jp.img, plan.days[DAY + 4].jp.img);
});

test('the photo of the day on a phone: 480/720/800 offered, sized by the photo\'s shape; a PC keeps 800', () => {
  var img = '/p/0123456789abcdef-800.webp';
  var portrait = S.photoSet(img, 800, 1067, function () { return true; });   // 3:4
  assert.equal(portrait.srcset, '/p/0123456789abcdef-480.webp 480w, /p/0123456789abcdef-720.webp 720w, /p/0123456789abcdef-800.webp 800w');
  assert.equal(portrait.sizes, '(max-width: 640px) 94vw, 800px');
  assert.equal(S.photoSet(img, 800, 600).sizes, '(max-width: 640px) 100vw, 800px');   // landscape fills the width
  assert.equal(S.photoSet(img, 800, 1600).sizes, '(max-width: 640px) 63vw, 800px');
  assert.equal(S.photoSet(img, 800, 1067, function (f) { return !/-720/.test(f); }), null, 'a missing copy: no srcset');
  assert.equal(S.photoSet('https://x/y.jpg', 800, 1067), null);
});
