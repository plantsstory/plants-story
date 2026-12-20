// 画像で共有 A 名札 (12-21): how the name breaks into lines on the picture (js/plants.js, the block 「card text」).
// A fake canvas measures every character as half the font size (a Japanese one as the whole size).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'js', 'plants.js'), 'utf8');
const block = SRC.slice(SRC.indexOf('  // --- card text'), SRC.indexOf('  // --- end card text'));
const C = new Function(block + '\n; return { runsOf, glueRuns, wrapRuns, fitBlock };')();
const ctx = {
  font: '10px x',
  measureText(t) {
    const size = +(/(\d+)px/.exec(this.font) || [0, 10])[1];
    let w = 0; for (const ch of t) w += /[\u2E80-\u9FFF\uFF00-\uFFEF]/.test(ch) ? size : size / 2;
    return { width: w };
  }
};
const ST = { size: 20, weight: 700, fam: 'x' };   // 10 px a Latin character
const text = l => l.map(r => r.t).join('').replace(/\u00a0/g, ' ');
const lines = (html, w, n) => C.wrapRuns(ctx, C.runsOf(html), ST, w, n || 99).map(text);

test('× goes with the word after it: a line may start with ×, never end with it', () => {
  const html = "<i>Anthurium forgetii</i> × 'Titanium'";
  for (let w = 120; w <= 320; w += 10) {
    const ls = lines(html, w);
    ls.forEach(l => assert.ok(!/×\s*$/.test(l), w + ': ' + JSON.stringify(ls)));
  }
  assert.deepStrictEqual(lines(html, 200), ['Anthurium forgetii', "× 'Titanium'"]);
});

test('A. stays with its epithet, and a quoted name stays whole', () => {
  const html = "(<i>Anthurium papillilaminum</i> × <i>A. crystallinum</i> 'Dark Form') × self #3";
  for (let w = 170; w <= 400; w += 10) {   // 170: the widest piece, '× A. crystallinum'
    const ls = lines(html, w);
    ls.forEach(l => {
      assert.ok(!/(^|\s)A\.$/.test(l) && !/^crystallinum/.test(l), w + ': ' + JSON.stringify(ls));
      assert.ok(!/'Dark$/.test(l) && !/^Form'/.test(l), w + ': ' + JSON.stringify(ls));
      assert.ok(!/×\s*$/.test(l), w + ': ' + JSON.stringify(ls));
    });
  }
  assert.deepStrictEqual(lines(html, 260), ['(Anthurium papillilaminum', '× A. crystallinum', "'Dark Form') × self #3"]);
});

test('narrower than a piece: it breaks at a glued space, but never after ×', () => {
  const html = "(<i>Anthurium papillilaminum</i> × <i>A. crystallinum</i> 'Dark Form') × self #3";
  for (let w = 60; w < 170; w += 10) {
    const r = C.wrapRuns(ctx, C.runsOf(html), ST, w, 99);
    assert.ok(r.split, 'said so, so fitBlock takes a smaller size first');
    r.map(text).forEach(l => assert.ok(!/×\s*$/.test(l), w + ': ' + JSON.stringify(r.map(text))));
  }
  assert.deepStrictEqual(lines(html, 160), ['(Anthurium', 'papillilaminum', '× A.', 'crystallinum', "'Dark Form')", '× self #3']);
});

test('italics follow sciNameHtml; × and the quoted name stay upright', () => {
  const ls = C.wrapRuns(ctx, C.runsOf("<i>Anthurium forgetii</i> × 'Titanium'"), ST, 1000, 3);
  assert.deepStrictEqual(ls[0].map(r => [r.t.replace(/\u00a0/g, ' '), r.i]), [['Anthurium forgetii', true], [" × 'Titanium'", false]]);
});

test('an apostrophe inside a quoted name keeps it whole too', () => {
  assert.strictEqual(C.glueRuns([{ t: "Anthurium 'Ree garden's' x", i: false }])[0].t, "Anthurium 'Ree\u00a0garden's' x");
});

test('Japanese breaks between characters, never before 、。', () => {
  const ls = C.wrapRuns(ctx, [{ t: '窓辺のクリスタ、二つ目', i: false }], ST, 140, 99).map(text);
  ls.forEach(l => assert.ok(!/^[、。]/.test(l), JSON.stringify(ls)));
  assert.ok(ls.length > 1);
});

test('fitBlock steps the size down before any …, then evens the lines out', () => {
  const runs = C.runsOf("<i>Anthurium forgetii</i> × 'Titanium'");
  // 31 characters: two lines at 20 px in 200 px; one line only at 12 px
  const b = C.fitBlock(ctx, runs, Object.assign({}, ST, { sizes: [20, 16, 12], lh: 1.16, balance: true }), 200, 3);
  assert.strictEqual(b.st.size, 20, 'the largest size that fits in 3 lines');
  assert.deepStrictEqual(b.lines.map(text), ['Anthurium forgetii', "× 'Titanium'"]);
  // too long for 1 line at any size: the smallest size, then …
  const c = C.fitBlock(ctx, runs, Object.assign({}, ST, { sizes: [20, 16] }), 120, 1);
  assert.strictEqual(c.st.size, 16);
  assert.strictEqual(c.lines.length, 1);
  assert.ok(/…$/.test(text(c.lines[0])));
  // balance: 'aaaa bbbb cccc dddd eeee' in 2 lines comes out 3 + 2 words rather than 4 + 1
  const d = C.fitBlock(ctx, [{ t: 'aaaa bbbb cccc dddd eeee', i: false }], Object.assign({}, ST, { sizes: [20], balance: true }), 200, 3);
  assert.deepStrictEqual(d.lines.map(text), ['aaaa bbbb cccc', 'dddd eeee']);
});
