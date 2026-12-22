// 12-16 daily proposals: plant and genus links carry their real address (new tab / long press), the 記録を追加
// form's cross names the mother and the father and its year boxes stop at the range, and the photo zoom's close
// button and photo name follow the page's language.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const read = f => fs.readFileSync(path.join(W, f), 'utf8');

test('no plant or genus link points at "#"', () => {
  for (const f of ['js/pages.js', 'js/app-core.js', 'js/archive.js']) {
    assert.doesNotMatch(read(f), /href="#" data-nav="(cultivar|genus)"/, f);
  }
  assert.match(read('js/archive.js'), /function aoEntryHref\(name\)/);
});

test('記録を追加: mother and father, year range', () => {
  const html = read('index.html');
  for (const k of ['clone', 'hybrid', 'seedling']) {
    assert.match(html, new RegExp('id="ao-' + k + '-parentA" placeholder="母（種子親）"'));
    assert.match(html, new RegExp('id="ao-' + k + '-parentB" placeholder="父（花粉親）"'));
  }
  assert.doesNotMatch(html, /placeholder="Parent [AB]"/);
  for (const id of ['ao-publication-year', 'ao-collection-year', 'ao-clone-naming-year', 'ao-hybrid-naming-year']) {
    assert.match(html, new RegExp('id="' + id + '" class="form-input" min="1700" max="2100"'));
  }
  const en = JSON.parse(read('i18n/ui-en.json')).text;
  assert.ok(en['母（種子親）'] && en['父（花粉親）']);
});

test('photo zoom: close in the page language, the photo named', () => {
  const a = read('js/archive.js');
  // 12-22: the enlarged view became a row of photos (tests/gallery-zoom.test.js); the same words, per photo
  assert.match(a, /cl\.textContent = en \? 'Close' : '閉じる'/);
  assert.match(a, /im\.setAttribute\('alt', \(p \?/);
});
