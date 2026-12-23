// owner 12-23: with the menu open, the other items of the bottom bar close it and do their own work (js/archive.js 「bottom bar」)
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'js', 'archive.js'), 'utf8').replace(/\r\n/g, '\n');
const from = SRC.indexOf('  var _menuWasOpen = false;');
const part = SRC.slice(from, SRC.indexOf('  function markBar(', from));

function tap(id, isOpen) {
  const cls = new Set(isOpen ? ['open'] : []);
  const menu = { classList: { contains: c => cls.has(c), remove: c => cls.delete(c) } };
  const aria = {}, burger = { setAttribute(k, v) { aria[k] = v; } };
  let fn = null;
  const ctx = { document: { addEventListener(t, f, capture) { assert.ok(capture); fn = f; } }, $: x => (x === 'mobileNav' ? menu : x === 'hamburger' ? burger : null) };
  vm.runInNewContext(part + '\nthis.was = function () { return _menuWasOpen; };', ctx);
  fn({ target: { closest: () => (id === null ? null : { id }) } });
  return { open: cls.has('open'), was: ctx.was(), aria: aria['aria-expanded'] };
}

test('an item of the bottom bar closes the open menu', () => {
  assert.ok(from > 0 && part.length > 100);
  for (const id of ['', 'appbar-post', 'header-post']) assert.deepStrictEqual(tap(id, true), { open: false, was: true, aria: 'false' });
});
test('メニュー itself is left to its own button, other taps leave the menu as it is', () => {
  assert.strictEqual(tap('appbar-more', true).open, true);
  assert.strictEqual(tap(null, true).open, true);
  assert.strictEqual(tap('', false).was, false);
});
test('it is heard before the bar\'s other listeners', () => {
  assert.ok(from < SRC.indexOf(".closest('.appbar [data-appbar][aria-current]')"));
  assert.ok(from < SRC.indexOf("var post = $('appbar-post')"));
});
