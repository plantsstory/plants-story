// 12-22 改善提案 (Yuta 「全部進めて」): the enlarged photo of a 図鑑 page goes to the next photo without closing and
// zooms with two fingers; the small photos under the frame are small copies loaded when seen; the photo words in English.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe/js/archive.js'), 'utf8');
const m = SRC.match(/function zoomMath\(\) \{[\s\S]*?\} \/\/ end zoomMath/);
assert.ok(m, 'zoomMath is in archive.js');
const ZM = new Function(m[0].replace(/ \/\/ end zoomMath$/, '') + '; return zoomMath();')();
const near = (a, b) => Math.abs(a - b) < 1e-6;

test('a pinch keeps the point under the fingers where it was', () => {
  const w = 400, h = 600;
  const r = ZM.pinch(1, 0, 0, { x: 100, y: 200 }, 100, { x: 100, y: 200 }, 200, w, h);
  assert.ok(near(r.s, 2));
  // the photo point (100, 200) is still at (100, 200): tx + s * 100 = 100
  assert.ok(near(r.tx + r.s * 100, 100));
  assert.ok(near(r.ty + r.s * 200, 200));
});
test('a pinch never shrinks below the whole photo nor past five times', () => {
  const small = ZM.pinch(1, 0, 0, { x: 50, y: 50 }, 200, { x: 50, y: 50 }, 50, 400, 600);
  assert.deepStrictEqual(small, { s: 1, tx: 0, ty: 0 });
  const big = ZM.pinch(1, 0, 0, { x: 50, y: 50 }, 10, { x: 50, y: 50 }, 1000, 400, 600);
  assert.strictEqual(big.s, ZM.MAX);
});
test('a zoomed photo cannot be moved off its frame', () => {
  const r = ZM.clampPan(2, 500, -5000, 400, 600);
  assert.deepStrictEqual(r, { s: 2, tx: 0, ty: -600 });
});
test('a double tap zooms in on the point and back out', () => {
  const r = ZM.toggle(1, 0, 0, 200, 300, 400, 600);
  assert.strictEqual(r.s, 2.5);
  assert.ok(near(r.tx + 2.5 * 200, 200));
  assert.deepStrictEqual(ZM.toggle(r.s, r.tx, r.ty, 10, 10, 400, 600), { s: 1, tx: 0, ty: 0 });
});
test('a tap on the enlarged photo no longer closes it; 閉じる, Esc and Back do', () => {
  assert.ok(!/zoom\.addEventListener\('click', function \(\) \{ zoom\.close\(\); \}\)/.test(SRC));
  assert.ok(/e\.target\.closest\('\.photo-zoom__close'\)\) \{ zoom\.close\(\)/.test(SRC));
  const A = fs.readFileSync(path.join(ROOT, 'wireframe/js/app-core.js'), 'utf8');
  assert.ok(/window\.aoZoomPop && window\.aoZoomPop\(e\)\) return;/.test(A));
});
test('the enlarged photos load one and its neighbours, not all at once', () => {
  assert.ok(/\[i, i \+ 1, i - 1\]\.forEach\(function \(j\) \{ if \(j >= 0 && j < n\) zLoad\(j\); \}\)/.test(SRC));
});
test('the small photos are 240 copies loaded when seen', () => {
  assert.ok(/window\.galleryImg\(tp, 240\)/.test(SRC));
  assert.ok(/alt="" loading="lazy" decoding="async" width="96" height="96">/.test(SRC));
});
test('the photo count and the names for a screen reader are in English on the English page', () => {
  assert.ok(/en \? items\.length \+ ' photos'/.test(SRC));
  assert.ok(/' \(the small photos scroll sideways\)'/.test(SRC));
  assert.ok(/\(en \? 'Photo ' : '写真 '\) \+ \(i \+ 1\)/.test(SRC));
  assert.ok(/en \? 'Image gallery' : '画像ギャラリー'/.test(SRC));
  assert.ok(/document\.addEventListener\('ao:lang', function \(\) \{ layout\(true\);/.test(SRC));
});
