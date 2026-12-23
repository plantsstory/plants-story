// 標本が採れた場所: the table and the pictures the pages use (made by scripts/species-maps/)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const W = path.join(__dirname, '..', 'wireframe'), raw = fs.readFileSync(path.join(W, 'data', 'species-maps.json'), 'utf8'), D = JSON.parse(raw);
const all = [['all', D.all], ...Object.entries(D.sp), ...Object.values(D.c).map(c => [c.slug, c])];
test('every map in the table has its picture, and every picture is used', () => {
  const have = fs.readdirSync(path.join(W, 'images', 'maps')).sort();
  assert.deepStrictEqual(all.map(x => x[0] + '.webp').sort(), have);
  all.forEach(([n, o]) => assert.ok(o.size && o.size[0] > 0 && o.size[1] > 0, n));
});
test('no position finer than the map is in the table', () => {
  assert.ok(!/"(lat|lon|decimalLatitude|decimalLongitude)"/.test(raw));
  assert.ok(!/-?\d+\.\d+/.test(raw), 'no decimal number at all: every value is rounded');
});
test('a species needs one checked collection; ranges run upward; no climate without an elevation', () => {
  Object.entries(D.sp).forEach(([id, o]) => { assert.ok(o.d ? o.n === 0 && !o.t && !o.m && !o.e : o.n >= 1, id); if (o.u) assert.ok(o.t && o.u < 3 && o.u < o.n, id); if (o.wide) assert.ok(!o.e && !o.t && !o.r, id); });
  const rows = all.map(x => x[1]).concat(Object.values(D.c).flatMap(c => c.rows));
  rows.forEach(o => { ['y', 'e', 't', 'r'].forEach(k => { if (o[k]) assert.ok(o[k][0] <= o[k][1], k); }); if (o.t) assert.ok(o.e && o.lo <= o.t[0] && o.hi >= o.t[1]); });
});
test('the 12 months: complete, in order, and in step with the yearly values', () => {
  const rows = Object.values(D.sp).concat(Object.values(D.c).flatMap(c => c.rows)).filter(o => o.t || o.m);
  assert.ok(rows.length > 50);
  rows.forEach(o => {
    const m = o.m; assert.ok(m && o.t, 'months exactly where the yearly climate is shown');
    ['r', 't10', 'lo', 'hi'].forEach(k => { assert.strictEqual(m[k].length, 12, k); assert.ok(m[k].every(Number.isInteger), k); });
    m.t10.forEach((t, i) => assert.ok(m.lo[i] <= t / 10 + 0.5 && t / 10 <= m.hi[i] + 0.5 && m.r[i] >= 0));
    const year = m.t10.reduce((a, b) => a + b, 0) / 120, rain = m.r.reduce((a, b) => a + b, 0);
    assert.ok(year >= o.t[0] - 2 && year <= o.t[1] + 2, 'mean ' + year + ' in ' + o.t);
    assert.ok((rain >= o.r[0] * 0.8 && rain <= o.r[1] * 1.2), 'rain ' + rain + ' in ' + o.r);
    assert.ok(m.k >= 1 && m.k <= o.n);
  });
  Object.values(D.c).forEach(c => assert.ok(!c.m, 'no average of a whole country: lowland and mountain mixed'));
});

test('the climate is moved to the official stations before the table is made', () => {
  const S = path.join(__dirname, '..', 'scripts', 'species-maps'), run = fs.readFileSync(path.join(S, 'run.js'), 'utf8');
  assert.ok(run.includes("'3b-monthly.py', '3c-correct.py', '5-points.js', '6-render.js', '7-json.js'") && fs.statSync(path.join(S, 'corr.npz')).size > 1e5);
  assert.ok(fs.readFileSync(path.join(S, '7-json.js'), 'utf8').includes("'c_' + v") && fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8').includes('公式の観測所の平年値（1991〜2020 年）に合わせて直した値です'));
});

const { plan, keepOld, report } = require('../scripts/species-maps/plan.js');
const pts = (id, n, q) => Array.from({ length: n }, () => ({ id, q: q || 'sure' }));
test('monthly job: a first map from one checked collection; the rest is listed with its reason', () => {
  const old = { sp: { 1: { n: 10 } }, c: {}, all: {} }, sp = [{ id: 1, name: 'A', hab: 'Peru' }, { id: 2, name: 'B', hab: 'Peru' }, { id: 3, name: 'C', hab: 'Peru' }, { id: 4, name: 'D', hab: '' }, { id: 5, name: 'E', hab: 'Peru' }];
  const p = plan(old, sp, [...pts(1, 10), ...pts(2, 3), ...pts(3, 1), ...pts(3, 5, 'doubt'), ...pts(5, 2, 'doubt'), ...pts(4, 9, 'doubt')]);
  assert.deepStrictEqual(p, { added: [{ id: 2, name: 'B', n: 3 }, { id: 3, name: 'C', n: 1 }], missing: [{ id: 4, name: 'D', n: 0, why: 'range' }, { id: 5, name: 'E', n: 0, why: 'few' }], hold: [] });
  const r = report({ runs: [{ date: '2027-01-06', added: [] }] }, p, [{ id: 9, name: 'Z', why: 'name' }], '2027-02-06', true);
  assert.deepStrictEqual([r.checked, r.waiting.length, r.runs.map(x => x.date), r.missing.map(x => x.name)], ['2027-02-06', 0, ['2027-02-06', '2027-01-06'], ['D', 'E', 'Z']]);
  assert.strictEqual(report({}, p, [], '2027-02-06', false).waiting.length, 2);
});
test('the link to 現地の気候: only countries whose page has a climate for that species, and the species is chosen there', () => {
  const src = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8'); let n = 0;
  Object.values(D.sp).forEach(o => (o.cl || []).forEach(s => { n++; assert.ok(src.includes("['" + s + "', '") && fs.existsSync(path.join(W, 'data', 'climate', s + '.json')), s); }));
  assert.ok(n > 25);
  const core = fs.readFileSync(path.join(W, 'js', 'app-core.js'), 'utf8'); assert.ok(core.includes("'?sp=' + encodeURIComponent(options.sp)") && core.includes(".get('sp')"));
});
test('a species known only from the words of its paper: a ring and the words, no position, no climate; a real place replaces it', () => {
  const X = JSON.parse(fs.readFileSync(path.join(W, '..', 'scripts', 'species-maps', 'described.json'), 'utf8')), P = require('../scripts/species-maps/plan.js');
  const d = Object.values(D.sp).filter(o => o.d); assert.equal(d.length, X.length);
  d.forEach(o => { assert.ok(o.d.ja && o.d.en && o.d.src && o.d.km > 0); assert.ok(!('lat' in o.d) && !('lon' in o.d)); });
  const sp = [{ id: 1, name: 'A x', hab: 'Bolivia' }], none = { sp: {} }, ring = { sp: { 1: { n: 0, d: {} } } };
  assert.deepEqual(P.plan(none, sp, [], ['A x']).added, [{ id: 1, name: 'A x', n: 0 }]);
  assert.deepEqual(P.plan(ring, sp, [], ['A x']), { added: [], missing: [], hold: [] });
  assert.deepEqual(P.plan(ring, sp, [{ id: 1, q: 'sure' }], ['A x']), { added: [{ id: 1, name: 'A x', n: 1 }], missing: [], hold: [] });
});
test('the year chart of /climate/ has a line and a number every 5 degrees and every 10 percent', () => {
  const s = fs.readFileSync(path.join(W, 'js', 'climate.js'), 'utf8'), scale = new Function(s.match(/function scale\(s\) \{[\s\S]*?\n  \}/)[0] + ' return scale;')();
  assert.deepEqual(scale({ k: 'tas', a: [[21], [31]], t: [[2], [31]] }), { lo: 0, hi: 35, st: 5 });
  assert.deepEqual(scale({ k: 'rh', a: [[61], [100]], t: [[42], [90]] }), { lo: 40, hi: 100, st: 10 });
});
test('one collection is counted once, however its sheets write the collector', () => {
  const { collectors, sameCollector, numberOf } = require('../scripts/species-maps/plan.js'), same = (a, b) => sameCollector(collectors(a), collectors(b));
  assert.ok(same('Thomas B. Croat', 'Croat, T.B.') && same('Rueda, R.; Coronado, I.', 'R. M. Rueda|I. Coronado G.') && same('J. Jácome', 'Jacome, Jorge'));
  assert.ok(!same('Martha Posada de Robledo', 'Croat T.'));
  assert.deepStrictEqual([numberOf('s.n.'), numberOf('S.N.'), numberOf(null), numberOf(' 94-013 ')], ['', '', '', '94-013']);
});
test('a map of one or two collections says so on the page', () => {
  const s = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8');
  assert.ok(s.includes('場所を確かめられたのはこの ') && s.includes('MAP_KEY() + mapFew(o) + mapFacts(o)'));
});
test('monthly job: a map on the site is never lost or thinned out without a look', () => {
  const old = { sp: { 1: { n: 10 }, 2: { n: 10 }, 3: { n: 10 } }, c: {}, all: {} }, sp = [{ id: 1, name: 'A', hab: 'Peru' }, { id: 2, name: 'B', hab: 'Peru' }];
  assert.deepStrictEqual(plan(old, sp, [...pts(1, 8), ...pts(2, 7)]).hold.map(h => [h.id, h.was, h.n]), [[2, 10, 7], [3, 10, 0]]);
});
test('monthly job: only pictures that changed are replaced, and a dropped country takes its picture along', () => {
  const e = (n, slug) => ({ n, size: [10, 10], slug }), r = keepOld({ sp: { 1: e(5), 2: e(6) }, c: { X: e(5, 'x'), Y: e(5, 'y') }, all: e(20) }, { sp: { 1: e(5), 2: e(7), 3: e(3) }, c: { X: e(5, 'x') }, all: e(21) });
  assert.deepStrictEqual([r.copy, r.drop], [['2', '3', 'all'], ['y']]);
});
test('monthly job: no coordinates in what is committed or attached, and a stop on failure', () => {
  const y = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'species-maps.yml'), 'utf8');
  assert.ok(!/points2|rec\.json|s_dem|m_pr/.test(y) && y.includes('node --test tests/species-maps.test.js') && !/secrets\./.test(y));
  const c = JSON.parse(fs.readFileSync(path.join(W, 'data', 'species-maps-changes.json'), 'utf8')); assert.ok(/^\d{4}-\d\d-\d\d$/.test(c.checked) && Array.isArray(c.missing) && !/-?\d+\.\d+/.test(JSON.stringify(c)));
});
