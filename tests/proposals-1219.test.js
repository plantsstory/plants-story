// 12-19 daily proposals: (3) on touch screens no typing box is under 16px, so an iPhone does not zoom in on a tap.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('3. touch screens: typing boxes are at least the body size, ticks and buttons untouched', () => {
  const css = read('wireframe/css/utilities.css');
  const at = css.indexOf('@media (hover: none) and (pointer: coarse)');
  assert.ok(at > 0, 'the touch-screen rule is there');
  const block = css.slice(at, css.indexOf('\n}\n', at));
  assert.ok(block.includes('textarea { font-size: max(1rem, 1em) !important; }'));
  assert.ok(/input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/.test(block));
  assert.ok(block.includes('select,'));
  // the larger epithet boxes keep their size
  assert.ok(block.includes('#nb-epithet-row .form-input') && block.includes('max(17px, 1.0625rem)'));
  // utilities.css is loaded by both the site and the admin page (the admin link carries a version, so phones fetch the new file)
  assert.ok(/css\/utilities\.css\?v=/.test(read('wireframe/index.html')));
  assert.ok(/css\/utilities\.css\?v=/.test(read('wireframe/admin.html')));
});
