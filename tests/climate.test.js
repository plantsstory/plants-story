// 現地の気候 (12-23): the data and pictures of /climate/ are complete, within bounds, and no finer than 0.1 degree
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const W = path.join(__dirname, '..', 'wireframe'), J = f => JSON.parse(fs.readFileSync(path.join(W, 'data', 'climate', f + '.json'), 'utf8'));
const list = new Function('return ' + /var CLIMATE = (\[\[[\s\S]*?\]\]);/.exec(fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8'))[1])();
const V = ['pr', 'tas', 'rh', 'wind'], all = J('all');

test('climate: the list in archive.js is the list of the data', () => {
  assert.deepStrictEqual(list.map(c => c.join()).sort(), all.c.map(c => [c.slug, c.ja, c.en].join()).sort());
  assert.deepStrictEqual(fs.readdirSync(path.join(W, 'data', 'climate')).sort(), list.map(c => c[0] + '.json').concat('all.json').sort());
});
test('climate: every page has its 48 pictures, relief and borders', () => {
  for (const s of list.map(c => c[0]).concat('all')) {
    const want = ['relief.webp', 'lines.webp']; for (const v of V) for (let m = 1; m <= 12; m++) want.push(v + '-' + String(m).padStart(2, '0') + '.webp');
    assert.deepStrictEqual(fs.readdirSync(path.join(W, 'images', 'climate', s)).sort(), want.sort(), s);
  }
});
test('climate: numbers are whole, in range, and agree with each other', () => {
  for (const [slug, , en] of list) {
    const D = J(slug), a = all.c.find(c => c.slug === slug);
    assert.strictEqual(D.en, en); assert.strictEqual(D.cells.length, a.places, slug); assert.strictEqual(D.names.length, a.species, slug);
    let times = 0;
    for (const c of D.cells) {
      assert.ok(Number.isInteger(c[0]) && Number.isInteger(c[1]), slug + ': a place is a square of 0.1 degree');
      const lo = c[0] / 10 + .05, la = c[1] / 10 + .05; assert.ok(lo > D.b[0] && lo < D.b[2] && la > D.b[1] && la < D.b[3], slug + ' ' + c[0] + ' ' + c[1] + ' is on the map');
      assert.ok(D.prov[c[2]] && D.city[c[3][0]], slug);
      for (let i = 0; i < c[6].length; i += 2) { assert.ok(D.names[c[6][i]]); times += c[6][i + 1]; }
      if (!c[5]) continue;
      for (let m = 0; m < 12; m++) {
        const [pr, n, x, day, night, w] = c[5].map(r => r[m]);
        assert.ok(pr >= 0 && pr < 2000 && n > -12 && x < 42 && n < x && day <= night && day >= 15 && night <= 100 && w >= 0 && w < 16, slug + ' ' + c.slice(0, 2) + ' month ' + (m + 1) + ': ' + [pr, n, x, day, night, w]);
      }
    }
    assert.strictEqual(times, D.times, slug);
    for (const r of D.bands.concat(a)) for (const v of V) assert.ok(r[v].length === 12 && r[v].every(Number.isFinite), slug);
  }
});
test('climate: Back to a country opens that country (its slug is kept in the browser history)', () => {
  const s = fs.readFileSync(path.join(W, 'js', 'app-core.js'), 'utf8');
  assert.match(s, /history\.pushState\(\{ page: page,[^}]*country: options\.country/);
  assert.match(s, /history\.replaceState\(\{ page: state\.page,[^}]*country: state\.country/);
});
