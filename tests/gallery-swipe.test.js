// 12-22 (Yuta: 図鑑に複数枚の写真がある時に左右のスライドで写真を入れ替えられるように). archive.js moves the large photo
// on a 図鑑 page by a sideways swipe; swipeStep decides from the pull whether it turns to the next photo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe/js/archive.js'), 'utf8');
const m = SRC.match(/function slideAt\([\s\S]*?\} \/\/ end slideAt/);
assert.ok(m, 'slideAt is in archive.js');
const slideAt = new Function(m[0].replace(/ \/\/ end slideAt$/, '') + '; return slideAt;')();

test('the photo shown is the nearest whole one in the row', () => {
  assert.strictEqual(slideAt(0, 400, 7), 0);
  assert.strictEqual(slideAt(400, 400, 7), 1);
  assert.strictEqual(slideAt(590, 400, 7), 1);
  assert.strictEqual(slideAt(610, 400, 7), 2);
});
test('a scroll past the ends stays on the first or last photo', () => {
  assert.strictEqual(slideAt(-50, 400, 7), 0);
  assert.strictEqual(slideAt(9999, 400, 7), 6);
});
test('no width or no photos is the first photo', () => {
  assert.strictEqual(slideAt(300, 0, 7), 0);
  assert.strictEqual(slideAt(300, 400, 0), 0);
});
test('forms.js only says whether there is a photo: archive.js alone moves between them (the older carousel is gone, 12-26)', () => {
  const F = fs.readFileSync(path.join(ROOT, 'wireframe/js/forms.js'), 'utf8');
  assert.ok(!/galleryCarouselIdx|gallery-prev|gallery-next|touchstart[^\n]*gallery/.test(F));
  assert.ok(/classList\.toggle\('detail-photo--none', total === 0\)/.test(F));
});
test('the row is the browser own scroll that stops at each photo', () => {
  const C = fs.readFileSync(path.join(ROOT, 'wireframe/css/archive.css'), 'utf8');
  assert.ok(/gallery--snap \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x mandatory/.test(C));
  assert.ok(/scroll-snap-stop: always/.test(C));
});
