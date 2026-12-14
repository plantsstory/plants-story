const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../wireframe/js/app-core.js'), 'utf8');

test('genus stats line is drawn again when the language changes', () => {
  const i = src.indexOf("document.addEventListener('ao:lang'");
  assert.ok(i !== -1, 'app-core listens for ao:lang');
  const block = src.slice(i, i + 900);
  assert.ok(block.includes('refreshGenusStats(g)'), 'stats redrawn');
  assert.ok(block.includes("' 品種'"), 'card count redrawn');
});

test('stats line has Japanese labels', () => {
  ['収録 ', '原種 ', '未記載 ', '異名 ', '不明 ', '記録不足 '].forEach(w => assert.ok(src.includes("'" + w + "'"), w));
});

test('genus name origin line carries data-i18n so a language switch redraws it', () => {
  assert.ok(src.includes(`<span data-i18n="genus_origin_' + escHtml(g.slug) + '">`));
});
