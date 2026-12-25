// 名前のもとになった標本 (12-25): data/type-specimens.json and the line it draws in a 原種's label
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), W = path.join(R, 'wireframe');
const D = JSON.parse(fs.readFileSync(path.join(W, 'data', 'type-specimens.json'), 'utf8'));
const X = JSON.parse(fs.readFileSync(path.join(W, 'i18n', 'translations.json'), 'utf8'));
const src = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8').replace(/\r\n/g, '\n');
const openKey = m => (m.l ? 'typesp_open_' + m.l : m.k === 'figure' ? 'typesp_open_figure' : m.p ? 'typesp_open_photo' : 'typesp_open');

test('every entry: a formal name, a keeper in both languages, one page and at least one quoted source', () => {
  assert.ok(Object.keys(D).length >= 1);
  for (const [id, m] of Object.entries(D)) {
    assert.match(id, /^\d+$/); assert.match(m.n, /^Anthurium [a-z]+$/, 'no sp./aff./cf.: ' + id);
    assert.ok(m.ja.length > 3 && m.en.length > 3, id); assert.doesNotMatch(m.en, /[ぁ-んァ-ヶ一-龠]/, id);
    assert.match(m.k, /^(holotype|type|plant|figure)$/, id);
    assert.match(m.u, /^https:\/\/(www\.gbif\.org\/occurrence\/\d+|specimens\.kew\.org\/herbarium\/K\d{9}|archive\.org\/details\/\S+\/page\/\S+)$/, id);
    assert.ok(m.src.length >= 1, id);
    for (const s of m.src) { assert.ok(s.q.length >= 4 && s.q.split(/\s+/).length <= 20, id); assert.ok(s.t.length > 5, id); assert.match(s.u, /^https:\/\/[^\s]+$/, id); }
    for (const k of ['typesp_' + m.k, openKey(m), 'spec_type_specimen']) assert.ok(X[k] && X[k].jp && X[k].en, k);
  }
});
test('a figure is a plate in a book, a specimen is in a herbarium: the two are never mixed', () => {
  for (const [id, m] of Object.entries(D)) assert.strictEqual(m.k === 'figure', /archive\.org/.test(m.u), id);
});
test('GBIF\'s own type flag is never the only source: IPNI, the paper or the herbarium\'s page says it', () => {
  for (const [id, m] of Object.entries(D)) {
    assert.ok(m.src.some(s => !/gbif\.org/.test(s.u)), id);
    for (const s of m.src) assert.doesNotMatch(s.u, /aroid\.org|aroidsociety|aroidpedia|exoticaesoterica|web\.archive|powo\.|biodiversitylibrary|tropicos|huh\.harvard/, id);
  }
});
test('the line: once, before 生え方 or 検証, only for the same species', () => {
  const from = src.indexOf('  function typeSpecimenCell(m) {'), to = src.indexOf('  // 名前の意味 (12-24');
  assert.ok(from > 0 && to > from);
  const win = { currentLang: 'jp' }, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const fill = new Function('window', 'T', 'esc', '_typesp', src.slice(from, to) + 'return fillTypeSpecimen;')(win, k => k, esc, D);
  const draw = (d, marks) => {
    let h = marks.join('');
    const at = c => ({ insertAdjacentHTML: (w, x) => { assert.strictEqual(w, 'beforebegin'); h = h.replace(c, x + c); } });
    const box = { querySelector: q => { const c = '|' + q.split('--')[1] + '|'; return q.includes('--typesp') ? (h.includes('--typesp') ? {} : null) : h.includes(c) ? at(c) : null; }, insertAdjacentHTML: (w, x) => { h += x; } };
    win._aoSpecD = d; fill({ querySelector: () => box }, d); fill({ querySelector: () => box }, d); return h;
  };
  const id = Object.keys(D)[0], d = { id: +id, displayName: D[id].n };
  const a = draw(d, ['|dist|', '|trait|', '|verify|']);
  assert.match(a, /^\|dist\|<div[\s\S]+<\/div>\|trait\|\|verify\|$/); assert.strictEqual(a.split('specimen__cell--typesp').length, 2);
  assert.match(a, /target="_blank" rel="noopener"/);
  assert.match(draw(d, ['|dist|', '|verify|']), /^\|dist\|<div[\s\S]+<\/div>\|verify\|$/);
  assert.strictEqual(draw({ id: +id, displayName: 'Anthurium other' }, ['|verify|']), '|verify|');
  assert.strictEqual(draw({ id: 999999, displayName: D[id].n }, ['|verify|']), '|verify|');
});
test('the static pages use the same file and the same words', () => {
  const g = fs.readFileSync(path.join(R, 'scripts', 'generate-static-pages.js'), 'utf8');
  assert.ok(g.includes('typeSpecimenHtml(c, false)') && g.includes('typeSpecimenHtml(c, true)'));
  const f = new Function('TYPESP', 'TYPESP_T', 'escAttr', g.slice(g.indexOf('function typeSpecimenHtml'), g.indexOf('// 12-19 (daily proposal 2): English pages')) + 'return typeSpecimenHtml;')(D, X, s => String(s));
  for (const [id, m] of Object.entries(D)) {
    const jp = f({ id: +id, cultivar_name: m.n }, false), en = f({ id: +id, cultivar_name: m.n }, true);
    assert.ok(jp.includes(m.ja) && jp.includes(m.u) && jp.includes(X['typesp_' + m.k].jp) && jp.includes(X[openKey(m)].jp), id);
    assert.ok(en.includes(m.en) && en.includes(X[openKey(m)].en)); assert.doesNotMatch(en, /[ぁ-んァ-ヶ一-龠]/, id);
  }
  assert.strictEqual(f({ id: 1, cultivar_name: 'Anthurium other' }, false), '');
});
