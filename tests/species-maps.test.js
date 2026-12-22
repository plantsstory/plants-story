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
test('a species needs three collections; ranges run upward; no climate without an elevation', () => {
  Object.entries(D.sp).forEach(([id, o]) => { assert.ok(o.n >= 3, id); if (o.wide) assert.ok(!o.e && !o.t && !o.r, id); });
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
    assert.ok(o.over || (rain >= o.r[0] * 0.8 && rain <= o.r[1] * 1.2), 'rain ' + rain + ' in ' + o.r);
    assert.ok(m.k >= 1 && m.k <= o.n);
  });
  Object.values(D.c).forEach(c => assert.ok(!c.m, 'no average of a whole country: lowland and mountain mixed'));
});
