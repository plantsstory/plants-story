// 12-22 (Yuta: 図鑑に複数枚の写真がある時に左右のスライドで写真を入れ替えられるように). archive.js moves the large photo
// on a 図鑑 page by a sideways swipe; swipeStep decides from the pull whether it turns to the next photo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe/js/archive.js'), 'utf8');
const m = SRC.match(/function swipeStep\([\s\S]*?\} \/\/ end swipeStep/);
assert.ok(m, 'swipeStep is in archive.js');
const swipeStep = new Function(m[0].replace(/ \/\/ end swipeStep$/, '') + '; return swipeStep;')();

test('a long pull to the left turns to the next photo, to the right to the one before', () => {
  assert.strictEqual(swipeStep(-120, 600, 400), 1);
  assert.strictEqual(swipeStep(120, 600, 400), -1);
});
test('a short, slow pull stays on the same photo', () => {
  assert.strictEqual(swipeStep(-30, 400, 400), 0);
  assert.strictEqual(swipeStep(-60, 600, 400), 0);   // under a fifth of the frame and slow
});
test('a quick flick turns the photo even when short', () => {
  assert.strictEqual(swipeStep(-50, 100, 400), 1);
  assert.strictEqual(swipeStep(45, 80, 400), -1);
});
test('a tiny move is never a swipe, however quick', () => {
  assert.strictEqual(swipeStep(-20, 10, 400), 0);
});
test('the older carousel keeps out of the 名札 look (no inline display, no second swipe or key)', () => {
  const F = fs.readFileSync(path.join(ROOT, 'wireframe/js/forms.js'), 'utf8');
  assert.ok(/archive\.js swipes \(12-22\)/.test(F));
  assert.ok(/classList\.contains\('pv-label'\)\) return;   \/\/ archive\.js \(12-22\)/.test(F));
});
test('the photo frame lets the page scroll up and down', () => {
  const C = fs.readFileSync(path.join(ROOT, 'wireframe/css/archive.css'), 'utf8');
  assert.ok(/touch-action: pan-y pinch-zoom/.test(C));
});
