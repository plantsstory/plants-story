// 12-18: 産地索引 「アンスリウムの原種が自生する国」 (POWO counts from the Instagram post 原種が多い国)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const tr = JSON.parse(fs.readFileSync(path.join(W, 'i18n', 'translations.json'), 'utf8'));
const js = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8');

test('every locality_powo key has Japanese and English', () => {
  const keys = ['locality_powo_title', 'locality_powo_lead', 'locality_powo_n', 'locality_powo_total', 'locality_powo_read_title',
    'locality_powo_read1', 'locality_powo_read2', 'locality_powo_read3', 'locality_powo_source'];
  for (const k of keys) {
    assert.ok(tr[k] && tr[k].jp && tr[k].en, k);
    assert.ok(js.includes("'" + k + "'"), 'used in archive.js: ' + k);
  }
});

test('the table keeps the 27 countries and numbers of the post', () => {
  const m = js.match(/var POWO_BY_COUNTRY = (\[[\s\S]*?\]\]);/);
  assert.ok(m);
  const rows = JSON.parse(m[1].replace(/'/g, '"'));
  assert.strictEqual(rows.length, 27);
  assert.deepStrictEqual(rows.slice(0, 3).map(r => r[2]), [458, 435, 297]);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1][2] >= rows[i][2], 'sorted');
  assert.ok(/var POWO_TOTAL = 1460;/.test(js));
  assert.ok(js.includes("+ powoCountriesHtml(groups)"), 'shown on the locality index');
});
