// 名前の意味 (12-24): data/name-meanings.json and the line it draws at the top of a 原種's label
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), W = path.join(R, 'wireframe');
const D = JSON.parse(fs.readFileSync(path.join(W, 'data', 'name-meanings.json'), 'utf8'));
const src = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8').replace(/\r\n/g, '\n');

test('every meaning has both languages, a name and at least one quoted source', () => {
  for (const [id, m] of Object.entries(D)) {
    assert.match(id, /^\d+$/); assert.match(m.n, /^Anthurium [a-z]+$/, id);
    assert.match(m.ja, /。$/, id); assert.match(m.en, /[.]$/, id); assert.doesNotMatch(m.en, /[ぁ-んァ-ヶ一-龠]/, id);
    assert.doesNotMatch(m.ja, /\d\s*(cm|mm)|推測|と思われ|おそらく|かもしれ/, id);
    assert.ok(m.src.length >= 1, id);
    for (const s of m.src) { assert.ok(s.q.length >= 4 && s.q.split(/\s+/).length <= 20, id); assert.ok(s.t.length > 5, id); assert.match(s.u, /^https?:\/\/[^\s]+$/, id); }
  }
});
test('no source that refuses automated reading, and no copy of one', () => {
  for (const [id, m] of Object.entries(D)) for (const s of m.src)
    assert.doesNotMatch(s.u, /aroid\.org|aroidsociety|aroidpedia|exoticaesoterica|web\.archive|logeion|anastrophe|mobot\.org\/mobot|powo\.|biodiversitylibrary/, id);
});
test('a meaning without a stated reason says so, or says only what the source shows', () => {
  for (const [id, m] of Object.entries(D)) if (/を合わせた言葉|という意味の言葉/.test(m.ja) && !/書いて|としています/.test(m.ja)) assert.match(m.ja, /理由/, id);
});
test('the line: first in the label, only for the same species, nothing for one not in the file', () => {
  const from = src.indexOf('  function meaningCell(m) {'), to = src.indexOf('  // 生え方・葉柄の断面 (12-22): only what');
  assert.ok(from > 0 && to > from);
  const win = { currentLang: 'jp' }, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const fill = new Function('window', 'T', 'esc', '_means', src.slice(from, to) + 'return fillMeaning;')(win, k => k, esc, D);
  const draw = d => { let h = '|first|'; const box = { querySelector: () => (h.includes('--mean') ? {} : null), insertAdjacentHTML: (w, x) => { h = x + h; } }; win._aoSpecD = d; fill({ querySelector: () => box }, d); fill({ querySelector: () => box }, d); return h; };
  const id = Object.keys(D)[0], h = draw({ id: +id, displayName: D[id].n });
  assert.ok(h.startsWith('<div') && h.endsWith('|first|') && h.split('specimen__cell--mean').length === 2, h);
  assert.strictEqual(draw({ id: +id, displayName: 'Anthurium other' }), '|first|');
  assert.strictEqual(draw({ id: 999999, displayName: D[id].n }), '|first|');
});
test('the static pages use the same file, and a 原種 heading does not invite records', () => {
  const g = fs.readFileSync(path.join(R, 'scripts', 'generate-static-pages.js'), 'utf8');
  assert.ok(g.includes('meaningHtml(c, false)') && g.includes('meaningHtml(c, true)'));
  assert.match(fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8'), /contains\('is-species'\)\s*\? L\('名前の情報（出典つき）'/);
});
