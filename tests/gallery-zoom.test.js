// 12-22 改善提案 (Yuta 「全部進めて」): the enlarged photo of a 図鑑 page goes to the next photo without closing and
// zooms with two fingers; the small photos under the frame are small copies loaded when seen; the photo words in English.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe/js/archive.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'wireframe/js/app-core.js'), 'utf8');
const m = CORE.match(/function zoomMath\(\) \{[\s\S]*?\} \/\/ end zoomMath/);
assert.ok(m, 'zoomMath is in app-core.js (shared since 12-22)');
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
  assert.ok(/e\.target\.closest\('\.photo-zoom__close'\)\) \{ zClose\(\); return; \}/.test(SRC));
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

// 12-22 (Yuta 「それも直して」): the Japanese left on the English page — the photo date's comma, the describers'
// notes and the verification note
test('the verification note in English: set phrases put in English, other Japanese left out', () => {
  const v = SRC.match(/function verifyNoteEn[\s\S]*?\} \/\/ end verifyNoteEn/);
  assert.ok(v);
  const f = new Function(v[0].replace(/ \/\/ end verifyNoteEn$/, '') + '; return verifyNoteEn;')();
  assert.strictEqual(f('IPNI・WCVP（GBIF）の記載者・発表年・出版物・分布と照合'), 'checked against IPNI and WCVP (GBIF): author, year, publication and distribution');
  assert.strictEqual(f('出典（Tier 2）を確認（自己投稿）'), 'source (tier 2) checked (own post)');
  assert.strictEqual(f('管理者が図鑑と照合'), '');
  assert.strictEqual(f('checked by hand'), 'checked by hand');
});
test('every person with a note has an English note', () => {
  const A = JSON.parse(fs.readFileSync(path.join(ROOT, 'wireframe/data/people-authority.json'), 'utf8'));
  for (const [k, v] of Object.entries(A)) {
    if (k === '_meta' || !v || !v.note) continue;
    assert.ok(v.note_en && !/[぀-ヿ㐀-鿿]/.test(v.note_en), k);
  }
  assert.ok(/'Linked to ' \+ cnt \+ ' names on this site'/.test(SRC));
});
test('the photo date follows a comma in English', () => {
  const F = fs.readFileSync(path.join(ROOT, 'wireframe/js/forms.js'), 'utf8');
  assert.ok(/function creditSep\(\) \{ return window\.currentLang === 'en' \? ', ' : '、'; \}/.test(F));
  assert.ok(!/data-ui-keep>、' \+ escHtml\(ym\)/.test(F));
});

// 12-22 (Yuta 「画像を押した後に拡大できるようにして欲しいが、ページ自体は拡大しないようにして欲しい。全てのページです」)
test('no page zooms: the viewport, touch-action on html and Safari pinch stopped, on every page', () => {
  const W = p => fs.readFileSync(path.join(ROOT, 'wireframe', p), 'utf8');
  for (const f of ['index.html', 'admin.html', 'offline.html', 'login-check.html']) {
    assert.match(W(f), /name="viewport" content="width=device-width, initial-scale=1\.0, maximum-scale=1\.0, user-scalable=no/, f);
  }
  for (const f of ['index.html', 'admin.html', 'login-check.html']) assert.match(W(f), /src="js\/no-page-zoom\.js/, f);
  assert.match(W('offline.html'), /'gesturestart', 'gesturechange', 'gestureend'/);
  assert.match(W('js/no-page-zoom.js'), /'gesturestart', 'gesturechange', 'gestureend'/);
  assert.match(W('css/reset.css'), /html \{[^}]*touch-action: pan-x pan-y;/);
  assert.match(W('css/admin.css'), /html \{ touch-action: pan-x pan-y; \}/);
});
test('the plant page photo and the parent photo zoom in their own view, a tap does not close them', () => {
  const W = p => fs.readFileSync(path.join(ROOT, 'wireframe', p), 'utf8');
  assert.match(CORE, /window\.aoPinch = function \(frame, getImg\)/);
  assert.match(W('js/plants.js'), /_zoomPinch = window\.aoPinch\(_zoom,/);
  assert.match(W('js/plants.js'), /closest\('\.pl-zoom__close'\)\) \{ if \(_zoomMove\) _zoomMove\.close\(\); else _zoom\.close\(\); return; \}/);
  assert.ok(!/dlgImg\.addEventListener\('click', function\(\) \{\s*dialog\.close\(\);/.test(W('js/dialogs.js')));
  assert.match(W('index.html'), /<div class="dialog-photo"><img src="" alt=""><\/div>/);
});
