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

test('genus name origin line is filled after the word list and on a language switch', () => {
  assert.ok(src.includes('data-genus-origin="'), 'line drawn with its genus');
  assert.ok(src.includes('function aoGenusOrigin()'), 'filler exists');
  const i = src.indexOf("document.addEventListener('ao:lang'");
  assert.ok(src.slice(i, i + 200).includes('aoGenusOrigin()'), 'filled again on ao:lang');
  const r = src.indexOf('function renderGenusContentSections()');
  const end = src.indexOf('container.innerHTML = html;', r);
  assert.ok(src.slice(end, end + 80).includes('aoGenusOrigin()'), 'filled right after drawing');
});
